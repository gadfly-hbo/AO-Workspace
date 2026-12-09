export { M2KernelError } from './errors.js';
export type { M2KernelErrorCode } from './errors.js';
export { M2_RULES } from './rules.js';
export { validateProductFabeCard } from './product-card.js';
export { checkE0Fabrication } from './fabrication.js';
export { draftAndApproveE0, getE0Approval } from './e0-approval.js';
export type {
  M2ApprovalAction,
  M2ApprovalData,
  M2ApprovalResult,
  M2ApprovalStatus,
  M2ApproveInput,
  M2BadgeStage,
  M2CostMultiplierSource,
  M2Deps,
  M2DraftPayload,
  M2EvidenceTrack,
  M2FabricationCheck,
  M2FabricationRuleCode,
  M2FabricationViolation,
  M2Input,
  M2LastAction,
  M2LifecycleStage,
  M2OpsSnapshot,
  M2ProductCard,
  M2ProductCardValidation,
  M2ProductCardViolation,
  M2ProductCardViolationCode,
  M2RejectInput,
  M2ReviewStats,
  M2SaveDraftInput,
} from './types.js';
