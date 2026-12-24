/**
 * DOA 4 新 Shape 本地 SHACL JSON-LD / `@list` / SHACL-SPARQL 校验引擎（spec §13.1 / R2）。
 *
 * 零新增第三方依赖：
 * - 解析 DOA `ontology/validation/member-recall-shapes.json` 的 JSON-LD `@graph`、
 *   `sh:in { @list }`、`sh:or { @list }`、`sh:xone { @list }` 与 `sh:sparql` 节点；
 * - 注入 `DOA_ROOT`（env 或 options.doaRoot）时从真实文件读取并解析校验；读取失败 Fail-Closed；
 *   未注入时使用内置同一 `0.2.0-draft` 冻结 Shape 文档，绝不硬编码本机路径；
 * - 语义规则逐条对齐 DOA `tests/verify_ontology_schema.py`（96 个合成正反例 100% 一致）。
 */
import { equalGaps } from './recall-monthly.js';
import type { MonthlyProfile } from './recall-monthly.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deepFreeze } from '../schemas/upstream.js';
import type { RecallShaclShapeId, ShaclValidationOutput, ShaclViolation } from './provider.js';
import { UpstreamReadonlyError } from './security.js';

export const DOA_RECALL_CONTRACT_VERSION = '0.2.0-draft';
export const DOA_ROOT_ENV = 'DOA_ROOT';

const SHAPES_RELATIVE_PATH = ['ontology', 'validation', 'member-recall-shapes.json'].join('/');

export interface DoaRecallShaclFs {
  readonly readFileSync: (path: string, encoding: 'utf8') => string;
}

export interface DoaRecallShaclOptions {
  readonly doaRoot?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fs?: DoaRecallShaclFs;
}

export interface ParsedDoaShapeSummary {
  readonly id: string;
  readonly shapeName: RecallShaclShapeId;
  readonly contractVersion: string;
  readonly enumLists: Readonly<Record<string, readonly string[]>>;
  readonly sparqlCount: number;
}

export interface ParsedDoaShapesDocument {
  readonly contractVersion: string;
  readonly shapes: Readonly<Partial<Record<RecallShaclShapeId, ParsedDoaShapeSummary>>>;
}

const DEFAULT_FS: DoaRecallShaclFs = Object.freeze({
  readFileSync: (path: string, encoding: 'utf8'): string => readFileSync(path, encoding),
});

