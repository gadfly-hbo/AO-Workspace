import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AO_RULE_VERSION,
  M7KernelError,
  RUNTIME_DB_PATH_ENV,
  RuntimeStoreError,
  predictChannelAllocation,
} from '@ao/core';
import type {
  M7AuditDeps,
  M7CandidateEntity,
  M7ExternalPortraitProvider,
  M7InferenceRequest,
  M7PredictDeps,
  M7PredictInput,
  RuntimeStore,
  TraceabilityInput,
} from '@ao/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildRuntimeTraceability,
  createFailClosedExternalModel,
  createRuntimeIdGenerators,
  openSharedRuntimeStore,
  resolveExternalPortraitProvider,
} from './deps.js';

const NOW = '2026-12-07T08:00:00.000Z';
const fixedNow = (): Date => new Date(NOW);

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-runtime-b1-deps-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function openStore(): RuntimeStore {
  return openSharedRuntimeStore(
    { [RUNTIME_DB_PATH_ENV]: join(root, 'runtime', 'runtime.db') },
    { extraRepoRoots: [], now: fixedNow },
  );
}

const CANDIDATE: M7CandidateEntity = {
  entity_id: 'SHOP-SYN-KM-01',
  portrait_vector: {
    age_le30: 0.3,
    age_31_40: 0.44,
    age_ge41: 0.26,
    female_ratio: 0.74,
    s_p3_score: 68,
    s_s1_score: 61,
    s_fric_score: 52,
  },
};

const PREDICT_INPUT: M7PredictInput = {
  products: [
    {
      product_id: 'PROD-SYN-26Q4-301',
      lifecycle_stage: 'pre_launch',
      tag_price: 999,
      product_season: '26Q4',
      objective_attrs: { fabric: '合成·轻薄防风尼龙' },
    },
  ],
  candidate_entities: [CANDIDATE],
};

function predictDeps(
  store: RuntimeStore,
  provider: M7ExternalPortraitProvider,
): M7PredictDeps {
  return {
    traceability: buildRuntimeTraceability({
      external_model_version: 'ao-external-portrait-SYN-v0.1.0',
    }),
    externalModel: provider,
    store,
    now: fixedNow,
    nextRequestId: () => 'REQ-SYN-TEST-0001',
    nextLedgerId: () => 'LEDGER-SYN-TEST-0001',
  };
}

function errorOf(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('期望抛出错误');
}

describe('buildRuntimeTraceability：5 项强制溯源键（spec §6.3）', () => {
  it('默认给出合成契约 1.0.1 / 合成快照 / DOA 1.0.0 / AO 规则版本 / N/A 外部模型', () => {
    const traceability = buildRuntimeTraceability();
    expect(traceability).toStrictEqual({
      dda_contract_version: '1.0.1',
      dda_snapshot_id: 'SNAP-SYN-20261207-01',
      doa_contract_version: '1.0.0',
      ao_rule_version: AO_RULE_VERSION,
      external_model_version: 'N/A',
    });
    expect(Object.isFrozen(traceability)).toBe(true);
  });

  it('可注入覆盖值（如外部模型版本），其余键保持默认', () => {
    const traceability = buildRuntimeTraceability({
      external_model_version: 'ao-external-portrait-SYN-v0.1.0',
      dda_snapshot_id: 'SNAP-SYN-TEST-9999',
    });
    expect(traceability.external_model_version).toBe('ao-external-portrait-SYN-v0.1.0');
    expect(traceability.dda_snapshot_id).toBe('SNAP-SYN-TEST-9999');
    expect(traceability.dda_contract_version).toBe('1.0.1');
    expect(traceability.doa_contract_version).toBe('1.0.0');
    expect(traceability.ao_rule_version).toBe(AO_RULE_VERSION);
  });

  it('返回对象可直接作为内核 deps.traceability（createTraceability 消费）', () => {
    const input: TraceabilityInput = buildRuntimeTraceability();
    expect(Object.keys(input)).toEqual([
      'dda_contract_version',
      'dda_snapshot_id',
      'doa_contract_version',
      'ao_rule_version',
      'external_model_version',
    ]);
  });
});

describe('openSharedRuntimeStore：AO_RUNTIME_DB_PATH 单一共享库（spec §8）', () => {
  it('注入临时 AO_RUNTIME_DB_PATH 时打开成功，dbPath 反映注入路径', () => {
    const dbPath = join(root, 'runtime', 'runtime.db');
    const store = openSharedRuntimeStore(
      { [RUNTIME_DB_PATH_ENV]: dbPath },
      { extraRepoRoots: [], now: fixedNow },
    );
    try {
      expect(store.dbPath).toBe(dbPath);
      expect(store.list('ao_pls_assessment_snapshot')).toEqual([]);
    } finally {
      store.close();
    }
  });

  it('未设置 AO_RUNTIME_DB_PATH 时透传 ao-core 的 Fail-Closed，绝不使用默认路径', () => {
    const error = errorOf(() => openSharedRuntimeStore({}, { extraRepoRoots: [] }));
    expect(error).toBeInstanceOf(RuntimeStoreError);
    expect((error as RuntimeStoreError).code).toBe('AO_RUNTIME_DB_PATH_MISSING');
    expect((error as Error).message).toContain(RUNTIME_DB_PATH_ENV);
  });

  it('空白 AO_RUNTIME_DB_PATH 同样 Fail-Closed（AO_RUNTIME_DB_PATH_BLANK）', () => {
    const error = errorOf(() =>
      openSharedRuntimeStore({ [RUNTIME_DB_PATH_ENV]: '   ' }, { extraRepoRoots: [] }),
    );
    expect((error as RuntimeStoreError).code).toBe('AO_RUNTIME_DB_PATH_BLANK');
  });

  it('仓库工作树内的路径被拒绝（AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY）', () => {
    const error = errorOf(() =>
      openSharedRuntimeStore(
        { [RUNTIME_DB_PATH_ENV]: join(process.cwd(), 'runtime-should-not-exist.db') },
        { extraRepoRoots: [] },
      ),
    );
    expect((error as RuntimeStoreError).code).toBe('AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY');
  });
});

