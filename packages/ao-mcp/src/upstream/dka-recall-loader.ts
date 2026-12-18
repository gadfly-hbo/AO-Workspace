/**
 * DKA `member-recall-2026.12.14` 召回规则加载器（spec §13.1 / R2 + R6.2 原文摘录只读检索）。
 *
 * - 当注入环境变量 `DKA_ROOT`（或 `options.dkaRoot`）时，只读读取 DKA 真实 4 张规则卡片，
 *   解析 YAML frontmatter（兼容 LF / CRLF、`编号`、`口径版本`、`指标名称` / `标题`）
 *   并校验四锚点；路径缺失、文件不可读或版本不符一律 Fail-Closed，绝不静默降级；
 * - 未注入 `DKA_ROOT` 时，返回明确标注 `source: 'synthetic'` 的同构冻结规则集（含合成摘录语料）；
 * - 启用 `includeCardExcerpt` 或 `sectionQuery` 时返回按 `topic` 与关键词检索并脱敏的受控章节摘录，
 *   严禁输出宿主绝对路径、`mk_<64hex>` 或手机号；不启用时输出结构保持 100% 向后兼容。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deepFreeze } from '../schemas/upstream.js';
import { UpstreamReadonlyError } from './security.js';

export const DKA_ROOT_ENV = 'DKA_ROOT';
export const DKA_RECALL_TAG = 'member-recall-2026.12.14';
export const DKA_EXCERPT_DEFAULT_MAX_CHARS = 4000;
export const DKA_EXCERPT_MIN_MAX_CHARS = 200;
export const DKA_EXCERPT_MAX_MAX_CHARS = 16000;
export const DKA_EXCERPT_MAX_QUERY_LENGTH = 120;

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

export interface DkaCardExcerpt {
  readonly entry_id: string;
  readonly version: string;
  readonly title: string;
  readonly file: string;
  readonly section_heading: string;
  readonly content: string;
  readonly truncated: boolean;
}

export interface DkaCardExcerptMeta {
  readonly source: 'real' | 'synthetic';
  readonly topic: DkaRecallTopic;
  readonly query: string | null;
  readonly matched_section_count: number;
  readonly returned_section_count: number;
  readonly total_chars: number;
  readonly max_chars: number;
  readonly truncated: boolean;
}

export interface DkaRecallLoaderFs {
  readonly readFileSync: (path: string, encoding: 'utf8') => string;
}

export interface DkaRecallLoaderOptions {
  readonly dkaRoot?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fs?: DkaRecallLoaderFs;
  readonly topic?: DkaRecallTopic;
  readonly includeCardExcerpt?: boolean;
  readonly sectionQuery?: string;
  readonly maxChars?: number;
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
  readonly card_excerpts?: readonly DkaCardExcerpt[];
  readonly excerpt_meta?: DkaCardExcerptMeta;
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

const TOPIC_ENTRY_IDS: Readonly<Record<DkaRecallTopic, readonly string[]>> = Object.freeze({
  all: Object.freeze(['12-01-04', '12-01-05', '12-01-06', '14-03']),
  origin_matrix: Object.freeze(['12-01-04']),
  dormant_pool: Object.freeze(['12-01-05']),
  anomaly_governance: Object.freeze(['12-01-05']),
  review_eval: Object.freeze(['12-01-06']),
  acceptance_cases: Object.freeze(['14-03']),
});

/** 未注入 DKA_ROOT 时使用的同构合成卡片正文（明确标注 source: 'synthetic'）。 */
const SYNTHETIC_CARD_BODIES: Readonly<Record<string, string>> = Object.freeze({
  '12-01-04': [
    '## 业务定义与经营用途',
    '按「统计月消费活跃会员的最近一次历史消费月」进行互斥来源分段，拆解老客月活盘子的纯新客、近期回流与起点前历史结构。',
    '',
    '## 计算口径与依赖',
    '### 2. 最近月互斥归属',
    '以统计月 `T` 之前最近一次可见消费活跃月 `L_prev` 归属唯一历史月列；同月多次消费或跨门店消费按单一去重会员归属。',
    '',
    '### 3. 纯新客（当月）双条件',
    '同时满足「当月消费活跃」且「首次下单日期落入当月（无当月以前历史活跃记录）」才归入纯新客；首单日早于统计月或首单月缺活跃须触发 Fail-Closed 护栏。',
    '',
    '### 5. 行恒等式与占比',
    '当月消费活跃会员总人数 = 纯新客 + 起点前历史 + 逐月回流人数之和；JSON 序列化省略 `count=0` 列，Markdown 汇报按需显示零值。',
  ].join('\n'),
  '12-01-05': [
    '## 事实',
    '### 1. 距最近消费月数 `R`',
    '令 `T` 为统计月、`L(m)` 为会员最近一次可见消费活跃月，则 `R(m,T) = 自然月差(L(m), T)`。当月活跃记为 `R=0`，上一自然月活跃记为 `R=1`，月份差不按 30 天折算。',
    '',
    '### 2. 五个互斥周期桶',
    '- `0–3M 活跃`：`0 ≤ R ≤ 3`，当前仍处活跃观察范围。',
    '- `4–6M 预警`：`4 ≤ R ≤ 6`，已越过活跃上限，进入预警。',
    '- `7–12M 浅沉睡`：`7 ≤ R ≤ 12`，中等时长未消费。',
    '- `13–24M 深沉睡`：`13 ≤ R ≤ 24`，长时间未消费（含 `R=24`）。',
    '- `24M+ 超长沉默`：`R ≥ 25`，超过 24 个月未消费。',
    '五桶必须互斥并穷尽所有可判定会员；覆盖不足时单列待核，不得把不可见历史当作无消费。',
    '',
    '### 3. 与既有 90 天购买沉睡的关系',
    '本条是按自然月差 `R` 划分的月度周期桶规则，不替代「90 天无有效购买」沉睡规则；两者的时间粒度、有效购买前提与用途不同，不得混用名称或结果。',
    '',
    '## 高频高活与流失临界预警',
    '### 1. 高频高活',
    '采用两档活跃度分层：`high_freq_active`（高频高活）与 `other_member`（其他会员），用于区分高频核心客与普通会员回流表现。',
    '',
    '### 2. 流失临界预警',
    '聚焦 `R=3`（B0→B1）、`R=6`（B1→B2）、`R=12`（B2→B3）跨桶临界人群，提示门店提前干预。',
    '',
    '## 高频异常号人工治理',
    '### 1. 默认候选与运行值',
    '默认候选异常阈值为月活/频次阈值 `11`；一期采用保守默认策略（仅只读识别候选，不自动剔除任何会员）。',
  ].join('\n'),
  '12-01-06': [
    '## 分层随机对照',
    '圈选发单阶段须保留不少于 `20%`（`holdout_ratio >= 0.2`）的分层随机对照组（同一批 `seed` 可复现），对照组严禁进入任何触达导出文件。',
    '',
    '## 回流与增量计算',
    '受控指标白名单仅限：`member_count`、`recall_rate`、`incremental_recall_rate`、`returned_member_count`、`prior_pool_count`。严禁推算金额、客单价、退款或发券 ROI。',
    '',
    '## 动态分层样本量',
    '采用 `alpha=0.05`、`power=0.8`、`MDE=5pp` 动态计算决策级样本量门槛；样本量不足时明确标注探索性结论。',
  ].join('\n'),
  '14-03': [
    '## C05 五桶边界与超长沉默回流',
    '验证 `R=24` 归入 `B3（13–24M 深沉睡）`、`R=25` 归入 `B4（24M+ 超长沉默）`，且回流率分母固定按上月末存量池计算。',
    '',
    '## C12 能力、质量与触达护栏',
    '验证 `transaction_amount` / `refund` / `coupon_redemption` 缺口阻断 ROI 推算、`holdout >= 0.2` 与人工终审页签核门禁。',
    '',
    '## C13 EZR 固定起点、留空与首单缺失护栏',
    '验证早于首单月活跃或首单月缺活跃行在输出前 Fail-Closed 阻断，并保证当月与未来月份单元格留空不填 `0`。',
  ].join('\n'),
});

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

