/**
 * `ao` CLI 命令表测试（spec §7 / §16.3 · AO-P2-01）。
 *
 * 命令表是「§2.3 对等 CLI 命令 ↔ 15 工具 inputSchema」的**单一真源**：
 * - 恰好 15 条命令，覆盖上游 7 + 运行态 8，无重复；
 * - 每条命令的旗标逐项覆盖对应 inputSchema 的全部属性（含 §2.3 规定的规范短名映射）；
 * - `required` 与 inputSchema 的 `required` 一致（缺必填即参数错误）；
 * - 全表深冻结，运行期不可被改写。
 */
import type { JsonSchema } from '@ao/mcp';
import {
  RUNTIME_TOOL_NAMES,
  RUNTIME_TOOL_SCHEMA_BY_NAME,
  UPSTREAM_TOOL_NAMES,
  UPSTREAM_TOOL_SCHEMA_BY_NAME,
} from '@ao/mcp';
import { describe, expect, it } from 'vitest';
import { CLI_COMMANDS, buildCommand, findCliCommand } from './commands.js';
import type { CliCommandSpec, CliFlagSpec } from './commands.js';

const INPUT_SCHEMA_BY_TOOL: Readonly<Record<string, JsonSchema>> = {
  ...Object.fromEntries(
    UPSTREAM_TOOL_NAMES.map((name) => [name, UPSTREAM_TOOL_SCHEMA_BY_NAME[name].inputSchema]),
  ),
  ...Object.fromEntries(
    RUNTIME_TOOL_NAMES.map((name) => [name, RUNTIME_TOOL_SCHEMA_BY_NAME[name].inputSchema]),
  ),
};

function flagOf(spec: CliCommandSpec, arg: string): CliFlagSpec | undefined {
  return spec.flags.find((flag) => flag.arg === arg);
}

