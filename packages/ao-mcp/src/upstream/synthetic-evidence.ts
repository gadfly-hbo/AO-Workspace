/**
 * 002 受控合成画像来源证据校验：把注入的 SyntheticRecallBinding 与实际合成夹具、
 * DDA/DOA/DKA 静态原件和冻结构建逐项对齐，避免仅靠两个注入对象彼此相等。
 * 仅用于测试专用 synthetic_test_only 画像；不读取真实数据目录或正式服务。
 */
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isRecall002Binding } from '@ao/core';
import { loadDkaRecallRules } from './dka-recall-loader.js';
import { MONTHLY_PACKAGE } from './recall-monthly.js';
import type { MonthlyProfile } from './recall-monthly.js';

const DDA_CONTRACT_PATH_ENV = 'DDA_CONTRACT_PATH';
const DKA_ROOT_ENV = 'DKA_ROOT';
const DOA_ROOT_ENV = 'DOA_ROOT';
const SNAPSHOTS_DIR_ENV = 'AO_RECALL_SNAPSHOTS_DIR';

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function sha256File(path: string): string {
  return sha256(readFileSync(path));
}

function safeRelative(rel: unknown): string | null {
  if (typeof rel !== 'string' || rel.trim() === '' || isAbsolute(rel)) return null;
  if (rel.split(/[\\/]/).includes('..')) return null;
  return rel;
}

function readInside(root: string, rel: unknown): Buffer {
  const safe = safeRelative(rel);
  if (safe === null) throw new Error('invalid relative source path');
  const full = resolve(root, safe);
  const rootWithSep = root.endsWith('/') ? root : `${root}/`;
  if (full !== root && !full.startsWith(rootWithSep)) throw new Error('source path escaped root');
  return readFileSync(full);
}

function anchorKey(a: { entry_id: string; version: string; role: string; sha256: string }): string {
  return `${a.entry_id}|${a.version}|${a.role}|${a.sha256}`;
}

export function computeSyntheticBuildDigest(): string | null {
  try {
    const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    const pkg = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8')) as unknown;
    const distIndex = sha256File(join(packageRoot, 'dist/index.js'));
    return sha256(Buffer.from(JSON.stringify({ pkg, distIndex }), 'utf8'));
  } catch {
    return null;
  }
}

export function hasSyntheticSourceFiles(env: Readonly<Record<string, string | undefined>>): boolean {
  const snapsRaw = env[SNAPSHOTS_DIR_ENV]?.trim();
  const ddaRaw = env[DDA_CONTRACT_PATH_ENV]?.trim();
  const doaRaw = env[DOA_ROOT_ENV]?.trim();
  const dkaRaw = env[DKA_ROOT_ENV]?.trim();
  if (!snapsRaw || !ddaRaw || !doaRaw || !dkaRaw ||
      ![snapsRaw, ddaRaw, doaRaw, dkaRaw].every((p) => isAbsolute(p))) return false;
  const dkaFiles = [
    '10-领域知识产线/12-通用领域包/12-01-04 老会员来源全周期分段口径.md',
    '10-领域知识产线/12-通用领域包/12-01-05 沉睡存量池与高频治理规则.md',
    '10-领域知识产线/12-通用领域包/12-01-06 召回效果评估口径.md',
    '10-领域知识产线/14-诊断探针与验收用例/14-03 老客复购召回验收用例库.md',
  ];
  const required = [
    resolve(snapsRaw, MONTHLY_PACKAGE, 'manifest.json'),
    ddaRaw,
    join(doaRaw, 'contracts/domain-ontology-contract-v1.json'),
    join(doaRaw, 'contracts/recall-monthly-v1.json'),
    join(doaRaw, 'contracts/recall-monthly-locks.json'),
    join(doaRaw, 'ontology/validation/recall-monthly-shapes.json'),
    ...dkaFiles.map((rel) => join(dkaRaw, rel)),
  ];
  try {
    return required.every((p) => {
      return statSync(p).isFile();
    });
  } catch {
    return false;
  }
}

export interface SyntheticEvidenceOptions {
  readonly now?: Date;
  readonly snapshotManifestSha256?: string;
}

/**
 * 核对 synthetic_test_only 画像的完整真实来源证据；任何字段缺失、篡改或与原件不符返回 false。
 */
