/**
 * 合成夹具与派生规则单测。
 * 断言来源：openspec/changes/ao-workbench-classic-m1-m7/spec.md §2–§3（C01–C07），
 * 冻结 Demo docs/demo/ao-workbench-v2-dual-mode-demo.html（v2.3）数据段。
 */
import { describe, expect, it } from 'vitest';
import {
  AO_RULES,
  CHANNELS,
  DKA_CROWD_DRAFTS,
  ENTITIES,
  SKUS,
  SYNTHETIC_IDENTITIES,
  channelById,
  describeMetricLevel,
  dualTrackMetrics,
  entityById,
  optimizeClassicAssortment,
  quadOf,
  skuById,
} from '@/lib/fixtures';

const FORBIDDEN_FIRST_SCREEN = /PLS|P3|S1|S2|MAP/;

describe('合成客群与商品夹具（仅合成数据）', () => {
  it('5 个实体覆盖 full / degraded / proxy / unsupported 四档可信度', () => {
    expect(ENTITIES.map((entity) => entity.id)).toEqual([
      'SH-KM01',
      'CA-DY01',
      'SH-GZ02',
      'SH-HD09',
      'CA-DY99',
    ]);
    expect(ENTITIES.map((entity) => entity.grade)).toEqual([
      'full',
      'full',
      'degraded',
      'proxy',
      'unsupported',
    ]);
    const proxy = entityById('SH-HD09');
    expect(proxy.scores.main.P3).toBeNull();
    expect(proxy.scores.main.proxyJdRef?.P3).toBe(38);
    expect(entityById('CA-DY99').scores.main.P3).toBeNull();
    expect(entityById('CA-DY99').degradeReason).toContain('跨平台一致性校验全部超限');
    for (const entity of ENTITIES) {
      expect(Object.keys(entity.plainDrawers)).toEqual(['人群特征', '风格偏好', '购买习惯']);
      expect(entity.plainSummary.main.length).toBeGreaterThan(10);
      expect(entity.plainSummary.seed.length).toBeGreaterThan(10);
      expect(entity.checks).toHaveLength(4);
      expect(entity.mcpEntityId === null || /^(SHOP|ACC)-SYN-/.test(entity.mcpEntityId)).toBe(true);
    }
  });

  it('M1 首屏人话字段零旧术语（PLS / P3 / S1 / S2 / MAP）', () => {
    for (const entity of ENTITIES) {
      const visible = [
        entity.name,
        entity.typeLabel,
        entity.plainGrade,
        entity.plainConfidence,
        entity.plainSample,
        entity.plainSummary.main,
        entity.plainSummary.seed,
        ...Object.values(entity.plainDrawers).flat(),
      ];
      for (const text of visible) {
        expect(FORBIDDEN_FIRST_SCREEN.test(text), `${entity.id} 首屏泄露旧术语：${text}`).toBe(false);
      }
    }
  });

  it('8 款商品覆盖 E0/E1、断码、高分低销与低分高销对照', () => {
    expect(SKUS).toHaveLength(8);
    const d01 = skuById('SM26Q4-D01');
    expect(d01.isLaunched).toBe(false);
    expect(d01.evidenceStage).toBe('V1_E0');
    expect(d01.e0DraftDefault?.live_demo_checklist.length).toBeGreaterThan(0);
    const d02 = skuById('SM26Q4-D02');
    expect(d02.isLaunched).toBe(true);
    expect(d02.e1Count).toBe(64);
    expect(d02.dualTrack?.topTagDrifts.length).toBe(4);
    expect(skuById('SM26Q4-D05').sizeRate).toBe(42);
    expect(skuById('SM26Q4-K05').sellThrough).toBe(82.4);
    expect(skuById('SM26Q4-C06').sellThrough).toBe(29.4);
    expect(skuById('SM26Q4-J03').e1Count).toBe(9);
    expect(skuById('SM26Q4-T09').e1Count).toBe(8);
    for (const sku of SKUS) {
      expect(sku.id.startsWith('SM26Q4-')).toBe(true);
      expect(sku.mapByEntity['SH-KM01']).toBeDefined();
    }
  });

  it('Host 对象映射逐项确定：只映射可真实执行的合成对象', () => {
    expect(skuById('SM26Q4-D01').host).toMatchObject({
      m2ProductId: 'PROD-SYN-26Q4-001',
      m5ProductId: 'PROD-SYN-26Q4-001',
    });
    expect(skuById('SM26Q4-D08').host.m3ProductId).toBe('PROD-SYN-26Q4-014');
    expect(skuById('SM26Q4-D02').host).toMatchObject({
      m6ProductId: 'PROD-SYN-26Q4-203',
      m7AuditProductId: 'PROD-SYN-26Q4-303',
    });
    expect(skuById('SM26Q4-K05').host.m2ProductId).toBeNull();
    expect(entityById('SH-KM01').mcpEntityId).toBe('SHOP-SYN-KM-01');
    expect(entityById('SH-GZ02').mcpEntityId).toBe('SHOP-SYN-GZ-04');
    expect(entityById('CA-DY01').mcpEntityId).toBe('ACC-SYN-DY-003');
  });

  it('五渠道、六条 AO 规则与三人话客群话术齐备', () => {
    expect(CHANNELS.map((channel) => channel.id)).toEqual([
      'douyin_short_video',
      'douyin_live',
      'tmall_jd_pdp',
      'private_domain_1v1',
      'offline_store',
    ]);
    expect(channelById('douyin_live').plainOrder).toContain('买家利益直击');
    expect(AO_RULES.map((rule) => rule.code)).toEqual(['R-01', 'R-02', 'R-03', 'R-04', 'R-05', 'R-06']);
    expect(Object.keys(DKA_CROWD_DRAFTS)).toEqual(['备婚孕产·中腰', '年轻通勤·中坚', '一线都市白领·中高']);
    for (const drafts of Object.values(DKA_CROWD_DRAFTS)) expect(drafts).toHaveLength(3);
    expect(SYNTHETIC_IDENTITIES.reviewer).toMatch(/^SYN-/);
    expect(SYNTHETIC_IDENTITIES.operator).toMatch(/^SYN-/);
    expect(SYNTHETIC_IDENTITIES.decidedBy).toMatch(/^SYN-/);
    expect(SYNTHETIC_IDENTITIES.approvedBy).toMatch(/^SYN-/);
  });
});

