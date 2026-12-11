/** 冻结六场景的确定性工具计划：参数逐字来自 skills/drill/scenarios.json。 */
export const SCENARIOS = {
  s1: {
    prompt: '帮我看一下昆明南屏街店和抖音测试号的客群画像，对比广州北京路店差异',
    skill: 'ao-audience-pls',
    steps: [
      {
        server: 'upstream-readonly-mcp',
        tool: 'dda_get_audience_portrait',
        args: { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' },
      },
      {
        server: 'ao-runtime-mcp',
        tool: 'ao_check_audience_and_pls',
        args: { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01', view_mode: 'sensitive' },
      },
      {
        server: 'ao-runtime-mcp',
        tool: 'ao_check_audience_and_pls',
        args: { entity_type: 'channel_account', entity_id: 'ACC-SYN-DY-003' },
      },
      {
        server: 'ao-runtime-mcp',
        tool: 'ao_check_audience_and_pls',
        args: { entity_type: 'shop', entity_id: 'SHOP-SYN-GZ-04' },
      },
    ],
  },
  s2: {
    prompt: '帮我给未上市新品 D01 准备上市前背书，并生成抖音直播间脚本工单',
    skill: 'ao-product-fabe',
    steps: [
      {
        server: 'upstream-readonly-mcp',
        tool: 'dka_lookup_benefit_vocab',
        args: { pls_p2_role: '备婚孕产·中腰', pls_l_focus: '潮流实用·国货新品' },
      },
      {
        server: 'ao-runtime-mcp',
        tool: 'ao_draft_and_approve_e0',
        args: {
          action: 'save_draft',
          product_id: 'PROD-SYN-26Q4-001',
          draft_payload: {
            physical_inference: '合成·仅依据客观属性 F 推断版型与场景，未编造任何质检数值。',
            continuation_proof: '合成·延续款历史评价中的「轻量不压身」可作延续款自证。',
            live_demo_checklist: ['合成·直播称重展示轻量', '合成·泼水演示三防', '合成·内搭演示叠穿'],
          },
        },
      },
    ],
  },
  s3: {
    prompt: '把重工机能羽绒服 D08 推给昆明南屏街店做排品',
    skill: 'ao-merchandise-plan',
    steps: [
      {
        server: 'ao-runtime-mcp',
        tool: 'ao_eval_map_and_push',
        args: {
          direction: 'person_to_product',
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-KM-01',
          product_id: 'PROD-SYN-26Q4-014',
          push_target: 'M5',
        },
      },
    ],
  },
  s4: {
    prompt: '按 25 坑位给昆明店做 2026Q4 波段排品，剔除断码和不建议推款式',
    skill: 'ao-merchandise-plan',
    steps: [
      {
        server: 'ao-runtime-mcp',
        tool: 'ao_optimize_assortment',
        args: {
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-KM-01',
          scene: 'store_normal',
          target_slots_k: 25,
          candidate_product_ids: Array.from(
            { length: 24 },
            (_, index) => `PROD-SYN-26Q4-${String(101 + index)}`,
          ),
          auto_replace_risks: false,
        },
      },
    ],
  },
  s5: {
    prompt: '巡检满 2,000 人购买的错配库存给跨店调拨建议，并对比 D02 预测与真实买家差异',
    skill: 'ao-merchandise-plan',
    steps: [
      {
        server: 'ao-runtime-mcp',
        tool: 'ao_audit_channel_transfer_and_eval',
        args: { product_id: 'PROD-SYN-26Q4-302', action: 'audit' },
      },
      {
        server: 'ao-runtime-mcp',
        tool: 'ao_audit_channel_transfer_and_eval',
        args: { product_id: 'PROD-SYN-26Q4-303', action: 'audit' },
      },
    ],
  },
  s6: {
    prompt: '复盘 D02 买家好评并采纳抱娃不勾丝升级卖点，顺便检查 J03 评价是否达标',
    skill: 'ao-reputation-governance',
    steps: [
      {
        server: 'ao-runtime-mcp',
        tool: 'ao_review_e1_and_export_proposal',
        args: { product_id: 'PROD-SYN-26Q4-203', action: 'inspect' },
      },
    ],
  },
};

export const WORKORDER_CONTEXT = Object.freeze({
  product_id: 'PROD-SYN-26Q4-001',
  target_entity_type: 'channel_account',
  target_entity_id: 'ACC-SYN-DY-003',
  channel_code: 'douyin_live',
  prompt_discount: 0.78,
});

const ROUTES = [
  { id: 's1', pattern: /客群画像|画像|昆明|测试号|广州|pls|audience/i },
  { id: 's2', pattern: /新品|背书|工单|fabe|直播|d01|e0|cg-/i },
  { id: 's3', pattern: /不建议推|拦截|冲锋衣|d08|q4|匹配|放行/i },
  { id: 's4', pattern: /排品|波段|坑位|断码|货盘|试推|25|d05/i },
  { id: 's6', pattern: /口碑|好评|差评|复盘|升级|抱娃|e1|m6|治理|提案|聚类/i },
  { id: 's5', pattern: /调拨|购买人数|uv|双轨|偏差|校准|准确度|m7|d02|j03|t09|2000/i },
];

export function routeScenario(text) {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  for (const [id, scenario] of Object.entries(SCENARIOS)) {
    if (scenario.prompt === trimmed) return id;
  }
  for (const route of ROUTES) {
    if (route.pattern.test(trimmed)) return route.id;
  }
  return null;
}

export function planOf(scenarioId) {
  return scenarioId === null ? null : (SCENARIOS[scenarioId] ?? null);
}