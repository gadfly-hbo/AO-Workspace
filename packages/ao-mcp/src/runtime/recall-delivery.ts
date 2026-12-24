/**
 * Aurora 交付包导出器（spec §12.3 / §13.2-1 / I7 / I8）。
 *
 * 一次导出两份文件到独立受控目录 `AO_RECALL_DELIVERY_DIR`：
 * 1. `<batch_id>-report.md`（运营白话报告；按用户拍板在 Markdown 呈现层按需补显示 `count=0` 来源列）
 * 2. `<batch_id>-manifest.json`（机器可读清单；JSON 载荷依 DOA 省略 `count=0` 来源列）
 *
 * 硬锁约定：
 * - `AO_RECALL_DELIVERY_DIR` 必须为仓库外绝对路径，且与 `AO_RECALL_EXPORT_DIR` 物理隔离；
 * - 导出前校验已批准与摘要指纹可复算（I8）；
 * - 写盘前执行 PII / 真实 `member_key` / 敏感字段全量扫描，任何命中立即 `PII_LEAK_BLOCKED` 且绝不写盘（I7）。
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir as osHomedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RECALL_EXPORT_DIR_ENV,
  RecallKernelError,
  assertNoPiiPayload,
  assertNoPiiString,
  isRecall002Binding,
  isHistoricalDailyBatchSourceCompatible,
  isRecall002DailyBinding,
  assertDailyStoreScope,
  DAILY_002_DECLARED_GAPS,
  canonicalJson,
  sha256Hex,
  shiftMonth,
} from '@ao/core';
import type {
  ExportedRequestFile,
  OriginMatrixRow,
  RecallStore,
  ReviewBatchData,
  StoredBatchRecord,
  UpstreamRef,
} from '@ao/core';

import { equalGaps, MONTHLY_PACKAGE, monthlyAllowsAction, monthlyAllowsSyntheticAction, monthlyAllowsTool } from '../upstream/recall-monthly.js';
import { isSyntheticProfileEvidenceValid } from '../upstream/synthetic-evidence.js';
import { MONTHLY_UNSUPPORTED } from '../upstream/contract.js';
import {
  resolveDoaShaclContext,
  validateDeliveryManifestWithDoa,
} from './recall-doa-gate.js';
import type { RecallDoaShaclContext, RecallDoaValidationReceipt } from './recall-doa-gate.js';
import {
  renderBatchPlanReportHtml,
  renderDiagnosisReportHtml,
  renderReviewOutcomeReportHtml,
} from './recall-report-html.js';
import type { RenderDiagnosisReportInput } from './recall-report-html.js';

export const AO_RECALL_DELIVERY_DIR_ENV = 'AO_RECALL_DELIVERY_DIR';
export const AO_RECALL_DECISION_BASE_URL_ENV = 'AO_RECALL_DECISION_BASE_URL';
const DEFAULT_DECISION_BASE_URL = 'http://127.0.0.1:18799';

const MEMBER_KEY_RE = /mk_[0-9a-f]{64}/i;
const WINDOWS_ABS_RE = /^[a-zA-Z]:[\\/]/;
const STANDALONE_HEX64_WITH_ALPHA_RE =
  /(?<![0-9a-f])(?=[0-9a-f]{64}(?![0-9a-f]))(?=[0-9]*[a-f])[0-9a-f]{64}/gi;

export interface DeliveryOriginRowSummary {
  readonly analysis_month: string;
  readonly start_month: string;
  readonly matrix_status: string;
  readonly total_members: number;
  readonly sources: readonly { readonly category: string; readonly count: number; readonly share: number }[];
}

export interface ExportDeliveryPackInput {
  readonly snapshot?: import('@ao/core').RecallSnapshotMeta;
  readonly batch_id: string;
  readonly store: RecallStore;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly explicitDeliveryDir?: string;
  readonly exportFiles?: readonly ExportedRequestFile[];
  readonly dkaEntryVersions?: string;
  readonly skillVersion?: string;
  readonly originRows?: readonly (OriginMatrixRow | DeliveryOriginRowSummary)[];
  readonly reviewData?: ReviewBatchData;
  readonly upstreamRefOverride?: UpstreamRef;
  readonly extraNotesForReport?: string;
  readonly validateOnly?: boolean;
  readonly now?: Date;
  readonly doaContext?: RecallDoaShaclContext;
}

export interface DeliveryPackResult {
  readonly batch_id: string;
  readonly delivery_dir: string;
  readonly report_path: string;
  readonly report_html_path: string;
  readonly manifest_path: string;
  readonly report_sha256: string;
  readonly report_html_sha256: string;
  readonly manifest_sha256: string;
  readonly report_url: string;
}

export interface DiagnosisHtmlReportResult {
  readonly report_id: string;
  readonly delivery_dir: string;
  readonly report_html_path: string;
  readonly report_html_sha256: string;
  readonly report_url: string;
}

/** 解析本机终审/报告预览服务的回环基址，严禁非 `127.0.0.1` 地址。 */
export function resolveDecisionLoopbackOrigin(
  env: Readonly<Record<string, string | undefined>> = {},
  options: { readonly requireExplicit?: boolean; readonly forbidFormalPort?: boolean } = {},
): string {
  const raw = env[AO_RECALL_DECISION_BASE_URL_ENV];
  if (raw === undefined || raw.trim() === '') {
    if (options.requireExplicit === true) {
      throw new RecallKernelError(
        'RECALL_INPUT_INVALID',
        `${AO_RECALL_DECISION_BASE_URL_ENV} 未显式配置，禁止回退默认正式服务`,
      );
    }
    return DEFAULT_DECISION_BASE_URL;
  }
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new RecallKernelError(
      'RECALL_INPUT_INVALID',
      `${AO_RECALL_DECISION_BASE_URL_ENV} 格式无效：必须是 http://127.0.0.1:<port>`,
    );
  }
  if (
    parsed.protocol !== 'http:' ||
    parsed.hostname !== '127.0.0.1' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.search !== '' ||
    parsed.hash !== '' ||
    (parsed.pathname !== '/' && parsed.pathname !== '')
  ) {
    throw new RecallKernelError(
      'RECALL_INPUT_INVALID',
      `${AO_RECALL_DECISION_BASE_URL_ENV} 必须严格为本机回环 http://127.0.0.1[:port]`,
    );
  }
  if (options.requireExplicit === true && parsed.port === '') {
    throw new RecallKernelError(
      'RECALL_INPUT_INVALID',
      `${AO_RECALL_DECISION_BASE_URL_ENV} 必须显式指定非正式回环端口`,
    );
  }
  if (options.forbidFormalPort === true && parsed.port === '18799') {
    throw new RecallKernelError(
      'RECALL_INPUT_INVALID',
      `${AO_RECALL_DECISION_BASE_URL_ENV} 禁止指向正式 18799 服务`,
    );
  }
  return parsed.origin;
}

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));

