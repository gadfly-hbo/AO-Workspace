/**
 * `skills/drill/scenarios.json` 静态校验（Issue #10 · 分段 B / AO-P3-03）。
 *
 * 只读文件与导入真源常量，不 spawn 子进程、不写文件、不连网，秒级完成。
 * 单一真源纪律：15 个工具名 / 两个 server 名 / 两个环境变量 / 7 类 Fail-Closed
 * 全部从 `@ao/core` / `@ao/mcp` 导入，测试内不保留第二份副本。
 *
 * 校验目标：
 * 1. 6 个场景齐全（D1：6 ≥ Issue 的 5），Demo 原文指令与主 Skill 对齐 spec §5.7；
 * 2. 每个步骤的工具名 ∈ 15 个真实工具，且 server 归属正确；
 * 3. 每个步骤至少一条机器可判定断言；断言种类与路径白名单受控；
 * 4. 7 类 Fail-Closed 各被至少一个 `failClosed` 断言真实引用；
 * 5. 4 类人工必停各被至少一个 `humanStop` 步骤建模，且此前存在阻断断言；
 * 6. 模板引用只指向同场景更早步骤；只用合成 id、无本机绝对路径、无 `mcp__` 字面量；
 * 7. 运行器存在且不含三方 SDK / `process.execPath` / 本机绝对路径。
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FAIL_CLOSED_ERROR_CODES, RUNTIME_DB_PATH_ENV } from '@ao/core';
import {
  AO_RUNTIME_MCP_SERVER_NAME,
  DDA_CONTRACT_PATH_ENV,
  RUNTIME_TOOL_NAMES,
  UPSTREAM_READONLY_MCP_SERVER_NAME,
  UPSTREAM_TOOL_NAMES,
} from '@ao/mcp';

const DRILL_ROOT = dirname(fileURLToPath(import.meta.url));
const SKILLS_ROOT = resolve(DRILL_ROOT, '..');
const REPO_ROOT = resolve(SKILLS_ROOT, '..');

const SCENARIOS_PATH = join(DRILL_ROOT, 'scenarios.json');
const RUNNER_PATH = join(DRILL_ROOT, 'run-drill.mjs');
const MCP_CONFIG_PATH = join(REPO_ROOT, 'skills', 'mcp-template.json');

const ALL_TOOL_NAMES: readonly string[] = [...UPSTREAM_TOOL_NAMES, ...RUNTIME_TOOL_NAMES];
const UPSTREAM_TOOL_SET: ReadonlySet<string> = new Set<string>(UPSTREAM_TOOL_NAMES);
const FAIL_CLOSED_SET: ReadonlySet<string> = new Set<string>(FAIL_CLOSED_ERROR_CODES);

const SERVER_NAMES = [UPSTREAM_READONLY_MCP_SERVER_NAME, AO_RUNTIME_MCP_SERVER_NAME] as const;
const SERVER_NAME_SET: ReadonlySet<string> = new Set<string>(SERVER_NAMES);

/** spec §5.7 的 6 个场景（Demo 原文指令 + 主 Skill）。顺序即 s1–s6。 */
const EXPECTED_SCENARIOS = [
  {
    id: 'S1',
    instruction: '帮我看一下昆明南屏街店和抖音测试号的客群画像，对比广州北京路店差异',
    skills: ['ao-audience-pls'],
  },
  {
    id: 'S2',
    instruction: '帮我给未上市新品 D01 准备上市前背书，并生成抖音直播间脚本工单',
    skills: ['ao-product-fabe', 'ao-content-workorder'],
  },
  {
    id: 'S3',
    instruction: '把重工机能羽绒服 D08 推给昆明南屏街店做排品',
    skills: ['ao-merchandise-plan'],
  },
  {
    id: 'S4',
    instruction: '按 25 坑位给昆明店做 2026Q4 波段排品，剔除断码和不建议推款式',
    skills: ['ao-merchandise-plan'],
  },
  {
    id: 'S5',
    instruction: '巡检满 2,000 人购买的错配库存给跨店调拨建议，并对比 D02 预测与真实买家差异',
    skills: ['ao-merchandise-plan'],
  },
  {
    id: 'S6',
    instruction: '复盘 D02 买家好评并采纳抱娃不勾丝升级卖点，顺便检查 J03 评价是否达标',
    skills: ['ao-reputation-governance'],
  },
] as const;

