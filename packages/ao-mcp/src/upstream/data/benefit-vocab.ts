/**
 * 合成 DKA《人群 B 利益翻译词表》数据（synthetic：全部为虚构词条）。
 *
 * 对齐来源：`benefit_rule_id` 与 `translated_b_templates` 对齐 `MOCK-05` 的两个人群选词
 * （`DKA-B-SYN-2026-0014` / `DKA-B-SYN-2026-0015`）；词条结构对齐 PRD §5.5 的
 * DKA 规则卡字段（`pls_p2_role` / `pls_l_focus` / `claim_a_pattern` / 模板 / 溯源）。
 * `pls_p2_role` 取值来自 MOCK-05 的 PLS 编码 P 段（`备婚孕产·中腰` / `职场通勤·基础`）。
 * 本模块只存放字面量数据，不含分支逻辑（覆盖率门禁排除纯数据模块）。
 */
import { deepFreeze } from '../../schemas/upstream.js';

export interface SyntheticBenefitVocabEntry {
  readonly benefit_rule_id: string;
  readonly entry_id: string;
  readonly pls_p2_role: string;
  readonly pls_l_focus: string;
  readonly claim_a_pattern: string;
  readonly translated_b_templates: readonly string[];
  readonly provenance_case: string;
}

/** 词表版本锚点：与 DKA 规则卡 `version` 双锚点中的版本位一致。 */
export const DKA_BENEFIT_VOCAB_VERSION = '1.0.0';

export const DKA_BENEFIT_VOCAB_ENTRIES: readonly SyntheticBenefitVocabEntry[] = deepFreeze([
  {
    benefit_rule_id: 'DKA-B-SYN-2026-0014',
    entry_id: 'DKA-ENTRY-SYN-0014-01',
    pls_p2_role: '备婚孕产·中腰',
    pls_l_focus: '潮流实用·国货新品',
    claim_a_pattern: '高弹微宽松 + 挺括不勒腰',
    translated_b_templates: ['合成·不勒小腹好打理，孕期产后通勤都能穿'],
    provenance_case: '合成·昆明南屏街一店实测样板',
  },
  {
    benefit_rule_id: 'DKA-B-SYN-2026-0015',
    entry_id: 'DKA-ENTRY-SYN-0015-01',
    pls_p2_role: '职场通勤·基础',
    pls_l_focus: '通勤极简·品质先锋',
    claim_a_pattern: '轻量不压身 + 三防易打理',
    translated_b_templates: ['合成·一衣三季通勤叠穿不臃肿'],
    provenance_case: '合成·苏州观前街五店实测样板',
  },
  {
    benefit_rule_id: 'DKA-B-SYN-2026-0016',
    entry_id: 'DKA-ENTRY-SYN-0016-01',
    pls_p2_role: '备婚孕产·中腰',
    pls_l_focus: '居家育儿·性价比',
    claim_a_pattern: '可机洗 + 不勒小腹',
    translated_b_templates: ['合成·机洗不起球，带娃通勤两不误'],
    provenance_case: '合成·成都春熙路二店实测样板',
  },
]);