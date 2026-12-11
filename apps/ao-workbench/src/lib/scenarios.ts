import type { ClassicModule } from '@/types';

export interface ScenarioDefinition {
  readonly id: 's1' | 's2' | 's3' | 's4' | 's5' | 's6';
  readonly label: string;
  readonly title: string;
  readonly prompt: string;
  readonly skill: string;
}

export const SCENARIOS: readonly ScenarioDefinition[] = [
  {
    id: 's1',
    label: '看客群画像',
    title: '三店客群画像对比',
    prompt: '帮我看一下昆明南屏街店和抖音测试号的客群画像，对比广州北京路店差异',
    skill: 'ao-audience-pls',
  },
  {
    id: 's2',
    label: '新品背书',
    title: '新品上市前背书与工单',
    prompt: '帮我给未上市新品 D01 准备上市前背书，并生成抖音直播间脚本工单',
    skill: 'ao-product-fabe',
  },
  {
    id: 's3',
    label: '选品拦截',
    title: '不建议推商品拦截',
    prompt: '把重工机能羽绒服 D08 推给昆明南屏街店做排品',
    skill: 'ao-merchandise-plan',
  },
  {
    id: 's4',
    label: '波段排品',
    title: '25 坑位波段排品',
    prompt: '按 25 坑位给昆明店做 2026Q4 波段排品，剔除断码和不建议推款式',
    skill: 'ao-merchandise-plan',
  },
  {
    id: 's5',
    label: '跨店调拨',
    title: '购买人数门禁与跨店调拨',
    prompt: '巡检满 2,000 人购买的错配库存给跨店调拨建议，并对比 D02 预测与真实买家差异',
    skill: 'ao-merchandise-plan',
  },
  {
    id: 's6',
    label: '口碑复盘',
    title: '买家好评复盘与治理提案',
    prompt: '复盘 D02 买家好评并采纳抱娃不勾丝升级卖点，顺便检查 J03 评价是否达标',
    skill: 'ao-reputation-governance',
  },
];

export const SKILLS: readonly { readonly id: string; readonly code: string; readonly name: string }[] = [
  { id: 'ao-copilot', code: '总控', name: '智能运营总控' },
  { id: 'ao-audience-pls', code: '画像', name: '客群画像分析' },
  { id: 'ao-product-fabe', code: '卖点', name: '商品卖点与背书' },
  { id: 'ao-merchandise-plan', code: '选品', name: '货品匹配与排品' },
  { id: 'ao-content-workorder', code: '工单', name: '多渠道脚本工单' },
  { id: 'ao-reputation-governance', code: '复盘', name: '口碑与效果复盘' },
];

export const MCP_SERVERS: readonly {
  readonly id: string;
  readonly plainName: string;
  readonly tools: number;
  readonly mode: '只读' | '确定性内核';
  readonly summary: string;
  readonly contract: string;
}[] = [
  {
    id: 'upstream-readonly-mcp',
    plainName: '只读数据资产',
    tools: 7,
    mode: '只读',
    summary: '客群、商品、库存与规则词表（只读）',
    contract: 'contracts/dda-consumption-v1.json · DKA · DOA',
  },
  {
    id: 'ao-runtime-mcp',
    plainName: '运营执行引擎',
    tools: 8,
    mode: '确定性内核',
    summary: '规则校验、审批留痕与工单落盘',
    contract: 'ao-core@2.0.0 · ao-rules-2026Q4-v2',
  },
];

export const CLASSIC_MODULES: readonly { readonly id: ClassicModule; readonly label: string; readonly name: string }[] = [
  { id: 'm1', label: '客群画像', name: '店铺与账号客群画像' },
  { id: 'm2', label: '商品卖点', name: '商品卖点与上市前背书' },
  { id: 'm3', label: '货品匹配', name: '货品匹配评估' },
  { id: 'm4', label: '上新试推', name: '上新试推与波段排品' },
  { id: 'm5', label: '执行工单', name: '执行待办与脚本工单' },
  { id: 'm6', label: '效果复盘', name: '上线效果复盘' },
  { id: 'm7', label: '准确校准', name: '匹配准确度校准' },
];

export const PROVENANCE_FIELDS = [
  'dda_contract_version',
  'dda_snapshot_id',
  'doa_contract_version',
  'ao_rule_version',
  'external_model_version',
] as const;

export const PROVENANCE_LABELS: Readonly<Record<(typeof PROVENANCE_FIELDS)[number], string>> = {
  dda_contract_version: 'DDA 契约',
  dda_snapshot_id: 'DDA 快照',
  doa_contract_version: 'DOA 契约',
  ao_rule_version: 'AO 规则',
  external_model_version: '外部模型',
};

export const FAIL_CLOSED_CODES = [
  'UNSUPPORTED_ENTITY',
  'PROXY_SCORE_DISABLED',
  'E0_NOT_APPROVED',
  'Q4_INTERCEPT_REQUIRED',
  'DISCOUNT_BELOW_70',
  'CLUSTERING_GATE_UNMET',
  'INSUFFICIENT_UV_SAMPLE',
] as const;

const RECOVERY_ACTIONS: Readonly<Record<(typeof FAIL_CLOSED_CODES)[number], string>> = {
  UNSUPPORTED_ENTITY: 'BLOCK_M3_AND_EXPLAIN_CONFLICT',
  PROXY_SCORE_DISABLED: 'SHOW_SINGLE_PLATFORM_ONLY_NO_FUSED_SCORE',
  E0_NOT_APPROVED: 'STOP_AND_RENDER_E0_APPROVAL_CARD',
  Q4_INTERCEPT_REQUIRED: 'RENDER_Q4_INTERCEPT_CARD_REQUIRE_REASON',
  DISCOUNT_BELOW_70: 'REJECT_AND_REQUIRE_DISCOUNT_AT_LEAST_0_70',
  CLUSTERING_GATE_UNMET: 'KEEP_CLUSTERING_LOCKED_AND_DISCLOSE_GAP',
  INSUFFICIENT_UV_SAMPLE: 'DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP',
};

export function recoveryActionOf(code: string): string | null {
  return (RECOVERY_ACTIONS as Readonly<Record<string, string>>)[code] ?? null;
}

const ROUTES: readonly { readonly id: ScenarioDefinition['id']; readonly pattern: RegExp }[] = [
  { id: 's1', pattern: /客群画像|画像|昆明|测试号|广州|pls|audience/i },
  { id: 's2', pattern: /新品|背书|工单|fabe|直播|d01|e0|cg-/i },
  { id: 's3', pattern: /不建议推|拦截|冲锋衣|d08|q4|匹配|放行/i },
  { id: 's4', pattern: /排品|波段|坑位|断码|货盘|试推|25|d05/i },
  { id: 's6', pattern: /口碑|好评|差评|复盘|升级|抱娃|e1|m6|治理|提案|聚类/i },
  { id: 's5', pattern: /调拨|购买人数|uv|双轨|偏差|校准|准确度|m7|d02|j03|t09|2000/i },
];

export function routePrompt(text: string): ScenarioDefinition | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const exact = SCENARIOS.find((scenario) => scenario.prompt === trimmed);
  if (exact !== undefined) return exact;
  for (const route of ROUTES) {
    if (route.pattern.test(trimmed)) {
      return SCENARIOS.find((scenario) => scenario.id === route.id) ?? null;
    }
  }
  return null;
}

export function scenarioById(id: string): ScenarioDefinition | null {
  return SCENARIOS.find((scenario) => scenario.id === id) ?? null;
}

export function skillNameOf(skillId: string): string {
  return SKILLS.find((skill) => skill.id === skillId)?.name ?? '智能助手';
}