describe('ao CLI 命令表：15 命令单一真源', () => {
  it('恰好 15 条命令，覆盖上游 7 + 运行态 8，工具名无重复', () => {
    expect(CLI_COMMANDS).toHaveLength(15);
    expect(CLI_COMMANDS.map((spec) => spec.tool).sort()).toEqual(
      [...UPSTREAM_TOOL_NAMES, ...RUNTIME_TOOL_NAMES].sort(),
    );
    const tools = CLI_COMMANDS.map((spec) => spec.tool);
    expect(new Set(tools).size).toBe(15);
    const addresses = CLI_COMMANDS.map((spec) => `${spec.group} ${spec.command}`);
    expect(new Set(addresses).size).toBe(15);
  });

  it('每条命令的 server 归属与工具集一致', () => {
    for (const spec of CLI_COMMANDS) {
      const expected = (UPSTREAM_TOOL_NAMES as readonly string[]).includes(spec.tool)
        ? 'upstream'
        : 'runtime';
      expect(spec.server, `${spec.tool} server`).toBe(expected);
    }
  });

  it('每条命令的旗标逐项覆盖 inputSchema 属性（无遗漏、无多余）', () => {
    for (const spec of CLI_COMMANDS) {
      const schema = INPUT_SCHEMA_BY_TOOL[spec.tool];
      expect(schema, `${spec.tool} inputSchema`).toBeDefined();
      const properties = Object.keys(schema?.properties ?? {});
      const flagArgs = spec.flags.map((flag) => flag.arg);
      expect(new Set(flagArgs).size, `${spec.tool} 旗标 arg 重复`).toBe(flagArgs.length);
      expect([...flagArgs].sort(), `${spec.tool} 旗标未逐一覆盖 inputSchema 属性`).toEqual(
        [...properties].sort(),
      );
    }
  });

  it('requiredArgs 与 inputSchema.required 一致（缺必填即参数错误）', () => {
    for (const spec of CLI_COMMANDS) {
      const required = [...(INPUT_SCHEMA_BY_TOOL[spec.tool]?.required ?? [])].sort();
      expect([...spec.requiredArgs].sort(), `${spec.tool} required`).toEqual(required);
      for (const arg of spec.requiredArgs) {
        expect(flagOf(spec, arg), `${spec.tool} 必填 ${arg} 缺少旗标`).toBeDefined();
      }
    }
  });

  it('§2.3 规范短名映射逐条成立', () => {
    const canonical: readonly (readonly [string, string, string, string])[] = [
      ['dda', 'list-assets', '--domain', 'domain'],
      ['dda', 'list-assets', '--include-incremental-status', 'include_incremental_status'],
      ['dda', 'portrait', '--entity-id', 'entity_id'],
      ['dda', 'portrait', '--view', 'view_mode'],
      ['dda', 'product', '--product-id', 'product_id'],
      ['dda', 'product', '--skc-id', 'skc_id'],
      ['dda', 'product', '--include-reviews-sample', 'include_reviews_sample'],
      ['dda', 'store-stock', '--shop-ids', 'shop_ids'],
      ['dka', 'benefit-vocab', '--pls-role', 'pls_p2_role'],
      ['dka', 'benefit-vocab', '--pls-l-focus', 'pls_l_focus'],
      ['dka', 'benefit-vocab', '--claim-a', 'claim_a_pattern'],
      ['doa', 'fabe-order', '--channel', 'channel_code'],
      ['doa', 'fabe-order', '--pls-s2-friction', 'pls_s2_friction'],
      ['doa', 'validate', '--shape', 'shape_id'],
      ['doa', 'validate', '--payload-file', 'payload'],
      ['m1', 'check-pls', '--compare-entity-ids', 'compare_entity_ids'],
      ['m1', 'check-pls', '--persist', 'persist_snapshot'],
      ['m2', 'e0', '--approval-id', 'approval_id'],
      ['m2', 'e0', '--draft-payload-file', 'draft_payload'],
      ['m2', 'e0', '--review-note', 'review_note'],
      ['m3', 'eval-map', '--q4-reason', 'q4_override_reason'],
      ['m3', 'eval-map', '--operator-id', 'operator_id'],
      ['m4', 'optimize', '--target-slots', 'target_slots_k'],
      ['m4', 'optimize', '--candidates', 'candidate_product_ids'],
      ['m4', 'optimize', '--auto-replace-risks', 'auto_replace_risks'],
      ['m4', 'optimize', '--persist-plan', 'persist_plan'],
      ['m5', 'issue-workorder', '--entity-type', 'target_entity_type'],
      ['m5', 'issue-workorder', '--entity-id', 'target_entity_id'],
      ['m5', 'issue-workorder', '--benefit-id', 'selected_benefit_id'],
      ['m5', 'issue-workorder', '--benefit-text', 'selected_benefit_text'],
      ['m5', 'issue-workorder', '--discount', 'prompt_discount'],
      ['m5', 'issue-workorder', '--issued-by', 'issued_by'],
      ['m6', 'review-e1', '--adopted-terms', 'adopted_benefit_terms'],
      ['m6', 'review-e1', '--approved-by', 'approved_by'],
      ['m7', 'predict-alloc', '--product-ids', 'product_ids'],
      ['m7', 'predict-alloc', '--candidate-entities', 'candidate_entity_ids'],
      ['m7', 'predict-alloc', '--persist-ledger', 'persist_ledger'],
      ['m7', 'audit-transfer', '--ledger-id', 'ledger_id'],
      ['m7', 'audit-transfer', '--decision-note', 'decision_note'],
      ['m7', 'audit-transfer', '--decided-by', 'decided_by'],
    ];
    for (const [group, command, flag, arg] of canonical) {
      const spec = findCliCommand(group, command);
      expect(spec, `命令 ${group} ${command}`).toBeDefined();
      expect(spec?.flags.some((item) => item.flag === flag && item.arg === arg), `${flag}→${arg}`).toBe(
        true,
      );
    }
  });

  it('旗标值类型：数字 / 布尔 / 逗号列表 / JSON 文件按规格标注', () => {
    const kindOf = (group: string, command: string, flag: string): string | undefined =>
      findCliCommand(group, command)?.flags.find((item) => item.flag === flag)?.kind;
    expect(kindOf('dda', 'store-stock', '--shop-ids')).toBe('list');
    expect(kindOf('doa', 'fabe-order', '--pls-s2-friction')).toBe('number');
    expect(kindOf('doa', 'validate', '--payload-file')).toBe('json-file');
    expect(kindOf('m1', 'check-pls', '--persist')).toBe('boolean');
    expect(kindOf('m2', 'e0', '--draft-payload-file')).toBe('json-file');
    expect(kindOf('m3', 'eval-map', '--proposed-discount')).toBe('number');
    expect(kindOf('m4', 'optimize', '--target-slots')).toBe('number');
    expect(kindOf('m4', 'optimize', '--candidates')).toBe('list');
    expect(kindOf('m5', 'issue-workorder', '--discount')).toBe('number');
    expect(kindOf('m6', 'review-e1', '--adopted-terms')).toBe('list');
    expect(kindOf('m7', 'predict-alloc', '--product-ids')).toBe('list');
    expect(kindOf('m7', 'predict-alloc', '--candidate-entities')).toBe('list');
    expect(kindOf('m7', 'audit-transfer', '--product-id')).toBe('string');
  });

  it('全表深冻结，且不使用保留的 --json 旗标名', () => {
    expect(Object.isFrozen(CLI_COMMANDS)).toBe(true);
    for (const spec of CLI_COMMANDS) {
      expect(Object.isFrozen(spec), `${spec.tool} spec 冻结`).toBe(true);
      expect(Object.isFrozen(spec.flags), `${spec.tool} flags 冻结`).toBe(true);
      expect(spec.flags.some((flag) => flag.flag === '--json')).toBe(false);
    }
  });

  it('findCliCommand：命中返回同一对象，未命中返回 undefined', () => {
    const spec = findCliCommand('m1', 'check-pls');
    expect(spec?.tool).toBe('ao_check_audience_and_pls');
    expect(spec).toBe(CLI_COMMANDS.find((item) => item.group === 'm1' && item.command === 'check-pls'));
    expect(findCliCommand('m1', 'nope')).toBeUndefined();
    expect(findCliCommand('nope', 'check-pls')).toBeUndefined();
  });
});

