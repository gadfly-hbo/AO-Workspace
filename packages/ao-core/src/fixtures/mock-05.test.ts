import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MOCK_02 } from './mock-02.js';
import { MOCK_05 } from './mock-05.js';
import type { Mock05Manifest } from './mock-05.js';

/** PRD §3.5『5 渠道结构化槽位模板与 1 拍 N 变裂变规则』表：机器侧统一用规范槽位记号（R14）。 */
const EXPECTED_SLOT_ORDERS: Readonly<Record<string, readonly string[]>> = {
  douyin_short_video: ['B', 'E', 'F/A', 'P'],
  douyin_live: ['B', 'E', 'F/A', 'P'],
  tmall_jd_pdp: ['F', 'A', 'B', 'E'],
  private_domain_1v1: ['B', 'A', 'E', 'P'],
  offline_store: ['B', 'F/A', 'E', 'P'],
};

/** PRD §3.5『5 渠道结构化槽位模板与 1 拍 N 变裂变规则』表的展示写法逐字保留（R14：展示文案不进顺序数据）。 */
const EXPECTED_SLOT_DISPLAY: Readonly<Record<string, string>> = {
  douyin_short_video: 'B → E → F/A → P',
  douyin_live: 'B → E → F/A → P',
  tmall_jd_pdp: 'F → A → B → E',
  private_domain_1v1: 'B → A → E → P',
  offline_store: '口语 B → F/A 导览 → 现场 E → P',
};

const MANIFEST_REQUIRED_FIELDS = [
  'work_order_code',
  'product_id',
  'target_entity_type',
  'target_entity_id',
  'lifecycle_stage',
  'channel_code',
  'pls_code',
  'selected_benefit_id',
  'evidence_track',
  'prompt_discount_floor',
  'traceability',
];

const TRACEABILITY_REQUIRED_FIELDS = [
  'dda_contract_version',
  'dda_snapshot_id',
  'doa_contract_version',
  'ao_rule_version',
  'external_model_version',
];

/** 与 `fixtures.test.ts` 同一相对定位方式：从测试文件位置回到仓库根，再取 PRD 文档。 */
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const PRD_V2_PATH = join(REPO_ROOT, 'docs', 'prd', 'ao-workbench-prd-v2.0.md');

/** PRD §1.4 Manifest JSON Schema 中本测试关心的属性形状（只声明被测字段用到的关键字）。 */
interface JsonSchemaProperty {
  readonly type?: string | readonly string[];
  readonly minimum?: number;
  readonly maximum?: number;
  readonly $comment?: string;
}

interface ManifestJsonSchema {
  readonly title?: string;
  readonly required?: readonly string[];
  readonly properties?: Readonly<Record<string, JsonSchemaProperty>>;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 从 PRD 全文提取 §1.4 的 Manifest JSON Schema：定位含 `"title": "AOContentWorkOrderManifest"`
 * 的 ```json 代码块并解析，不写死行号。找不到即抛错——文档结构被改坏时测试必须红，不静默跳过。
 */
function extractManifestSchema(markdown: string): ManifestJsonSchema {
  for (const match of markdown.matchAll(/```json\r?\n([\s\S]*?)```/g)) {
    const source = match[1] ?? '';
    let parsed: unknown;
    try {
      parsed = JSON.parse(source);
    } catch {
      continue; // 非 JSON 的 ```json 片段不参与定位
    }
    if (isPlainRecord(parsed) && parsed['title'] === 'AOContentWorkOrderManifest') {
      return parsed as ManifestJsonSchema;
    }
  }
  throw new Error('PRD 中未找到 title 为 AOContentWorkOrderManifest 的 ```json 代码块');
}

/** 提取 §1.4「示例：纯合成合法 Manifest 实例」代码块（标题后的第一个 ```json 块）。 */
function extractPrdManifestExample(markdown: string): Record<string, unknown> {
  const heading = markdown.indexOf('#### 示例：纯合成合法 Manifest 实例');
  if (heading < 0) throw new Error('PRD 中未找到 §1.4 合法 Manifest 示例标题');
  const match = markdown.slice(heading).match(/```json\r?\n([\s\S]*?)```/);
  if (match === null) throw new Error('示例标题后未找到 ```json 代码块');
  return JSON.parse(match[1] ?? '') as Record<string, unknown>;
}

