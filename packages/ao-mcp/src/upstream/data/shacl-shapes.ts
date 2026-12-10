/**
 * 合成 DOA SHACL 形状数据（synthetic，声明式字面量）。
 *
 * 只表达 DOA 对象结构与必填关系（对齐 PRD §5.5 Manifest 必填清单与 MOCK-01/02/05 的对象形态），
 * **不承载任何 AO 专用权重或阈值**（7 折红线、E1 条数、UV 门槛、Q1–Q3 基准均不在此处）。
 * 形状只校验必填关系与基础类型，属开放形状：payload 中的其它业务字段不影响一致性。
 * 本模块只存放字面量数据，不含分支逻辑（覆盖率门禁排除纯数据模块）。
 */
import { deepFreeze } from '../../schemas/upstream.js';
import type { ShaclShapeId } from '../provider.js';

export type ShaclFieldKind = 'string' | 'string_enum' | 'string_array' | 'number' | 'object';

export interface ShaclFieldSpec {
  readonly path: string;
  readonly kind: ShaclFieldKind;
  /** `string_enum` 的允许取值。 */
  readonly enum_values?: readonly string[];
  /** `string_array` 每一项的允许取值。 */
  readonly item_enum?: readonly string[];
  /** `string` 的正则（以字符串保存，运行期编译）。 */
  readonly pattern?: string;
  readonly min_items?: number;
  readonly minimum?: number;
  readonly maximum?: number;
  /** `object` 的必填字符串键。 */
  readonly required_keys?: readonly string[];
}

export interface ShaclShapeSpec {
  readonly shape_id: ShaclShapeId;
  readonly fields: readonly ShaclFieldSpec[];
}

/** DOA 本体契约版本（`doa_validate_shacl` 输出锚点，与合成溯源 `doa_contract_version` 一致）。 */
export const DOA_CONTRACT_VERSION = '1.0.0';

const LIFECYCLE_STAGES: readonly string[] = Object.freeze([
  'pre_launch',
  'icebreak',
  'scale',
  'clearance',
]);

const CHANNEL_VALUES: readonly string[] = Object.freeze([
  'douyin_short_video',
  'douyin_live',
  'tmall_jd_pdp',
  'private_domain_1v1',
  'offline_store',
]);

const TRACEABILITY_KEYS: readonly string[] = Object.freeze([
  'dda_contract_version',
  'dda_snapshot_id',
  'doa_contract_version',
  'ao_rule_version',
  'external_model_version',
]);

export const DOA_SHACL_SHAPES: Readonly<Record<ShaclShapeId, ShaclShapeSpec>> = deepFreeze({
  AudiencePLS: {
    shape_id: 'AudiencePLS',
    fields: [
      { path: 'entity_type', kind: 'string_enum', enum_values: ['shop', 'channel_account'] },
      { path: 'entity_id', kind: 'string' },
      { path: 'pls_code', kind: 'string' },
      {
        path: 'platforms_available',
        kind: 'string_array',
        item_enum: ['tmall', 'douyin', 'jd'],
        min_items: 1,
      },
    ],
  },
  ProductFABE: {
    shape_id: 'ProductFABE',
    fields: [
      { path: 'product_id', kind: 'string' },
      { path: 'F', kind: 'string_array', min_items: 1 },
      { path: 'A', kind: 'string_array', min_items: 0 },
      { path: 'lifecycle_stage', kind: 'string_enum', enum_values: LIFECYCLE_STAGES },
    ],
  },
  ContentWorkOrder: {
    shape_id: 'ContentWorkOrder',
    fields: [
      { path: 'work_order_code', kind: 'string', pattern: '^CG-\\d{4}-\\d{5}$' },
      { path: 'product_id', kind: 'string' },
      { path: 'target_entity_type', kind: 'string_enum', enum_values: ['shop', 'channel_account'] },
      { path: 'target_entity_id', kind: 'string' },
      { path: 'lifecycle_stage', kind: 'string_enum', enum_values: LIFECYCLE_STAGES },
      { path: 'channel_code', kind: 'string_enum', enum_values: CHANNEL_VALUES },
      { path: 'pls_code', kind: 'string' },
      { path: 'selected_benefit_id', kind: 'string' },
      { path: 'evidence_track', kind: 'string_enum', enum_values: ['E0', 'E1'] },
      { path: 'prompt_discount_floor', kind: 'number', minimum: 0, maximum: 1 },
      { path: 'traceability', kind: 'object', required_keys: TRACEABILITY_KEYS },
    ],
  },
});