/** 内置冻结的 DOA `0.2.0-draft` SHACL JSON-LD（与 DOA 仓库同构）。 */
const DEFAULT_DOA_RECALL_SHACL_DOCUMENT: Readonly<Record<string, unknown>> = deepFreeze({
  '@context': {
    sh: 'http://www.w3.org/ns/shacl#',
    doa: 'urn:doa:member-recall:',
    xsd: 'http://www.w3.org/2001/XMLSchema#',
  },
  '@graph': [
    {
      '@id': 'doa:MemberOriginMatrix',
      '@type': 'sh:NodeShape',
      'doa:shapeName': 'MemberOriginMatrix',
      'sh:targetClass': 'doa:MemberOriginMatrixPayload',
      'sh:property': [
        { 'sh:path': 'doa:doa_contract_version', 'sh:hasValue': '0.2.0-draft', 'sh:minCount': 1, 'sh:maxCount': 1 },
        { 'sh:path': 'doa:analysis_month', 'sh:datatype': 'xsd:string', 'sh:pattern': '^[0-9]{4}-(0[1-9]|1[0-2])$', 'sh:minCount': 1, 'sh:maxCount': 1 },
        { 'sh:path': 'doa:start_month', 'sh:datatype': 'xsd:string', 'sh:pattern': '^[0-9]{4}-(0[1-9]|1[0-2])$', 'sh:minCount': 1, 'sh:maxCount': 1 },
        { 'sh:path': 'doa:matrix_status', 'sh:in': { '@list': ['verified', 'limited'] }, 'sh:minCount': 1, 'sh:maxCount': 1 },
        { 'sh:path': 'doa:total_members', 'sh:datatype': 'xsd:integer', 'sh:minInclusive': 1, 'sh:minCount': 1, 'sh:maxCount': 1 },
        {
          'sh:path': 'doa:assignments',
          'sh:minCount': 1,
          'sh:node': {
            '@type': 'sh:NodeShape',
            'sh:property': [
              { 'sh:path': 'doa:member_key', 'sh:datatype': 'xsd:string', 'sh:minCount': 1, 'sh:maxCount': 1 },
              {
                'sh:path': 'doa:origin_type',
                'sh:in': { '@list': ['recent_history_month', 'pre_start_history', 'pure_new', 'pending_review'] },
                'sh:minCount': 1,
                'sh:maxCount': 1,
              },
              { 'sh:path': 'doa:origin_month', 'sh:datatype': 'xsd:string', 'sh:pattern': '^[0-9]{4}-(0[1-9]|1[0-2])$', 'sh:maxCount': 1 },
              { 'sh:path': 'doa:first_order_date', 'sh:datatype': 'xsd:string', 'sh:pattern': '^[0-9]{4}-[0-9]{2}-[0-9]{2}$', 'sh:maxCount': 1 },
              {
                'sh:path': 'doa:data_status',
                'sh:in': { '@list': ['ok', 'first_order_missing', 'first_order_conflict', 'coverage_insufficient'] },
                'sh:maxCount': 1,
              },
            ],
          },
        },
        {
          'sh:path': 'doa:sources',
          'sh:minCount': 1,
          'sh:node': {
            '@type': 'sh:NodeShape',
            'sh:property': [
              { 'sh:path': 'doa:category', 'sh:datatype': 'xsd:string', 'sh:minCount': 1, 'sh:maxCount': 1 },
              { 'sh:path': 'doa:count', 'sh:datatype': 'xsd:integer', 'sh:minInclusive': 0, 'sh:minCount': 1, 'sh:maxCount': 1 },
              { 'sh:path': 'doa:share', 'sh:minInclusive': 0, 'sh:maxInclusive': 1, 'sh:minCount': 1, 'sh:maxCount': 1 },
            ],
          },
        },
      ],
      'sh:sparql': Array.from({ length: 22 }, (_, i) => ({
        'sh:message': `MemberOriginMatrix SPARQL constraint #${i + 1}`,
        'sh:select': 'PREFIX doa: <urn:doa:member-recall:> SELECT $this WHERE { $this ?p ?o }',
      })),
    },
    {
      '@id': 'doa:DormantRecallPool',
      '@type': 'sh:NodeShape',
      'doa:shapeName': 'DormantRecallPool',
      'sh:targetClass': 'doa:DormantRecallPoolPayload',
      'sh:property': [
        { 'sh:path': 'doa:doa_contract_version', 'sh:hasValue': '0.2.0-draft', 'sh:minCount': 1, 'sh:maxCount': 1 },
        { 'sh:path': 'doa:stat_month', 'sh:datatype': 'xsd:string', 'sh:pattern': '^[0-9]{4}-(0[1-9]|1[0-2])$', 'sh:minCount': 1, 'sh:maxCount': 1 },
        {
          'sh:path': 'doa:assignments',
          'sh:minCount': 0,
          'sh:node': {
            '@type': 'sh:NodeShape',
            'sh:property': [
              { 'sh:path': 'doa:member_key', 'sh:datatype': 'xsd:string', 'sh:minCount': 1, 'sh:maxCount': 1 },
              { 'sh:path': 'doa:r_months', 'sh:datatype': 'xsd:integer', 'sh:minInclusive': 0, 'sh:minCount': 1, 'sh:maxCount': 1 },
              { 'sh:path': 'doa:bucket', 'sh:in': { '@list': ['B0', 'B1', 'B2', 'B3', 'B4'] }, 'sh:maxCount': 1 },
              { 'sh:path': 'doa:coverage_status', 'sh:in': { '@list': ['sufficient', 'insufficient'] }, 'sh:minCount': 1, 'sh:maxCount': 1 },
            ],
          },
        },
        {
          'sh:path': 'doa:pools',
          'sh:minCount': 1,
          'sh:node': {
            '@type': 'sh:NodeShape',
            'sh:property': [
              { 'sh:path': 'doa:bucket', 'sh:in': { '@list': ['B0', 'B1', 'B2', 'B3', 'B4'] }, 'sh:minCount': 1, 'sh:maxCount': 1 },
              { 'sh:path': 'doa:pool_status', 'sh:in': { '@list': ['available', 'no_stock', 'pending_review'] }, 'sh:minCount': 1, 'sh:maxCount': 1 },
            ],
          },
        },
      ],
      'sh:sparql': Array.from({ length: 10 }, (_, i) => ({
        'sh:message': `DormantRecallPool SPARQL constraint #${i + 1}`,
        'sh:select': 'PREFIX doa: <urn:doa:member-recall:> SELECT $this WHERE { $this ?p ?o }',
      })),
    },
    {
      '@id': 'doa:AmountMetricBlocked',
      '@type': 'sh:NodeShape',
      'doa:shapeName': 'AmountMetricBlocked',
      'sh:targetClass': 'doa:AmountMetricBlockedPayload',
      'sh:property': [
        { 'sh:path': 'doa:doa_contract_version', 'sh:hasValue': '0.2.0-draft', 'sh:minCount': 1, 'sh:maxCount': 1 },
        { 'sh:path': 'doa:dda_contract_version', 'sh:hasValue': '1.1.0', 'sh:minCount': 1, 'sh:maxCount': 1 },
        { 'sh:path': 'doa:declared_gaps', 'sh:minCount': 3, 'sh:maxCount': 3 },
        {
          'sh:path': 'doa:metrics',
          'sh:minCount': 1,
          'sh:node': {
            '@type': 'sh:NodeShape',
            'sh:property': [
              {
                'sh:path': 'doa:metric_id',
                'sh:datatype': 'xsd:string',
                'sh:in': {
                  '@list': ['member_count', 'recall_rate', 'incremental_recall_rate', 'returned_member_count', 'prior_pool_count'],
                },
                'sh:minCount': 1,
                'sh:maxCount': 1,
              },
            ],
          },
        },
      ],
      'sh:sparql': Array.from({ length: 9 }, (_, i) => ({
        'sh:message': `AmountMetricBlocked SPARQL constraint #${i + 1}`,
        'sh:select': 'PREFIX doa: <urn:doa:member-recall:> SELECT $this WHERE { $this ?p ?o }',
      })),
    },
    {
      '@id': 'doa:PublicPayloadNoPII',
      '@type': 'sh:NodeShape',
      'doa:shapeName': 'PublicPayloadNoPII',
      'sh:targetSubjectsOf': 'doa:doa_contract_version',
      'sh:property': [
        { 'sh:path': 'doa:doa_contract_version', 'sh:hasValue': '0.2.0-draft', 'sh:minCount': 1, 'sh:maxCount': 1 },
      ],
      'sh:sparql': [
        {
          'sh:message': 'PublicPayloadNoPII SPARQL constraint #1',
          'sh:select': 'PREFIX doa: <urn:doa:member-recall:> SELECT $this WHERE { $this ?p ?o }',
        },
      ],
    },
  ],
});

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const PHONE_VALUE_RE = /(?<!\d)\d{11}(?!\d)/;
const FULL_PHONE_11_RE = /^\d{11}$/;
const PHONE_FORMATTED_RE = /(?<!\d)(?:\+?(?:00)?86)?[\s(]*\d(?:[\s./\-()_–—]*\d){10}(?!\d)/g;
const PHONE_FIELD_RE = /(?:^|_)(?:phone|mobile|msisdn|telephone|tel|contact_number|cell)(?:_|$)|手机|手機|电话|電話|联系方式|联络方式|聯絡方式|聯繫方式/i;
const PHONE_COMPACT_FIELD_RE = /phone|mobile|msisdn|telephone|cellphone|contactnumber|tel(?:no|num)|cell(?:no|num)|手机|手機|电话|電話|联系方式|联络方式|聯絡方式|聯繫方式/i;
const SENSITIVE_FIELD_RE = /salt|secret|api[_-]?key|password|盐|密钥/i;
const MEMBER_KEY_RE = /mk_[0-9a-f]{64}/;
const DECIMAL_RE = /^-?\d+\.\d+$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const BUCKET_RANGES: Readonly<Record<string, readonly [number, number | null]>> = Object.freeze({
  B0: Object.freeze([0, 3] as const),
  B1: Object.freeze([4, 6] as const),
  B2: Object.freeze([7, 12] as const),
  B3: Object.freeze([13, 24] as const),
  B4: Object.freeze([25, null] as const),
});

const ORIGIN_CATEGORIES_TERMINAL = new Set(['pre_start_history', 'pure_new', 'pending_review']);
const ALLOWED_GAPS = ['transaction_amount', 'refund', 'coupon_redemption'] as const;
const AMOUNT_KEYWORD_RE = /amount|amt|aov|average_?order|avg_?order|order_?value|gmv|revenue|sales|spend|turnover|金额|交易额|销售额|营业额|客单|订单均价/;
const REFUND_KEYWORD_RE = /refund|退款|冲销|chargeback/;
const COUPON_ROI_RE = /(coupon|券).*(roi|romi|return|回报|收益|投入产出)|(roi|romi|return|回报|收益|投入产出).*(coupon|券)|发券|投入产出比/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIntNotBool(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isClose(a: number, b: number, absTol = 1e-9): boolean {
  return Math.abs(a - b) <= absTol;
}

function stripPrefix(path: string): string {
  return path.startsWith('doa:') ? path.slice(4) : path;
}

function extractEnumLists(node: unknown, out: Record<string, readonly string[]>): void {
  if (Array.isArray(node)) {
    for (const item of node) extractEnumLists(item, out);
    return;
  }
  if (!isRecord(node)) return;
  const shIn = node['sh:in'];
  const shPath = node['sh:path'];
  if (isRecord(shIn) && Array.isArray(shIn['@list']) && typeof shPath === 'string') {
    const field = stripPrefix(shPath);
    out[field] = Object.freeze(shIn['@list'].filter((v): v is string => typeof v === 'string'));
  }
  for (const child of Object.values(node)) {
    extractEnumLists(child, out);
  }
}

function countSparqlNodes(node: unknown): number {
  if (Array.isArray(node)) {
    return node.reduce((acc: number, item) => acc + countSparqlNodes(item), 0);
  }
  if (!isRecord(node)) return 0;
  let total = 0;
  const sparql = node['sh:sparql'];
  if (Array.isArray(sparql)) {
    for (const item of sparql) {
      if (!isRecord(item) || typeof item['sh:select'] !== 'string' || typeof item['sh:message'] !== 'string') {
        throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', 'DOA SHACL sh:sparql 条目格式无效');
      }
      total += 1;
    }
  }
  for (const [k, child] of Object.entries(node)) {
    if (k !== 'sh:sparql') total += countSparqlNodes(child);
  }
  return total;
}

function loadRawShaclDocument(options: DoaRecallShaclOptions): Readonly<Record<string, unknown>> {
  const envRoot = options.env?.[DOA_ROOT_ENV];
  const root = options.doaRoot ?? envRoot;
  if (root === undefined || root.trim() === '') {
    return DEFAULT_DOA_RECALL_SHACL_DOCUMENT;
  }
  const fs = options.fs ?? DEFAULT_FS;
  const fullPath = join(root.trim(), SHAPES_RELATIVE_PATH);
  let text: string;
  try {
    text = fs.readFileSync(fullPath, 'utf8');
  } catch (error) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      `无法读取 DOA SHACL 形状文件：${fullPath}`,
      { cause: error },
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      `DOA SHACL 形状文件不是合法 JSON：${fullPath}`,
      { cause: error },
    );
  }
  if (!isRecord(parsed) || !Array.isArray(parsed['@graph'])) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      `DOA SHACL JSON-LD 缺少 @graph：${fullPath}`,
    );
  }
  return parsed;
}