function splitFrontmatterAndBody(
  text: string,
  filePath: string,
): { readonly fields: Readonly<Record<string, string>>; readonly body: string } {
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      `DKA 卡片缺少 YAML frontmatter 起始边界：${filePath}`,
    );
  }
  const fields: Record<string, string> = {};
  let endIdx = -1;
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (line.trim() === '---') {
      endIdx = i;
      break;
    }
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0 || line.startsWith(' ') || line.startsWith('\t')) continue;
    const key = line.slice(0, colonIdx).trim();
    const val = line.slice(colonIdx + 1).trim();
    if (key !== '') fields[key] = val;
  }
  if (endIdx < 0) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      `DKA 卡片 YAML frontmatter 未闭合：${filePath}`,
    );
  }
  return {
    fields,
    body: lines.slice(endIdx + 1).join('\n'),
  };
}

interface ParsedCardSection {
  readonly entry_id: string;
  readonly version: string;
  readonly title: string;
  readonly file: string;
  readonly section_heading: string;
  readonly content: string;
  readonly order: number;
}

function sanitizeExcerptText(text: string): string {
  return text
    .replace(/mk_[0-9a-f]{64}/gi, '[REDACTED_KEY]')
    .replace(/(?<![\d.])1[3-9]\d{9}(?!\d)/g, '[REDACTED_PHONE]')
    .replace(/(?<!\d)1[3-9]\d[-.\s]\d{4}[-.\s]\d{4}(?!\d)/g, '[REDACTED_PHONE]');
}