describe('建表断言（Fail-Fast：旗标与 Schema 漂移不可静默通过）', () => {
  const seed = {
    group: 'x',
    command: 'y',
    tool: 'dda_list_assets',
    summary: '测试',
  } as const;
  const stringFlagSpec = (arg: string): CliFlagSpec => ({ flag: `--${arg}`, arg, kind: 'string' });

  it('重复旗标参数 → 抛错', () => {
    expect(() =>
      buildCommand('upstream', { ...seed, flags: [stringFlagSpec('a'), stringFlagSpec('a')] }, {
        properties: { a: {} },
      }),
    ).toThrowError(/重复旗标/);
  });

  it('Schema 属性缺少旗标 → 抛错', () => {
    expect(() =>
      buildCommand('upstream', { ...seed, flags: [stringFlagSpec('a')] }, {
        properties: { a: {}, b: {} },
      }),
    ).toThrowError(/缺少旗标：b/);
  });

  it('旗标指向不存在的属性 → 抛错', () => {
    expect(() =>
      buildCommand('upstream', { ...seed, flags: [stringFlagSpec('a'), stringFlagSpec('z')] }, {
        properties: { a: {} },
      }),
    ).toThrowError(/不存在/);
  });

  it('required 属性没有对应旗标 → 抛错', () => {
    expect(() =>
      buildCommand('upstream', { ...seed, flags: [stringFlagSpec('a'), stringFlagSpec('b')] }, {
        required: ['c'],
        properties: { a: {}, b: {} },
      }),
    ).toThrowError(/必填属性缺少旗标：c/);
  });

  it('合规输入返回深冻结的命令（requiredArgs 直接取自 Schema）', () => {
    const spec = buildCommand('upstream', { ...seed, flags: [stringFlagSpec('a')] }, {
      required: ['a'],
      properties: { a: {} },
    });
    expect(Object.isFrozen(spec)).toBe(true);
    expect(Object.isFrozen(spec.flags)).toBe(true);
    expect(Object.isFrozen(spec.flags[0])).toBe(true);
    expect(spec.requiredArgs).toEqual(['a']);
  });
});