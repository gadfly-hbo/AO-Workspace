import { createHash, createHmac, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { homedir as osHomedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertRuntimeDbPathOutsideRepositories,
  discoverRepoRoots,
} from '../runtime/db-path.js';
import type { RuntimeDbPathFs } from '../runtime/db-path.js';
import { RuntimeStoreError } from '../runtime/errors.js';
import { RecallKernelError } from './errors.js';
import type { RecallAllowlistedMetric, RecallSnapshotMeta, YearMonth } from './types.js';

export const RECALL_EXPORT_DIR_ENV = 'AO_RECALL_EXPORT_DIR';

/** DOA 冻结的受控 5 个数字指标允许列表（spec §13.2-3）。 */
export const RECALL_ALLOWLISTED_METRICS: readonly RecallAllowlistedMetric[] = Object.freeze([
  'member_count',
  'recall_rate',
  'incremental_recall_rate',
  'returned_member_count',
  'prior_pool_count',
]);

const ALLOWLISTED_METRIC_SET = new Set<string>(RECALL_ALLOWLISTED_METRICS);
const CAPABILITY_GAP_METRIC_PATTERN = /(amount|price|gmv|refund|roi|coupon|revenue|cost|discount|aov|客单价|金额|退款|发券|核销|销售额)/i;
const YEAR_MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** 11 位连续手机号及常见分隔形式；判定时先排除纯粹小数（DOA §6）与含十六进制字母的 64 位摘要串。 */
const CONTINUOUS_PHONE_RE = /(?<![\d.])1[3-9]\d{9}(?!\d)/;
const SEPARATED_PHONE_RE = /(?<!\d)1[3-9]\d[-.\s]\d{4}[-.\s]\d{4}(?!\d)/;
const PURE_DECIMAL_STRING_RE = /^\d+\.\d+$/;
const STANDALONE_HEX64_WITH_ALPHA_RE = /(?<![0-9a-f])(?=[0-9a-f]{64}(?![0-9a-f]))(?=[0-9]*[a-f])[0-9a-f]{64}/gi;

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_FS: RuntimeDbPathFs = {
  existsSync: (path) => existsSync(path),
  mkdirSync: (path, options) => mkdirSync(path, options),
  realpathSync: (path) => realpathSync.native(path),
};

// 只重抽本机生成且碰巧含手机号模式的 UUID。外来文本和编号仍走同一 PII 拦截。
export function recallUuid(generate: () => string = randomUUID): string {
  let value = generate();
  while (CONTINUOUS_PHONE_RE.test(value) || SEPARATED_PHONE_RE.test(value)) value = generate();
  return value;
}

export function assertNoPiiString(value: string, fieldPath: string): void {
  const trimmed = value.trim();
  if (PURE_DECIMAL_STRING_RE.test(trimmed)) return;
  const masked = value.replace(STANDALONE_HEX64_WITH_ALPHA_RE, '<HEX64>');
  if (CONTINUOUS_PHONE_RE.test(masked) || SEPARATED_PHONE_RE.test(masked)) {
    throw new RecallKernelError(
      'PII_LEAK_BLOCKED',
      `检测到疑似手机号敏感信息（位置：${fieldPath}），已拦截且不回显原文`,
      { diagnostics: { field: fieldPath } },
    );
  }
}

export function assertNoPiiPayload(payload: unknown, path = 'payload'): void {
  if (payload === null || payload === undefined) return;
  if (typeof payload === 'string') {
    assertNoPiiString(payload, path);
    return;
  }
  if (typeof payload === 'number') {
    if (
      Number.isInteger(payload) &&
      payload >= 13_000_000_000 &&
      payload <= 19_999_999_999
    ) {
      throw new RecallKernelError(
        'PII_LEAK_BLOCKED',
        `检测到疑似手机号敏感信息（位置：${path}），已拦截且不回显原文`,
        { diagnostics: { field: path } },
      );
    }
    return;
  }
  if (typeof payload === 'boolean') return;
  if (Array.isArray(payload)) {
    for (let i = 0; i < payload.length; i += 1) {
      assertNoPiiPayload(payload[i], `${path}[${String(i)}]`);
    }
    return;
  }
  if (typeof payload === 'object') {
    for (const [key, val] of Object.entries(payload as Record<string, unknown>)) {
      assertNoPiiString(key, `${path}.<key>`);
      assertNoPiiPayload(val, `${path}.${key}`);
    }
  }
}

export function assertAllowlistedMetrics(
  requestedMetrics: readonly string[] | undefined,
  declaredGaps: readonly string[],
): void {
  if (!requestedMetrics || requestedMetrics.length === 0) return;
  for (const metric of requestedMetrics) {
    if (ALLOWLISTED_METRIC_SET.has(metric)) continue;
    if (CAPABILITY_GAP_METRIC_PATTERN.test(metric)) {
      throw new RecallKernelError(
        'CAPABILITY_GAP_BLOCKED',
        `当前仅具备月度消费活跃人数口径，缺少逐笔金额、退款与发券核销流水，无法计算 ${metric}`,
        {
          diagnostics: {
            blocked_metric: metric,
            declared_gaps: [...declaredGaps],
            allowlisted_metrics: [...RECALL_ALLOWLISTED_METRICS],
          },
        },
      );
    }
    throw new RecallKernelError(
      'RECALL_METRIC_NOT_ALLOWED',
      `指标 ${metric} 不在 DOA 受控数字指标允许列表内`,
      {
        diagnostics: {
          blocked_metric: metric,
          allowlisted_metrics: [...RECALL_ALLOWLISTED_METRICS],
        },
      },
    );
  }
}

export function assertSnapshotQuality(snapshot: RecallSnapshotMeta): void {
  if (!snapshot || typeof snapshot !== 'object') {
    throw new RecallKernelError('UPSTREAM_QUALITY_BLOCKED', '快照元数据缺失或不可读，停止计算');
  }
  assertMonthFormat(snapshot.coverage_min_month, 'snapshot.coverage_min_month');
  assertMonthFormat(snapshot.coverage_max_month, 'snapshot.coverage_max_month');
  if (snapshot.published !== true) {
    throw new RecallKernelError(
      'UPSTREAM_QUALITY_BLOCKED',
      `快照 ${snapshot.snapshot_id} 尚未正式发布，停止计算`,
      { diagnostics: { snapshot_id: snapshot.snapshot_id, published: snapshot.published } },
    );
  }
  if (snapshot.quality_passed !== true) {
    throw new RecallKernelError(
      'UPSTREAM_QUALITY_BLOCKED',
      `快照 ${snapshot.snapshot_id} 未通过质量门禁或质量状态不可读，停止计算`,
      {
        diagnostics: {
          snapshot_id: snapshot.snapshot_id,
          quality_passed: snapshot.quality_passed ?? null,
          phone_anomaly_rate: snapshot.phone_anomaly_rate ?? null,
        },
      },
    );
  }
}

export function assertMonthFormat(value: unknown, label: string): YearMonth {
  if (typeof value !== 'string' || !YEAR_MONTH_RE.test(value)) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', `${label} 必须是 YYYY-MM 格式`);
  }
  return value;
}