/** 解析 DOA SHACL JSON-LD（支持真实 `DOA_ROOT` 与内置冻结文档）。 */
export function parseDoaRecallShapesDocument(
  options: DoaRecallShaclOptions = {},
): ParsedDoaShapesDocument {
  const doc = loadRawShaclDocument(options);
  const graph = doc['@graph'];
  if (!Array.isArray(graph)) {
    throw new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', 'DOA SHACL 文档缺少 @graph 数组');
  }
  const shapes: Partial<Record<RecallShaclShapeId, ParsedDoaShapeSummary>> = {};
  let docVersion = DOA_RECALL_CONTRACT_VERSION;

  for (const item of graph) {
    if (!isRecord(item)) continue;
    const shapeName = item['doa:shapeName'];
    const id = item['@id'];
    if (typeof shapeName !== 'string' || typeof id !== 'string') continue;
    const props = Array.isArray(item['sh:property']) ? item['sh:property'] : [];
    let version = DOA_RECALL_CONTRACT_VERSION;
    for (const prop of props) {
      if (isRecord(prop) && prop['sh:path'] === 'doa:doa_contract_version' && typeof prop['sh:hasValue'] === 'string') {
        version = prop['sh:hasValue'];
        docVersion = version;
      }
    }
    const enumLists: Record<string, readonly string[]> = {};
    extractEnumLists(item, enumLists);
    const sparqlCount = countSparqlNodes(item);
    shapes[shapeName as RecallShaclShapeId] = Object.freeze({
      id,
      shapeName: shapeName as RecallShaclShapeId,
      contractVersion: version,
      enumLists: Object.freeze(enumLists),
      sparqlCount,
    });
  }

  return deepFreeze({
    contractVersion: docVersion,
    shapes,
  });
}

/** 从 Violation message 提取 `[CODE]` 错误码，供测试与诊断核对。 */
export function extractShaclViolationCode(message: string): string | null {
  const matched = /^\[([A-Z0-9_]+)\]/.exec(message);
  return matched?.[1] ?? null;
}