/** 4 类人工必停（spec §5.3 / 规格书 §3.4）。 */
const HUMAN_STOP_IDS = ['①', '②', '③', '④'] as const;

/** 运行器支持的断言种类（与 `run-drill.mjs` 实现一一对应）。 */
const ASSERTION_KINDS = [
  'envelopeOk',
  'failClosed',
  'toolError',
  'equal',
  'notEqual',
  'present',
  'absent',
  'matches',
  'contains',
  'length',
  'lengthEquals',
  'atMost',
  'atLeast',
  'atLeastLength',
  'allEqual',
  'allIn',
  'allDistinct',
  'sumApprox',
  'lessThanOrEqualPath',
  'noOverlap',
  'jsonNotMatches',
  'jsonNotContains',
] as const;

interface Assertion {
  readonly kind: string;
  readonly path?: string;
  readonly otherPath?: string;
  readonly pathA?: string;
  readonly pathB?: string;
  readonly field?: string;
  readonly fieldA?: string;
  readonly fieldB?: string;
  readonly paths?: readonly string[];
  readonly values?: readonly unknown[];
  readonly value?: unknown;
  readonly valueFrom?: string;
  readonly pattern?: string;
  readonly text?: string;
  readonly code?: string;
  readonly messageContains?: string;
  readonly tolerance?: number;
  readonly numeratorPath?: string;
  readonly denominatorPath?: string;
}

interface StepExpectation {
  readonly isError: boolean;
  readonly assertions: readonly Assertion[];
}

interface Step {
  readonly id: string;
  readonly server: string;
  readonly tool: string;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly humanStop?: string;
  readonly note?: string;
  readonly expect: StepExpectation;
}

interface Scenario {
  readonly id: string;
  readonly instruction: string;
  readonly primarySkills: readonly string[];
  readonly humanStops?: readonly string[];
  readonly steps: readonly Step[];
}

interface ScenariosFile {
  readonly version: string;
  readonly changeId: string;
  readonly demoBaseline: string;
  readonly dataPolicy: string;
  readonly scenarios: readonly Scenario[];
}

function failMissing(what: string): never {
  expect.fail(`断言失败：缺少 ${what}`);
}

function loadScenarios(): ScenariosFile {
  if (!existsSync(SCENARIOS_PATH)) {
    failMissing('skills/drill/scenarios.json');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(SCENARIOS_PATH, 'utf8'));
  } catch (error) {
    expect.fail(`skills/drill/scenarios.json 不是合法 JSON：${(error as Error).message}`);
  }
  expect(parsed, 'scenarios.json 顶层必须是对象').toBeTypeOf('object');
  return parsed as ScenariosFile;
}

