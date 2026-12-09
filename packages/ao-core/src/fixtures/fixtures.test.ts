import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as core from '../index.js';
import { FIXTURE_IDS, GOLDEN_FIXTURES, getFixture } from './index.js';
import { MOCK_01 } from './mock-01.js';
import { MOCK_02 } from './mock-02.js';
import { MOCK_03 } from './mock-03.js';
import { MOCK_04 } from './mock-04.js';
import { MOCK_05 } from './mock-05.js';
import { MOCK_06 } from './mock-06.js';
import { MOCK_07 } from './mock-07.js';
import { assertSyntheticFixture } from './validate.js';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

/** 金样本序列化结果必须钉死，防止任何字段被无意改动。 */
const PINNED_FIXTURES_SHA256 = '0c8c732b9a9aaead6dbe834a969698a07e4f6469b2085145cdba727ee112789a';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertDeepFrozen(value: unknown, path: string): void {
  if (Array.isArray(value)) {
    expect(Object.isFrozen(value), `${path} 应为冻结数组`).toBe(true);
    value.forEach((item, index) => assertDeepFrozen(item, `${path}[${index}]`));
    return;
  }
  if (isPlainObject(value)) {
    expect(Object.isFrozen(value), `${path} 应为冻结对象`).toBe(true);
    for (const [key, item] of Object.entries(value)) {
      assertDeepFrozen(item, `${path}.${key}`);
    }
  }
}