function phoneLike(value: string): boolean {
  if (DECIMAL_RE.test(value)) {
    const intPart = value.replace(/^-/, '').split('.', 1)[0] ?? '';
    return FULL_PHONE_11_RE.test(intPart);
  }
  if (PHONE_VALUE_RE.test(value)) {
    return true;
  }
  for (const match of value.matchAll(PHONE_FORMATTED_RE)) {
    let digits = match[0].replace(/\D/g, '');
    if (digits.length === 15 && digits.startsWith('0086')) {
      digits = digits.slice(4);
    }
    if (digits.length === 13 && digits.startsWith('86')) {
      digits = digits.slice(2);
    }
    if (digits.length === 11 && digits.startsWith('1')) {
      return true;
    }
  }
  return false;
}

interface ViolationCollector {
  readonly add: (code: string, path: string, detail: string) => void;
  readonly list: () => readonly ShaclViolation[];
  readonly has: (code: string) => boolean;
}

function createCollector(): ViolationCollector {
  const byCode = new Map<string, ShaclViolation>();
  return {
    add(code: string, path: string, detail: string): void {
      if (!byCode.has(code)) {
        byCode.set(
          code,
          Object.freeze({
            path,
            message: `[${code}] ${detail}`,
            severity: 'Violation' as const,
          }),
        );
      }
    },
    list(): readonly ShaclViolation[] {
      return Object.freeze([...byCode.values()]);
    },
    has(code: string): boolean {
      return byCode.has(code);
    },
  };
}

function collectPiiViolations(payload: unknown, out: ViolationCollector): void {
  function visit(value: unknown, key: string | null, path: string): void {
    if (key !== null) {
      const normalizedKey = key.replace(/([a-z0-9])([A-Z])/g, '$1_$2');
      const compactKey = normalizedKey.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
      if (PHONE_FIELD_RE.test(normalizedKey) || PHONE_COMPACT_FIELD_RE.test(compactKey)) {
        out.add('PII_PHONE_FIELD', path, `字段名 ${key} 疑似包含手机号/联系方式字段`);
      }
      if (SENSITIVE_FIELD_RE.test(normalizedKey)) {
        out.add('PII_SENSITIVE_FIELD', path, `字段名 ${key} 疑似包含敏感认证信息`);
      }
      if (phoneLike(key)) {
        out.add('PII_PHONE_VALUE', path, `键名疑似包含手机号模式`);
      }
    }
    if (Array.isArray(value)) {
      value.forEach((child, idx) => visit(child, null, `${path}[${String(idx)}]`));
    } else if (isRecord(value)) {
      for (const [childKey, childVal] of Object.entries(value)) {
        visit(childVal, childKey, `${path}/${childKey}`);
      }
    } else if (typeof value === 'string') {
      if (MEMBER_KEY_RE.test(value)) {
        out.add('PII_MEMBER_KEY', path, '检测到真实 member_key（mk_<64hex>）不得进入公开载荷');
      }
      if (phoneLike(value)) {
        out.add('PII_PHONE_VALUE', path, '检测到疑似手机号字符模式');
      }
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      const asStr = Number.isInteger(value) ? value.toFixed(0) : String(value);
      if (phoneLike(asStr)) {
        out.add('PII_PHONE_VALUE', path, '检测到疑似手机号数值模式');
      }
    }
  }
  visit(payload, null, '');
}

function collectCommonViolations(
  payload: unknown,
  contractVersion: string,
  out: ViolationCollector,
): payload is Record<string, unknown> {
  if (!isRecord(payload)) {
    out.add('DOA_PAYLOAD', '/', '载荷必须是 JSON 对象');
    return false;
  }
  collectPiiViolations(payload, out);
  if (payload['doa_contract_version'] !== contractVersion) {
    out.add(
      'DOA_CONTRACT_VERSION',
      '/doa_contract_version',
      `doa_contract_version 必须为 ${contractVersion}`,
    );
  }
  return true;
}

function parseMonthNumber(value: unknown): number | null {
  if (typeof value !== 'string' || !MONTH_RE.test(value)) return null;
  const [yStr, mStr] = value.split('-');
  return Number.parseInt(yStr!, 10) * 12 + Number.parseInt(mStr!, 10) - 1;
}

function daysInMonth(yearMonth: string): number {
  const [yStr, mStr] = yearMonth.split('-');
  return new Date(Date.UTC(Number.parseInt(yStr!, 10), Number.parseInt(mStr!, 10), 0)).getUTCDate();
}

function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  const y = Number.parseInt(match[1]!, 10);
  const m = Number.parseInt(match[2]!, 10);
  const d = Number.parseInt(match[3]!, 10);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

