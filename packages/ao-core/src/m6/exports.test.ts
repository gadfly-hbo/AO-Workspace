import { describe, expect, it } from 'vitest';
import * as core from '../index.js';
import * as m6Entry from './index.js';
import { M6KernelError, M6_RULES } from './index.js';
import type { M6ExportReview as CoreM6ExportReview } from '../index.js';
import type {
  M6Deps,
  M6ExportInput,
  M6ExportReview,
  M6Input,
  M6KernelErrorCode,
  M6Review,
} from './index.js';

type Extends<Left, Right> = Left extends Right ? true : false;
type Assert<Value extends true> = Value;

describe('M6 公开导出与类型（AO-CORE-07 / §6.5）', () => {
  it.each(['reviewE1AndExportProposal', 'M6_RULES', 'M6KernelError'] as const)(
    '主入口与 M6 入口的 %s 引用相等',
    (name) => {
      expect(core[name]).toBe(m6Entry[name]);
    },
  );

  it('M6Input 按动作判别，M6Review 恒为款级全域视角', () => {
    const inspectCompatible: Assert<Extends<Extract<M6Input, { action: 'inspect' }>['action'], 'inspect'>> = true;
    const adoptCompatible: Assert<Extends<Extract<M6Input, { action: 'adopt_v2_b' }>['action'], 'adopt_v2_b'>> = true;
    const exportCompatible: Assert<Extends<Extract<M6Input, { action: 'export_proposal' }>['action'], 'export_proposal'>> = true;
    const scopeCompatible: Assert<Extends<M6Review['scope'], 'product_global_only'>> = true;
    expect(inspectCompatible).toBe(true);
    expect(adoptCompatible).toBe(true);
    expect(exportCompatible).toBe(true);
    expect(scopeCompatible).toBe(true);
  });

  it('export_proposal 重载返回 M6ExportReview，类型层禁止读取口碑结论字段', () => {
    function assertExportReturn(input: M6ExportInput, deps: M6Deps): CoreM6ExportReview {
      const envelope = core.reviewE1AndExportProposal(input, deps);
      if (!envelope.ok) throw new Error('预期导出成功');
      // @ts-expect-error
      envelope.data.new_positive_terms;
      return envelope.data;
    }
    const exportTypeCompatible: Assert<Extends<CoreM6ExportReview, M6ExportReview>> = true;
    const actionCompatible: Assert<Extends<M6ExportReview['action'], 'export_proposal'>> = true;
    expect(exportTypeCompatible).toBe(true);
    expect(actionCompatible).toBe(true);
    expect(assertExportReturn).toBeTypeOf('function');
  });

  it('主入口不导出夹具或 M6 内部校验 / 口碑 / 记录辅助函数', () => {
    expect(Object.keys(core).filter((key) => /fixture|golden|mock|synthetic/i.test(key))).toEqual([]);
    expect('validateM6Input' in core).toBe(false);
    expect('buildM6Review' in core).toBe(false);
    expect('findM6Evolution' in core).toBe(false);
  });
});

describe('M6 冻结规则与模块错误（§6.5 / §6.3）', () => {
  it('M6_RULES 固定门槛、异常线与全部模板且逐层冻结', () => {
    expect(M6_RULES).toEqual({
      clustering: { minDays: 14, minReviews: 20 },
      anomalySellThroughCutoffs: { highScoreLowSale: 0.35, lowScoreHit: 0.7 },
      scope: 'product_global_only',
      templates: {
        clusteringGate: '商品 {product_id} 上架 {days} 天、有效评价 {reviews} 条，未满足「上架 ≥ {minDays} 天且有效评价 ≥ {minReviews} 条」的聚类门槛（还差 {gap_days} 天 / {gap_reviews} 条），暂不输出评价聚类。',
        sizeWarningToM5: '尺码/版型排雷：买家集中反馈{terms}；终端退疵率 {defect_return_rate}%。',
        planningRedesignNote: '企划改版反馈：款 {product_id} 终端退疵率 {defect_return_rate}%，负向高频词{terms}。',
        weightCalibrationNotes: {
          high_score_low_sale: 'MAP 前期判定 {quadrant}（M={m}），款级累计售罄率 {sell_through_rate}% 低于高分低销线 {low_sale_cutoff}%，建议复核 M 分权重与定价折扣（平均折扣 {avg_discount} 折）。',
          low_score_hit: 'MAP 前期判定 {quadrant}（M={m}），款级累计售罄率 {sell_through_rate}% 达到低分爆卖线 {hit_cutoff}%，建议复核 M 分是否低估。',
        },
      },
    });
    expect(Object.isFrozen(M6_RULES)).toBe(true);
    expect(Object.isFrozen(M6_RULES.clustering)).toBe(true);
    expect(Object.isFrozen(M6_RULES.anomalySellThroughCutoffs)).toBe(true);
    expect(Object.isFrozen(M6_RULES.templates)).toBe(true);
    expect(Object.isFrozen(M6_RULES.templates.weightCalibrationNotes)).toBe(true);
  });

  it.each([
    'M6_INPUT_INVALID',
    'M6_STORE_REQUIRED',
    'M6_REVIEWER_REQUIRED',
    'M6_TERM_NOT_ADOPTABLE',
    'M6_PROPOSAL_EMPTY',
  ] as const)('M6KernelError 保留模块名与错误码 %s', (code: M6KernelErrorCode) => {
    const error = new M6KernelError(code, '合成错误');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('M6KernelError');
    expect(error.code).toBe(code);
    expect(error.message).toBe('合成错误');
  });
});
