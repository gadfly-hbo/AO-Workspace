import { describe, expect, it } from 'vitest';
import {
  AO_MCP_TOOL_NAMES,
  isAllowedAoMcpTool,
  mcpToolName,
  parseMcpToolName,
  parseToolResult,
  toCardRender,
} from './result.js';
import type { ParsedToolResult } from './result.js';

const TRACE = {
  dda_contract_version: '1.0.0',
  dda_snapshot_id: 'SNAP-SYN-01',
  doa_contract_version: '1.0.0',
  ao_rule_version: 'ao-rules-v2.0.0',
  external_model_version: 'N/A',
  ao_code_version: '0.1.0',
  executed_at: '2026-12-11T00:00:00.000Z',
} as const;

function failureEnvelope(code: string, data: unknown = null, recovery = 'RECOVERY') {
  return {
    ok: false,
    data,
    error: { code, message: `合成 ${code}`, recovery_action: recovery },
    traceability: TRACE,
  };
}

function successEnvelope(data: unknown) {
  return { ok: true, data, error: null, traceability: TRACE };
}

function piConverted(envelope: unknown, isError: boolean): unknown {
  const text = JSON.stringify(envelope);
  return {
    content: [{ type: 'text', text }],
    details: { server: 'ao-runtime-mcp', tool: 'x' },
    structuredContent: { content: [{ type: 'text', text }], isError },
    ...(isError ? { isError: true } : {}),
  };
}

function parsedFailure(code: string, data: unknown = null): ParsedToolResult {
  return parseToolResult(piConverted(failureEnvelope(code, data), true), true);
}

describe('工具名与解析（H06/H07）', () => {
  it('15 个 AO MCP 工具名全部可解析，且拒绝非白名单工具', () => {
    expect(AO_MCP_TOOL_NAMES).toHaveLength(15);
    expect(new Set(AO_MCP_TOOL_NAMES).size).toBe(15);
    for (const name of AO_MCP_TOOL_NAMES) {
      const parsed = parseMcpToolName(name);
      expect(parsed).not.toBeNull();
      expect(mcpToolName(parsed!.server, parsed!.tool)).toBe(name);
      expect(isAllowedAoMcpTool(parsed!.server, parsed!.tool)).toBe(true);
    }
    expect(parseMcpToolName('mcp__ao_runtime_mcp__dda_list_assets')).toBeNull();
    expect(parseMcpToolName('read')).toBeNull();
    expect(isAllowedAoMcpTool('other-server', 'ao_check_audience_and_pls')).toBe(false);
    expect(mcpToolName('ao-runtime-mcp', 'ao_check_audience_and_pls')).toBe(
      'mcp__ao_runtime_mcp__ao_check_audience_and_pls',
    );
  });

  it('解析 Pi converted result（structuredContent 内是原始 CallToolResult）', () => {
    const parsed = parseToolResult(piConverted(successEnvelope({ gate_status: 'full' }), false));
    expect(parsed.ok).toBe(true);
    expect(parsed.envelope).toBe(true);
    expect(parsed.data).toEqual({ gate_status: 'full' });
    expect(parsed.traceability).toEqual(TRACE);
    expect(Object.keys(parsed.traceability ?? {})).toHaveLength(7);
  });

  it('解析原始 MCP CallToolResult（失败信封只在 content 文本块，isError:true）', () => {
    const envelope = failureEnvelope('PROXY_SCORE_DISABLED', { gate_status: 'proxy' });
    const parsed = parseToolResult(
      { content: [{ type: 'text', text: JSON.stringify(envelope) }], isError: true },
      true,
    );
    expect(parsed.ok).toBe(false);
    expect(parsed.error?.code).toBe('PROXY_SCORE_DISABLED');
    expect(parsed.error?.recovery_action).toBe('RECOVERY');
    expect(parsed.failClosedCode).toBe('PROXY_SCORE_DISABLED');
    expect(parsed.data).toEqual({ gate_status: 'proxy' });
  });

  it('解析直接 AO envelope 与普通上游输出', () => {
    const direct = parseToolResult(successEnvelope({ pls_code: 'PLS-1' }));
    expect(direct.envelope).toBe(true);
    expect(direct.data).toEqual({ pls_code: 'PLS-1' });

    const plain = parseToolResult({
      content: [{ type: 'text', text: JSON.stringify({ conforms: true, violations: [] }) }],
      structuredContent: { conforms: true, violations: [] },
    });
    expect(plain.envelope).toBe(false);
    expect(plain.ok).toBe(true);
    expect(plain.data).toEqual({ conforms: true, violations: [] });
  });

  it('7 类 Fail-Closed 全部识别；模块错误不伪造恢复动作与 Fail-Closed 分类', () => {
    const codes = [
      'UNSUPPORTED_ENTITY',
      'PROXY_SCORE_DISABLED',
      'E0_NOT_APPROVED',
      'Q4_INTERCEPT_REQUIRED',
      'DISCOUNT_BELOW_70',
      'CLUSTERING_GATE_UNMET',
      'INSUFFICIENT_UV_SAMPLE',
    ];
    for (const code of codes) {
      expect(parsedFailure(code).failClosedCode).toBe(code);
    }
    const moduleError = parseToolResult(
      {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ error: { code: 'M1_INPUT_INVALID', message: '模块错误' } }),
          },
        ],
        isError: true,
      },
      true,
    );
    expect(moduleError.failClosedCode).toBeNull();
    expect(moduleError.error?.recovery_action).toBeUndefined();
    expect(moduleError.ok).toBe(false);
  });
});