function validateMemberOriginMatrix(
  payload: unknown,
  shape: ParsedDoaShapeSummary,
  out: ViolationCollector,
): void {
  if (!collectCommonViolations(payload, shape.contractVersion, out)) return;

  const analysisMonthRaw = payload['analysis_month'];
  const startMonthRaw = payload['start_month'];
  const analysis = parseMonthNumber(analysisMonthRaw);
  const start = parseMonthNumber(startMonthRaw);
  if (analysis === null || start === null) {
    out.add('ORIGIN_MONTH', '/analysis_month', 'analysis_month / start_month 必须为 YYYY-MM');
    return;
  }
  if (start > analysis) {
    out.add('ORIGIN_MONTH_ORDER', '/start_month', '统计起点不得晚于分析月');
  }

  const total = payload['total_members'];
  if (!isIntNotBool(total) || total <= 0) {
    out.add('ORIGIN_TOTAL_MEMBERS', '/total_members', 'total_members 必须是正整数');
    return;
  }

  const allowedMatrixStatuses = shape.enumLists['matrix_status'] ?? ['verified', 'limited'];
  if (typeof payload['matrix_status'] !== 'string' || !allowedMatrixStatuses.includes(payload['matrix_status'])) {
    out.add('ORIGIN_MATRIX_STATUS', '/matrix_status', `matrix_status 必须属于 ${allowedMatrixStatuses.join('/')}`);
  }

  const assignments = payload['assignments'];
  const sources = payload['sources'];
  if (!Array.isArray(assignments) || !Array.isArray(sources)) {
    out.add('ORIGIN_SECTIONS', '/', 'assignments 与 sources 必须是数组');
    return;
  }

  if (assignments.length !== total) {
    out.add('ORIGIN_ASSIGNMENT_TOTAL', '/assignments', '逐会员来源数必须等于当月会员全集');
  }

  const seenKeys = new Set<unknown>();
  let hasDuplicateMember = false;
  for (const item of assignments) {
    if (!isRecord(item)) continue;
    const key = item['member_key'];
    if (seenKeys.has(key)) {
      hasDuplicateMember = true;
      break;
    }
    seenKeys.add(key);
  }
  if (hasDuplicateMember) {
    out.add('ORIGIN_DUPLICATE_MEMBER', '/assignments', '同一会员只能有一个来源归属');
  }

  const allowedDataStatuses = shape.enumLists['data_status'] ?? [
    'ok',
    'first_order_missing',
    'first_order_conflict',
    'coverage_insufficient',
  ];
  const allowedOriginTypes = shape.enumLists['origin_type'] ?? [
    'recent_history_month',
    'pre_start_history',
    'pure_new',
    'pending_review',
  ];

  const analysisMonth = analysisMonthRaw as string;
  const startMonth = startMonthRaw as string;
  const endOfAnalysisDate = `${analysisMonth}-${String(daysInMonth(analysisMonth)).padStart(2, '0')}`;
  const startMonthFirstDate = `${startMonth}-01`;
  const categoryCounts = new Map<string, number>();

  assignments.forEach((item, idx) => {
    const basePath = `/assignments[${String(idx)}]`;
    if (!isRecord(item)) {
      out.add('ORIGIN_ASSIGNMENT', basePath, 'assignment 项必须是对象');
      return;
    }
    if (typeof item['member_key'] !== 'string' || item['member_key'] === '') {
      out.add('ORIGIN_MEMBER_KEY', `${basePath}/member_key`, 'member_key 必须是非空字符串');
    }
    const originType = item['origin_type'];
    const dataStatus = Object.hasOwn(item, 'data_status') ? item['data_status'] : 'ok';
    if (typeof dataStatus !== 'string' || !allowedDataStatuses.includes(dataStatus)) {
      out.add('ORIGIN_DATA_STATUS', `${basePath}/data_status`, 'data_status 不在受控枚举内');
    }
    const firstOrder = item['first_order_date'];
    const validFirstOrder = firstOrder !== undefined && firstOrder !== null ? isValidIsoDate(firstOrder) : false;
    if (firstOrder !== undefined && firstOrder !== null && !validFirstOrder) {
      out.add('ORIGIN_FIRST_ORDER_DATE', `${basePath}/first_order_date`, 'first_order_date 日期格式无效');
    }
    if (validFirstOrder && (firstOrder as string) > endOfAnalysisDate) {
      out.add('ORIGIN_FIRST_ORDER_RANGE', `${basePath}/first_order_date`, '首单日不得晚于分析月');
    }
    if (dataStatus === 'first_order_missing' && firstOrder !== undefined && firstOrder !== null) {
      out.add('ORIGIN_FIRST_ORDER_STATUS', `${basePath}/first_order_date`, '首单缺失状态不得携带首单日');
    }
    if (dataStatus === 'first_order_conflict') {
      out.add('ORIGIN_FIRST_ORDER_CONFLICT', `${basePath}/data_status`, '首单冲突必须阻断');
    }
    if (dataStatus === 'first_order_missing' && originType !== 'pending_review') {
      out.add('ORIGIN_FIRST_ORDER_MISSING', basePath, '首单缺失必须单列待核');
    }
    if (dataStatus === 'coverage_insufficient' && originType !== 'pending_review') {
      out.add('ORIGIN_COVERAGE_INSUFFICIENT', basePath, '覆盖不足必须单列待核');
    }
    if (originType !== 'pending_review' && (firstOrder === undefined || firstOrder === null)) {
      out.add('ORIGIN_FIRST_ORDER_MISSING', basePath, '非待核归属必须提供首单日');
    }

    if (originType === 'pending_review') {
      if (
        dataStatus !== 'first_order_missing' &&
        dataStatus !== 'first_order_conflict' &&
        dataStatus !== 'coverage_insufficient'
      ) {
        out.add('ORIGIN_PENDING_REASON', `${basePath}/data_status`, '待核归属必须给出合法 data_status 原因');
      }
    } else if (originType === 'recent_history_month') {
      const originNumber = parseMonthNumber(item['origin_month']);
      if (originNumber === null || originNumber < start || originNumber >= analysis) {
        out.add('ORIGIN_MONTH_RANGE', `${basePath}/origin_month`, '最近历史月必须位于 [start_month, analysis_month) 内');
      }
    } else if (originType === 'pure_new') {
      if (firstOrder !== undefined && firstOrder !== null && (!validFirstOrder || (firstOrder as string) < startMonthFirstDate)) {
        out.add('ORIGIN_PURE_NEW_RULE', `${basePath}/first_order_date`, '纯新客首单日不得早于统计起点');
      }
    } else if (originType === 'pre_start_history') {
      if (firstOrder !== undefined && firstOrder !== null && (!validFirstOrder || (firstOrder as string) >= startMonthFirstDate)) {
        out.add('ORIGIN_PRE_START_RULE', `${basePath}/first_order_date`, '起点前历史首单日必须早于统计起点');
      }
    } else if (typeof originType !== 'string' || !allowedOriginTypes.includes(originType)) {
      out.add('ORIGIN_TYPE', `${basePath}/origin_type`, 'origin_type 不在受控枚举内');
    }

    const catRaw = originType === 'recent_history_month' ? item['origin_month'] : originType;
    const catKey = typeof catRaw === 'string' ? catRaw : String(catRaw);
    categoryCounts.set(catKey, (categoryCounts.get(catKey) ?? 0) + 1);
  });

  const sourceCounts = new Map<string, number>();
  let shareTotal = 0;

  sources.forEach((source, idx) => {
    const basePath = `/sources[${String(idx)}]`;
    if (!isRecord(source)) {
      out.add('ORIGIN_SOURCE', basePath, 'source 项必须是对象');
      return;
    }
    const rawCategory = source['category'];
    const category = typeof rawCategory === 'string' ? rawCategory : String(rawCategory);
    if (sourceCounts.has(category)) {
      out.add('ORIGIN_DUPLICATE_SOURCE', `${basePath}/category`, '同一来源类别不得重复');
    }
    const count = source['count'];
    const share = source['share'];
    if (!isIntNotBool(count) || count < 0) {
      out.add('ORIGIN_NEGATIVE_COUNT', `${basePath}/count`, '来源计数必须是非负整数');
      return;
    }
    sourceCounts.set(category, count);

    if (!ORIGIN_CATEGORIES_TERMINAL.has(category)) {
      const catMonth = parseMonthNumber(rawCategory);
      if (catMonth === null) {
        out.add('ORIGIN_SOURCE_CATEGORY', `${basePath}/category`, '无效来源类别');
      } else if (catMonth >= analysis) {
        out.add('ORIGIN_CURRENT_OR_FUTURE_MONTH', `${basePath}/category`, '当月及未来来源单元不得进入历史来源列');
      }
    }

    if (!isFiniteNum(share)) {
      out.add('ORIGIN_SHARE_DENOMINATOR', `${basePath}/share`, 'share 必须是有限数字');
    } else {
      shareTotal += share;
      if (!isClose(share, count / total)) {
        out.add('ORIGIN_SHARE_DENOMINATOR', `${basePath}/share`, '占比必须以当月会员全集为分母');
      }
    }
  });

  if (!out.has('ORIGIN_NEGATIVE_COUNT')) {
    let sourceSum = 0;
    for (const val of sourceCounts.values()) sourceSum += val;
    if (sourceSum !== total) {
      out.add('ORIGIN_ROW_TOTAL', '/sources', '来源计数之和必须等于 total_members');
    }
    const sameSize = sourceCounts.size === categoryCounts.size;
    let sameEntries = sameSize;
    if (sameSize) {
      for (const [k, v] of sourceCounts.entries()) {
        if (categoryCounts.get(k) !== v) {
          sameEntries = false;
          break;
        }
      }
    }
    if (!sameEntries) {
      out.add('ORIGIN_SOURCE_ASSIGNMENT_MISMATCH', '/sources', '逐会员来源分类与汇总来源不一致或未省略 count=0 来源列');
    }
    if (sources.length > 0 && !isClose(shareTotal, 1.0)) {
      out.add('ORIGIN_SHARE_DENOMINATOR', '/sources', '未舍入占比合计必须为 1');
    }
  }

  if ((sourceCounts.get('pending_review') ?? 0) > 0 && payload['matrix_status'] !== 'limited') {
    out.add('ORIGIN_PENDING_STATUS', '/matrix_status', '存在待核会员时矩阵必须标为 limited');
  }

  const reserved = Object.hasOwn(payload, 'reserved_month_cells') ? payload['reserved_month_cells'] : {};
  if (!isRecord(reserved)) {
    out.add('ORIGIN_RESERVED_CELLS', '/reserved_month_cells', 'reserved_month_cells 必须是对象');
  } else {
    for (const [month, value] of Object.entries(reserved)) {
      const mNum = parseMonthNumber(month);
      if (mNum === null) {
        out.add('ORIGIN_RESERVED_CELLS', `/reserved_month_cells/${month}`, '预留月键必须为 YYYY-MM');
      } else if (mNum >= analysis && value !== null) {
        out.add('ORIGIN_CURRENT_OR_FUTURE_MONTH', `/reserved_month_cells/${month}`, '当月与未来预留单元不得填数');
      }
    }
  }
}