describe('createFailClosedExternalModel：M7 路径 A 拒出假预测（D3 / NG-4）', () => {
  it('被调用即令 predictChannelAllocation 抛 M7_EXTERNAL_MODEL_UNAVAILABLE，零落盘、零假值', async () => {
    const store = openStore();
    try {
      let rejection: unknown;
      try {
        await predictChannelAllocation(PREDICT_INPUT, predictDeps(store, createFailClosedExternalModel()));
      } catch (error) {
        rejection = error;
      }
      expect(rejection).toBeInstanceOf(M7KernelError);
      expect((rejection as M7KernelError).code).toBe('M7_EXTERNAL_MODEL_UNAVAILABLE');
      // 绝不产出假预测画像：没有任何台账写入。
      expect(store.list('ao_transfer_allocation_ledger')).toEqual([]);
    } finally {
      store.close();
    }
  });

  it('resolveExternalPortraitProvider：未注入时回落到 Fail-Closed 桩，注入时原样采用脚本化适配器', async () => {
    const failClosed = resolveExternalPortraitProvider();
    await expect(failClosed.infer({} as M7InferenceRequest)).rejects.toThrow(/外部新品预测模型未接入/);

    const scripted: M7ExternalPortraitProvider = {
      infer: () =>
        Promise.resolve({
          request_id: 'REQ-SYN-TEST-0001',
          external_model_version: 'ao-external-portrait-SYN-v0.1.0',
          generated_at: NOW,
          predictions: [],
        }),
    };
    expect(resolveExternalPortraitProvider(scripted)).toBe(scripted);
  });

  it('Fail-Closed 桩是冻结对象，且 infer 不解析任何入参（不会偷偷产出画像）', () => {
    const model = createFailClosedExternalModel();
    expect(Object.isFrozen(model)).toBe(true);
    expect(Object.keys(model)).toEqual(['infer']);
  });
});

describe('createRuntimeIdGenerators：确定性可注入标识（spec §6.3）', () => {
  it('默认生成器按稳定前缀与 4 位序号递增，九个标识各自独立计数', () => {
    const generators = createRuntimeIdGenerators();
    expect(generators.nextApprovalId()).toBe('APPR-SYN-0001');
    expect(generators.nextApprovalId()).toBe('APPR-SYN-0002');
    expect(generators.nextPlanId()).toBe('PLAN-SYN-0001');
    expect(generators.nextEvolutionId()).toBe('EVOL-SYN-0001');
    expect(generators.nextProposalBatchId()).toBe('GOV-E1-SYN-0001');
    expect(generators.nextRequestId()).toBe('REQ-SYN-0001');
    expect(generators.nextLedgerId()).toBe('LEDGER-SYN-0001');
    expect(generators.nextReportId()).toBe('RPT-SYN-0001');
    expect(generators.nextAssessmentId()).toBe('ASSESS-SYN-0001');
    expect(generators.nextOverrideId()).toBe('OVR-SYN-0001');
    expect(Object.isFrozen(generators)).toBe(true);
  });

  it('可注入固定序列覆盖任一生成器，未覆盖的保持计数实现', () => {
    const fixed = ['LEDGER-SYN-2612-0001', 'LEDGER-SYN-2612-0002'];
    let index = 0;
    const generators = createRuntimeIdGenerators({
      nextLedgerId: () => fixed[index++] ?? 'LEDGER-SYN-2612-9999',
    });
    expect(generators.nextLedgerId()).toBe('LEDGER-SYN-2612-0001');
    expect(generators.nextLedgerId()).toBe('LEDGER-SYN-2612-0002');
    expect(generators.nextApprovalId()).toBe('APPR-SYN-0001');
  });

  it('两个实例的计数互不影响（无模块级共享状态）', () => {
    const first = createRuntimeIdGenerators();
    const second = createRuntimeIdGenerators();
    expect(first.nextApprovalId()).toBe('APPR-SYN-0001');
    expect(first.nextApprovalId()).toBe('APPR-SYN-0002');
    expect(second.nextApprovalId()).toBe('APPR-SYN-0001');
  });
});

describe('M7 审计 deps 形状（供 B2 组装）', () => {
  it('RuntimeIdGenerators 的 ledger / report 生成器可直接用于 M7AuditDeps', () => {
    const generators = createRuntimeIdGenerators();
    const deps: Required<Pick<M7AuditDeps, 'nextLedgerId' | 'nextReportId'>> = {
      nextLedgerId: generators.nextLedgerId,
      nextReportId: generators.nextReportId,
    };
    expect(deps.nextLedgerId()).toBe('LEDGER-SYN-0001');
    expect(deps.nextReportId()).toBe('RPT-SYN-0001');
  });
});