describe('5 类卡片映射（H05）', () => {
  it('E0_NOT_APPROVED 与 save_draft 成功都渲染 E0ApprovalCard（需人工）', () => {
    const errorCard = toCardRender({
      server: 'ao-runtime-mcp',
      tool: 'ao_issue_content_workorder',
      args: { product_id: 'PROD-SYN-26Q4-001' },
      parsed: parsedFailure('E0_NOT_APPROVED', { approval_status: 'ai_draft' }),
    });
    expect(errorCard).toEqual({
      cardType: 'E0ApprovalCard',
      payload: {
        error: expect.objectContaining({ code: 'E0_NOT_APPROVED' }),
        data: { approval_status: 'ai_draft' },
        input: { product_id: 'PROD-SYN-26Q4-001' },
      },
      requiresHumanAction: true,
    });

    const draftCard = toCardRender({
      server: 'ao-runtime-mcp',
      tool: 'ao_draft_and_approve_e0',
      args: { action: 'save_draft', product_id: 'PROD-SYN-26Q4-001' },
      parsed: parseToolResult(piConverted(successEnvelope({ approval_status: 'ai_draft' }), false)),
    });
    expect(draftCard?.cardType).toBe('E0ApprovalCard');
    expect(draftCard?.requiresHumanAction).toBe(true);

    const approveCard = toCardRender({
      server: 'ao-runtime-mcp',
      tool: 'ao_draft_and_approve_e0',
      args: { action: 'approve', product_id: 'PROD-SYN-26Q4-001' },
      parsed: parseToolResult(piConverted(successEnvelope({ approval_status: 'approved' }), false)),
    });
    expect(approveCard).toBeNull();
  });

  it('Q4_INTERCEPT_REQUIRED 渲染 Q4InterceptCard，保留错误、输入与最低理由长度', () => {
    const card = toCardRender({
      server: 'ao-runtime-mcp',
      tool: 'ao_eval_map_and_push',
      args: { product_id: 'PROD-SYN-26Q4-014', push_target: 'M5' },
      parsed: parsedFailure('Q4_INTERCEPT_REQUIRED', { min_reason_chars: 10, provided_chars: 0 }),
    });
    expect(card).toEqual({
      cardType: 'Q4InterceptCard',
      payload: {
        error: expect.objectContaining({ code: 'Q4_INTERCEPT_REQUIRED' }),
        input: { product_id: 'PROD-SYN-26Q4-014', push_target: 'M5' },
        minimum_reason_length: 10,
      },
      requiresHumanAction: true,
    });
  });

  it('AssortmentHealthCard / WorkOrderCard 按成功工具渲染', () => {
    const assortment = toCardRender({
      server: 'ao-runtime-mcp',
      tool: 'ao_optimize_assortment',
      args: {},
      parsed: parseToolResult(piConverted(successEnvelope({ plan: [] }), false)),
    });
    expect(assortment).toEqual({
      cardType: 'AssortmentHealthCard',
      payload: { plan: [] },
      requiresHumanAction: true,
    });

    const workorder = toCardRender({
      server: 'ao-runtime-mcp',
      tool: 'ao_issue_content_workorder',
      args: {},
      parsed: parseToolResult(piConverted(successEnvelope({ workorder_code: 'WO-SYN-1' }), false)),
    });
    expect(workorder).toEqual({
      cardType: 'WorkOrderCard',
      payload: { workorder_code: 'WO-SYN-1' },
      requiresHumanAction: false,
    });
  });

  it('TransferAuditCard：UV 不足不需人工；audit 成功且有待逐条决策的建议需人工', () => {
    const insufficient = toCardRender({
      server: 'ao-runtime-mcp',
      tool: 'ao_audit_channel_transfer_and_eval',
      args: { product_id: 'PROD-SYN-26Q4-302', action: 'audit' },
      parsed: parsedFailure('INSUFFICIENT_UV_SAMPLE', { current_uv: 1420, required_uv: 2000 }),
    });
    expect(insufficient?.cardType).toBe('TransferAuditCard');
    expect(insufficient?.requiresHumanAction).toBe(false);

    const withSuggestions = toCardRender({
      server: 'ao-runtime-mcp',
      tool: 'ao_audit_channel_transfer_and_eval',
      args: { action: 'audit' },
      parsed: parseToolResult(
        piConverted(successEnvelope({ transfer_suggestions: [{ target_shop_id: 'SHOP-SYN-A' }] }), false),
      ),
    });
    expect(withSuggestions?.requiresHumanAction).toBe(true);

    const noSuggestions = toCardRender({
      server: 'ao-runtime-mcp',
      tool: 'ao_audit_channel_transfer_and_eval',
      args: { action: 'audit' },
      parsed: parseToolResult(piConverted(successEnvelope({ transfer_suggestions: [] }), false)),
    });
    expect(noSuggestions?.requiresHumanAction).toBe(false);
  });

  it('普通查询/写操作不渲染卡片', () => {
    expect(
      toCardRender({
        server: 'ao-runtime-mcp',
        tool: 'ao_check_audience_and_pls',
        args: {},
        parsed: parseToolResult(piConverted(successEnvelope({}), false)),
      }),
    ).toBeNull();
  });
});