function collectTemplates(value: unknown, found: string[]): void {
  if (typeof value === 'string') {
    for (const match of value.matchAll(/\{\{([A-Za-z0-9_-]+)\./g)) {
      found.push(match[1] ?? '');
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectTemplates(item, found);
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) collectTemplates(item, found);
  }
}

/** 全文件出现的一切带前缀 id 必须含 `SYN`（合成集），或为演练自造的 `SYN-DRILL-*`。 */
function syntheticIdTokens(text: string): string[] {
  const pattern =
    /\b(?:SHOP|ACC|PROD|SKC|BATCH|SNAP|PTN|APPR|LEDGER|OVR|EVOL|PLAN|ASSESS|RPT|REQ|GOV-E1|DKA-B|DKA-ENTRY)-[A-Za-z0-9-]+/g;
  return [...text.matchAll(pattern)].map((match) => match[0]);
}

function assertionCodes(scenario: Scenario): string[] {
  return scenario.steps.flatMap((step) =>
    step.expect.assertions
      .filter((assertion) => assertion.kind === 'failClosed')
      .map((assertion) => assertion.code ?? ''),
  );
}

describe('演练声明：6 个场景与 Demo / spec §5.7 对齐（D1：6 ≥ 5）', () => {
  it('scenarios.json 存在且顶层字段齐全，demoBaseline 指向冻结 Demo', () => {
    const file = loadScenarios();
    for (const key of ['version', 'changeId', 'demoBaseline', 'dataPolicy', 'scenarios'] as const) {
      expect(file, `缺少顶层字段 ${key}`).toHaveProperty(key);
    }
    expect(file.changeId).toBe('ao-pi-skills-mcp-template');
    expect(file.demoBaseline).toBe('docs/demo/ao-workbench-v2-dual-mode-demo.html');
    expect(existsSync(join(REPO_ROOT, file.demoBaseline)), `缺少冻结 Demo ${file.demoBaseline}`).toBe(
      true,
    );
    expect(file.dataPolicy).toContain('合成');
  });

  it('恰好 6 个场景，id 为 S1–S6 且不重复', () => {
    const file = loadScenarios();
    expect(file.scenarios).toHaveLength(6);
    expect(file.scenarios.map((scenario) => scenario.id)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6']);
    expect(new Set(file.scenarios.map((scenario) => scenario.id)).size).toBe(6);
  });

  it('每个场景使用冻结 Demo 原话指令，并指向真实存在的 Skill 目录', () => {
    const file = loadScenarios();
    for (const expected of EXPECTED_SCENARIOS) {
      const scenario = file.scenarios.find((entry) => entry.id === expected.id);
      expect(scenario, `缺少场景 ${expected.id}`).toBeTruthy();
      expect(scenario?.instruction, `${expected.id} 指令必须逐字等于 Demo 原文`).toBe(
        expected.instruction,
      );
      expect(scenario?.primarySkills, `${expected.id} 主 Skill 不符`).toEqual(expected.skills);
      expect((scenario?.steps ?? []).length, `${expected.id} 至少要有 1 个步骤`).toBeGreaterThan(0);
      for (const skill of expected.skills) {
        expect(
          existsSync(join(SKILLS_ROOT, skill, 'SKILL.md')),
          `${expected.id} 引用的 Skill 缺少 ${skill}/SKILL.md`,
        ).toBe(true);
      }
    }
  });
});

describe('步骤：工具名 / server 归属 / 模板引用', () => {
  it('每个步骤的工具名 ∈ 15 个真实工具，server 归属正确', () => {
    const file = loadScenarios();
    for (const scenario of file.scenarios) {
      for (const step of scenario.steps) {
        expect(ALL_TOOL_NAMES, `${scenario.id}/${step.id}: 未知工具 ${step.tool}`).toContain(step.tool);
        const expectedServer = UPSTREAM_TOOL_SET.has(step.tool)
          ? UPSTREAM_READONLY_MCP_SERVER_NAME
          : AO_RUNTIME_MCP_SERVER_NAME;
        expect(step.server, `${scenario.id}/${step.id}: ${step.tool} 的 server 归属错误`).toBe(
          expectedServer,
        );
        expect(SERVER_NAME_SET.has(step.server)).toBe(true);
        expect(step.arguments, `${scenario.id}/${step.id}: arguments 必须是对象`).toBeTypeOf('object');
      }
    }
  });

  it('场景内步骤 id 唯一，且模板只引用更早的步骤', () => {
    const file = loadScenarios();
    for (const scenario of file.scenarios) {
      const seen: string[] = [];
      for (const step of scenario.steps) {
        expect(seen, `${scenario.id}: 步骤 id 重复 ${step.id}`).not.toContain(step.id);
        const found: string[] = [];
        collectTemplates(step.arguments, found);
        collectTemplates(step.expect, found);
        for (const reference of found) {
          expect(
            seen,
            `${scenario.id}/${step.id}: 模板引用了不存在或更晚的步骤 {{${reference}.…}}`,
          ).toContain(reference);
        }
        seen.push(step.id);
      }
    }
  });

  it('每个步骤至少一条断言；断言种类在白名单内且必填字段齐全', () => {
    const file = loadScenarios();
    for (const scenario of file.scenarios) {
      for (const step of scenario.steps) {
        expect(step.expect, `${scenario.id}/${step.id}: 缺少 expect`).toBeTypeOf('object');
        expect(typeof step.expect.isError, `${scenario.id}/${step.id}: expect.isError 必须是布尔`).toBe(
          'boolean',
        );
        expect(
          step.expect.assertions.length,
          `${scenario.id}/${step.id}: 至少要有 1 条断言`,
        ).toBeGreaterThan(0);
        for (const assertion of step.expect.assertions) {
          expect(
            ASSERTION_KINDS as readonly string[],
            `${scenario.id}/${step.id}: 未知断言种类 ${assertion.kind}`,
          ).toContain(assertion.kind);
          const needsPath = [
            'equal',
            'notEqual',
            'present',
            'absent',
            'matches',
            'contains',
            'length',
            'atMost',
            'atLeast',
            'atLeastLength',
            'allEqual',
            'allIn',
          ];
          if (needsPath.includes(assertion.kind)) {
            expect(assertion.path, `${scenario.id}/${step.id}: ${assertion.kind} 缺少 path`).toBeTypeOf(
              'string',
            );
          }
          if (assertion.kind === 'equal') {
            expect(
              assertion.value !== undefined || assertion.valueFrom !== undefined,
              `${scenario.id}/${step.id}: equal 需要 value 或 valueFrom`,
            ).toBe(true);
          }
          if (assertion.kind === 'matches' || assertion.kind === 'jsonNotMatches') {
            expect(assertion.pattern, `${scenario.id}/${step.id}: ${assertion.kind} 缺少 pattern`).toBeTypeOf(
              'string',
            );
            expect(() => new RegExp(assertion.pattern ?? ''), '正则必须可编译').not.toThrow();
          }
          if (assertion.kind === 'jsonNotContains') {
            expect(assertion.text, `${scenario.id}/${step.id}: jsonNotContains 缺少 text`).toBeTypeOf(
              'string',
            );
          }
          if (assertion.kind === 'failClosed') {
            expect(
              FAIL_CLOSED_SET.has(assertion.code ?? ''),
              `${scenario.id}/${step.id}: failClosed 码 ${String(assertion.code)} 不在 7 类内`,
            ).toBe(true);
            expect(step.expect.isError, `${scenario.id}/${step.id}: failClosed 步骤必须 isError:true`).toBe(
              true,
            );
          }
          if (assertion.kind === 'toolError') {
            expect(assertion.code, `${scenario.id}/${step.id}: toolError 缺少 code`).toBeTypeOf('string');
            expect(step.expect.isError, `${scenario.id}/${step.id}: toolError 步骤必须 isError:true`).toBe(
              true,
            );
          }
          if (assertion.kind === 'envelopeOk') {
            expect(step.expect.isError, `${scenario.id}/${step.id}: envelopeOk 步骤必须 isError:false`).toBe(
              false,
            );
          }
        }
      }
    }
  });

  it('运行态成功步骤都显式断言信封成功（envelopeOk）', () => {
    const file = loadScenarios();
    for (const scenario of file.scenarios) {
      for (const step of scenario.steps) {
        if (step.server !== AO_RUNTIME_MCP_SERVER_NAME || step.expect.isError) continue;
        expect(
          step.expect.assertions.some((assertion) => assertion.kind === 'envelopeOk'),
          `${scenario.id}/${step.id}: 运行态成功步骤缺少 envelopeOk`,
        ).toBe(true);
      }
    }
  });
});

describe('7 类 Fail-Closed 与 4 类人工必停的运行态覆盖', () => {
  it('7 类 Fail-Closed 各被至少一个场景的 failClosed 断言真实引用', () => {
    const file = loadScenarios();
    const covered = new Set<string>();
    for (const scenario of file.scenarios) {
      for (const code of assertionCodes(scenario)) covered.add(code);
    }
    expect([...covered].sort()).toEqual([...FAIL_CLOSED_ERROR_CODES].sort());
  });

  it('4 类人工必停各被至少一个 humanStop 步骤建模，且此前已有阻断断言', () => {
    const file = loadScenarios();
    const covered = new Set<string>();
    for (const scenario of file.scenarios) {
      const stepStops = scenario.steps
        .map((step) => step.humanStop)
        .filter((value): value is string => value !== undefined);
      expect(
        [...new Set(stepStops)].sort(),
        `${scenario.id}: humanStops 字段与步骤标记必须一致`,
      ).toEqual([...(scenario.humanStops ?? [])].sort());
      for (const [index, step] of scenario.steps.entries()) {
        if (step.humanStop === undefined) continue;
        covered.add(step.humanStop);
        expect(
          HUMAN_STOP_IDS as readonly string[],
          `${scenario.id}/${step.id}: 未知人工必停 ${step.humanStop}`,
        ).toContain(step.humanStop);
        expect(step.expect.isError, `${scenario.id}/${step.id}: 人工停顿步骤必须放行成功`).toBe(false);
        const blockedBefore = scenario.steps.slice(0, index).some((previous) =>
          previous.expect.assertions.some(
            (assertion) => assertion.kind === 'failClosed' || assertion.kind === 'toolError',
          ),
        );
        expect(
          blockedBefore,
          `${scenario.id}/${step.id}: 人工停顿之前必须先有「缺人类输入被拦」的断言`,
        ).toBe(true);
      }
    }
    expect([...covered].sort()).toEqual([...HUMAN_STOP_IDS].sort());
  });

  it('两类 server 都被场景真实使用（上游只读 + 运行态内核）', () => {
    const file = loadScenarios();
    const servers = new Set(file.scenarios.flatMap((scenario) => scenario.steps.map((step) => step.server)));
    expect([...servers].sort()).toEqual([...SERVER_NAMES].sort());
  });
});

describe('合成数据与安全边界', () => {
  it('声明文件只出现合成 id（全部含 SYN），无本机绝对路径与 mcp__ 字面量', () => {
    if (!existsSync(SCENARIOS_PATH)) failMissing('skills/drill/scenarios.json');
    const raw = readFileSync(SCENARIOS_PATH, 'utf8');
    for (const token of syntheticIdTokens(raw)) {
      expect(token, `非合成 id：${token}`).toContain('SYN');
    }
    for (const prefix of ['/Users/', '/private/', '/home/']) {
      expect(raw.includes(prefix), `scenarios.json 不得包含本机路径 ${prefix}`).toBe(false);
    }
    expect(raw.includes('mcp__'), 'scenarios.json 不得出现 mcp__ 前缀字面量').toBe(false);
  });

  it('skills/mcp-template.json 仍是运行器唯一启动来源：两个 server / command=node / env 为 ${VAR}', () => {
    if (!existsSync(MCP_CONFIG_PATH)) failMissing('skills/mcp-template.json');
    const config = JSON.parse(readFileSync(MCP_CONFIG_PATH, 'utf8')) as {
      mcpServers?: Record<string, { command?: string; args?: string[]; env?: Record<string, string> }>;
    };
    const servers = config.mcpServers ?? {};
    expect(Object.keys(servers).sort()).toEqual([...SERVER_NAMES].sort());
    expect(servers[UPSTREAM_READONLY_MCP_SERVER_NAME]?.command).toBe('node');
    expect(servers[AO_RUNTIME_MCP_SERVER_NAME]?.command).toBe('node');
    expect(servers[UPSTREAM_READONLY_MCP_SERVER_NAME]?.env).toEqual({
      [DDA_CONTRACT_PATH_ENV]: `\${${DDA_CONTRACT_PATH_ENV}}`,
    });
    expect(servers[AO_RUNTIME_MCP_SERVER_NAME]?.env).toEqual({
      [RUNTIME_DB_PATH_ENV]: `\${${RUNTIME_DB_PATH_ENV}}`,
    });
  });
});

describe('stdio 回放运行器存在且守住边界', () => {
  it('skills/drill/run-drill.mjs 存在', () => {
    expect(existsSync(RUNNER_PATH), '缺少 skills/drill/run-drill.mjs').toBe(true);
  });

  it('运行器读 skills/mcp-template.json、原样使用 command、不引三方 SDK、无本机路径', () => {
    if (!existsSync(RUNNER_PATH)) failMissing('skills/drill/run-drill.mjs');
    const source = readFileSync(RUNNER_PATH, 'utf8');
    expect(source.includes('mcp-template.json'), '运行器必须读取 skills/mcp-template.json').toBe(true);
    expect(source.includes('@modelcontextprotocol/sdk'), '运行器不得引入三方 MCP SDK').toBe(false);
    expect(source.includes('process.execPath'), '运行器必须原样使用配置里的 command').toBe(false);
    expect(source.includes("spawn(entry.command"), '运行器必须按配置 command 启动').toBe(true);
    for (const prefix of ['/Users/', '/private/', '/home/']) {
      expect(source.includes(prefix), `运行器不得包含本机路径 ${prefix}`).toBe(false);
    }
    expect(source.includes('mcp__'), '运行器不得出现 mcp__ 前缀字面量').toBe(false);
  });
});