describe('合成黄金夹具通用约束（AO-BASE-04）', () => {
  it('FIXTURE_IDS 恰为 MOCK-01…MOCK-07 且顺序一致；GOLDEN_FIXTURES 7 项', () => {
    expect(FIXTURE_IDS).toEqual([
      'MOCK-01',
      'MOCK-02',
      'MOCK-03',
      'MOCK-04',
      'MOCK-05',
      'MOCK-06',
      'MOCK-07',
    ]);
    expect(Object.isFrozen(FIXTURE_IDS)).toBe(true);
    expect(GOLDEN_FIXTURES).toHaveLength(7);
    expect(Object.isFrozen(GOLDEN_FIXTURES)).toBe(true);
    expect(GOLDEN_FIXTURES.map((fixture) => fixture.id)).toEqual([...FIXTURE_IDS]);
    for (const fixture of GOLDEN_FIXTURES) {
      expect(fixture.synthetic).toBe(true);
      expect(fixture.module).toBe(`M${fixture.id.slice(-1)}`);
    }
  });

  it('getFixture 按 id 返回夹具，未知 id 抛错', () => {
    expect(getFixture('MOCK-04')).toBe(MOCK_04);
    expect(getFixture('MOCK-01')).toBe(MOCK_01);
    expect(() => getFixture('MOCK-08')).toThrow(/MOCK-08/);
    expect(() => getFixture('mock-01')).toThrow();
  });

  it('Issue #5 点名的四类覆盖成立', () => {
    const gateStatuses = new Set(
      MOCK_01.expected.assessments.map((assessment) => assessment.gate_status),
    );
    expect(gateStatuses).toEqual(new Set(['full', 'degraded', 'proxy', 'unsupported']));

    const approvalStatuses = new Set(
      MOCK_02.data.e0_approvals.map((approval) => approval.approval_status),
    );
    expect(approvalStatuses).toEqual(new Set(['ai_draft', 'approved']));

    const quadrants = new Set(MOCK_03.expected.cases.map((entry) => entry.quadrant));
    expect(quadrants).toEqual(new Set(['Q1', 'Q2', 'Q3', 'Q4']));

    expect(MOCK_07.data.insufficient_uv_product.distinct_buyer_uv).toBe(1420);
    expect(MOCK_07.expected.insufficient_uv_verdict.error_code).toBe('INSUFFICIENT_UV_SAMPLE');
  });

  it('PRD §5.7 点名的数字逐字一致', () => {
    const reviewCounts = MOCK_02.data.products
      .map((product) => product.review_stats.valid_review_count)
      .sort((left, right) => left - right);
    expect(reviewCounts).toEqual([12, 38]);

    expect(MOCK_04.data.candidates).toHaveLength(24);
    expect(MOCK_04.data.target_slots_k).toBe(16);
    expect(
      MOCK_04.data.candidates.filter((candidate) => candidate.quadrant === 'Q4'),
    ).toHaveLength(2);
    expect(
      MOCK_04.data.candidates.filter(
        (candidate) => candidate.is_hero && candidate.size_completeness_rate < 0.6,
      ),
    ).toHaveLength(2);

    const launchFacts = MOCK_06.data.products.map((product) => [
      product.days_since_launch,
      product.review_stats.valid_review_count,
    ]);
    expect(launchFacts).toEqual([
      [10, 25],
      [20, 16],
      [25, 45],
    ]);

    expect(MOCK_07.data.insufficient_uv_product.distinct_buyer_uv).toBe(1420);
    expect(MOCK_07.data.eligible_uv_product.buyer_uv).toBe(2650);
    expect(
      MOCK_03.data.products.filter((product) => product.size_completeness_rate === 0.45),
    ).toHaveLength(1);
    expect(MOCK_05.expected.work_orders[0]?.work_order_code).toBe('CG-2605-00001');
  });

  it('整个夹具集确定性：JSON.stringify 的 SHA-256 等于钉死字面量', () => {
    const digest = createHash('sha256').update(JSON.stringify(GOLDEN_FIXTURES)).digest('hex');
    expect(digest).toBe(PINNED_FIXTURES_SHA256);
  });

  it('夹具整体与逐层嵌套全部冻结，严格模式改写抛错且内容不变', () => {
    const before = JSON.stringify(GOLDEN_FIXTURES);
    for (const fixture of GOLDEN_FIXTURES) {
      assertDeepFrozen(fixture, fixture.id);
    }
    assertDeepFrozen(GOLDEN_FIXTURES, 'GOLDEN_FIXTURES');

    expect(() => {
      (MOCK_01 as unknown as { description: string }).description = '被改写';
    }).toThrow(TypeError);
    expect(() => {
      (MOCK_04.data.candidates[0] as unknown as { tag_price: number }).tag_price = 1;
    }).toThrow(TypeError);
    expect(() => {
      (MOCK_07.expected as unknown as { mae_dim: number }).mae_dim = 0;
    }).toThrow(TypeError);
    expect(() => {
      (GOLDEN_FIXTURES as unknown as { pop: () => unknown }).pop();
    }).toThrow(TypeError);

    expect(JSON.stringify(GOLDEN_FIXTURES)).toBe(before);
    expect(MOCK_04.data.candidates[0]?.tag_price).not.toBe(1);
  });

  it('夹具不随生产包分发：主入口无夹具导出，build 配置排除 fixtures', () => {
    const exportedKeys = Object.keys(core);
    const leaking = exportedKeys.filter((key) => /fixture|golden|mock|synthetic/i.test(key));
    expect(leaking).toEqual([]);
    expect('getFixture' in core).toBe(false);
    expect('FIXTURE_IDS' in core).toBe(false);

    const buildConfig = JSON.parse(
      readFileSync(join(REPO_ROOT, 'packages', 'ao-core', 'tsconfig.build.json'), 'utf8'),
    ) as { exclude?: string[] };
    expect(buildConfig.exclude ?? []).toContain('src/fixtures/**');

    const distFixtures = join(REPO_ROOT, 'packages', 'ao-core', 'dist', 'fixtures');
    if (existsSync(join(REPO_ROOT, 'packages', 'ao-core', 'dist'))) {
      expect(existsSync(distFixtures), 'dist 中不得出现 fixtures 目录').toBe(false);
    }
  });

  it('校验器正向：7 个夹具原样与其结构化克隆体都通过', () => {
    for (const fixture of GOLDEN_FIXTURES) {
      expect(assertSyntheticFixture(fixture)).toBe(fixture);
      expect(() => assertSyntheticFixture(structuredClone(fixture))).not.toThrow();
    }
  });

  it('校验器反向：每条改坏方式都抛错且信息指向正确路径', () => {
    const cases: ReadonlyArray<{
      readonly name: string;
      readonly mutate: (fixture: Record<string, unknown>) => void;
      readonly pathPattern: RegExp;
    }> = [
      {
        name: '缺少 synthetic 标记',
        mutate: (fixture) => {
          delete fixture.synthetic;
        },
        pathPattern: /synthetic/,
      },
      {
        name: 'synthetic 被改成 false',
        mutate: (fixture) => {
          fixture.synthetic = false;
        },
        pathPattern: /synthetic/,
      },
      {
        name: '顶层 id 越界为 MOCK-08',
        mutate: (fixture) => {
          fixture.id = 'MOCK-08';
        },
        pathPattern: /MOCK-08/,
      },
      {
        name: 'module 与 id 不对应',
        mutate: (fixture) => {
          fixture.module = 'M2';
        },
        pathPattern: /module/,
      },
      {
        name: '实体 ID 改成不含 SYN 的值',
        mutate: (fixture) => {
          const data = fixture.data as { entities: Array<Record<string, unknown>> };
          data.entities[0]!.entity_id = 'SHOP-REAL-01';
        },
        pathPattern: /data\.entities\[0\]\.entity_id/,
      },
      {
        name: '嵌套数组深层的 ID 违规',
        mutate: (fixture) => {
          const data = fixture.data as { candidates: Array<Record<string, unknown>> };
          data.candidates[3]!.product_id = 'PROD-REAL-001';
        },
        pathPattern: /data\.candidates\[3\]\.product_id/,
      },
      {
        name: '显示名称不含「合成」',
        mutate: (fixture) => {
          const data = fixture.data as { entities: Array<Record<string, unknown>> };
          data.entities[0]!.entity_name = '昆明南屏街一店';
        },
        pathPattern: /data\.entities\[0\]\.entity_name/,
      },
      {
        name: '比率越界为 1.2',
        mutate: (fixture) => {
          const data = fixture.data as { cases: Array<Record<string, unknown>> };
          data.cases[0]!.size_completeness_rate = 1.2;
        },
        pathPattern: /data\.cases\[0\]\.size_completeness_rate/,
      },
      {
        name: '年龄段占比越界为 1.5',
        mutate: (fixture) => {
          const data = fixture.data as {
            entities: Array<{
              portraits_by_platform: Record<string, Record<string, unknown>>;
            }>;
          };
          data.entities[0]!.portraits_by_platform.tmall!.age_le30 = 1.5;
        },
        pathPattern: /data\.entities\[0\]\.portraits_by_platform\.tmall\.age_le30/,
      },
      {
        name: '溯源快照 ID 改成正品风格批次号',
        mutate: (fixture) => {
          const traceability = fixture.traceability as Record<string, unknown>;
          traceability.dda_snapshot_id = 'SNAP-20261207-01';
        },
        pathPattern: /traceability\.dda_snapshot_id/,
      },
      {
        name: '嵌套门店名称不含「合成」',
        mutate: (fixture) => {
          const data = fixture.data as {
            eligible_uv_product: { store_stock_snapshot: { store_stocks: Array<Record<string, unknown>> } };
          };
          data.eligible_uv_product.store_stock_snapshot.store_stocks[0]!.shop_name = '昆明南屏街一店';
        },
        pathPattern: /store_stocks\[0\]\.shop_name/,
      },
      {
        name: '工单短码格式非法',
        mutate: (fixture) => {
          const expected = fixture.expected as { work_orders: Array<Record<string, unknown>> };
          expected.work_orders[0]!.work_order_code = 'CG-26-1';
        },
        pathPattern: /work_order_code/,
      },
    ];

    for (const entry of cases) {
      const clone = structuredClone(MOCK_01) as unknown as Record<string, unknown>;
      const target =
        entry.name === '比率越界为 1.2'
          ? (structuredClone(MOCK_03) as unknown as Record<string, unknown>)
          : entry.name === '嵌套数组深层的 ID 违规'
            ? (structuredClone(MOCK_04) as unknown as Record<string, unknown>)
            : entry.name === '嵌套门店名称不含「合成」'
              ? (structuredClone(MOCK_07) as unknown as Record<string, unknown>)
              : entry.name === '工单短码格式非法'
                ? (structuredClone(MOCK_05) as unknown as Record<string, unknown>)
                : clone;
      entry.mutate(target);
      expect(() => assertSyntheticFixture(target), `${entry.name} 应被拒绝`).toThrow(
        entry.pathPattern,
      );
    }
  });
});