let cachedManifestSchema: ManifestJsonSchema | null = null;

/** 按文件只解析一次；任何用例拿到的都是同一份 PRD 契约定义。 */
function prdManifestSchema(): ManifestJsonSchema {
  cachedManifestSchema ??= extractManifestSchema(readFileSync(PRD_V2_PATH, 'utf8'));
  return cachedManifestSchema;
}

function promptDiscountFloorSchema(): JsonSchemaProperty {
  const definition = prdManifestSchema().properties?.['prompt_discount_floor'];
  if (definition === undefined) {
    throw new Error('PRD §1.4 Manifest schema 缺少 prompt_discount_floor 属性定义');
  }
  return definition;
}

/**
 * 该字段的最小校验器：规则全部读自 PRD schema 的 `type` / `minimum` / `maximum`，
 * 不内置 `[0, 1]` 或类型白名单——PRD 的契约（例如退回纯 `number`）一变，用例自然变红。
 */
function conformsToFieldSchema(definition: JsonSchemaProperty, value: unknown): boolean {
  const declared =
    definition.type === undefined
      ? []
      : typeof definition.type === 'string'
        ? [definition.type]
        : [...definition.type];
  const actualType = value === null ? 'null' : typeof value;
  if (declared.length > 0 && !declared.includes(actualType)) return false;
  if (typeof value === 'number') {
    // JSON 的 number 必须有限：NaN / Infinity 不是合法取值。
    if (!Number.isFinite(value)) return false;
    if (definition.minimum !== undefined && value < definition.minimum) return false;
    if (definition.maximum !== undefined && value > definition.maximum) return false;
  }
  return true;
}