export function isSyntheticProfileEvidenceValid(
  profile: MonthlyProfile,
  env: Readonly<Record<string, string | undefined>>,
  options: SyntheticEvidenceOptions = {},
): boolean {
  try {
    const r = profile.receipt;
    const b = profile.syntheticTest;
    const now = options.now ?? new Date();
    if (r.candidate_use !== 'synthetic_test_only' || b === undefined) return false;
    if (r.daily_use !== false || r.business_writes !== false || r.activated !== false || r.real_data_access !== false) return false;
    if (!isRecall002Binding(b, { snapshotId: MONTHLY_PACKAGE, now })) return false;

    const snapsRaw = env[SNAPSHOTS_DIR_ENV]?.trim();
    const ddaRaw = env[DDA_CONTRACT_PATH_ENV]?.trim();
    const doaRaw = env[DOA_ROOT_ENV]?.trim();
    const dkaRaw = env[DKA_ROOT_ENV]?.trim();
    if (!snapsRaw || !ddaRaw || !doaRaw || !dkaRaw ||
        ![snapsRaw, ddaRaw, doaRaw, dkaRaw].every((p) => isAbsolute(p))) return false;
    const doaRoot = resolve(doaRaw);
    const dkaRoot = resolve(dkaRaw);

    // 1) 实际合成 fixture manifest 与绑定/回执/快照字段一致
    const manifestBytes = readFileSync(resolve(snapsRaw, MONTHLY_PACKAGE, 'manifest.json'));
    const manifestSha = sha256(manifestBytes);
    if (options.snapshotManifestSha256 !== undefined && manifestSha !== options.snapshotManifestSha256) return false;
    if (b.fixture_manifest_sha256 !== manifestSha ||
        r.manifest_sha256 !== manifestSha ||
        profile.snapshot.manifest_sha256 !== manifestSha) return false;
    const manifest = JSON.parse(manifestBytes.toString('utf8')) as Record<string, unknown>;
    if (manifest['snapshot_id'] !== MONTHLY_PACKAGE || manifest['synthetic'] !== true ||
        manifest['contract_version'] !== b.snapshot_contract_version ||
        manifest['processing_version'] !== b.processing_version ||
        manifest['coverage_min_month'] !== profile.snapshot.coverage_min_month ||
        manifest['coverage_max_month'] !== profile.snapshot.coverage_max_month) return false;

    // 2) 回执固定字段与绑定一致
    if (r.snapshot_contract_version !== b.snapshot_contract_version ||
        r.snapshot_contract_sha256 !== b.snapshot_contract_sha256 ||
        r.processing_version !== b.processing_version ||
        r.package_id !== MONTHLY_PACKAGE ||
        r.dda_contract_version !== b.consumption_contract_version ||
        r.schema_migration !== '011' ||
        r.contract_sha256 !== b.consumption_contract_sha256 ||
        r.doa_contract_version !== b.doa_monthly_version ||
        r.base_contract_version !== b.doa_base_version ||
        r.extension_sha256 !== b.doa_extension_sha256 ||
        r.dka_tag !== b.dka_tag || r.dka_commit !== b.dka_commit ||
        profile.snapshot.snapshot_id !== MONTHLY_PACKAGE ||
        profile.snapshot.contract_version !== b.snapshot_contract_version ||
        profile.snapshot.processing_version !== b.processing_version) return false;

    // 3) DDA 消费契约原字节
    const ddaBytes = readFileSync(ddaRaw);
    const ddaSha = sha256(ddaBytes);
    if (ddaSha !== b.consumption_contract_sha256) return false;
    const dda = JSON.parse(ddaBytes.toString('utf8')) as Record<string, unknown>;
    if (dda['contract_id'] !== 'domain-data-contract' ||
        dda['version'] !== b.consumption_contract_version ||
        dda['schema_migration'] !== '011') return false;

    // 4) DOA 基础/月度扩展、shape 与锁文件原字节
    const baseBytes = readFileSync(join(doaRoot, 'contracts/domain-ontology-contract-v1.json'));
    const base = JSON.parse(baseBytes.toString('utf8')) as Record<string, unknown>;
    if (base['contract_id'] !== 'domain-ontology-contract' ||
        base['version'] !== b.doa_base_version) return false;

    const extBytes = readFileSync(join(doaRoot, 'contracts/recall-monthly-v1.json'));
    const extSha = sha256(extBytes);
    if (extSha !== b.doa_extension_sha256 || r.extension_sha256 !== extSha) return false;
    const ext = JSON.parse(extBytes.toString('utf8')) as {
      version?: string; base_contract_version?: string;
      shape?: { path?: string; sha256?: string };
      locks?: { path?: string; sha256?: string };
    };
    if (ext.version !== b.doa_monthly_version || ext.base_contract_version !== b.doa_base_version) return false;
    const shapeBytes = readInside(doaRoot, ext.shape?.path);
    const shapeSha = sha256(shapeBytes);
    if (shapeSha !== ext.shape?.sha256 || r.shape_sha256 !== shapeSha) return false;
    const lockBytes = readInside(doaRoot, ext.locks?.path);
    const lockSha = sha256(lockBytes);
    if (lockSha !== ext.locks?.sha256) return false;

    const lock = JSON.parse(lockBytes.toString('utf8')) as {
      version?: string;
      snapshot?: Record<string, unknown>;
      contracts?: Array<{ version?: string; sha256?: string; schema_migration?: string }>;
      knowledge?: {
        binding_path?: string; binding_sha256?: string;
        release_tag?: string; commit?: string;
        anchors?: Array<{ entry_id?: string; version?: string; role?: string; sha256?: string }>;
      };
    };
    if (lock.version !== b.doa_monthly_version ||
        lock.snapshot?.['snapshot_id'] !== MONTHLY_PACKAGE ||
        lock.snapshot?.['contract_version'] !== b.snapshot_contract_version ||
        lock.snapshot?.['processing_version'] !== b.processing_version ||
        lock.snapshot?.['coverage_min_month'] !== profile.snapshot.coverage_min_month ||
        lock.snapshot?.['coverage_max_month'] !== profile.snapshot.coverage_max_month) return false;
    const contracts = Array.isArray(lock.contracts) ? lock.contracts : [];
    const pub = contracts.find((c) => c.version === b.snapshot_contract_version);
    const selected = contracts.find((c) => c.version === b.consumption_contract_version);
    if (!pub || pub.sha256 !== b.snapshot_contract_sha256 || pub.schema_migration !== '009') return false;
    if (!selected || selected.sha256 !== b.consumption_contract_sha256 || selected.schema_migration !== '011') return false;

    // 5) DKA 绑定、四锚点与实际原件
    if (lock.knowledge?.release_tag !== b.dka_tag || lock.knowledge?.commit !== b.dka_commit) return false;
    if (lock.knowledge?.binding_path !== undefined) {
      const bindingBytes = readInside(doaRoot, lock.knowledge.binding_path);
      if (sha256(bindingBytes) !== lock.knowledge.binding_sha256) return false;
    }
    const lockAnchors = Array.isArray(lock.knowledge?.anchors) ? lock.knowledge.anchors : [];
    if (lockAnchors.length !== 4 || b.dka_anchors.length !== 4) return false;
    const normalizedLock = lockAnchors.map((a) => anchorKey({
      entry_id: String(a.entry_id ?? ''), version: String(a.version ?? ''),
      role: String(a.role ?? ''), sha256: String(a.sha256 ?? ''),
    })).sort();
    const normalizedBinding = b.dka_anchors.map((a) => anchorKey(a)).sort();
    if (JSON.stringify(normalizedLock) !== JSON.stringify(normalizedBinding)) return false;

    const rules = loadDkaRecallRules({ dkaRoot: dkaRoot, topic: 'all' });
    if (rules.source !== 'real' || rules.dka_tag !== b.dka_tag || rules.anchors.length !== 4) return false;
    let exclusionPolicySha: string | null = null;
    for (const actual of rules.anchors) {
      const fileBytes = readInside(dkaRoot, actual.file);
      const actualSha = sha256(fileBytes);
      const bAnchor = b.dka_anchors.find((a) => a.entry_id === actual.entry_id && a.version === actual.version);
      const lAnchor = lockAnchors.find((a) => a.entry_id === actual.entry_id && a.version === actual.version);
      if (!bAnchor || !lAnchor || bAnchor.sha256 !== actualSha || lAnchor.sha256 !== actualSha) return false;
      if (actual.entry_id === '12-01-05') exclusionPolicySha = actualSha;
    }
    if (exclusionPolicySha === null || b.exclusion_policy_sha256 !== exclusionPolicySha) return false;

    // 6) 冻结构建摘要
    const actualBuildDigest = computeSyntheticBuildDigest();
    if (actualBuildDigest === null || b.build_digest !== actualBuildDigest) return false;

    return true;
  } catch {
    return false;
  }
}