describe('人话指标与四象限派生', () => {
  it('三指标人话分档不出现 P3/S1/S2 代号', () => {
    const cases = [
      describeMetricLevel('P3', 58, false),
      describeMetricLevel('S1', 68, false),
      describeMetricLevel('S2', 64, false),
      describeMetricLevel('P3', null, true, 38),
      describeMetricLevel('S2', null, false),
    ];
    for (const text of cases) expect(FORBIDDEN_FIRST_SCREEN.test(text)).toBe(false);
    expect(describeMetricLevel('P3', 72, false)).toContain('偏高');
    expect(describeMetricLevel('S1', 46, false)).toContain('适中');
    expect(describeMetricLevel('S2', 34, false)).toContain('果断');
    expect(describeMetricLevel('P3', null, true, 38)).toContain('单平台参考');
  });

  it('四象限按 60 分阈值划分', () => {
    expect(quadOf(74, 52)).toBe('Q2');
    expect(quadOf(79, 66)).toBe('Q1');
    expect(quadOf(52, 44)).toBe('Q4');
    expect(quadOf(55, 72)).toBe('Q3');
  });

  it('双轨偏差率与推荐重合度与冻结 Demo 一致', () => {
    const metrics = dualTrackMetrics(skuById('SM26Q4-D02'));
    expect(metrics.maeDim).toBe('7.15');
    expect(metrics.topKOverlap).toBe('33.3% (1/3)');
    expect(metrics.jsDivergence).toBe('0.14');
  });
});

describe('M4 踢出补位派生（纯函数）', () => {
  it('踢出断码 D05 与不建议推 D08，并按匹配度补足目标坑位', () => {
    const before = ['SM26Q4-D02', 'SM26Q4-D01', 'SM26Q4-D05', 'SM26Q4-J03', 'SM26Q4-D08'];
    const result = optimizeClassicAssortment(before, 'SH-KM01', 5);
    expect(result.removed).toEqual(['SM26Q4-D05', 'SM26Q4-D08']);
    expect(result.kept).not.toContain('SM26Q4-D05');
    expect(result.kept).not.toContain('SM26Q4-D08');
    expect(result.kept).toHaveLength(5);
    for (const id of result.added) {
      expect(skuById(id).sizeRate).toBeGreaterThanOrEqual(60);
      expect(skuById(id).mapByEntity['SH-KM01']?.quad).not.toBe('Q4');
    }
    // 纯函数：不改动入参
    expect(before).toHaveLength(5);
  });
});