describe('MOCK-05 · M5 5 渠道工单签发（PRD §5.7）', () => {
  it('5 渠道槽位顺序与 PRD 3.5 表逐字一致，展示写法另放映射', () => {
    expect(MOCK_05.expected.fabe_slot_order_by_channel).toEqual(EXPECTED_SLOT_ORDERS);
    expect(MOCK_05.expected.slot_display_by_channel).toEqual(EXPECTED_SLOT_DISPLAY);
    expect(Object.keys(MOCK_05.expected.fabe_slot_order_by_channel).sort()).toEqual([
      'douyin_live',
      'douyin_short_video',
      'offline_store',
      'private_domain_1v1',
      'tmall_jd_pdp',
    ]);
    expect(Object.keys(MOCK_05.expected.slot_display_by_channel).sort()).toEqual(
      Object.keys(MOCK_05.expected.fabe_slot_order_by_channel).sort(),
    );
    for (const order of Object.values(MOCK_05.expected.fabe_slot_order_by_channel)) {
      for (const token of order) {
        expect(['B', 'E', 'F/A', 'A', 'F', 'P']).toContain(token);
      }
    }
  });

  it('高摩擦覆写：pls_s2_friction >= 60 时猫京详情改为 E → F → A → B', () => {
    const override = MOCK_05.expected.high_friction_override;
    expect(override.condition).toBe('pls_s2_friction >= 60');
    expect(override.slot_order).toEqual(['E', 'F', 'A', 'B']);
    const frictionValues = MOCK_05.data.audiences.map((audience) => audience.pls_s2_friction);
    expect(Math.max(...frictionValues)).toBeGreaterThanOrEqual(60);
    expect(Math.min(...frictionValues)).toBeLessThan(60);
    const highFrictionAudience = MOCK_05.data.audiences.find(
      (audience) => audience.pls_s2_friction >= 60,
    );
    expect(highFrictionAudience?.high_friction_override_applied).toBe(true);
    expect(
      MOCK_05.data.audiences.filter((audience) => audience.pls_s2_friction < 60).every(
        (audience) => audience.high_friction_override_applied === false,
      ),
    ).toBe(true);
  });

  it('F/A 只读、E0 证据轨、prompt 折扣 0.78 且不低于红线 0.70（R15）', () => {
    expect(MOCK_05.expected.f_a_readonly).toBe(true);
    expect(MOCK_05.expected.evidence_track).toBe('E0');
    expect(MOCK_05.data.prompt_discount).toBe(0.78);
    const floor = MOCK_05.data.manifest_sample.prompt_discount_floor;
    expect(floor).toBe(0.7);
    // R3 收宽为 number | null 后显式收窄：样例是「红线已知」形态，null 不得出现在这里。
    if (typeof floor !== 'number') {
      throw new Error(`manifest_sample 的折扣底线应为数字 0.70，实际为 ${String(floor)}`);
    }
    expect(MOCK_05.data.prompt_discount).toBeGreaterThanOrEqual(floor);
    expect(MOCK_05.data.product.skc_id).toBe('SKC-SYN-26Q4-001-BLK');
    expect(MOCK_05.data.product.lifecycle_stage).toBe('icebreak');
    expect(MOCK_05.expected.readonly_slots).toEqual(['F', 'A']);
  });

  it('1 拍 N 变：两条子工单码符合 CG-YYMM-NNNNN 且共享 parent_batch_id', () => {
    const workOrders = MOCK_05.expected.work_orders;
    expect(workOrders.map((order) => order.work_order_code)).toEqual([
      'CG-2605-00001',
      'CG-2605-00002',
    ]);
    for (const order of workOrders) {
      expect(order.work_order_code).toMatch(/^CG-\d{4}-\d{5}$/);
      expect(order.parent_batch_id).toBe('BATCH-SYN-2605-0001');
    }
    expect(new Set(MOCK_05.data.audiences.map((audience) => audience.pls_code)).size).toBe(2);
  });

  it('Manifest 样例必填字段齐全，traceability 含 5 项强制键', () => {
    const manifest = MOCK_05.data.manifest_sample;
    for (const field of MANIFEST_REQUIRED_FIELDS) {
      expect(manifest, `manifest 缺少 ${field}`).toHaveProperty(field);
    }
    expect(manifest.work_order_code).toBe('CG-2605-00001');
    expect(manifest.work_order_code).toMatch(/^CG-\d{4}-\d{5}$/);
    expect(['douyin_short_video', 'douyin_live', 'tmall_jd_pdp', 'private_domain_1v1', 'offline_store'])
      .toContain(manifest.channel_code);
    expect(['pre_launch', 'icebreak', 'scale', 'clearance']).toContain(manifest.lifecycle_stage);
    expect(manifest.evidence_track).toBe('E0');
    const floor = manifest.prompt_discount_floor;
    // R3 收宽为 number | null 后显式收窄；样例仍是「红线已知」的数字形态，null 由契约用例单独覆盖。
    if (typeof floor !== 'number') {
      throw new Error(`manifest_sample 的 prompt_discount_floor 应为数字，实际为 ${String(floor)}`);
    }
    expect(floor).toBeGreaterThanOrEqual(0);
    expect(floor).toBeLessThanOrEqual(1);
    for (const field of TRACEABILITY_REQUIRED_FIELDS) {
      expect(manifest.traceability, `traceability 缺少 ${field}`).toHaveProperty(field);
    }
    expect(manifest.traceability.dda_snapshot_id).toContain('SYN');
  });

  it('引用的 E0 审批记录与 MOCK-02 一致：approved 可放行、ai_draft 得 E0_NOT_APPROVED', () => {
    const approvedFromMock02 = MOCK_02.data.e0_approvals.find(
      (approval) => approval.approval_status === 'approved',
    );
    const draftFromMock02 = MOCK_02.data.e0_approvals.find(
      (approval) => approval.approval_status === 'ai_draft',
    );
    expect(MOCK_05.data.approved_e0.approval_id).toBe(approvedFromMock02?.approval_id);
    expect(MOCK_05.data.ai_draft_e0.approval_id).toBe(draftFromMock02?.approval_id);
    expect(MOCK_05.expected.negative_cases).toEqual([
      {
        case_id: 'CASE-SYN-M5-N1',
        scenario: 'reference_ai_draft_approval',
        approval_id: draftFromMock02?.approval_id,
        error_code: 'E0_NOT_APPROVED',
      },
      {
        case_id: 'CASE-SYN-M5-N2',
        scenario: 'new_product_discount_below_0_70',
        prompt_discount: 0.65,
        error_code: 'DISCOUNT_BELOW_70',
      },
    ]);
  });
});