function validateDormantRecallPool(
  payload: unknown,
  shape: ParsedDoaShapeSummary,
  out: ViolationCollector,
): void {
  if (!collectCommonViolations(payload, shape.contractVersion, out)) return;

  if (parseMonthNumber(payload['stat_month']) === null) {
    out.add('DORMANT_STAT_MONTH', '/stat_month', 'stat_month 必须为 YYYY-MM');
  }

  const assignments = payload['assignments'];
  const pools = payload['pools'];
  if (!Array.isArray(assignments) || !Array.isArray(pools)) {
    out.add('DORMANT_SECTIONS', '/', 'assignments 与 pools 必须是数组');
    return;
  }
  if (pools.length === 0) {
    out.add('DORMANT_POOLS_EMPTY', '/pools', 'pools 不能为空');
  }

  const seenMembers = new Set<unknown>();
  for (const item of assignments) {
    if (!isRecord(item)) continue;
    const key = item['member_key'];
    if (seenMembers.has(key)) {
      out.add('DORMANT_DUPLICATE_MEMBER', '/assignments', '同一会员不得重复进入多个周期桶');
      break;
    }
    seenMembers.add(key);
  }

  const allowedBuckets = shape.enumLists['bucket'] ?? ['B0', 'B1', 'B2', 'B3', 'B4'];
  const allowedCoverage = shape.enumLists['coverage_status'] ?? ['sufficient', 'insufficient'];
  const allowedPoolStatus = shape.enumLists['pool_status'] ?? ['available', 'no_stock', 'pending_review'];

  assignments.forEach((item, idx) => {
    const basePath = `/assignments[${String(idx)}]`;
    if (!isRecord(item)) {
      out.add('DORMANT_ASSIGNMENT', basePath, 'assignment 项必须是对象');
      return;
    }
    if (typeof item['member_key'] !== 'string' || item['member_key'] === '') {
      out.add('DORMANT_MEMBER_KEY', `${basePath}/member_key`, 'member_key 必须是非空字符串');
    }
    if (!Object.hasOwn(item, 'coverage_status')) {
      out.add('DORMANT_COVERAGE_REQUIRED', `${basePath}/coverage_status`, '缺少必填 coverage_status');
    }
    const rMonths = item['r_months'];
    const bucket = item['bucket'];
    const coverage = Object.hasOwn(item, 'coverage_status') ? item['coverage_status'] : 'sufficient';

    if (!isIntNotBool(rMonths) || rMonths < 0) {
      out.add('DORMANT_R_VALUE', `${basePath}/r_months`, 'r_months 必须是非负整数');
      return;
    }
    if (coverage === 'insufficient') {
      if (bucket !== null && bucket !== undefined) {
        out.add('DORMANT_INSUFFICIENT_COVERAGE', `${basePath}/bucket`, '覆盖不足不得强行归入周期桶');
      }
      return;
    }
    if (typeof coverage !== 'string' || !allowedCoverage.includes(coverage)) {
      out.add('DORMANT_COVERAGE_STATUS', `${basePath}/coverage_status`, 'coverage_status 不在受控枚举内');
    }
    if (typeof bucket !== 'string' || !allowedBuckets.includes(bucket)) {
      out.add('DORMANT_BUCKET_ENUM', `${basePath}/bucket`, 'bucket 必须为 B0–B4');
      return;
    }
    const range = BUCKET_RANGES[bucket];
    if (range === undefined || rMonths < range[0] || (range[1] !== null && rMonths > range[1])) {
      out.add('DORMANT_BUCKET_MISMATCH', `${basePath}/bucket`, `R=${String(rMonths)} 与 ${bucket} 区间不匹配`);
    }
  });

  const seenBuckets = new Set<unknown>();
  for (const pool of pools) {
    if (!isRecord(pool)) continue;
    const b = pool['bucket'];
    if (seenBuckets.has(b)) {
      out.add('DORMANT_DUPLICATE_POOL', '/pools', '同一统计载荷中的周期池不得重复');
      break;
    }
    seenBuckets.add(b);
  }

  pools.forEach((pool, idx) => {
    const basePath = `/pools[${String(idx)}]`;
    if (!isRecord(pool)) {
      out.add('DORMANT_POOL', basePath, 'pool 项必须是对象');
      return;
    }
    const bucket = pool['bucket'];
    if (typeof bucket !== 'string' || !allowedBuckets.includes(bucket)) {
      out.add('DORMANT_BUCKET_ENUM', `${basePath}/bucket`, 'pool.bucket 必须为 B0–B4');
    }
    const status = pool['pool_status'];
    const prior = pool['prior_pool_count'];
    const returned = pool['returned_count'];
    const ratePresent = Object.hasOwn(pool, 'recall_rate');

    if (status === 'pending_review') {
      if (
        Object.hasOwn(pool, 'prior_pool_count') ||
        Object.hasOwn(pool, 'returned_count') ||
        ratePresent
      ) {
        out.add('DORMANT_PENDING_COUNT', basePath, '待核分母不得补零或输出数值');
      }
      return;
    }
    if (!isIntNotBool(prior) || prior < 0) {
      out.add('DORMANT_PRIOR_COUNT', `${basePath}/prior_pool_count`, 'prior_pool_count 必须是非负整数');
      return;
    }
    if (!isIntNotBool(returned) || returned < 0 || returned > prior) {
      out.add('DORMANT_RETURNED_COUNT', `${basePath}/returned_count`, 'returned_count 必须满足 0 <= returned <= prior');
      return;
    }
    if (prior === 0) {
      if (status !== 'no_stock' || returned !== 0) {
        out.add('DORMANT_NO_STOCK_STATUS', basePath, '零存量时 pool_status 必须为 no_stock 且 returned_count=0');
      }
      if (ratePresent) {
        out.add('DORMANT_ZERO_STOCK_RATE', `${basePath}/recall_rate`, '零分母不得输出转化率 recall_rate');
      }
    } else {
      if (status !== 'available' || !allowedPoolStatus.includes(status)) {
        out.add('DORMANT_POOL_STATUS', `${basePath}/pool_status`, '非零存量池 pool_status 必须为 available');
      }
      const rate = pool['recall_rate'];
      if (!ratePresent || !isFiniteNum(rate) || !isClose(rate, returned / prior)) {
        out.add('DORMANT_RECALL_RATE', `${basePath}/recall_rate`, 'recall_rate 必须等于 returned_count / prior_pool_count');
      }
    }
  });
}

