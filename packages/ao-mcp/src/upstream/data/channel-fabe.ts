/**
 * 合成 DOA 「分渠道 FABE 组装顺序契约」数据（synthetic，声明式字面量）。
 *
 * 对齐来源：
 * - 5 渠道 `slot_order` 逐字对齐 `MOCK-05` 的 `fabe_slot_order_by_channel`（规范槽位记号）；
 * - `evidence_priority` 对齐 PRD §5.5 的 `doa-channel-fabe-assembly-sequence` YAML 示意
 *   （`tmall_jd_pdp` 在 YAML 示意中未钉优先级，按其「首屏 E1 高频词置顶」职责补齐）；
 * - 高摩擦覆盖对齐 PRD 第 3.5 节：`pls_s2_friction >= 60` 时猫京详情页槽位序改为
 *   `E → F → A → B`（仅替换槽位序，证据优先级不变）。
 * 本模块只存放字面量数据，不含分支逻辑（覆盖率门禁排除纯数据模块）。
 */
import { deepFreeze } from '../../schemas/upstream.js';
import type { ChannelCode } from '../provider.js';

export interface SyntheticChannelFabeRule {
  readonly slot_order: readonly string[];
  readonly evidence_priority: readonly string[];
}

export const DOA_FABE_CONTRACT: {
  readonly contract_id: string;
  readonly schema_version: string;
  readonly high_friction_threshold: number;
  readonly high_friction_slot_order: readonly string[];
  readonly channels: Readonly<Record<ChannelCode, SyntheticChannelFabeRule>>;
} = deepFreeze({
  contract_id: 'doa-channel-fabe-assembly-sequence',
  schema_version: '1.0.0',
  high_friction_threshold: 60,
  high_friction_slot_order: ['E', 'F', 'A', 'B'],
  channels: {
    douyin_short_video: {
      slot_order: ['B', 'E', 'F/A', 'P'],
      evidence_priority: ['live_demo_checklist', 'E1_top_positive', 'E0_physical_inference'],
    },
    douyin_live: {
      slot_order: ['B', 'E', 'F/A', 'P'],
      evidence_priority: ['host_live_test', 'E1_top_positive', 'E0_continuation_proof'],
    },
    tmall_jd_pdp: {
      slot_order: ['F', 'A', 'B', 'E'],
      evidence_priority: ['E1_top_positive', 'E0_physical_inference', 'live_demo_checklist'],
    },
    private_domain_1v1: {
      slot_order: ['B', 'A', 'E', 'P'],
      evidence_priority: ['peer_buyer_feedback', 'repurchase_history', 'E0_continuation_proof'],
    },
    offline_store: {
      slot_order: ['B', 'F/A', 'E', 'P'],
      evidence_priority: ['fitting_mirror_effect', 'fabric_touch_guide'],
    },
  },
});