export function isSameOrParentDir(a: string, b: string): boolean {
  const normA = a.endsWith('/') ? a : `${a}/`;
  const normB = b.endsWith('/') ? b : `${b}/`;
  return a === b || normB.startsWith(normA) || normA.startsWith(normB);
}

export function isInsideDir(parentDir: string, childPath: string): boolean {
  const normParent = parentDir.endsWith('/') ? parentDir : `${parentDir}/`;
  const normChild = childPath.endsWith('/') ? childPath : `${childPath}/`;
  return childPath === parentDir || normChild.startsWith(normParent);
}

export function expandHomeDir(raw: string, home: string = osHomedir()): string {
  const trimmed = raw.trim();
  if (trimmed === '~') return home;
  if (trimmed.startsWith('~/')) return join(home, trimmed.slice(2));
  return trimmed;
}

export function safeRealpath(target: string): string {
  const abs = resolve(target);
  if (existsSync(abs)) {
    return realpathSync.native(abs);
  }
  const missingParts: string[] = [];
  let cur = abs;
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) {
      return abs;
    }
    const base = cur.slice(parent.length + (parent.endsWith('/') ? 0 : 1));
    missingParts.unshift(base);
    cur = parent;
  }
  return join(realpathSync.native(cur), ...missingParts);
}

