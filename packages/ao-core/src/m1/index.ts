import { randomUUID } from 'node:crypto';
import { failureEnvelope, successEnvelope } from '../envelope.js';
import type { AoEnvelope } from '../envelope.js';
import { createFailClosedError } from '../fail-closed.js';
import { createTraceability } from '../traceability.js';
import { M1KernelError } from './errors.js';
import { evaluateM1Gate } from './gate.js';
import { M1_RULES } from './rules.js';
import { buildM1Assessment, writeM1Snapshot } from './snapshot.js';
import type { M1Assessment, M1Deps, M1Input } from './types.js';
import { validateM1Deps, validateM1Input } from './validation.js';

export { M1KernelError };
export type { M1KernelErrorCode } from './errors.js';
export { M1_RULES };
export type {
  M1Assessment,
  M1AssessmentData,
  M1ConflictOverrideTrace,
  M1CrossPlatformScores,
  M1DegradedDimension,
  M1Deps,
  M1Dimension,
  M1Drawer,
  M1EntityType,
  M1GateResult,
  M1GateStatus,
  M1Input,
  M1JdP3Features,
  M1JdS1Features,
  M1JdS2Features,
  M1Light,
  M1Platform,
  M1PlatformLights,
  M1PlsDrawerGene,
  M1PlsDrawerGenes,
  M1PlsFeaturePack,
  M1PlsGene,
  M1PlsGeneCategory,
  M1PlsPack,
  M1Portrait,
  M1PortraitsByPlatform,
  M1TmallP3Features,
  M1TmallS1Features,
  M1DouyinP3Features,
  M1ViewMode,
  M1WarningCode,
} from './types.js';

export function checkAudienceAndPls(input: M1Input, deps: M1Deps): AoEnvelope<M1Assessment> {
  const normalized = validateM1Input(input);
  validateM1Deps(deps, normalized.persist_snapshot);

  let traceability;
  try {
    const options = deps.now === undefined ? {} : { now: deps.now };
    traceability = createTraceability(deps.traceability, options);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new M1KernelError('M1_INPUT_INVALID', `deps.traceability 不合法：${reason}`);
  }

  const assessmentId = deps.nextAssessmentId?.() ?? `ASSESS-${randomUUID()}`;
  if (typeof assessmentId !== 'string' || assessmentId.trim() === '') {
    throw new M1KernelError(
      'M1_INPUT_INVALID',
      'deps.nextAssessmentId 必须返回非空白字符串',
    );
  }
  const gate = evaluateM1Gate(normalized.portraits_by_platform);
  const assessment = buildM1Assessment(
    normalized,
    gate,
    assessmentId,
    traceability.executed_at,
  );

  if (normalized.persist_snapshot) {
    writeM1Snapshot(deps.store!, assessment, traceability);
  }
  if (gate.gate_status === 'proxy') {
    return failureEnvelope(
      createFailClosedError(
        'PROXY_SCORE_DISABLED',
        '仅剩 1 个有效平台，已禁用跨平台融合总分；请补齐其他平台画像后再进行安检。',
      ),
      traceability,
      assessment,
    );
  }
  if (gate.gate_status === 'unsupported') {
    const redDimensions = M1_RULES.dimensions.filter((dimension) => {
      const key = `${dimension}_light` as keyof M1Assessment['platform_lights'];
      return assessment.platform_lights[key] === 'red';
    });
    const conflict = redDimensions.length === 0 ? '无可用画像' : redDimensions.join('、');
    return failureEnvelope(
      createFailClosedError(
        'UNSUPPORTED_ENTITY',
        `三平台画像不可用或冲突（红灯维度：${conflict}），已阻断进入 M3；建议先做数据源治理或改选其他过检实体。`,
      ),
      traceability,
      assessment,
    );
  }
  return successEnvelope(assessment, traceability);
}