function parseCardSections(
  body: string,
  meta: Omit<ParsedCardSection, 'section_heading' | 'content' | 'order'>,
  startOrder: number,
): { readonly sections: ParsedCardSection[]; readonly nextOrder: number } {
  const sections: ParsedCardSection[] = [];
  let order = startOrder;
  let currentH2 = '';
  let currentHeading = '';
  let buffer: string[] = [];
  let inFence = false;

  const flush = (): void => {
    const trimmed = buffer.join('\n').trim();
    if (trimmed !== '' && currentHeading !== '') {
      sections.push({
        ...meta,
        section_heading: sanitizeExcerptText(currentHeading),
        content: sanitizeExcerptText(trimmed),
        order,
      });
      order += 1;
    }
    buffer = [];
  };

  for (const rawLine of body.split(/\r?\n/)) {
    const lineTrim = rawLine.trim();
    if (lineTrim.startsWith('```')) {
      inFence = !inFence;
      buffer.push(rawLine);
      continue;
    }
    if (!inFence) {
      const h2Match = /^##\s+(.+?)\s*$/.exec(rawLine);
      if (h2Match !== null) {
        flush();
        currentH2 = h2Match[1]!.trim();
        currentHeading = currentH2;
        continue;
      }
      const h3Match = /^###\s+(.+?)\s*$/.exec(rawLine);
      if (h3Match !== null) {
        flush();
        const h3 = h3Match[1]!.trim();
        currentHeading = currentH2 !== '' ? `${currentH2} / ${h3}` : h3;
        continue;
      }
    }
    if (currentHeading !== '' || lineTrim !== '') {
      if (currentHeading === '') currentHeading = '概述';
      buffer.push(rawLine);
    }
  }
  flush();

  return { sections, nextOrder: order };
}

function normalizeSearchText(text: string): string {
  return text.toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
}

