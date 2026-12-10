import { describe, expect, it } from 'vitest';
import * as core from '../index.js';
import * as m7Entry from './index.js';
import { M7KernelError, M7_RULES } from './index.js';
import type {
  M7AllocationPlan,
  M7AuditInput,
  M7DecisionInput,
  M7ExternalPortraitProvider,
  M7InferenceRequest,
  M7InferenceResponse,
  M7KernelErrorCode,
  M7LedgerData,
  M7PredictDeps,
  M7PredictInput,
  M7PortraitNumericVector,
  M7TransferSuggestion,
} from './index.js';

type Extends<Left, Right> = Left extends Right ? true : false;
type Assert<Value extends true> = Value;

describe('M7 公开导出与适配器类型（AO-M7-01 / AO-CORE-07 / §6.10 / R42）', () => {
  it.each([
    'auditChannelTransferAndEval',
    'computeDeviationMetrics',
    'computePortraitMatchScore',
    'predictChannelAllocation',
    'M7_RULES',
    'M7KernelError',
  ] as const)('主入口与 M7 入口的 %s 引用相等',
    (name) => {
      expect(core[name]).toBe(m7Entry[name]);
    },
  );

  it('适配器 infer 接收固定请求并返回响应 Promise，输入与输出类型可经主入口使用', () => {
    const provider: M7ExternalPortraitProvider = {
      infer(request: M7InferenceRequest): Promise<M7InferenceResponse> {
        return Promise.resolve({
          request_id: request.request_id,
          external_model_version: 'ao-external-portrait-MOCK-v0.1.0',
          generated_at: '2026-12-10T08:00:00.000Z',
          predictions: [],
        });
      },
    };
    const requestType: Assert<Extends<M7InferenceRequest['feature_scope'], 'pre_launch_only'>> = true;
    const inputType: Assert<Extends<M7PredictInput['products'], readonly unknown[]>> = true;
    const depsType: Assert<Extends<M7PredictDeps['externalModel'], M7ExternalPortraitProvider>> = true;
    const planType: Assert<Extends<M7AllocationPlan['feature_scope'], 'pre_launch_only'>> = true;
    const ledgerType: Assert<Extends<M7LedgerData['path_type'], 'A_pre_launch' | 'B_post_launch'>> = true;
    expect(requestType).toBe(true);
    expect(inputType).toBe(true);
    expect(depsType).toBe(true);
    expect(planType).toBe(true);
    expect(ledgerType).toBe(true);
    expect(provider.infer).toBeTypeOf('function');
  });

  it('主入口不导出夹具、Mock Provider、合成模型版本或 M7 内部辅助函数', () => {
    expect(Object.keys(core).filter((key) => /fixture|golden|mock|synthetic/i.test(key))).toEqual([]);
    expect('createMockPortraitProvider' in core).toBe(false);
    expect('M7_MOCK_MODEL_VERSION' in core).toBe(false);
    expect('validateM7Input' in core).toBe(false);
    expect('validateM7InferenceResponse' in core).toBe(false);
    expect('validateM7AuditInput' in core).toBe(false);
    expect('findPredictionHistory' in core).toBe(false);
    expect('buildTransferSuggestions' in core).toBe(false);
    expect('roundToScale' in core).toBe(false);
    expect('roundToScale' in m7Entry).toBe(false);
  });

  it('路径 B 的三种动作共用一个按 action 区分的入参联合，调拨建议恒为 pending', () => {
    const auditAction: Assert<Extends<M7AuditInput['action'], 'audit' | 'export_deviation' | 'adopt' | 'reject'>> = true;
    const decisionAction: Assert<Extends<M7DecisionInput['action'], 'adopt' | 'reject'>> = true;
    const pending: Assert<Extends<M7TransferSuggestion['decision_status'], 'pending'>> = true;
    expect(auditAction).toBe(true);
    expect(decisionAction).toBe(true);
    expect(pending).toBe(true);
  });
});

describe('M7 冻结规则与模块错误（AO-M7-03 / AO-M7-06 / AO-M7-09 / AO-M7-10 / AO-M7-13 / AO-CORE-07）', () => {
  it('M7_RULES 固定特征范围、七维顺序、等权、分档与超时且逐层冻结', () => {
    expect(M7_RULES).toEqual({
      featureScope: 'pre_launch_only',
      portraitDimensions: [
        'age_le30',
        'age_31_40',
        'age_ge41',
        'female_ratio',
        's_p3_score',
        's_s1_score',
        's_fric_score',
      ],
      portraitWeights: {
        age_le30: 1,
        age_31_40: 1,
        age_ge41: 1,
        female_ratio: 1,
        s_p3_score: 1,
        s_s1_score: 1,
        s_fric_score: 1,
      },
      priorityCutoffs: { s: 70, a: 45 },
      allocationScale: 10000,
      externalModelTimeoutMs: 10000,
      audit: { minBuyerUv: 2000 },
      transfer: { sourceScoreBelow: 45, targetScoreAtLeast: 70, minMatchDelta: 20, stockRatio: 0.5 },
      deviation: { topK: 3, roundScale: 10000 },
      comparisonTolerance: 1e-9,
      messages: {
        uvGate: '商品累计去重购买人数 UV={current_uv}，未达 {required_uv} 刚性门槛，样本不足，暂不评估货渠匹配与跨店调拨。',
      },
    });
    expect(Object.isFrozen(M7_RULES)).toBe(true);
    for (const nested of [
      M7_RULES.portraitDimensions,
      M7_RULES.portraitWeights,
      M7_RULES.priorityCutoffs,
      M7_RULES.audit,
      M7_RULES.transfer,
      M7_RULES.deviation,
      M7_RULES.messages,
    ]) {
      expect(Object.isFrozen(nested)).toBe(true);
    }
  });

  it.each([
    'M7_INPUT_INVALID',
    'M7_STORE_REQUIRED',
    'M7_EXTERNAL_MODEL_REQUIRED',
    'M7_EXTERNAL_MODEL_UNAVAILABLE',
    'M7_EXTERNAL_RESPONSE_INVALID',
    'M7_PRODUCT_NOT_PRE_LAUNCH',
    'M7_PRODUCT_PRE_LAUNCH',
    'M7_LEDGER_NOT_FOUND',
    'M7_LEDGER_PRODUCT_MISMATCH',
    'M7_LEDGER_PATH_MISMATCH',
    'M7_LEDGER_ALREADY_DECIDED',
    'M7_DECIDER_REQUIRED',
    'M7_PREDICTION_HISTORY_MISSING',
  ] as const)('M7KernelError 保留模块名与错误码 %s', (code: M7KernelErrorCode) => {
    const error = new M7KernelError(code, '合成错误');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('M7KernelError');
    expect(error.code).toBe(code);
    expect(error.message).toBe('合成错误');
  });

  it('M7KernelError 只在需要时携带原始 cause', () => {
    const cause = new Error('合成网络失败');
    const error = new M7KernelError('M7_EXTERNAL_MODEL_UNAVAILABLE', '调用失败', { cause });
    expect(error.cause).toBe(cause);
    expect(new M7KernelError('M7_INPUT_INVALID', '输入错误').cause).toBeUndefined();
  });

  it('画像数值向量类型固定七维', () => {
    const vector: M7PortraitNumericVector = {
      age_le30: 0.3,
      age_31_40: 0.4,
      age_ge41: 0.3,
      female_ratio: 0.7,
      s_p3_score: 60,
      s_s1_score: 50,
      s_fric_score: 40,
    };
    expect(Object.keys(vector)).toHaveLength(7);
  });
});
