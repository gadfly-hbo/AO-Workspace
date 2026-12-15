/**
 * DKA `member-recall-2026.12.14` 召回规则加载器（spec §13.1 / R2）。
 *
 * - 当注入环境变量 `DKA_ROOT`（或 `options.dkaRoot`）时，只读读取 DKA 真实 4 张规则卡片，
 *   解析 YAML frontmatter（兼容 LF / CRLF、`编号`、`口径版本`、`指标名称` / `标题`）
 *   并校验四锚点；路径缺失、文件不可读或版本不符一律 Fail-Closed，绝不静默降级；
 * - 未注入 `DKA_ROOT` 时，返回明确标注 `source: 'synthetic'` 的同构冻结规则集。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deepFreeze } from '../schemas/upstream.js';
import { UpstreamReadonlyError } from './security.js';

export const DKA_ROOT_ENV = 'DKA_ROOT';
export const DKA_RECALL_TAG = 'member-recall-2026.12.14';

export type DkaRecallTopic =
  | 'all'
  | 'origin_matrix'
  | 'dormant_pool'
  | 'anomaly_governance'
  | 'review_eval'
  | 'acceptance_cases';

export interface DkaCardAnchor {
  readonly entry_id: string;
  readonly version: string;
  readonly title: string;
  readonly file: string;
}

export interface DkaRecallLoaderFs {
  readonly readFileSync: (path: string, encoding: 'utf8') => string;
}

export interface DkaRecallLoaderOptions {
  readonly dkaRoot?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fs?: DkaRecallLoaderFs;
  readonly topic?: DkaRecallTopic;
}

export interface DkaRecallRulesOutput {
  readonly dka_tag: string;
  readonly source: 'real' | 'synthetic';
  readonly anchors: readonly DkaCardAnchor[];
  readonly rules: {
    readonly topic: DkaRecallTopic;
    readonly dormancy_buckets: readonly {
      readonly bucket: string;
      readonly min_r: number;
      readonly max_r: number | null;
      readonly label: string;
    }[];
    readonly activity_tiers: readonly ['high_freq_active', 'other_member'];
    readonly default_anomaly_threshold: number;
    readonly holdout_ratio_min: number;
    readonly allowlisted_metrics: readonly string[];
    readonly count_zero_serialization: {
      readonly json: 'omit';
      readonly markdown: 'show_zero_on_demand';
    };
    readonly first_order_guardrail: string;
    readonly dynamic_sample_size: {
      readonly alpha: number;
      readonly power: number;
      readonly min_detectable_lift_pp: number;
    };
    readonly acceptance_case_count: number;
  };
}

interface CardSpec {
  readonly entry_id: string;
  readonly expected_version: string;
  readonly fallback_title: string;
  readonly relative_path: string;
}

const CARD_SPECS: readonly CardSpec[] = Object.freeze([
  Object.freeze({
    entry_id: '12-01-04',
    expected_version: 'v0.2',
    fallback_title: '老会员来源全周期分段口径',
    relative_path: ['10-领域知识产线', '12-通用领域包', '12-01-04 老会员来源全周期分段口径.md'].join('/'),
  }),
  Object.freeze({
    entry_id: '12-01-05',
    expected_version: 'v0.1',
    fallback_title: '沉睡存量池与高频治理规则',
    relative_path: ['10-领域知识产线', '12-通用领域包', '12-01-05 沉睡存量池与高频治理规则.md'].join('/'),
  }),
  Object.freeze({
    entry_id: '12-01-06',
    expected_version: 'v0.1',
    fallback_title: '召回效果评估口径',
    relative_path: ['10-领域知识产线', '12-通用领域包', '12-01-06 召回效果评估口径.md'].join('/'),
  }),
  Object.freeze({
    entry_id: '14-03',
    expected_version: 'v0.2',
    fallback_title: '老客复购召回验收用例库',
    relative_path: ['10-领域知识产线', '14-诊断探针与验收用例', '14-03 老客复购召回验收用例库.md'].join('/'),
  }),
]);

const DEFAULT_FS: DkaRecallLoaderFs = Object.freeze({
  readFileSync: (path: string, encoding: 'utf8'): string => readFileSync(path, encoding),
});

const TOPICS: readonly DkaRecallTopic[] = [
  'all',
  'origin_matrix',
  'dormant_pool',
  'anomaly_governance',
  'review_eval',
  'acceptance_cases',
];

function parseFrontmatter(text: string, filePath: string): Readonly<Record<string, string>> {
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      `DKA 卡片缺少 YAML frontmatter 起始边界：${filePath}`,
    );
  }
  const fields: Record<string, string> = {};
  let closed = false;
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (line.trim() === '---') {
      closed = true;
      break;
    }
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0 || line.startsWith(' ') || line.startsWith('\t')) continue;
    const key = line.slice(0, colonIdx).trim();
    const val = line.slice(colonIdx + 1).trim();
    if (key !== '') fields[key] = val;
  }
  if (!closed) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      `DKA 卡片 YAML frontmatter 未闭合：${filePath}`,
    );
  }
  return fields;
}

function buildRulesBody(topic: DkaRecallTopic, acceptanceCaseCount: number): DkaRecallRulesOutput['rules'] {
  return {
    topic,
    dormancy_buckets: [
      { bucket: 'B0', min_r: 0, max_r: 3, label: '0–3M 活跃' },
      { bucket: 'B1', min_r: 4, max_r: 6, label: '4–6M 预警' },
      { bucket: 'B2', min_r: 7, max_r: 12, label: '7–12M 浅沉睡' },
      { bucket: 'B3', min_r: 13, max_r: 24, label: '13–24M 深沉睡（R=24 归 B3）' },
      { bucket: 'B4', min_r: 25, max_r: null, label: '24M+ 超长沉默（R>=25 归 B4）' },
    ],
    activity_tiers: ['high_freq_active', 'other_member'],
    default_anomaly_threshold: 11,
    holdout_ratio_min: 0.2,
    allowlisted_metrics: [
      'member_count',
      'recall_rate',
      'incremental_recall_rate',
      'returned_member_count',
      'prior_pool_count',
    ],
    count_zero_serialization: {
      json: 'omit',
      markdown: 'show_zero_on_demand',
    },
    first_order_guardrail: '输出前 Fail-Closed 阻断，first_order_conflict/missing 单列待核或阻断',
    dynamic_sample_size: {
      alpha: 0.05,
      power: 0.8,
      min_detectable_lift_pp: 5,
    },
    acceptance_case_count: acceptanceCaseCount,
  };
}

/** 加载 DKA `member-recall-2026.12.14` 召回规则（真实卡片或明确合成回退）。 */
export function loadDkaRecallRules(
  options: DkaRecallLoaderOptions = {},
): DkaRecallRulesOutput {
  const topic = options.topic ?? 'all';
  if (!TOPICS.includes(topic)) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      `topic 必须是 ${TOPICS.join(' / ')} 之一；实际收到 ${JSON.stringify(topic)}`,
    );
  }

  const rawRoot = options.dkaRoot ?? options.env?.[DKA_ROOT_ENV];
  if (rawRoot === undefined) {
    return deepFreeze({
      dka_tag: DKA_RECALL_TAG,
      source: 'synthetic',
      anchors: CARD_SPECS.map((spec) => ({
        entry_id: spec.entry_id,
        version: spec.expected_version,
        title: spec.fallback_title,
        file: spec.relative_path,
      })),
      rules: buildRulesBody(topic, 13),
    });
  }

  const root = rawRoot.trim();
  if (root === '') {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      `${DKA_ROOT_ENV} 不能为空白字符串`,
    );
  }

  const fs = options.fs ?? DEFAULT_FS;
  const anchors: DkaCardAnchor[] = [];
  let acceptanceCaseCount = 13;

  for (const spec of CARD_SPECS) {
    const fullPath = join(root, spec.relative_path);
    let text: string;
    try {
      text = fs.readFileSync(fullPath, 'utf8');
    } catch (error) {
      throw new UpstreamReadonlyError(
        'UPSTREAM_INPUT_INVALID',
        `无法读取 DKA 召回卡片：${fullPath}`,
        { cause: error },
      );
    }
    const fm = parseFrontmatter(text, fullPath);
    const entryId = fm['编号'];
    const version = fm['口径版本'];
    const title = fm['指标名称'] ?? fm['标题'] ?? spec.fallback_title;
    if (entryId !== spec.entry_id || version !== spec.expected_version) {
      throw new UpstreamReadonlyError(
        'UPSTREAM_INPUT_INVALID',
        `DKA 卡片版本锚点不符（${spec.relative_path}）：期望 ${spec.entry_id}+${spec.expected_version}，实际 ${String(entryId)}+${String(version)}`,
      );
    }
    if (spec.entry_id === '14-03') {
      const matchedCases = text.match(/^##\s+C\d{2}\b/gm);
      if (matchedCases && matchedCases.length > 0) {
        acceptanceCaseCount = matchedCases.length;
      }
    }
    anchors.push({
      entry_id: entryId,
      version,
      title,
      file: spec.relative_path,
    });
  }

  return deepFreeze({
    dka_tag: DKA_RECALL_TAG,
    source: 'real',
    anchors,
    rules: buildRulesBody(topic, acceptanceCaseCount),
  });
}