function selectCardExcerpts(input: {
  readonly sections: readonly ParsedCardSection[];
  readonly topic: DkaRecallTopic;
  readonly query: string | null;
  readonly maxChars: number;
  readonly source: 'real' | 'synthetic';
}): { readonly card_excerpts: readonly DkaCardExcerpt[]; readonly excerpt_meta: DkaCardExcerptMeta } {
  const allowedEntries = new Set(TOPIC_ENTRY_IDS[input.topic]);
  const topicSections = input.sections.filter((s) => allowedEntries.has(s.entry_id));

  let ranked: ParsedCardSection[];
  if (input.query !== null) {
    const normQuery = normalizeSearchText(input.query);
    const compactFull = normQuery.replace(/\s+/g, '');
    const terms = normQuery.split(' ').filter((t) => t !== '');

    const scored: { readonly section: ParsedCardSection; readonly allTermsMatched: boolean; readonly score: number }[] = [];
    for (const s of topicSections) {
      const normHeading = normalizeSearchText(s.section_heading);
      const normContent = normalizeSearchText(s.content);
      const compactHeading = normHeading.replace(/\s+/g, '');
      const compactContent = normContent.replace(/\s+/g, '');
      const entryIdLower = s.entry_id.toLowerCase();

      let matchedTerms = 0;
      let score = 0;
      for (const term of terms) {
        const inHeading = compactHeading.includes(term) || entryIdLower === term;
        const inContent = compactContent.includes(term);
        if (inHeading || inContent) {
          matchedTerms += 1;
          score += 10 + (inHeading ? 6 : 0) + (inContent ? 2 : 0);
        }
      }
      if (matchedTerms === 0) continue;
      if (compactHeading.includes(compactFull)) score += 25;
      if (compactContent.includes(compactFull)) score += 15;
      scored.push({
        section: s,
        allTermsMatched: matchedTerms === terms.length,
        score,
      });
    }

    scored.sort((a, b) => {
      if (a.allTermsMatched !== b.allTermsMatched) return a.allTermsMatched ? -1 : 1;
      if (b.score !== a.score) return b.score - a.score;
      return a.section.order - b.section.order;
    });
    ranked = scored.map((item) => item.section);
  } else {
    const nonTrace = topicSections.filter(
      (s) => s.section_heading !== '溯源' && !s.section_heading.startsWith('溯源 /'),
    );
    if (input.topic === 'anomaly_governance') {
      const priorityRe = /高频|异常|边界|护栏/;
      const prioritized = nonTrace.filter((s) => priorityRe.test(s.section_heading));
      const rest = nonTrace.filter((s) => !priorityRe.test(s.section_heading));
      ranked = [...prioritized, ...rest];
    } else {
      ranked = nonTrace;
    }
  }

  const matchedSectionCount = ranked.length;
  const notice = '\n…（已按 max_chars 截断，可传更精准的 section_query 缩小范围）';
  const excerpts: DkaCardExcerpt[] = [];
  let totalChars = 0;
  let anyTruncated = false;

  for (const s of ranked) {
    const remaining = input.maxChars - totalChars;
    if (remaining <= 0) {
      anyTruncated = true;
      break;
    }
    if (s.content.length <= remaining) {
      excerpts.push({
        entry_id: s.entry_id,
        version: s.version,
        title: s.title,
        file: s.file,
        section_heading: s.section_heading,
        content: s.content,
        truncated: false,
      });
      totalChars += s.content.length;
    } else {
      if (excerpts.length === 0 || remaining >= 120) {
        const availableBody = Math.max(1, remaining - notice.length);
        const sliced =
          remaining > notice.length + 20
            ? `${s.content.slice(0, availableBody)}${notice}`
            : s.content.slice(0, remaining);
        excerpts.push({
          entry_id: s.entry_id,
          version: s.version,
          title: s.title,
          file: s.file,
          section_heading: s.section_heading,
          content: sliced,
          truncated: true,
        });
        totalChars += sliced.length;
      }
      anyTruncated = true;
      break;
    }
  }

  return {
    card_excerpts: excerpts,
    excerpt_meta: {
      source: input.source,
      topic: input.topic,
      query: input.query,
      matched_section_count: matchedSectionCount,
      returned_section_count: excerpts.length,
      total_chars: totalChars,
      max_chars: input.maxChars,
      truncated: anyTruncated,
    },
  };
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

function validateExcerptOptions(options: DkaRecallLoaderOptions): {
  readonly wantExcerpts: boolean;
  readonly query: string | null;
  readonly maxChars: number;
} {
  if (options.includeCardExcerpt !== undefined && typeof options.includeCardExcerpt !== 'boolean') {
    throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', 'include_card_excerpt 必须是布尔值');
  }
  let query: string | null = null;
  if (options.sectionQuery !== undefined) {
    if (typeof options.sectionQuery !== 'string') {
      throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', 'section_query 必须是字符串');
    }
    const trimmed = options.sectionQuery.trim();
    if (trimmed === '' || trimmed.length > DKA_EXCERPT_MAX_QUERY_LENGTH) {
      throw new UpstreamReadonlyError(
        'UPSTREAM_INPUT_INVALID',
        `section_query 必须为 1–${DKA_EXCERPT_MAX_QUERY_LENGTH} 字符的非空白字符串`,
      );
    }
    query = trimmed;
  }
  let maxChars = DKA_EXCERPT_DEFAULT_MAX_CHARS;
  if (options.maxChars !== undefined) {
    if (
      typeof options.maxChars !== 'number' ||
      !Number.isInteger(options.maxChars) ||
      options.maxChars < DKA_EXCERPT_MIN_MAX_CHARS ||
      options.maxChars > DKA_EXCERPT_MAX_MAX_CHARS
    ) {
      throw new UpstreamReadonlyError(
        'UPSTREAM_INPUT_INVALID',
        `max_chars 必须是 ${DKA_EXCERPT_MIN_MAX_CHARS}–${DKA_EXCERPT_MAX_MAX_CHARS} 之间的整数`,
      );
    }
    maxChars = options.maxChars;
  }
  const wantExcerpts = options.includeCardExcerpt === true || query !== null;
  return { wantExcerpts, query, maxChars };
}

/** 加载 DKA `member-recall-2026.12.14` 召回规则（真实卡片或明确合成回退，可选附带原文章节摘录）。 */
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
  const { wantExcerpts, query, maxChars } = validateExcerptOptions(options);

  const rawRoot = options.dkaRoot ?? options.env?.[DKA_ROOT_ENV];
  if (rawRoot === undefined) {
    const anchors: DkaCardAnchor[] = CARD_SPECS.map((spec) => ({
      entry_id: spec.entry_id,
      version: spec.expected_version,
      title: spec.fallback_title,
      file: spec.relative_path,
    }));
    let excerptPayload:
      | { readonly card_excerpts: readonly DkaCardExcerpt[]; readonly excerpt_meta: DkaCardExcerptMeta }
      | undefined;
    if (wantExcerpts) {
      const allSections: ParsedCardSection[] = [];
      let order = 0;
      for (const spec of CARD_SPECS) {
        const body = SYNTHETIC_CARD_BODIES[spec.entry_id] ?? '';
        const parsed = parseCardSections(
          body,
          {
            entry_id: spec.entry_id,
            version: spec.expected_version,
            title: spec.fallback_title,
            file: spec.relative_path,
          },
          order,
        );
        allSections.push(...parsed.sections);
        order = parsed.nextOrder;
      }
      excerptPayload = selectCardExcerpts({
        sections: allSections,
        topic,
        query,
        maxChars,
        source: 'synthetic',
      });
    }
    return deepFreeze({
      dka_tag: DKA_RECALL_TAG,
      source: 'synthetic',
      anchors,
      rules: buildRulesBody(topic, 13),
      ...(excerptPayload ?? {}),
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
  const allSections: ParsedCardSection[] = [];
  let order = 0;
  let acceptanceCaseCount = 13;

  for (const spec of CARD_SPECS) {
    const fullPath = join(root, spec.relative_path);
    let text: string;
    try {
      text = fs.readFileSync(fullPath, 'utf8');
    } catch (error) {
      throw new UpstreamReadonlyError(
        'UPSTREAM_INPUT_INVALID',
        `无法读取 DKA 召回卡片：${spec.relative_path}`,
        { cause: error },
      );
    }
    const { fields: fm, body } = splitFrontmatterAndBody(text, spec.relative_path);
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
      const matchedCases = body.match(/^##\s+C\d{2}\b/gm);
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
    if (wantExcerpts) {
      const parsed = parseCardSections(
        body,
        {
          entry_id: entryId,
          version,
          title,
          file: spec.relative_path,
        },
        order,
      );
      allSections.push(...parsed.sections);
      order = parsed.nextOrder;
    }
  }

  const excerptPayload = wantExcerpts
    ? selectCardExcerpts({
        sections: allSections,
        topic,
        query,
        maxChars,
        source: 'real',
      })
    : undefined;

  return deepFreeze({
    dka_tag: DKA_RECALL_TAG,
    source: 'real',
    anchors,
    rules: buildRulesBody(topic, acceptanceCaseCount),
    ...(excerptPayload ?? {}),
  });
}