describe('MOCK-05 · PRD §1.4 Manifest schema 的 prompt_discount_floor 契约（Issue #20 / R36）', () => {
  const LEGAL_FLOOR_CASES: [string, unknown][] = [
    ['0.7（红线已知）', 0.7],
    ['0（下限）', 0],
    ['1（正价上限）', 1],
    ['null（有货品倍率且正价签发）', null],
  ];
  const ILLEGAL_FLOOR_CASES: [string, unknown][] = [
    ['-0.1（低于下限）', -0.1],
    ['1.4（高于上限）', 1.4],
    ["'0.7'（字符串）", '0.7'],
    ['true（布尔）', true],
    ['NaN（非有限数）', Number.NaN],
    ['Infinity（非有限数）', Number.POSITIVE_INFINITY],
  ];

  it('契约定义：允许 [0, 1] 数字或 null，且该字段仍为必填', () => {
    const definition = promptDiscountFloorSchema();
    const declared =
      definition.type === undefined
        ? []
        : typeof definition.type === 'string'
          ? [definition.type]
          : [...definition.type];
    expect(declared).toContain('number');
    expect(declared).toContain('null');
    // 类型集合必须恰好是 number + null：多放行一种类型（如 string）也应变红。
    expect([...declared].sort()).toEqual(['null', 'number']);
    expect(definition.minimum).toBe(0);
    expect(definition.maximum).toBe(1);
    expect(prdManifestSchema().required ?? []).toContain('prompt_discount_floor');
  });

  it('语义注释：schema 内 $comment 写明 null 仅限「有货品倍率 + 正价签发」（R4）', () => {
    const comment = promptDiscountFloorSchema().$comment;
    expect(typeof comment).toBe('string');
    expect(comment ?? '').toContain('null');
    expect(comment ?? '').toContain('倍率');
    expect(comment ?? '').toContain('正价');
  });

  it.each(LEGAL_FLOOR_CASES)('合法取值 %s 满足 PRD §1.4 定义', (_label, value) => {
    expect(conformsToFieldSchema(promptDiscountFloorSchema(), value)).toBe(true);
  });

  it.each(ILLEGAL_FLOOR_CASES)('非法取值 %s 被 PRD §1.4 定义拒绝', (_label, value) => {
    expect(conformsToFieldSchema(promptDiscountFloorSchema(), value)).toBe(false);
  });

  it('manifest_sample 的 0.7 与修订后 schema 一致；R3 收宽后 null 形态同样合法', () => {
    const sample = MOCK_05.data.manifest_sample;
    expect(conformsToFieldSchema(promptDiscountFloorSchema(), sample.prompt_discount_floor)).toBe(
      true,
    );

    // R3：夹具类型收宽为 number | null。按 R45 ③ 的「有货品倍率 + 正价签发」形态构造，不回写夹具常量。
    const nullFloorManifest: Mock05Manifest = { ...sample, prompt_discount_floor: null };
    expect(
      conformsToFieldSchema(promptDiscountFloorSchema(), nullFloorManifest.prompt_discount_floor),
    ).toBe(true);
  });

  it('反向对照：不含 null 的旧定义必须拒绝 null（校验器对 null 的映射不得退化）', () => {
    const legacyDefinition: JsonSchemaProperty = { type: 'number', minimum: 0, maximum: 1 };
    expect(conformsToFieldSchema(legacyDefinition, null)).toBe(false);
    expect(conformsToFieldSchema(legacyDefinition, 0.7)).toBe(true);
    // type 为单字符串时同样要做类型判断。
    expect(conformsToFieldSchema({ type: 'null' }, 0.7)).toBe(false);
    expect(conformsToFieldSchema({ type: 'null' }, null)).toBe(true);
  });

  it('契约定义不得含手写校验器不认识的关键字（否则约束会被静默忽略）', () => {
    expect(Object.keys(promptDiscountFloorSchema()).sort()).toEqual([
      '$comment',
      'maximum',
      'minimum',
      'type',
    ]);
  });

  it('PRD §1.4 合法示例（CG-2605-00142）的 prompt_discount_floor 保持 0.70 且与 schema 一致', () => {
    const example = extractPrdManifestExample(readFileSync(PRD_V2_PATH, 'utf8'));
    expect(example['work_order_code']).toBe('CG-2605-00142');
    expect(conformsToFieldSchema(promptDiscountFloorSchema(), example['prompt_discount_floor'])).toBe(
      true,
    );
    // 示例保持「红线已知」的数字形态，与夹具 manifest_sample 同口径（R15 / R3）；null 形态由上面的构造用例覆盖。
    expect(example['prompt_discount_floor']).toBe(0.7);
  });
});
