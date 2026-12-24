import { RecallKernelError } from './errors.js';
import type { SyntheticRecallBinding } from './types.js';

const HEX64 = /^[0-9a-f]{64}$/;
const KNOWN_ACTIONS = new Set([
  'read', 'anomaly_list', 'batch_preview', 'batch_issue', 'batch_export',
  'decision_approve', 'decision_reject', 'review_run', 'review_get', 'review_delivery_pack',
]);

export interface SyntheticBindingCheck {
  readonly snapshotId?: string;
  readonly now?: Date;
  readonly requiredActions?: readonly string[];
}

export function isRecall002Binding(
  binding: unknown,
  check: SyntheticBindingCheck = {},
): binding is SyntheticRecallBinding {
  if (!binding || typeof binding !== 'object') return false;
  const b = binding as Record<string, unknown>;
  const anchors = b['dka_anchors'];
  const actions = b['allowed_actions'];
  const expires = typeof b['expires_at'] === 'string' ? Date.parse(b['expires_at']) : NaN;
  const nowMs = (check.now ?? new Date()).getTime();
  if (b['synthetic_only'] !== true ||
      typeof b['synthetic_run_id'] !== 'string' || b['synthetic_run_id'].trim() === '' ||
      b['snapshot_id'] !== 'SNAP-202611-002' ||
      (check.snapshotId !== undefined && check.snapshotId !== 'SNAP-202611-002') ||
      b['snapshot_contract_version'] !== '1.2.2' ||
      b['consumption_contract_version'] !== '1.3.1' ||
      b['processing_version'] !== 'member-monthly-snapshot-v2' ||
      b['doa_base_version'] !== '0.2.0-draft' ||
      b['doa_monthly_version'] !== '0.3.0-draft' ||
      b['revocation_state'] !== 'active' ||
      !Number.isFinite(expires) || expires <= nowMs) return false;
  for (const key of ['fixture_manifest_sha256', 'snapshot_contract_sha256', 'consumption_contract_sha256',
    'doa_extension_sha256', 'build_digest', 'exclusion_policy_sha256', 'decisions_digest']) {
    if (typeof b[key] !== 'string' || !HEX64.test(b[key] as string)) return false;
  }
  if (typeof b['dka_tag'] !== 'string' || b['dka_tag'].trim() === '' ||
      typeof b['dka_commit'] !== 'string' || b['dka_commit'].trim() === '') return false;
  if (!Array.isArray(anchors) || anchors.length < 4 || anchors.some((a) => {
    if (!a || typeof a !== 'object') return true;
    const x = a as Record<string, unknown>;
    return typeof x['entry_id'] !== 'string' || typeof x['version'] !== 'string' ||
      typeof x['role'] !== 'string' || typeof x['sha256'] !== 'string' || !HEX64.test(x['sha256']);
  })) return false;
  if (!Array.isArray(actions) || actions.length === 0 ||
      actions.some((a) => typeof a !== 'string' || !KNOWN_ACTIONS.has(a))) return false;
  if (check.requiredActions && !check.requiredActions.every((a) => (actions as string[]).includes(a))) return false;
  return true;
}

export function assertRecall002Binding(
  binding: unknown,
  check: SyntheticBindingCheck = {},
): SyntheticRecallBinding {
  if (!isRecall002Binding(binding, check)) {
    throw new RecallKernelError('APPROVAL_FINGERPRINT_MISMATCH', '002 批次缺少完整有效的受控合成身份绑定');
  }
  return binding;
}
