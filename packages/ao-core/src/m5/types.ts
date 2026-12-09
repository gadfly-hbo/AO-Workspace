import type {
  M2EvidenceTrack,
  M2LifecycleStage,
  M2ProductCard,
} from '../m2/index.js';
import type { RuntimeStore } from '../runtime/store.js';
import type { Traceability, TraceabilityInput } from '../traceability.js';

export type M5EntityType = 'shop' | 'channel_account';
export type M5ChannelCode =
  | 'douyin_short_video'
  | 'douyin_live'
  | 'tmall_jd_pdp'
  | 'private_domain_1v1'
  | 'offline_store';
export type M5FabeSlot = 'B' | 'E' | 'F/A' | 'P' | 'F' | 'A';
export type M5EvidenceTrack = M2EvidenceTrack;

export interface M5Input {
  readonly product_id: string;
  readonly skc_id?: string | null;
  readonly target_entity_type: M5EntityType;
  readonly target_entity_id: string;
  readonly channel_code: M5ChannelCode;
  readonly pls_code: string;
  readonly pls_s2_friction?: number;
  readonly selected_benefit_id: string;
  readonly selected_benefit_text: string;
  readonly prompt_discount: number;
  readonly product: M2ProductCard;
  readonly e1_positive_terms?: readonly string[];
  readonly parent_batch_id?: string | null;
  readonly issued_by?: string;
}

export interface M5Deps {
  readonly traceability: TraceabilityInput;
  readonly store: RuntimeStore;
  readonly now?: () => Date;
}

export interface M5ScriptBlock {
  readonly slot: M5FabeSlot;
  readonly readonly: boolean;
  readonly content: string;
}

export interface M5Manifest {
  readonly work_order_code: string;
  readonly product_id: string;
  readonly skc_id: string | null;
  readonly target_entity_type: M5EntityType;
  readonly target_entity_id: string;
  readonly lifecycle_stage: M2LifecycleStage;
  readonly channel_code: M5ChannelCode;
  readonly pls_code: string;
  readonly selected_benefit_id: string;
  readonly evidence_track: M5EvidenceTrack;
  readonly evidence_refs: readonly string[];
  readonly prompt_discount_floor: number | null;
  readonly fabe_sequence_contract: string;
  readonly high_friction_override_applied: boolean;
  readonly traceability: Traceability;
}

export interface M5WorkOrder {
  readonly work_order_code: string;
  readonly evidence_track: M5EvidenceTrack;
  readonly fabe_slot_order: readonly M5FabeSlot[];
  readonly high_friction_override_applied: boolean;
  readonly parent_batch_id: string | null;
  readonly manifest: M5Manifest;
  readonly script_blocks: readonly M5ScriptBlock[];
}

export interface M5WorkOrderData {
  readonly work_order_code: string;
  readonly product_id: string;
  readonly skc_id: string | null;
  readonly target_entity_type: M5EntityType;
  readonly target_entity_id: string;
  readonly lifecycle_stage: M2LifecycleStage;
  readonly channel_code: M5ChannelCode;
  readonly pls_code: string;
  readonly selected_benefit_id: string;
  readonly evidence_track: M5EvidenceTrack;
  readonly evidence_refs: readonly string[];
  readonly prompt_discount: number;
  readonly prompt_discount_floor: number | null;
  readonly parent_batch_id: string | null;
  readonly fabe_slot_order: readonly M5FabeSlot[];
  readonly high_friction_override_applied: boolean;
  readonly manifest_json: M5Manifest;
  readonly script_body_json: readonly M5ScriptBlock[];
  readonly issued_by: string | null;
  readonly issued_at: string;
}