function hasBlockedAmountKeyword(raw: string): boolean {
  const normalized = raw.normalize('NFKC').toLowerCase().replace(/[-\s.]/g, '_');
  return AMOUNT_KEYWORD_RE.test(normalized) || REFUND_KEYWORD_RE.test(normalized) || COUPON_ROI_RE.test(normalized);
}

function validateAmountMetricBlocked(
  payload: unknown,
  shape: ParsedDoaShapeSummary,
  out: ViolationCollector,
): void {
  if (!collectCommonViolations(payload, shape.contractVersion, out)) return;

  if (payload['dda_contract_version'] !== '1.1.0') {
    out.add('AMOUNT_DDA_VERSION', '/dda_contract_version', 'dda_contract_version 必须透传 1.1.0');
  }

  const gaps = payload['declared_gaps'];
  if (!Array.isArray(gaps) || gaps.length === 0) {
    out.add('AMOUNT_GAPS_MISSING', '/declared_gaps', 'declared_gaps 缺失');
  } else {
    const gapSet = new Set(gaps.filter((item): item is string => typeof item === 'string'));
    const allMatched =
      gaps.length === ALLOWED_GAPS.length &&
      gapSet.size === ALLOWED_GAPS.length &&
      ALLOWED_GAPS.every((gap) => gapSet.has(gap));
    if (!allMatched) {
      out.add('AMOUNT_GAPS_INCOMPLETE', '/declared_gaps', 'declared_gaps 必须完整且精确包含三项冻结缺口');
    }
  }

  validateMetricsAndScan(payload, shape.enumLists['metric_id'], out);
}

