import { M2KernelError } from './errors.js';
import type {
  M2DraftPayload,
  M2FabricationCheck,
  M2FabricationRuleCode,
  M2FabricationViolation,
} from './types.js';

const DRAFT_KEYS = ['physical_inference', 'continuation_proof', 'live_demo_checklist'] as const;
const RULES = [
  {
    code: 'E0_QC_METRIC',
    pattern:
      /(?:(?:静水压|透气率|透气量|防水指数|保温率|色牢度|起球|甲醛|ph值).{0,12}?\d+|\d[\d.]*[a-z0-9%℃°/²³·]*(?:毫米水柱|毫米|千克|公斤|千帕|兆帕|小时|分钟|摄氏度|水柱|克|级|次|度|米|个|升|帕)?[^\d]{0,2}?(?:静水压|透气率|透气量|防水指数|保温率|色牢度|起球|甲醛|ph值))/,
  },
  {
    code: 'E0_QC_CERTIFICATE',
    pattern:
      /(?:(?:第三方|权威|官方|国家级)?(?:检测|质检|检验)(?:报告|编号|证书|机构|中心|认证|单位)|(?<![a-z])(?:sgs|intertek|cti|tuv|bv)(?![a-z]))/,
  },
  {
    code: 'E0_BRAND_ORIGIN',
    pattern:
      // 复合词分支先于裸“同厂”，保留既有 evidence 的完整命中片段。
      /大牌|平替|(?:同源|同厂|代工)(?:供应链|工厂|代工|产线|厂家)|同厂|代工厂|同一工厂|同一家工厂|同一产线|同一供应链|品牌(?:同款|同源|代工|同厂)/,
  },
  {
    code: 'E0_FAKE_PHOTO',
    pattern:
      /素人.{0,8}?(?:实拍|上身|试穿|图|照片|出片)|(?:实拍图|上身图|试穿图|买家秀|素人图)(?:已附|已上传|已提供|见附件|如下图|附件)/,
  },
] as const satisfies readonly { readonly code: M2FabricationRuleCode; readonly pattern: RegExp }[];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}

function nonBlank(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function invalid(path: string, reason: string): never {
  throw new M2KernelError('E0_PAYLOAD_INVALID', `${path} ${reason}`);
}

export function assertE0DraftPayload(payload: unknown): M2DraftPayload {
  if (!isPlainObject(payload)) invalid('draft_payload', '必须是普通对象');
  const keys = Object.keys(payload);
  if (
    keys.length !== DRAFT_KEYS.length ||
    keys.some((key) => !(DRAFT_KEYS as readonly string[]).includes(key))
  ) {
    invalid(
      'draft_payload',
      '必须恰含 physical_inference、continuation_proof、live_demo_checklist 三个键，不接受价格、年季或客观属性等只读字段',
    );
  }
  if (!nonBlank(payload.physical_inference)) {
    invalid('draft_payload.physical_inference', '必须是非空白字符串');
  }
  if (payload.continuation_proof !== null && !nonBlank(payload.continuation_proof)) {
    invalid('draft_payload.continuation_proof', '必须是非空白字符串或 null，且键必须存在');
  }
  if (!Array.isArray(payload.live_demo_checklist) || payload.live_demo_checklist.length === 0) {
    invalid('draft_payload.live_demo_checklist', '必须是至少含一项的数组');
  }
  payload.live_demo_checklist.forEach((item: unknown, index: number) => {
    if (!nonBlank(item)) {
      invalid(`draft_payload.live_demo_checklist[${index}]`, '必须是非空白字符串');
    }
  });
  return payload as unknown as M2DraftPayload;
}

function normalize(value: string): string {
  // 先兼容全半角，再移除可拆分关键词的空白与零宽字符，最后统一英文大小写。
  return value
    .normalize('NFKC')
    .replace(/[\s\p{C}\p{Z}]/gu, '')
    .toLowerCase();
}

function fieldsOf(payload: M2DraftPayload): readonly { readonly field: string; readonly text: string }[] {
  const fields = [
    { field: 'physical_inference', text: payload.physical_inference },
    ...(payload.continuation_proof === null
      ? []
      : [{ field: 'continuation_proof', text: payload.continuation_proof }]),
  ];
  payload.live_demo_checklist.forEach((text, index) => {
    fields.push({ field: `live_demo_checklist[${index}]`, text });
  });
  return fields;
}

export function checkE0Fabrication(payload: unknown): M2FabricationCheck {
  const draft = assertE0DraftPayload(payload);
  const violations: M2FabricationViolation[] = [];
  for (const { field, text } of fieldsOf(draft)) {
    const normalized = normalize(text);
    for (const rule of RULES) {
      const match = rule.pattern.exec(normalized);
      if (match !== null) {
        violations.push(Object.freeze({ field, code: rule.code, evidence: match[0] }));
      }
    }
  }
  return Object.freeze({
    passed: violations.length === 0,
    violations: Object.freeze(violations),
  });
}
