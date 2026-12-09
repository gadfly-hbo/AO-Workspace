import type { RuntimeStore } from '../runtime/store.js';
import type { Traceability } from '../traceability.js';
import { AO_RULE_VERSION } from '../version.js';
import { calculateM1PlsScores, fuseM1PlsGenes } from './pls.js';
import type {
  M1Assessment,
  M1AssessmentData,
  M1ConflictOverrideTrace,
  M1GateResult,
} from './types.js';
import type { M1NormalizedInput } from './validation.js';

export function buildM1Assessment(
  input: M1NormalizedInput,
  gate: M1GateResult,
  assessmentId: string,
  assessedAt: string,
): M1Assessment {
  const canCalculate = gate.gate_status === 'full' || gate.gate_status === 'degraded';
  const validPlatforms = gate.available_platforms.filter(
    (platform) => !gate.removed_platforms.includes(platform),
  );
  const pls = canCalculate ? input.pls?.[input.view_mode] : undefined;
  const scoreResult = canCalculate
    ? calculateM1PlsScores(pls?.features, validPlatforms)
    : null;
  const geneResult = canCalculate
    ? fuseM1PlsGenes(
        pls?.genes,
        validPlatforms,
        scoreResult?.scores ?? null,
        input.entity_id,
      )
    : null;
  const conflictOverrideTrace: readonly M1ConflictOverrideTrace[] =
    geneResult?.conflictOverrideTrace ?? Object.freeze([]);
  const warningCodes = [...gate.warning_codes];
  if (scoreResult?.featuresMissing === true) warningCodes.push('PLS_FEATURES_MISSING');
  if (geneResult?.geneMissing === true) warningCodes.push('PLS_GENE_MISSING');
  return Object.freeze({
    assessment_id: assessmentId,
    entity_type: input.entity_type,
    entity_id: input.entity_id,
    view_mode: input.view_mode,
    gate_status: gate.gate_status,
    allow_enter_m3: gate.allow_enter_m3,
    platform_lights: Object.freeze({
      age_light: gate.platform_lights.age_light,
      sex_light: gate.platform_lights.sex_light,
      ios_light: gate.platform_lights.ios_light,
      province_light: gate.platform_lights.province_light,
    }),
    available_platforms: Object.freeze([...gate.available_platforms]),
    removed_platforms: Object.freeze([...gate.removed_platforms]),
    degraded_dimensions: Object.freeze([...gate.degraded_dimensions]),
    warning_codes: Object.freeze(warningCodes),
    cross_platform_scores: scoreResult?.scores ?? null,
    pls_code: geneResult?.code ?? null,
    pls_drawer_genes: geneResult?.drawerGenes ?? null,
    conflict_override_trace: conflictOverrideTrace,
    assessed_at: assessedAt,
    assessed_by: input.assessed_by,
  });
}

export function writeM1Snapshot(
  store: RuntimeStore,
  assessment: M1Assessment,
  traceability: Traceability,
): void {
  const data: M1AssessmentData = Object.freeze({
    ...assessment,
    s_p3: assessment.cross_platform_scores?.s_p3 ?? null,
    s_s1: assessment.cross_platform_scores?.s_s1 ?? null,
    s_fric: assessment.cross_platform_scores?.s_s2_friction ?? null,
    rule_version: AO_RULE_VERSION,
  });
  store.insert(
    'ao_pls_assessment_snapshot',
    { id: assessment.assessment_id, data },
    {
      traceability,
      summary: `M1 安检完成：${assessment.entity_id} 判定为 ${assessment.gate_status}，快照已写入。`,
    },
  );
}