export function findAoRepoRoots(
  startDirs: readonly string[] = [MODULE_DIR, process.cwd()],
): string[] {
  const roots = new Set<string>();
  for (const start of startDirs) {
    let cur = safeRealpath(start);
    while (true) {
      if (existsSync(join(cur, '.git')) || existsSync(join(cur, 'pnpm-workspace.yaml'))) {
        roots.add(cur);
      }
      const parent = dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
  }
  return [...roots];
}

function assertOutsideRepoRoots(absPath: string): void {
  const checkRoots = findAoRepoRoots();
  for (const root of checkRoots) {
    if (isInsideDir(root, absPath)) {
      throw new RecallKernelError(
        'EXPORT_PATH_INVALID',
        `${AO_RECALL_DELIVERY_DIR_ENV} 不得位于代码仓库目录内：${absPath}`,
      );
    }
  }
}

/** 校验交付包目录必须存在、为仓库外绝对路径，且与 `AO_RECALL_EXPORT_DIR` 物理隔离。 */
export function resolveRecallDeliveryDir(
  env: Readonly<Record<string, string | undefined>> = {},
  explicitDir?: string,
): string {
  const raw = explicitDir ?? env[AO_RECALL_DELIVERY_DIR_ENV];
  if (raw === undefined || raw.trim() === '') {
    throw new RecallKernelError(
      'EXPORT_PATH_INVALID',
      `环境变量 ${AO_RECALL_DELIVERY_DIR_ENV} 未设置或为空白；交付包必须导出至仓库外独立目录`,
    );
  }
  const expanded = expandHomeDir(raw);
  if (!isAbsolute(expanded) && !WINDOWS_ABS_RE.test(expanded)) {
    throw new RecallKernelError(
      'EXPORT_PATH_INVALID',
      `${AO_RECALL_DELIVERY_DIR_ENV} 必须是绝对路径：${expanded}`,
    );
  }
  const resolvedDelivery = safeRealpath(expanded);
  assertOutsideRepoRoots(resolvedDelivery);

  const rawExport = env[RECALL_EXPORT_DIR_ENV];
  if (rawExport !== undefined && rawExport.trim() !== '') {
    const resolvedExport = safeRealpath(expandHomeDir(rawExport));
    if (isSameOrParentDir(resolvedDelivery, resolvedExport)) {
      throw new RecallKernelError(
        'EXPORT_PATH_INVALID',
        `${AO_RECALL_DELIVERY_DIR_ENV} 与 ${RECALL_EXPORT_DIR_ENV} 必须物理隔离，不得重合或嵌套`,
      );
    }
  }
  return resolvedDelivery;
}

function normalizeByStore(byStore: Readonly<Record<string, readonly string[]>>): Record<string, readonly string[]> {
  const out: Record<string, readonly string[]> = {};
  for (const code of Object.keys(byStore).sort((a, b) => a.localeCompare(b))) {
    out[code] = [...(byStore[code] ?? [])].sort();
  }
  return out;
}

export function recomputeSummaryDigest(batch: StoredBatchRecord): string {
  return sha256Hex(
    canonicalJson({
      params_digest: batch.params_digest,
      snapshot_id: batch.snapshot_id,
      stat_month: batch.stat_month,
      dda_contract_version: batch.traceability.dda_contract_version,
      doa_contract_version: batch.traceability.doa_contract_version,
      strata: batch.strata,
      total_treatment_count: batch.treatment_member_keys.length,
      total_control_count: batch.control_member_keys.length,
      treatment_by_store: normalizeByStore(batch.treatment_by_store),
      treatment_member_keys: [...batch.treatment_member_keys].sort(),
      control_member_keys: [...batch.control_member_keys].sort(),
    }),
  );
}

function scanTextForI7Pii(text: string, label: string): void {
  if (MEMBER_KEY_RE.test(text)) {
    throw new RecallKernelError(
      'PII_LEAK_BLOCKED',
      `交付包 ${label} 疑似包含真实 member_key，已拦截且未写入磁盘`,
    );
  }
  if (/"member_keys"\s*:/i.test(text) || /\bmember_keys\b/i.test(text)) {
    throw new RecallKernelError(
      'PII_LEAK_BLOCKED',
      `交付包 ${label} 不得包含会员清单或 member_keys 字段，已拦截且未写入磁盘`,
    );
  }
  const maskedHex64 = text.replace(STANDALONE_HEX64_WITH_ALPHA_RE, '<HEX64>');
  assertNoPiiString(maskedHex64, label);
}

function enumerateMonthCategories(startMonth: string, analysisMonth: string): string[] {
  const out: string[] = ['pre_start_history'];
  const [sy, sm] = startMonth.split('-').map((v) => Number.parseInt(v, 10));
  const [ay, am] = analysisMonth.split('-').map((v) => Number.parseInt(v, 10));
  if (sy === undefined || sm === undefined || ay === undefined || am === undefined) return out;
  let y = sy;
  let m = sm;
  while (y < ay || (y === ay && m < am)) {
    out.push(`${String(y)}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  out.push('pure_new', 'pending_review');
  return out;
}

function renderOriginMarkdownSection(
  rows: readonly (OriginMatrixRow | DeliveryOriginRowSummary)[],
): string {
  if (rows.length === 0) return '';
  const lines: string[] = [
    '',
    '## 来源分布呈现（Markdown 按需补显示 count=0 来源列；JSON 省略）',
    '',
  ];
  for (const row of rows) {
    const byCat = new Map(row.sources.map((s) => [s.category, s]));
    const categories = enumerateMonthCategories(row.start_month, row.analysis_month);
    for (const s of row.sources) {
      if (!categories.includes(s.category)) categories.push(s.category);
    }
    lines.push(`### 分析月 ${row.analysis_month}（统计起点 ${row.start_month}，全集 ${String(row.total_members)} 人）`);
    lines.push('');
    lines.push('| 来源列 | 人数 | 占比 |');
    lines.push('|---|---:|---:|');
    for (const cat of categories) {
      const hit = byCat.get(cat);
      const count = hit?.count ?? 0;
      const share = hit?.share ?? 0;
      lines.push(`| ${cat} | ${String(count)} | ${(share * 100).toFixed(1)}% |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function buildReportMarkdown(params: {
  readonly batch: StoredBatchRecord;
  readonly effectiveUpstreamRef: UpstreamRef | null;
  readonly approvalApproverId: string;
  readonly approvalDecidedAt: string;
  readonly exportRequests: readonly { readonly rc_code: string; readonly store_code: string; readonly treatment_count: number; readonly sha256: string }[];
  readonly originRows: readonly (OriginMatrixRow | DeliveryOriginRowSummary)[];
  readonly doaValidation: RecallDoaValidationReceipt;
  readonly reviewData?: ReviewBatchData;
  readonly extraNotesForReport?: string;
}): string {
  const { batch } = params;
  const totalTreatment = batch.treatment_member_keys.length;
  const totalControl = batch.control_member_keys.length;
  const headerTitle = params.reviewData
    ? `# 老客召回次月复盘交付报告（${batch.batch_id}）`
    : `# 老客召回批次交付报告（${batch.batch_id}）`;

  const isDailyOperationalList = batch.traceability.daily_binding !== undefined;
  const lines: string[] = [
    headerTitle,
    '',
    '## 任务与批次元数据',
    '',
    `- 批次编号：\`${batch.batch_id}\``,
    `- 运行编号：\`${batch.run_id}\``,
    `- 锁定快照：\`${batch.snapshot_id}\`（统计月 \`${batch.stat_month}\`）`,
    `- 对照组比例：${(batch.holdout_ratio * 100).toFixed(0)}%（实验组 ${String(totalTreatment)} 人 / 对照组 ${String(totalControl)} 人，对照组严格未进导出名单）`,
    ...(isDailyOperationalList
      ? ['- 名单性质：实验组运营候选名单（仅依据业务入选条件与已生效历史排除生成；未核验会员触达许可，不能据此声称已核准触达，导出人数不等同于实际触达人数；AO 与 Agent 不具备触达能力，是否及如何触达由运营人员自行决定）。']
      : []),
    `- 外部交接来源：${params.effectiveUpstreamRef ? `${params.effectiveUpstreamRef.taskCode} · 交接 #${String(params.effectiveUpstreamRef.handoffSequence)} · 说明书 v${String(params.effectiveUpstreamRef.briefVersion)}` : '独立调用（无 Aurora 交接）'}`,
    '',
    '## 分层与门店工单聚合',
    '',
    `| 门店 | 沉睡桶 | ${isDailyOperationalList ? '业务入选候选' : '合规可触达'} | 实验组 | 对照组 | 样本说明 |`,
    '|---|---|---:|---:|---:|---|',
  ];

  for (const s of batch.strata) {
    lines.push(
      `| ${s.store_code} | ${s.bucket} | ${String(s.eligible_count)} | ${String(s.treatment_count)} | ${String(s.control_count)} | ${s.no_lift ? '样本低于 5 人，只做探索不评增量' : '满足 80/20 对照拆分'} |`,
    );
  }

  lines.push('', '## 审批与指纹留痕', '');
  lines.push(`- 审批人（本机账户）：\`${params.approvalApproverId}\``);
  lines.push(`- 审批时间：\`${params.approvalDecidedAt}\``);
  lines.push(`- 参数摘要：\`${batch.params_digest}\``);
  lines.push(`- 批次摘要指纹：\`${batch.summary_digest}\``);

  if (params.exportRequests.length > 0) {
    lines.push('', '## 受控导出请求指纹（不含会员明文清单）', '');
    lines.push('| 工单编号 | 门店 | 实验组人数 | SHA256 |');
    lines.push('|---|---|---:|---|');
    for (const req of params.exportRequests) {
      lines.push(
        `| ${req.rc_code} | ${req.store_code} | ${String(req.treatment_count)} | \`${req.sha256}\` |`,
      );
    }
  }

  if (params.originRows.length > 0) {
    lines.push(renderOriginMarkdownSection(params.originRows));
  }

  if (params.reviewData) {
    lines.push('', '## 次月复盘与增量结论', '');
    lines.push(`- 复盘快照：\`${params.reviewData.review_snapshot_id}\`（观察月 \`${params.reviewData.observation_month}\`，已锁定）`);
    lines.push('');
    lines.push('| 门店 | 沉睡桶 | 实验回流数 | 对照回流数 | 实验组回流率 | 对照组回流率 | 增量(pp) | p 值 / 显著性 | 样本分级 | 口径说明 |');
    lines.push('|---|---|---:|---:|---:|---:|---:|---|---|---|');
    for (const st of params.reviewData.strata) {
      const legacy = st as Partial<typeof st>;
      const tRet = legacy.treatment_returned === undefined ? '—' : String(legacy.treatment_returned);
      const cRet = legacy.control_returned === undefined ? '—' : String(legacy.control_returned);
      const tRate = st.treatment_rate === null ? '—' : `${(st.treatment_rate * 100).toFixed(1)}%`;
      const cRate = st.control_rate === null ? '—' : `${(st.control_rate * 100).toFixed(1)}%`;
      const lift = st.lift_pp === null ? '—' : `${st.lift_pp.toFixed(1)}pp`;
      const sigText =
        legacy.p_value === null || legacy.p_value === undefined
          ? '—'
          : `${legacy.p_value.toFixed(4)} (${legacy.statistically_significant ? '显著' : '不显著'})`;
      lines.push(
        `| ${st.store_code} | ${st.bucket} | ${tRet} | ${cRet} | ${tRate} | ${cRate} | ${lift} | ${sigText} | ${st.sample_tier} | ${st.disclosure} |`,
      );
    }
  }

  lines.push('', '## 数据质量与能力缺口声明', '');
  lines.push(`- DDA 契约版本：\`${batch.traceability.dda_contract_version}\` / DOA 版本：\`${params.doaValidation.doa_contract_version}\`（DOA SHACL 门禁：\`validated=${String(params.doaValidation.doa_shacl_validated)}\`，\`source=${params.doaValidation.doa_shacl_source}\`）`);
  lines.push('- 已声明缺口：缺少交易金额、退款与发券核销流水；本交付不含金额、客单价、退款冲销与发券 ROI。');

  if (params.extraNotesForReport !== undefined && params.extraNotesForReport.trim() !== '') {
    lines.push('', '## 补充说明', '', params.extraNotesForReport.trim());
  }

  return `${lines.join('\n')}\n`;
}

export interface InitialReviewDeliveryResult {
  readonly pack: DeliveryPackResult;
  readonly created_paths: readonly string[];
}

interface WrittenDeliveryPack {
  readonly result: DeliveryPackResult;
  readonly created_paths: readonly string[];
}

/** 导出 Aurora 交付包（`<batch_id>-report.md` + `<batch_id>-manifest.json`）。 */
export function exportRecallDeliveryPack(input: ExportDeliveryPackInput): DeliveryPackResult {
  return writeRecallDeliveryPack(input, false);
}

function writeRecallDeliveryPack(
  input: ExportDeliveryPackInput,
  allowUnlockedInitialReview: boolean,
): DeliveryPackResult {
  return writeRecallDeliveryPackDetailed(input, allowUnlockedInitialReview).result;
}

/** 内部首次复盘提交前钩子专用：允许本批在锁库前生成交付；不从包公开入口导出。 */
export function exportReviewDeliveryPackForInitialCommit(input: ExportDeliveryPackInput): DeliveryPackResult {
  return writeRecallDeliveryPack(input, true);
}

/** 内部首次复盘提交前钩子：同时返回本次新建文件，供落库失败时只清理本次创建的产物。 */
export function exportReviewDeliveryPackForInitialCommitDetailed(
  input: ExportDeliveryPackInput,
): InitialReviewDeliveryResult {
  const written = writeRecallDeliveryPackDetailed(input, true);
  return Object.freeze({ pack: written.result, created_paths: written.created_paths });
}

function writeRecallDeliveryPackDetailed(
  input: ExportDeliveryPackInput,
  allowUnlockedInitialReview: boolean,
): WrittenDeliveryPack {
  const env = input.env ?? {};
  const deliveryDir = resolveRecallDeliveryDir(env, input.explicitDeliveryDir);

  const batch = input.store.getBatch(input.batch_id);
  if (batch === null) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', `未找到批次 ${input.batch_id}`);
  }
  if (batch.status === 'rejected') {
    throw new RecallKernelError('RECALL_BATCH_REJECTED', `批次 ${batch.batch_id} 已被人工驳回，严禁导出交付包`);
  }

  const approval = input.store.getLatestApproval(batch.batch_id);
  if (
    approval === null ||
    approval.status !== 'approved' ||
    (batch.status !== 'approved' && batch.status !== 'export_requested' && batch.status !== 'reviewed')
  ) {
    throw new RecallKernelError(
      'RECALL_APPROVAL_REQUIRED',
      `批次 ${batch.batch_id} 尚未经终审页批准，禁止导出交付包`,
    );
  }

  const recomputed = recomputeSummaryDigest(batch);
  if (batch.summary_digest !== approval.summary_digest || recomputed !== approval.summary_digest) {
    throw new RecallKernelError(
      'APPROVAL_FINGERPRINT_MISMATCH',
      `批次 ${batch.batch_id} 摘要指纹与审批留痕不一致，禁止导出交付包`,
    );
  }

  const exportRequests = (input.exportFiles ?? []).map((item) => ({
    rc_code: item.rc_code,
    store_code: item.store_code,
    treatment_count: item.treatment_count,
    sha256: item.sha256,
  }));

  const doaCtx = input.doaContext ?? resolveDoaShaclContext(env);
  const snapshot = input.snapshot;
  const packAction = input.reviewData ? 'review_delivery_pack' : 'batch_export';
  const deliveryNow = input.now ?? new Date();
  const legacyDelivery = batch.snapshot_id !== MONTHLY_PACKAGE && batch.snapshot_id !== 'SNAP-202611-003' &&
    batch.traceability.dda_snapshot_id === batch.snapshot_id &&
    batch.traceability.dda_contract_version === '1.1.0' &&
    batch.traceability.doa_contract_version === doaCtx.contractVersion &&
    (snapshot !== undefined || batch.snapshot_id.startsWith('SNAP-SYN-RECALL-'));
  const doaVersion = doaCtx.monthly?.receipt.doa_contract_version ?? doaCtx.contractVersion;
  const deliveryTool = input.reviewData ? 'ao_recall_review_batch' : 'ao_recall_issue_batch';
  const syntheticDelivery = batch.snapshot_id === MONTHLY_PACKAGE &&
    batch.traceability.dda_snapshot_id === batch.snapshot_id &&
    batch.traceability.dda_contract_version === '1.3.1' &&
    batch.traceability.doa_contract_version === doaVersion &&
    isRecall002Binding(batch.traceability.synthetic_test_binding, {
      snapshotId: batch.snapshot_id, now: deliveryNow, requiredActions: [packAction],
    }) &&
    snapshot !== undefined &&
    snapshot.snapshot_id === batch.snapshot_id &&
    snapshot.dda_contract_version === '1.3.1' &&
    isRecall002Binding(snapshot.synthetic_test_binding, {
      snapshotId: batch.snapshot_id, now: deliveryNow, requiredActions: [packAction],
    }) &&
    canonicalJson(snapshot.synthetic_test_binding) === canonicalJson(batch.traceability.synthetic_test_binding) &&
    doaCtx.monthly !== undefined &&
    monthlyAllowsTool(doaCtx.monthly, deliveryTool) &&
    monthlyAllowsSyntheticAction(doaCtx.monthly, packAction, deliveryNow) &&
    isSyntheticProfileEvidenceValid(doaCtx.monthly, env, { now: deliveryNow });
  const dailyDelivery = batch.snapshot_id === MONTHLY_PACKAGE &&
    batch.traceability.dda_snapshot_id === batch.snapshot_id &&
    batch.traceability.dda_contract_version === '1.3.1' &&
    batch.traceability.synthetic_test_binding === undefined &&
    snapshot !== undefined &&
    snapshot.snapshot_id === batch.snapshot_id &&
    snapshot.dda_contract_version === '1.3.1' &&
    snapshot.synthetic_test_binding === undefined &&
    snapshot.daily_binding !== undefined &&
    doaCtx.monthly !== undefined &&
    doaCtx.monthly.dailyGrant !== undefined &&
    canonicalJson(snapshot.daily_binding) === canonicalJson(doaCtx.monthly.dailyGrant) &&
    isRecall002DailyBinding(snapshot.daily_binding, {
      snapshotId: batch.snapshot_id, now: deliveryNow, requiredActions: [packAction],
    }) &&
    isHistoricalDailyBatchSourceCompatible(batch.traceability.daily_binding, doaCtx.monthly.dailyGrant, {
      snapshotId: batch.snapshot_id, batchCreatedAt: batch.created_at, now: deliveryNow,
      requiredActions: [packAction],
    }) &&
    monthlyAllowsTool(doaCtx.monthly, deliveryTool, deliveryNow) &&
    monthlyAllowsAction(doaCtx.monthly, packAction, deliveryNow);
  if (dailyDelivery) {
    assertDailyStoreScope(doaCtx.monthly?.dailyGrant,
      batch.work_orders.map((workOrder) => workOrder.store_code));
  }
  const syntheticBinding = batch.traceability.synthetic_test_binding;
  const effectiveBinding = syntheticBinding ?? batch.traceability.daily_binding;
  const expectedDkaEntryVersions = effectiveBinding === undefined
    ? undefined
    : effectiveBinding.dka_anchors.map((a) => `${a.entry_id}+${a.version}`).join(',');
  const effectiveDkaEntryVersions = expectedDkaEntryVersions ?? input.dkaEntryVersions ??
    '12-01-04+v0.2,12-01-05+v0.1,12-01-06+v0.1,14-03+v0.2';
  const dkaVersionConsistent = expectedDkaEntryVersions === undefined ||
    input.dkaEntryVersions === undefined || input.dkaEntryVersions === expectedDkaEntryVersions;
  const lockedReview = input.reviewData !== undefined && batch.snapshot_id === MONTHLY_PACKAGE
    ? input.store.getReview(batch.batch_id) : null;
  if (input.reviewData !== undefined && batch.snapshot_id === MONTHLY_PACKAGE &&
      lockedReview === null && !allowUnlockedInitialReview) {
    throw new RecallKernelError(
      'RECALL_REVIEW_LOCKED',
      '002 复盘尚未落库锁定，禁止公开直调交付包；首次复盘仅经内部提交前钩子生成',
    );
  }
  const reviewDataConsistent = input.reviewData === undefined || batch.snapshot_id !== MONTHLY_PACKAGE ||
    (input.reviewData.batch_id === batch.batch_id &&
      input.reviewData.issue_snapshot_id === batch.snapshot_id &&
      snapshot !== undefined && input.reviewData.review_snapshot_id === snapshot.snapshot_id &&
      input.reviewData.observation_month === shiftMonth(batch.stat_month, 1) &&
      (lockedReview === null || canonicalJson(lockedReview) === canonicalJson(input.reviewData)));
  const expectedDeliveryGaps = dailyDelivery ? DAILY_002_DECLARED_GAPS : MONTHLY_UNSUPPORTED;
  if (batch.snapshot_id === 'SNAP-202611-003' ||
      (!legacyDelivery && !syntheticDelivery && !dailyDelivery) ||
      !dkaVersionConsistent || !reviewDataConsistent ||
      (snapshot && !equalGaps(snapshot.declared_gaps, expectedDeliveryGaps)) ||
      (input.reviewData && (input.reviewData.dda_contract_version !== batch.traceability.dda_contract_version ||
        !equalGaps(input.reviewData.declared_gaps, expectedDeliveryGaps))) ||
      (snapshot && (snapshot.snapshot_id !== batch.snapshot_id || !snapshot.quality_passed || !snapshot.published ||
        snapshot.dda_contract_version !== batch.traceability.dda_contract_version)) ||
      (!snapshot && !batch.snapshot_id.startsWith('SNAP-SYN-RECALL-'))) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', '批次缺少一致的交付版本、锚点、批次归属或锁定结果证据');
  }
  const doaReceiptForReport: RecallDoaValidationReceipt = {
    doa_shacl_validated: true,
    doa_shacl_source: doaCtx.source,
    doa_contract_version: doaVersion,
    doa_shapes_checked: ['PublicPayloadNoPII'],
  };

  const originRows = input.originRows ?? [];
  const effectiveUpstreamRef = input.upstreamRefOverride ?? batch.upstream_ref;
  const reportText = buildReportMarkdown({
    batch,
    effectiveUpstreamRef,
    approvalApproverId: approval.approver_id,
    approvalDecidedAt: approval.decided_at,
    exportRequests,
    originRows,
    doaValidation: doaReceiptForReport,
    ...(input.reviewData === undefined ? {} : { reviewData: input.reviewData }),
    ...(input.extraNotesForReport === undefined ? {} : { extraNotesForReport: input.extraNotesForReport }),
  });
  scanTextForI7Pii(reportText, 'delivery_report_markdown');

  const prefix = input.reviewData ? `${batch.batch_id}-review` : batch.batch_id;
  let reportFilename = `${prefix}-report.md`;
  let reportHtmlFilename = `${prefix}-report.html`;
  const manifestFilename = `${prefix}-manifest.json`;
  const reportSha256 = sha256Hex(reportText);
  const reportByteLength = new TextEncoder().encode(reportText).byteLength;

  const upstreamLabel = effectiveUpstreamRef
    ? `${effectiveUpstreamRef.taskCode} · 交接 #${String(effectiveUpstreamRef.handoffSequence)} · 说明书 v${String(effectiveUpstreamRef.briefVersion)}`
    : '独立发单（未关联交接任务）';

  const reportHtmlText = input.reviewData
    ? renderReviewOutcomeReportHtml({
        batch,
        reviewData: input.reviewData,
        dda_contract_version: batch.traceability.dda_contract_version,
        doa_contract_version: doaCtx.contractVersion,
        doa_shacl_validated: doaReceiptForReport.doa_shacl_validated,
        doa_shacl_source: doaReceiptForReport.doa_shacl_source,
      })
    : renderBatchPlanReportHtml({
        batch,
        approver_id: approval.approver_id,
        decided_at: approval.decided_at,
        upstream_label: upstreamLabel,
        dda_contract_version: batch.traceability.dda_contract_version,
        doa_contract_version: doaCtx.contractVersion,
        doa_shacl_validated: doaReceiptForReport.doa_shacl_validated,
        doa_shacl_source: doaReceiptForReport.doa_shacl_source,
        export_requests: exportRequests,
      });
  scanTextForI7Pii(reportHtmlText, 'delivery_report_html');
  const reportHtmlSha256 = sha256Hex(reportHtmlText);
  const reportHtmlByteLength = new TextEncoder().encode(reportHtmlText).byteLength;
  const decisionOrigin = resolveDecisionLoopbackOrigin(env);

  // JSON 载荷严格省略 count=0 来源列（依 DOA MemberOriginMatrix 约定）
  const jsonOriginSummary = originRows.map((row) => ({
    analysis_month: row.analysis_month,
    start_month: row.start_month,
    matrix_status: row.matrix_status,
    total_members: row.total_members,
    sources: row.sources.filter((s) => s.count > 0),
  }));

  const makeManifest = (reportName: string, htmlName: string) => {
    const manifestObjectBase = {
      schema_version: 'ao-recall-delivery-manifest/1',
      pack_kind: input.reviewData ? 'review' : 'issue',
      batch_id: batch.batch_id,
      run_id: batch.run_id,
      snapshot_id: batch.snapshot_id,
      stat_month: batch.stat_month,
      dda_contract_version: batch.traceability.dda_contract_version,
      doa_contract_version: doaVersion,
      declared_gaps: snapshot?.declared_gaps ?? MONTHLY_UNSUPPORTED,
      rule_version: batch.traceability.ao_rule_version,
      dka_entry_versions: effectiveDkaEntryVersions,
      code_version: batch.traceability.ao_rule_version,
      skill_version: input.skillVersion ?? '0.1.0',
      upstream_ref: effectiveUpstreamRef,
      params_digest: batch.params_digest,
      summary_digest: batch.summary_digest,
      holdout_ratio: batch.holdout_ratio,
      total_treatment_count: batch.treatment_member_keys.length,
      total_control_count: batch.control_member_keys.length,
      strata: batch.strata,
      work_orders: batch.work_orders,
      ...(jsonOriginSummary.length > 0 ? { origin_matrix_summary: jsonOriginSummary } : {}),
      ...(input.reviewData ? { review_outcome: input.reviewData } : {}),
      approval: {
        approval_id: approval.approval_id,
        approval_ticket: approval.approval_ticket,
        approver_id: approval.approver_id,
        decided_at: approval.decided_at,
        summary_digest: approval.summary_digest,
      },
      export_requests: exportRequests,
      report_file: {
        filename: reportName,
        byte_length: reportByteLength,
        sha256: reportSha256,
      },
      report_html_file: {
        filename: htmlName,
        byte_length: reportHtmlByteLength,
        sha256: reportHtmlSha256,
      },
    };
    const doaValidation = validateDeliveryManifestWithDoa(manifestObjectBase, doaCtx);
    const manifestObject = {
      ...manifestObjectBase,
      doa_validation: doaValidation,
    };
    assertNoPiiPayload(manifestObject, 'delivery_manifest');
    const text = `${JSON.stringify(manifestObject, null, 2)}\n`;
    scanTextForI7Pii(text, 'delivery_manifest_json');
    return { text, sha256: sha256Hex(text) };
  };

  let reportPath = join(deliveryDir, reportFilename);
  let reportHtmlPath = join(deliveryDir, reportHtmlFilename);
  let manifestPath = join(deliveryDir, manifestFilename);
  let manifest = makeManifest(reportFilename, reportHtmlFilename);
  let reuseExisting = false;
  if (input.reviewData !== undefined) {
    const repackKey = sha256Hex(canonicalJson(input.reviewData)).slice(0, 12);
    const repackPrefix = `${prefix}-repack-${repackKey}`;
    const candidates = [prefix, repackPrefix];
    for (let i = 1; i <= 100; i += 1) candidates.push(`${repackPrefix}-${i}`);
    let selected: {
      report: string; html: string; manifest: string;
      reportName: string; htmlName: string;
      manifestText: string; manifestSha256: string;
    } | null = null;
    for (const candidate of candidates) {
      const names = {
        reportName: `${candidate}-report.md`,
        htmlName: `${candidate}-report.html`,
        manifestName: `${candidate}-manifest.json`,
      };
      const paths = {
        report: join(deliveryDir, names.reportName),
        html: join(deliveryDir, names.htmlName),
        manifest: join(deliveryDir, names.manifestName),
      };
      const candidateManifest = makeManifest(names.reportName, names.htmlName);
      const existing = [paths.report, paths.html, paths.manifest].map((path) => existsSync(path));
      if (existing.every(Boolean)) {
        if (readFileSync(paths.report, 'utf8') === reportText &&
            readFileSync(paths.html, 'utf8') === reportHtmlText &&
            readFileSync(paths.manifest, 'utf8') === candidateManifest.text) {
          selected = {
            ...paths,
            reportName: names.reportName,
            htmlName: names.htmlName,
            manifestText: candidateManifest.text,
            manifestSha256: candidateManifest.sha256,
          };
          reuseExisting = true;
          break;
        }
        continue;
      }
      if (existing.some(Boolean)) continue;
      selected = {
        ...paths,
        reportName: names.reportName,
        htmlName: names.htmlName,
        manifestText: candidateManifest.text,
        manifestSha256: candidateManifest.sha256,
      };
      break;
    }
    if (selected === null) {
      throw new RecallKernelError('RECALL_REVIEW_LOCKED', '补报无法分配不覆盖既有文件的独立名称');
    }
    reportPath = selected.report;
    reportHtmlPath = selected.html;
    manifestPath = selected.manifest;
    reportFilename = selected.reportName;
    reportHtmlFilename = selected.htmlName;
    manifest = { text: selected.manifestText, sha256: selected.manifestSha256 };
  }
  const result = {
    batch_id: batch.batch_id,
    delivery_dir: deliveryDir,
    report_path: reportPath,
    report_html_path: reportHtmlPath,
    manifest_path: manifestPath,
    report_sha256: reportSha256,
    report_html_sha256: reportHtmlSha256,
    manifest_sha256: manifest.sha256,
    report_url: `${decisionOrigin}/reports/${encodeURIComponent(reportHtmlFilename)}`,
  };
  if (input.validateOnly === true || reuseExisting) {
    return { result, created_paths: [] };
  }

  mkdirSync(deliveryDir, { recursive: true });
  const tempSuffix = `.tmp-${String(process.pid)}-${String(Date.now())}`;
  const entries = [
    { final: reportPath, temp: `${reportPath}${tempSuffix}`, content: reportText },
    { final: reportHtmlPath, temp: `${reportHtmlPath}${tempSuffix}`, content: reportHtmlText },
    { final: manifestPath, temp: `${manifestPath}${tempSuffix}`, content: manifest.text },
  ];
  const committed: string[] = [];
  try {
    for (const item of entries) writeFileSync(item.temp, item.content, 'utf8');
    for (const item of entries) {
      renameSync(item.temp, item.final);
      committed.push(item.final);
    }
    return { result, created_paths: [...committed] };
  } catch (error) {
    for (const item of entries) {
      try { rmSync(item.temp, { force: true }); } catch { /* ignore */ }
    }
    for (const path of committed) {
      try { rmSync(path, { force: true }); } catch { /* ignore */ }
    }
    throw error;
  }
}

/** 准备 L1+L2 门店经营诊断 HTML 报告到隔离交付目录。 */
export function prepareRecallDiagnosisHtmlReport(
  input: RenderDiagnosisReportInput & {
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly explicitDeliveryDir?: string;
    readonly strictDecisionOrigin?: boolean;
  },
): { result: DiagnosisHtmlReportResult; save: () => void } {
  const env = input.env ?? {};
  const deliveryDir = resolveRecallDeliveryDir(env, input.explicitDeliveryDir);
  const htmlText = renderDiagnosisReportHtml(input);
  scanTextForI7Pii(htmlText, 'diagnosis_report_html');
  const reportHtmlSha256 = sha256Hex(htmlText);
  const filename = `${input.report_id}-diagnosis-report.html`;
  const reportHtmlPath = join(deliveryDir, filename);
  const decisionOrigin = resolveDecisionLoopbackOrigin(
    env,
    input.strictDecisionOrigin === true
      ? { requireExplicit: true, forbidFormalPort: true }
      : {},
  );
  const result = {
    report_id: input.report_id,
    delivery_dir: deliveryDir,
    report_html_path: reportHtmlPath,
    report_html_sha256: reportHtmlSha256,
    report_url: `${decisionOrigin}/reports/${encodeURIComponent(filename)}`,
  };
  return {
    result,
    save() {
      mkdirSync(deliveryDir, { recursive: true });
      writeFileSync(reportHtmlPath, htmlText, 'utf8');
    },
  };
}