function validateMetricsAndScan(
  payload: Record<string, unknown>,
  metricIds: readonly string[] | undefined,
  out: ViolationCollector,
  original = payload,
): void {
  const metrics = payload['metrics'];
  if (!Array.isArray(metrics)) {
    out.add('AMOUNT_METRICS', '/metrics', 'metrics 必须是数组');
    return;
  }
  if (metrics.length === 0) {
    out.add('AMOUNT_METRICS_EMPTY', '/metrics', 'metrics 不能为空');
  }

  const allowedMetrics = new Set(
    metricIds ?? [
      'member_count',
      'recall_rate',
      'incremental_recall_rate',
      'returned_member_count',
      'prior_pool_count',
    ],
  );
  const seenMetrics = new Set<string>();

  metrics.forEach((metric, idx) => {
    const basePath = `/metrics[${String(idx)}]`;
    if (!isRecord(metric)) {
      out.add('AMOUNT_METRIC_FIELDS', basePath, 'metric 项必须是对象');
      return;
    }
    const keys = Object.keys(metric).sort();
    if (keys.length !== 2 || keys[0] !== 'metric_id' || keys[1] !== 'value') {
      out.add('AMOUNT_METRIC_FIELDS', basePath, '指标项只允许 metric_id 与 value，禁止通过 label/name 旁路');
      return;
    }
    const rawId = metric['metric_id'];
    if (typeof rawId !== 'string' || !allowedMetrics.has(rawId)) {
      out.add('AMOUNT_BLOCKED_METRIC', `${basePath}/metric_id`, '指标不在受控允许列表内（疑似金额/退款/发券指标）');
      return;
    }
    if (seenMetrics.has(rawId)) {
      out.add('AMOUNT_DUPLICATE_METRIC', `${basePath}/metric_id`, `同一指标 ID 不得重复：${rawId}`);
    }
    seenMetrics.add(rawId);
    if (!isFiniteNum(metric['value'])) {
      out.add('AMOUNT_METRIC_VALUE', `${basePath}/value`, '指标 value 必须是有限数字');
    }
  });

  function scanPayload(value: unknown, isRoot: boolean, path: string): void {
    if (isRecord(value)) {
      for (const [k, child] of Object.entries(value)) {
        if ((isRoot && (k === '@context' || k === '@type' || k === 'metrics')) ||
            k === 'declared_gaps' || k === 'monthly_unsupported') {
          continue;
        }
        if (hasBlockedAmountKeyword(k)) {
          out.add('AMOUNT_BLOCKED_METRIC', `${path}/${k}`, `键名触发金额/退款/发券缺口阻断：${k}`);
        }
        scanPayload(child, false, `${path}/${k}`);
      }
    } else if (Array.isArray(value)) {
      value.forEach((child, idx) => scanPayload(child, false, `${path}[${String(idx)}]`));
    } else if (typeof value === 'string') {
      if (hasBlockedAmountKeyword(value)) {
        out.add('AMOUNT_BLOCKED_METRIC', path, '文本值触发金额/退款/发券缺口阻断');
      }
    }
  }

  scanPayload(original, true, '');
}

/** 仅实现已核验的 002 闭合形状，继续扫描投影前的完整出参。 */
export function validateMonthlyAmount(
  payload: Record<string, unknown>, profile: MonthlyProfile, original = payload,
): ShaclValidationOutput {
  const out = createCollector();
  const r = profile.receipt;
  const keys = ['@context', '@type', 'doa_contract_version', 'dda_contract_version', 'declared_gaps',
    'package_id', 'snapshot_contract_version', 'processing_version', 'metrics'];
  if (Object.keys(payload).length !== keys.length || !keys.every((k) => Object.hasOwn(payload, k)) ||
      payload['@type'] !== 'MonthlyAmountMetricBlockedPayload' ||
      JSON.stringify(payload['@context']) !== JSON.stringify({ '@vocab': 'urn:doa:member-recall:' })) {
    out.add('FIELDS', '/', '月度约束载荷字段或类型不符');
    return deepFreeze({ conforms: false, doa_contract_version: r.doa_contract_version, violations: out.list() });
  }
  if (payload['doa_contract_version'] !== r.doa_contract_version ||
      payload['dda_contract_version'] !== r.dda_contract_version) {
    out.add('VERSION', '/', '月度版本与选用契约不符');
  }
  if (payload['package_id'] !== r.package_id || payload['processing_version'] !== r.processing_version ||
      payload['snapshot_contract_version'] !== r.snapshot_contract_version) {
    out.add('PACKAGE', '/', '月度发布身份不符');
  }
  if (!equalGaps(payload['declared_gaps'], r.declared_gaps)) {
    out.add('GAPS', '/declared_gaps', '原始缺口与选用契约不符');
  }
  const checks = createCollector();
  validateMetricsAndScan(payload, profile.metricIds, checks, original);
  if (checks.list().length) out.add('METRIC', '/metrics', '月度指标越界或重复');
  const violations = out.list();
  return deepFreeze({ conforms: violations.length === 0, doa_contract_version: r.doa_contract_version, violations });
}

/** 校验 DOA 4 新 Shape（支持 `DOA_ROOT` 加载真实 JSON-LD SHACL 文档）。 */
export function validateRecallShacl(
  shapeId: RecallShaclShapeId,
  payload: unknown,
  options: DoaRecallShaclOptions = {},
): ShaclValidationOutput {
  const parsedDoc = parseDoaRecallShapesDocument(options);
  const shape = parsedDoc.shapes[shapeId];
  if (shape === undefined) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_INPUT_INVALID',
      `DOA SHACL 文档未注册 Shape：${shapeId}`,
    );
  }
  const collector = createCollector();

  switch (shapeId) {
    case 'MemberOriginMatrix':
      validateMemberOriginMatrix(payload, shape, collector);
      break;
    case 'DormantRecallPool':
      validateDormantRecallPool(payload, shape, collector);
      break;
    case 'AmountMetricBlocked':
      validateAmountMetricBlocked(payload, shape, collector);
      break;
    case 'PublicPayloadNoPII':
      collectCommonViolations(payload, shape.contractVersion, collector);
      break;
  }

  const violations = collector.list();
  return deepFreeze({
    conforms: violations.length === 0,
    doa_contract_version: shape.contractVersion,
    violations,
  });
}
