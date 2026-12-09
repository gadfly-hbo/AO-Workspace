import {
  checkE0Fabrication,
  M2KernelError,
} from '../m2/index.js';
import type {
  M2ApprovalData,
  M2DraftPayload,
  M2FabricationCheck,
} from '../m2/index.js';
import type { RuntimeStore } from '../runtime/store.js';
import { M5KernelError } from './errors.js';

const APPROVAL_TABLE = 'ao_e0_ai_draft_approval' as const;

export type M5Evidence =
  | {
      readonly track: 'E0';
      readonly approvalId: string;
      readonly draft: M2DraftPayload;
      readonly fabricationCheck: M2FabricationCheck;
    }
  | {
      readonly track: 'E1';
      readonly e1PositiveTerms: readonly string[];
    };

function compareCodePoints(left: string, right: string): number {
  const leftPoints = [...left];
  const rightPoints = [...right];
  const length = Math.min(leftPoints.length, rightPoints.length);
  for (let index = 0; index < length; index += 1) {
    const leftPoint = leftPoints[index]!.codePointAt(0)!;
    const rightPoint = rightPoints[index]!.codePointAt(0)!;
    if (leftPoint !== rightPoint) return leftPoint - rightPoint;
  }
  return leftPoints.length - rightPoints.length;
}

export function selectE0Approval(
  store: RuntimeStore,
  productId: string,
  skcId: string | null,
): M2ApprovalData | null {
  const records = store.list<M2ApprovalData>(APPROVAL_TABLE, (record) => {
    const data = record.data;
    if (data.product_id !== productId || data.approval_status !== 'approved') return false;
    return skcId === null
      ? data.skc_id === null
      : data.skc_id === skcId || data.skc_id === null;
  });
  const sorted = [...records].sort((left, right) => {
    const leftReviewedAt = left.data.reviewed_at ?? '';
    const rightReviewedAt = right.data.reviewed_at ?? '';
    if (leftReviewedAt !== rightReviewedAt) {
      return compareCodePoints(rightReviewedAt, leftReviewedAt);
    }
    return compareCodePoints(left.data.approval_id, right.data.approval_id);
  });
  return sorted[0]?.data ?? null;
}

interface EffectiveDraft {
  readonly draft: M2DraftPayload;
  readonly fabricationCheck: M2FabricationCheck;
}

function tryDraft(value: unknown): EffectiveDraft | null {
  try {
    const fabricationCheck = checkE0Fabrication(value);
    return { draft: value as M2DraftPayload, fabricationCheck };
  } catch (error) {
    if (error instanceof M2KernelError && error.code === 'E0_PAYLOAD_INVALID') return null;
    throw error;
  }
}

export function resolveEffectiveE0Draft(approval: M2ApprovalData): EffectiveDraft {
  const edited = tryDraft(approval.edited_payload_json);
  if (edited !== null) return edited;
  const aiDraft = tryDraft(approval.ai_draft_payload);
  if (aiDraft !== null) return aiDraft;
  throw new M5KernelError(
    'WO_EVIDENCE_UNAVAILABLE',
    `审批 ${approval.approval_id} 的人工修订稿与 AI 草案均不是合法三段式草案`,
  );
}

export function requireE1PositiveTerms(terms: readonly string[] | null): readonly string[] {
  if (terms === null || terms.length === 0 || terms.some((term) => term.trim() === '')) {
    throw new M5KernelError(
      'WO_E1_TERMS_REQUIRED',
      'E1 轨必须提供非空 e1_positive_terms，且每项都是非空白真实好评词',
    );
  }
  return Object.freeze([...terms]);
}

const GENERATED_CHECKLIST_FIELD = /^live_demo_checklist\[(\d+)\]$/;

/** 签发前送检载荷的明细按送检位置改写字段名；生效 E0 草案的明细保留 M2 的字段名。 */
export function labelGeneratedFabricationViolations(
  check: M2FabricationCheck,
): M2FabricationCheck {
  return Object.freeze({
    passed: check.passed,
    violations: Object.freeze(
      check.violations.map((violation) => {
        const checklist = GENERATED_CHECKLIST_FIELD.exec(violation.field);
        const field =
          violation.field === 'physical_inference'
            ? 'B'
            : checklist === null
              ? violation.field
              : Number(checklist[1]) === 0
                ? 'P'
                : `e1_positive_terms[${Number(checklist[1]) - 1}]`;
        return Object.freeze({ field, code: violation.code, evidence: violation.evidence });
      }),
    ),
  });
}

export function assertM5Fabrication(checks: readonly M2FabricationCheck[]): void {
  const violations = checks.flatMap((check) => check.violations);
  if (violations.length === 0) return;
  const details = violations
    .map((violation) => `${violation.field} / ${violation.code} / ${violation.evidence}`)
    .join('；');
  throw new M5KernelError('WO_FABRICATION_BLOCKED', `签发前防编造校验未通过：${details}`);
}