export function monthIndex(ym: YearMonth): number {
  const match = YEAR_MONTH_RE.exec(ym);
  if (match === null) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', `无效月份：${ym}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  return year * 12 + (month - 1);
}

/** `monthDiff(later, earlier) = later - earlier`（自然月差）。 */
export function monthDiff(later: YearMonth, earlier: YearMonth): number {
  return monthIndex(later) - monthIndex(earlier);
}

export function shiftMonth(ym: YearMonth, deltaMonths: number): YearMonth {
  const idx = monthIndex(ym) + deltaMonths;
  const year = Math.floor(idx / 12);
  const month = (idx % 12) + 1;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function resolveRecallExportDir(
  env: Readonly<Record<string, string | undefined>>,
  deps: {
    readonly explicitDir?: string;
    readonly cwd?: string;
    readonly homedir?: string;
    readonly extraRepoRoots?: readonly string[];
    readonly fs?: RuntimeDbPathFs;
  } = {},
): string {
  const fs = deps.fs ?? DEFAULT_FS;
  const raw = deps.explicitDir ?? env[RECALL_EXPORT_DIR_ENV];
  if (raw === undefined || raw.trim() === '') {
    throw new RecallKernelError(
      'EXPORT_PATH_INVALID',
      `未配置 ${RECALL_EXPORT_DIR_ENV}（或 --export-dir），拒绝输出导出请求`,
    );
  }
  const home = deps.homedir ?? osHomedir();
  const trimmed = raw.trim();
  const expanded =
    trimmed === '~' ? home : trimmed.startsWith('~/') ? join(home, trimmed.slice(2)) : trimmed;
  if (!isAbsolute(expanded)) {
    throw new RecallKernelError(
      'EXPORT_PATH_INVALID',
      `${RECALL_EXPORT_DIR_ENV} 必须是仓库外绝对路径，收到：${JSON.stringify(raw)}`,
    );
  }
  const target = resolve(expanded);
  const repoRoots = [
    ...discoverRepoRoots([MODULE_DIR, deps.cwd ?? process.cwd()], { fs }),
    ...(deps.extraRepoRoots ?? []),
  ];
  try {
    assertRuntimeDbPathOutsideRepositories(target, repoRoots, fs);
    fs.mkdirSync(target, { recursive: true });
  } catch (error) {
    if (error instanceof RecallKernelError) throw error;
    if (error instanceof RuntimeStoreError) {
      throw new RecallKernelError('EXPORT_PATH_INVALID', error.message, { cause: error });
    }
    const reason = error instanceof Error ? error.message : String(error);
    throw new RecallKernelError('EXPORT_PATH_INVALID', `无法创建导出目录：${reason}`, { cause: error });
  }
  return target;
}

/**
 * 确定性 JSON 序列化：与 Python `json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))`
 * 逐字节一致（按 UTF-16/Unicode 字典序排列全部对象键，不因数字键重排）。
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new RecallKernelError('RECALL_INPUT_INVALID', 'JSON 中不允许出现 NaN 或 Infinity');
    }
    return JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : canonicalJson(item))).join(',')}]`;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((k) => record[k] !== undefined)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const parts = keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`);
    return `{${parts.join(',')}}`;
  }
  throw new RecallKernelError('RECALL_INPUT_INVALID', `不支持的 JSON 值类型：${typeof value}`);
}

export function sha256Hex(content: string | Uint8Array): string {
  return createHash('sha256').update(content).digest('hex');
}

export function hmacSha256Hex(key: Uint8Array, messageUtf8: string): string {
  if (key.byteLength !== 32) {
    throw new RecallKernelError(
      'RECALL_INPUT_INVALID',
      `HMAC 密钥长度必须为 32 字节，实际为 ${String(key.byteLength)}`,
    );
  }
  return createHmac('sha256', key).update(messageUtf8, 'utf8').digest('hex');
}
