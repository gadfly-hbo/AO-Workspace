#!/usr/bin/env node
/**
 * DAPM 签发 C02 专用短期资格后的受控首次初始化 CLI。
 * 仅初始化本地隔离撤回账本（c02-revocation-state.json），不读真实包、不开库、不启动预览。
 */
import {
  C02_STATE_ROOT_DEFAULT,
  C02_TRUST_ROOT_DEFAULT,
  PINNED_C02_TRUSTED_ISSUERS,
  initializeC02RevocationState,
} from '@ao/core';

const result = initializeC02RevocationState({
  trustRootDir: C02_TRUST_ROOT_DEFAULT,
  stateRootDir: C02_STATE_ROOT_DEFAULT,
  pinnedIssuers: PINNED_C02_TRUSTED_ISSUERS,
});
console.log(JSON.stringify({
  ok: true,
  mode: 'c02_init_revocation_state',
  grant_id: result.grant_id,
  run_id: result.run_id,
  qualification_sha256: result.qualification_sha256,
  revocation_seq: result.revocation_seq,
}));
