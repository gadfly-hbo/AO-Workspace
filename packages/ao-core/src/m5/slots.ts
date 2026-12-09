import type { M5Evidence } from './evidence.js';
import { M5_RULES } from './rules.js';
import type { M5FabeSlot, M5ScriptBlock } from './types.js';
import type { NormalizedM5Input } from './validation.js';

export interface M5Script {
  readonly slotOrder: readonly M5FabeSlot[];
  readonly highFrictionOverrideApplied: boolean;
  readonly scriptBlocks: readonly M5ScriptBlock[];
  readonly benefitContent: string;
  readonly promotionContent: string;
}

function e0EvidenceContent(evidence: Extract<M5Evidence, { readonly track: 'E0' }>): string {
  const lines = [`物理特征推理背书：${evidence.draft.physical_inference}`];
  if (evidence.draft.continuation_proof !== null) {
    lines.push(`延续款自证：${evidence.draft.continuation_proof}`);
  }
  lines.push('主播演示清单：');
  evidence.draft.live_demo_checklist.forEach((item, index) => {
    lines.push(`${String(index + 1)}. ${item}`);
  });
  return lines.join('\n');
}

export function buildM5Script(input: NormalizedM5Input, evidence: M5Evidence): M5Script {
  const highFrictionOverrideApplied =
    input.channel_code === 'tmall_jd_pdp' &&
    input.pls_s2_friction !== null &&
    input.pls_s2_friction >= M5_RULES.highFrictionThreshold;
  const slotOrder = highFrictionOverrideApplied
    ? M5_RULES.highFrictionSlotOrder
    : M5_RULES.fabeSlotOrderByChannel[input.channel_code];
  const fContent = Object.values(input.product.objective_attrs).join('\n');
  const aContent = input.product.selling_points!.join('\n');
  const benefitContent = input.selected_benefit_text;
  const promotionContent = input.prompt_discount === 1
    ? '按吊牌价正价销售，暂无优惠券'
    : `限时券后 ${(input.prompt_discount * 10).toFixed(1)} 折，领券下单`;
  const eContent = evidence.track === 'E0'
    ? e0EvidenceContent(evidence)
    : `买家真实高频好评：${evidence.e1PositiveTerms.map((term) => `「${term}」`).join('')}`;
  const contentBySlot: Readonly<Record<M5FabeSlot, string>> = {
    F: fContent,
    A: aContent,
    'F/A': `${fContent}\n\n${aContent}`,
    B: benefitContent,
    E: eContent,
    P: promotionContent,
  };
  const scriptBlocks = Object.freeze(
    slotOrder.map((slot) =>
      Object.freeze({
        slot,
        readonly: slot === 'F' || slot === 'A' || slot === 'F/A',
        content: contentBySlot[slot],
      }),
    ),
  );
  return Object.freeze({
    slotOrder,
    highFrictionOverrideApplied,
    scriptBlocks,
    benefitContent,
    promotionContent,
  });
}
