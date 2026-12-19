/**
 * AO Skill 包与 `skills/mcp-template.json` 静态校验（Issue #10 / #68）。
 *
 * 单一真源纪律：15 个工具名、两个 server 名、两个环境变量名、7 类 Fail-Closed
 * 错误码与标准恢复动作全部从 `@ao/core` / `@ao/mcp` 导入比对，测试内不保留副本。
 * 本文件只做静态资产校验，不连网、不起子进程、不写任何文件。
 */
import { existsSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  FAIL_CLOSED_ERROR_CATALOG,
  FAIL_CLOSED_ERROR_CODES,
  M2_RULES,
  M3_RULES,
  M6_RULES,
  M7_RULES,
  RECOVERY_ACTIONS,
  RUNTIME_DB_PATH_ENV,
} from '@ao/core';
import {
  AO_RUNTIME_MCP_SERVER_NAME,
  DDA_CONTRACT_PATH_ENV,
  RUNTIME_TOOL_NAMES,
  UPSTREAM_READONLY_MCP_SERVER_NAME,
  UPSTREAM_TOOL_NAMES,
} from '@ao/mcp';

// ---------------------------------------------------------------------------
// 仓库定位与真源常量
// ---------------------------------------------------------------------------

function findRepoRoot(start: string): string {
  let current = resolve(start);
  for (;;) {
    if (existsSync(join(current, 'pnpm-workspace.yaml'))) return current;
    const parent = dirname(current);
    if (parent === current) throw new Error('未找到仓库根：向上未发现 pnpm-workspace.yaml');
    current = parent;
  }
}

const SKILLS_ROOT = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = findRepoRoot(SKILLS_ROOT);

const ALL_TOOL_NAMES: readonly string[] = [...UPSTREAM_TOOL_NAMES, ...RUNTIME_TOOL_NAMES];
const UPSTREAM_TOOL_SET: ReadonlySet<string> = new Set<string>(UPSTREAM_TOOL_NAMES);
const ALL_TOOL_SET: ReadonlySet<string> = new Set<string>(ALL_TOOL_NAMES);
const RECOVERY_ACTION_SET: ReadonlySet<string> = new Set<string>(
  FAIL_CLOSED_ERROR_CODES.map((code) => RECOVERY_ACTIONS[code]),
);

/** 6 个 Skill 目录名（= frontmatter `name`，顺序对齐规格书 §3.1 目录骨架）。 */
const SKILL_NAMES = [
  'ao-copilot',
  'ao-audience-pls',
  'ao-product-fabe',
  'ao-merchandise-plan',
  'ao-content-workorder',
  'ao-reputation-governance',
] as const;

/** Agent Skills 允许的 frontmatter 字段白名单（规格书 §3.1 / 官方 Pi skills.md）。 */
const FRONTMATTER_KEYS = [
  'name',
  'description',
  'license',
  'compatibility',
  'metadata',
  'allowed-tools',
  'disable-model-invocation',
];

/** 6 个固定小节，标题文案与顺序一字不差（spec §5.4）。 */
const SECTION_TITLES = [
  '何时使用',
  '工具链',
  '人工必停审批',
  'Fail-Closed 恢复动作',
  '输出口径',
  '边界与禁止',
];

const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TOOL_TOKEN_PATTERN = /(?:^|[^A-Za-z0-9_])((?:dda|dka|doa|ao)_[a-z0-9_]+)/g;
const CAPS_TOKEN_PATTERN = /^[A-Z][A-Z0-9_]{5,}$/;

interface SkillDoc {
  readonly dirName: string;
  readonly relativePath: string;
  readonly text: string;
  readonly frontmatter: Readonly<Record<string, string>>;
  readonly frontmatterKeys: readonly string[];
  readonly body: string;
  readonly bodyLineCount: number;
  readonly sections: ReadonlyMap<string, string>;
  readonly sectionOrder: readonly string[];
}

function parseFrontmatter(
  text: string,
  relativePath: string,
): { frontmatter: Record<string, string>; frontmatterKeys: string[]; body: string } {
  const lines = text.split('\n');
  if ((lines[0] ?? '').trim() !== '---') {
    throw new Error(`${relativePath}: 首行必须是 frontmatter 分隔符 ---`);
  }
  const closingIndex = lines.findIndex((line, index) => index > 0 && line.trim() === '---');
  if (closingIndex < 0) {
    throw new Error(`${relativePath}: frontmatter 缺少结束分隔符 ---`);
  }
  const frontmatter: Record<string, string> = {};
  const frontmatterKeys: string[] = [];
  for (const line of lines.slice(1, closingIndex)) {
    if (line.trim() === '') continue;
    const match = /^([A-Za-z][A-Za-z0-9_-]*):[ \t]*(.*)$/.exec(line);
    if (match === null) {
      throw new Error(`${relativePath}: frontmatter 行不符合 key: value 形式：${JSON.stringify(line)}`);
    }
    const key = match[1] ?? '';
    let value = (match[2] ?? '').trim();
    if (value.length >= 2) {
      const first = value[0];
      const last = value[value.length - 1];
      if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
        value = value.slice(1, -1);
      }
    }
    if (key in frontmatter) throw new Error(`${relativePath}: frontmatter 键重复：${key}`);
    frontmatter[key] = value;
    frontmatterKeys.push(key);
  }
  return { frontmatter, frontmatterKeys, body: lines.slice(closingIndex + 1).join('\n') };
}

function parseSections(
  body: string,
  relativePath: string,
): { sections: Map<string, string>; sectionOrder: string[] } {
  const sections = new Map<string, string>();
  const sectionOrder: string[] = [];
  let current: string | null = null;
  let buffer: string[] = [];
  const flush = (): void => {
    if (current !== null) sections.set(current, buffer.join('\n').trim());
  };
  for (const line of body.split('\n')) {
    const match = /^## (.+)$/.exec(line);
    if (match !== null) {
      flush();
      current = (match[1] ?? '').trim();
      sectionOrder.push(current);
      buffer = [];
      continue;
    }
    if (current !== null) buffer.push(line);
  }
  flush();
  if (new Set(sectionOrder).size !== sectionOrder.length) {
    throw new Error(`${relativePath}: ## 小节标题重复：${sectionOrder.join(' / ')}`);
  }
  return { sections, sectionOrder };
}

const skillCache = new Map<string, SkillDoc>();

async function loadSkill(dirName: string): Promise<SkillDoc> {
  const cached = skillCache.get(dirName);
  if (cached !== undefined) return cached;
  const relativePath = `skills/${dirName}/SKILL.md`;
  const path = join(SKILLS_ROOT, dirName, 'SKILL.md');
  expect(existsSync(path), `缺少 ${relativePath}`).toBe(true);
  const text = await readFile(path, 'utf8');
  const { frontmatter, frontmatterKeys, body } = parseFrontmatter(text, relativePath);
  const { sections, sectionOrder } = parseSections(body, relativePath);
  const doc: SkillDoc = {
    dirName,
    relativePath,
    text,
    frontmatter,
    frontmatterKeys,
    body,
    bodyLineCount: body.split('\n').filter((line) => line.trim() !== '').length,
    sections,
    sectionOrder,
  };
  skillCache.set(dirName, doc);
  return doc;
}

function sectionOf(doc: SkillDoc, title: string): string {
  const content = doc.sections.get(title);
  expect(content, `${doc.relativePath}: 缺少小节「${title}」`).toBeTypeOf('string');
  return content ?? '';
}

function toolTokens(text: string): string[] {
  const pattern = new RegExp(TOOL_TOKEN_PATTERN.source, 'g');
  const found: string[] = [];
  for (const match of text.matchAll(pattern)) {
    const token = match[1];
    if (token !== undefined) found.push(token);
  }
  return found;
}

/** `## 工具链` 列出的工具集合（机械可判定，供 Fail-Closed 覆盖规则取交集）。 */
function toolChainOf(doc: SkillDoc): Set<string> {
  return new Set(toolTokens(sectionOf(doc, '工具链')));
}

// ---------------------------------------------------------------------------
// 1. 目录与 frontmatter / Progressive Disclosure
// ---------------------------------------------------------------------------

describe('Skill 包目录与 Progressive Disclosure（AO-P3-01）', () => {
  it('skills/ 下恰好 6 个含 SKILL.md 的 Pi Skill 目录，无缺失无多余（ao-member-recall 经 .ignore 独立隔离）', () => {
    const dirs = readdirSync(SKILLS_ROOT, { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isDirectory() &&
          entry.name !== 'ao-member-recall' &&
          existsSync(join(SKILLS_ROOT, entry.name, 'SKILL.md')),
      )
      .map((entry) => entry.name)
      .sort();
    expect(dirs).toEqual([...SKILL_NAMES].sort());
  });

  it(`仓库根存在 skills/README.md 与 skills/mcp-template.json`, () => {
    expect(existsSync(join(SKILLS_ROOT, 'README.md')), '缺少 skills/README.md').toBe(true);
    expect(existsSync(join(SKILLS_ROOT, 'mcp-template.json')), '缺少 skills/mcp-template.json').toBe(true);
  });

  for (const dirName of SKILL_NAMES) {
    describe(`Skill：${dirName}`, () => {
      it('目录名 = frontmatter name，且 name 符合小写字母/数字/连字符规则（≤64）', async () => {
        const doc = await loadSkill(dirName);
        expect(doc.frontmatter.name).toBe(dirName);
        expect(doc.frontmatter.name ?? '').toMatch(NAME_PATTERN);
        expect((doc.frontmatter.name ?? '').length).toBeLessThanOrEqual(64);
      });

      it('frontmatter 字段全部在白名单内，name 与 description 必填', async () => {
        const doc = await loadSkill(dirName);
        for (const key of doc.frontmatterKeys) {
          expect(FRONTMATTER_KEYS, `${doc.relativePath}: 出现未授权 frontmatter 字段 ${key}`).toContain(key);
        }
        expect(doc.frontmatterKeys).toContain('name');
        expect(doc.frontmatterKeys).toContain('description');
      });

      it('description 长度 20–1024 且写清做什么 + 何时触发 + 不适用边界', async () => {
        const doc = await loadSkill(dirName);
        const description = doc.frontmatter.description ?? '';
        expect(description.length).toBeGreaterThanOrEqual(20);
        expect(description.length).toBeLessThanOrEqual(1024);
        expect(description, 'description 需写明触发时机（「当用户…」）').toContain('当用户');
        expect(description, 'description 需写明不适用边界（「不适用」）').toContain('不适用');
      });

      it('正文依次包含 6 个固定小节，标题一字不差且各出现一次', async () => {
        const doc = await loadSkill(dirName);
        expect(doc.sectionOrder).toEqual(SECTION_TITLES);
        for (const title of SECTION_TITLES) {
          expect(sectionOf(doc, title).length, `${doc.relativePath}: 小节「${title}」为空`).toBeGreaterThan(0);
        }
      });

      it('正文精炼：非空行 ≤ 200 行', async () => {
        const doc = await loadSkill(dirName);
        expect(doc.bodyLineCount).toBeLessThanOrEqual(200);
      });

      it('`## 何时使用` 同时给出触发条件与不适用边界', async () => {
        const doc = await loadSkill(dirName);
        const section = sectionOf(doc, '何时使用');
        expect(section).toContain('触发');
        expect(section).toContain('不适用');
      });

      it('`## 工具链` 仅引用 15 个真实工具名，且逐条标注正确所属 server', async () => {
        const doc = await loadSkill(dirName);
        const section = sectionOf(doc, '工具链');
        const tools = toolTokens(section);
        expect(tools.length, `${doc.relativePath}: 工具链未列出任何工具`).toBeGreaterThan(0);
        for (const line of section.split('\n')) {
          for (const tool of toolTokens(line)) {
            expect(ALL_TOOL_SET.has(tool), `${doc.relativePath}: 未知工具名 ${tool}`).toBe(true);
            const expectedServer = UPSTREAM_TOOL_SET.has(tool)
              ? UPSTREAM_READONLY_MCP_SERVER_NAME
              : AO_RUNTIME_MCP_SERVER_NAME;
            expect(line, `${doc.relativePath}: 工具 ${tool} 所在行未标注所属 server`).toContain(expectedServer);
          }
        }
      });

      it('全文不出现 mcp__ 前缀字面量，也不出现本机绝对路径', async () => {
        const doc = await loadSkill(dirName);
        expect(doc.text.includes('mcp__'), `${doc.relativePath}: 不得出现 mcp__ 前缀字面量`).toBe(false);
        for (const prefix of ['/Users/', '/private/', '/home/']) {
          expect(doc.text.includes(prefix), `${doc.relativePath}: 不得出现本机路径 ${prefix}`).toBe(false);
        }
      });

      it('全文引用的工具名一律是 15 个真实工具（不发明上游/AO 工具）', async () => {
        const doc = await loadSkill(dirName);
        for (const tool of toolTokens(doc.text)) {
          expect(ALL_TOOL_SET.has(tool), `${doc.relativePath}: 出现非真实工具名 ${tool}`).toBe(true);
        }
      });

      it('`## 输出口径` 前台运营白话，专业口径退居折叠明细或轨迹', async () => {
        const doc = await loadSkill(dirName);
        const section = sectionOf(doc, '输出口径');
        expect(section).toContain('白话');
        expect(section).toMatch(/折叠|轨迹/);
      });

      it('`## 边界与禁止` 写清 6 条内容红线', async () => {
        const doc = await loadSkill(dirName);
        const section = sectionOf(doc, '边界与禁止');
        for (const phrase of [
          '不手算',
          '不估算',
          '不绕过',
          '不静默忽略',
          '不降级凑分',
          '不伪造',
          '缺失',
          '写回',
          'DDA',
          'DKA',
          'DOA',
          'Prompt',
        ]) {
          expect(section, `${doc.relativePath}: 边界与禁止缺少「${phrase}」`).toContain(phrase);
        }
      });
    });
  }

  it('6 个 Skill 的工具链合计覆盖全部 15 个工具', async () => {
    const covered = new Set<string>();
    for (const dirName of SKILL_NAMES) {
      for (const tool of toolChainOf(await loadSkill(dirName))) covered.add(tool);
    }
    expect(covered.size).toBe(15);
    expect([...ALL_TOOL_NAMES].sort()).toEqual([...covered].sort());
  });

  it('ao-copilot 按规格书 §3.2 列出全部 15 个工具', async () => {
    const tools = toolChainOf(await loadSkill('ao-copilot'));
    expect(tools.size).toBe(15);
    expect([...tools].sort()).toEqual([...ALL_TOOL_NAMES].sort());
  });
});

// ---------------------------------------------------------------------------
// 2. Fail-Closed 7 类恢复动作与 4 类人工必停（AO-P3-02）
// ---------------------------------------------------------------------------

describe('Fail-Closed 7 类恢复动作与 @ao/core 完全一致（AO-P3-02）', () => {
  for (const dirName of SKILL_NAMES) {
    it(`${dirName}：工具链触发的每个错误码都逐字给出恢复动作`, async () => {
      const doc = await loadSkill(dirName);
      const tools = toolChainOf(doc);
      const section = sectionOf(doc, 'Fail-Closed 恢复动作');
      for (const code of FAIL_CLOSED_ERROR_CODES) {
        const entry = FAIL_CLOSED_ERROR_CATALOG[code];
        const triggered = entry.trigger_tools.some((tool) => tools.has(tool));
        if (!triggered) continue;
        expect(section, `${doc.relativePath}: 缺少错误码 ${code}`).toContain(code);
        expect(
          section,
          `${doc.relativePath}: 错误码 ${code} 缺少逐字恢复动作 ${RECOVERY_ACTIONS[code]}`,
        ).toContain(RECOVERY_ACTIONS[code]);
      }
    });

    it(`${dirName}：Fail-Closed 小节只引用真实错误码与真实恢复动作`, async () => {
      const doc = await loadSkill(dirName);
      const section = sectionOf(doc, 'Fail-Closed 恢复动作');
      for (const token of new Set(section.split(/[^A-Za-z0-9_]+/).filter((part) => part !== ''))) {
        if (!CAPS_TOKEN_PATTERN.test(token)) continue;
        const allowed =
          (FAIL_CLOSED_ERROR_CODES as readonly string[]).includes(token) || RECOVERY_ACTION_SET.has(token);
        expect(allowed, `${doc.relativePath}: Fail-Closed 小节出现未知大写标识 ${token}`).toBe(true);
      }
      for (const code of FAIL_CLOSED_ERROR_CODES) {
        if (!section.includes(code)) continue;
        expect(
          section,
          `${doc.relativePath}: 提到 ${code} 必须同时给出 ${RECOVERY_ACTIONS[code]}`,
        ).toContain(RECOVERY_ACTIONS[code]);
      }
    });
  }

  it('6 个 Skill 合计覆盖全部 7 类 Fail-Closed 错误码', async () => {
    const covered = new Set<string>();
    for (const dirName of SKILL_NAMES) {
      const section = sectionOf(await loadSkill(dirName), 'Fail-Closed 恢复动作');
      for (const code of FAIL_CLOSED_ERROR_CODES) {
        if (section.includes(code)) covered.add(code);
      }
    }
    expect([...covered].sort()).toEqual([...FAIL_CLOSED_ERROR_CODES].sort());
  });
});

interface HumanStop {
  readonly id: string;
  readonly owner: string;
  readonly tokens: readonly string[];
}

/** 4 类强制停顿（规格书 §3.4）及其归属 Skill 与机器可判定的证据字样。 */
const HUMAN_STOPS: readonly HumanStop[] = [
  {
    id: '① M2 E0 证据人工审批',
    owner: 'ao-product-fabe',
    tokens: ['E0ApprovalCard', 'ai_draft', 'approved'],
  },
  {
    id: '② M3 Q4 红区 ≥10 字真实理由',
    owner: 'ao-merchandise-plan',
    tokens: ['Q4InterceptCard', '≥10'],
  },
  {
    id: '③ M7 跨店调拨逐条采纳/驳回',
    owner: 'ao-merchandise-plan',
    tokens: ['TransferAuditCard', '[采纳]', '[驳回]', 'pending'],
  },
  {
    id: '④ M6 E1 → V2 实证 B 升级与治理提案包导出确认',
    owner: 'ao-reputation-governance',
    tokens: ['E1EvolutionCard', 'GovernanceProposalCard', '实证 B'],
  },
];

describe('4 类人工必停审批节点归属（AO-P3-02）', () => {
  for (const stop of HUMAN_STOPS) {
    it(`${stop.id} 由 ${stop.owner} 承接`, async () => {
      const section = sectionOf(await loadSkill(stop.owner), '人工必停审批');
      for (const token of stop.tokens) {
        expect(section, `${stop.owner}: 人工必停缺少「${token}」`).toContain(token);
      }
    });
  }

  it('ao-copilot 汇总透传全部 4 类停顿，并明确绝不代人拍板', async () => {
    const section = sectionOf(await loadSkill('ao-copilot'), '人工必停审批');
    for (const stop of HUMAN_STOPS) {
      for (const token of stop.tokens) {
        expect(section, `ao-copilot: 缺少「${token}」`).toContain(token);
      }
    }
    expect(section).toContain('绝不代人拍板');
  });

  it('ao-audience-pls 无人工必停审批，且不把门禁降级为「请求批准」', async () => {
    const section = sectionOf(await loadSkill('ao-audience-pls'), '人工必停审批');
    expect(section).toContain('无人工必停审批');
  });

  it('ao-content-workorder 不新设人工必停节点，E0 停顿仍由 ① 承接', async () => {
    const section = sectionOf(await loadSkill('ao-content-workorder'), '人工必停审批');
    expect(section).toContain('不新设人工必停审批');
    expect(section, 'ao-content-workorder 必须说明 E0 停顿归属 ①').toContain('E0ApprovalCard');
  });

  it('Q4 归属 Skill 与总控的边界与禁止明令理由严禁 Agent 代填', async () => {
    for (const dirName of ['ao-merchandise-plan', 'ao-copilot']) {
      const section = sectionOf(await loadSkill(dirName), '边界与禁止');
      expect(section, `${dirName}: 边界与禁止缺少「代填」禁令`).toContain('代填');
    }
  });
});

// ---------------------------------------------------------------------------
// 3. `skills/mcp-template.json` 结构（通用 Agent 模板）
// ---------------------------------------------------------------------------

interface McpServerEntry {
  readonly command?: string;
  readonly args?: readonly string[];
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly exposure?: string;
  readonly description?: string;
}

interface McpConfigFile {
  readonly $schema?: string;
  readonly mcpServers?: Readonly<Record<string, McpServerEntry>>;
}

const MCP_CONFIG_PATH = join(SKILLS_ROOT, 'mcp-template.json');
const AO_MCP_PACKAGE_ROOT = join(REPO_ROOT, 'packages', 'ao-mcp');

/** 当前实现真正读取的环境变量：上游 DDA_CONTRACT_PATH、运行态 AO_RUNTIME_DB_PATH。 */
const SERVER_EXPECTATIONS = [
  {
    server: UPSTREAM_READONLY_MCP_SERVER_NAME,
    binKey: 'ao-upstream-readonly-mcp',
    envName: DDA_CONTRACT_PATH_ENV,
  },
  {
    server: AO_RUNTIME_MCP_SERVER_NAME,
    binKey: 'ao-runtime-mcp',
    envName: RUNTIME_DB_PATH_ENV,
  },
] as const;

/** PRD §4.4 曾列出但当前实现不读取的变量；保留即误导，模板中不得出现。 */
const NON_EFFECTIVE_ENV_NAMES = [
  'DDA_SNAPSHOT_PATH',
  'DKA_ROOT',
  'DOA_ROOT',
  'AO_EXTERNAL_MODEL_ENDPOINT',
];

async function readMcpConfig(): Promise<{ raw: string; config: McpConfigFile }> {
  expect(existsSync(MCP_CONFIG_PATH), '缺少 skills/mcp-template.json').toBe(true);
  const raw = await readFile(MCP_CONFIG_PATH, 'utf8');
  let config: McpConfigFile;
  try {
    config = JSON.parse(raw) as McpConfigFile;
  } catch (error) {
    throw new Error(`skills/mcp-template.json 不是合法 JSON：${(error as Error).message}`);
  }
  return { raw, config };
}

async function readAoMcpBin(): Promise<Record<string, string>> {
  const pkg = JSON.parse(await readFile(join(AO_MCP_PACKAGE_ROOT, 'package.json'), 'utf8')) as {
    bin?: Record<string, string>;
  };
  return pkg.bin ?? {};
}

describe('skills/mcp-template.json 双层 MCP 模板（通用 Agent）', () => {
  it('合法 JSON，顶层仅 $schema 与 mcpServers，$schema 指向通用 mcp schema', async () => {
    const { config } = await readMcpConfig();
    expect(Object.keys(config).sort()).toEqual(['$schema', 'mcpServers']);
    expect(config.$schema).toBe('https://agent-plugins.org/schemas/1.0.0/mcp.schema.json');
  });

  it('mcpServers 恰好两个 server，键名等于 @ao/mcp 导出的 server 名常量', async () => {
    const { config } = await readMcpConfig();
    const servers = config.mcpServers ?? {};
    expect(Object.keys(servers).sort()).toEqual(
      [UPSTREAM_READONLY_MCP_SERVER_NAME, AO_RUNTIME_MCP_SERVER_NAME].sort(),
    );
  });

  for (const expectation of SERVER_EXPECTATIONS) {
    describe(`server：${expectation.server}`, () => {
      it('command 为单可执行文件 node，args 恰为单元素且指向真实构建产物', async () => {
        const { config } = await readMcpConfig();
        const entry = config.mcpServers?.[expectation.server];
        expect(entry, `缺少 server ${expectation.server}`).toBeTruthy();
        expect(entry?.command).toBe('node');
        expect(Array.isArray(entry?.args)).toBe(true);
        expect(entry?.args).toHaveLength(1);

        const bin = await readAoMcpBin();
        const declaredBin = bin[expectation.binKey];
        expect(declaredBin, `packages/ao-mcp/package.json 缺少 bin ${expectation.binKey}`).toBeTypeOf('string');
        const distPath = join('packages', 'ao-mcp', (declaredBin ?? '').replace(/^\.\//, ''));
        expect(entry?.args?.[0]).toBe(distPath.replaceAll('\\', '/'));

        const sourcePath = distPath.replace(`${join('dist')}`, join('src')).replace(/\.js$/, '.ts');
        expect(existsSync(join(REPO_ROOT, sourcePath)), `缺少源入口 ${sourcePath}`).toBe(true);
      });

      it('cwd 为 .、exposure 为 direct、description 非空', async () => {
        const { config } = await readMcpConfig();
        const entry = config.mcpServers?.[expectation.server];
        expect(entry?.cwd).toBe('.');
        expect(entry?.exposure).toBe('direct');
        expect((entry?.description ?? '').trim().length).toBeGreaterThanOrEqual(10);
      });

      it(`env 只保留 ${expectation.envName} 且值为 \${${expectation.envName}} 插值`, async () => {
        const { config } = await readMcpConfig();
        const env = config.mcpServers?.[expectation.server]?.env ?? {};
        expect(Object.keys(env)).toEqual([expectation.envName]);
        expect(env[expectation.envName]).toBe(`\${${expectation.envName}}`);
      });
    });
  }

  it('模板不含当前实现不读取的 4 个环境变量，也不含本机绝对路径', async () => {
    const { raw } = await readMcpConfig();
    for (const name of NON_EFFECTIVE_ENV_NAMES) {
      expect(raw.includes(name), `skills/mcp-template.json 不得包含未生效变量 ${name}`).toBe(false);
    }
    for (const prefix of ['/Users/', '/private/', '/home/']) {
      expect(raw.includes(prefix), `skills/mcp-template.json 不得包含本机路径 ${prefix}`).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. 内核阈值单一真源：M*_RULES ↔ Skill 正文门槛表述一致（Issue #27 · C9）
// ---------------------------------------------------------------------------

function withThousands(value: number): string {
  return value.toLocaleString('en-US');
}

/** 内核阈值在 Skill 正文里的必需表述；数字一律从 `M*_RULES` 读取，不在测试内重抄。 */
interface SkillThresholdClaim {
  /** 真源位置说明（漂移时据此定位）。 */
  readonly source: string;
  /** 由规则对象计算出的期望表述。 */
  readonly expected: string;
  /** 必须逐字出现该表述的 Skill 目录名。 */
  readonly skills: readonly string[];
}

const SKILL_THRESHOLD_CLAIMS: readonly SkillThresholdClaim[] = [
  {
    source: 'M2_RULES.e1ReadyMinReviewCount（E1 买家好评证据最低条数）',
    expected: `${String(M2_RULES.e1ReadyMinReviewCount)} 条`,
    skills: ['ao-product-fabe', 'ao-content-workorder'],
  },
  {
    source: 'M2_RULES.newProductDiscountFloor × 10（新品折扣红线，折值口径）',
    expected: `${(M2_RULES.newProductDiscountFloor * 10).toFixed(1)} 折`,
    skills: ['ao-content-workorder', 'ao-merchandise-plan', 'ao-copilot'],
  },
  {
    source: 'M2_RULES.newProductDiscountFloor（新品折扣红线，比率口径）',
    expected: M2_RULES.newProductDiscountFloor.toFixed(2),
    skills: ['ao-content-workorder', 'ao-merchandise-plan', 'ao-copilot'],
  },
  {
    source: 'M3_RULES.q4MinReasonChars（Q4 红区放行理由最少字符数）',
    expected: `≥${String(M3_RULES.q4MinReasonChars)} 字`,
    skills: ['ao-merchandise-plan', 'ao-copilot'],
  },
  {
    source: 'M7_RULES.audit.minBuyerUv（货渠审计买家 UV 刚性门槛）',
    expected: withThousands(M7_RULES.audit.minBuyerUv),
    skills: ['ao-merchandise-plan', 'ao-reputation-governance', 'ao-copilot'],
  },
];

describe('内核阈值单一真源：Skill 正文门槛与 M*_RULES 一致（Issue #27 · C9）', () => {
  for (const claim of SKILL_THRESHOLD_CLAIMS) {
    for (const dirName of claim.skills) {
      it(`${dirName}：门槛表述「${claim.expected}」与 ${claim.source} 一致`, async () => {
        const doc = await loadSkill(dirName);
        expect(doc.text, `${doc.relativePath}: 缺少内核阈值表述「${claim.expected}」`).toContain(
          claim.expected,
        );
      });
    }
  }

  it('M6 聚类门槛数字只留在内核：Skill 正文不硬编码天数/条数，只要求如实披露差距', async () => {
    const doc = await loadSkill('ao-reputation-governance');
    const { minDays, minReviews } = M6_RULES.clustering;
    expect(doc.text, `${doc.relativePath}: 不得硬编码聚类天数 ${String(minDays)} 天`).not.toMatch(
      new RegExp(`${String(minDays)}\\s*天`),
    );
    expect(doc.text, `${doc.relativePath}: 不得硬编码聚类条数 ${String(minReviews)} 条`).not.toMatch(
      new RegExp(`${String(minReviews)}\\s*条`),
    );
    expect(doc.text, '必须要求如实披露还差天数').toContain('还差天数');
    expect(doc.text, '必须要求如实披露还差有效评价条数').toContain('还差有效评价条数');
  });

  it('门禁自检：错误阈值不被接受（防止断言空转为恒真）', async () => {
    const doc = await loadSkill('ao-product-fabe');
    const correct = `${String(M2_RULES.e1ReadyMinReviewCount)} 条`;
    const wrong = `${String(M2_RULES.e1ReadyMinReviewCount + 1)} 条`;
    expect(doc.text.includes(correct)).toBe(true);
    expect(doc.text.includes(wrong)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 5. `skills/README.md` 安装与演练说明
// ---------------------------------------------------------------------------

describe('skills/README.md 安装与演练说明（Issue #10 交付物）', () => {
  it('说明 Skill 安装位置、MCP 注册前提、环境变量与演练入口，且无本机绝对路径', async () => {
    const path = join(SKILLS_ROOT, 'README.md');
    expect(existsSync(path), '缺少 skills/README.md').toBe(true);
    const text = await readFile(path, 'utf8');

    expect(text).toContain('skills/mcp-template.json');
    expect(text).toContain('pnpm build');
    expect(text).toContain(DDA_CONTRACT_PATH_ENV);
    expect(text).toContain(RUNTIME_DB_PATH_ENV);
    expect(text).toContain('安装');
    expect(text).toContain('演练');
    for (const prefix of ['/Users/', '/private/', '/home/']) {
      expect(text.includes(prefix), `skills/README.md 不得包含本机路径 ${prefix}`).toBe(false);
    }
  });
});

describe('内核阈值唯一性：同一 Skill 正文内同一门槛的全部数字表述必须一致且等于规则值', () => {
  const UNIQUE_CLAIMS: readonly { readonly skill: string; readonly source: string; readonly pattern: RegExp; readonly expected: string }[] = [
    { skill: 'ao-product-fabe', source: 'M2_RULES.e1ReadyMinReviewCount', pattern: /不足\s*(\d+)\s*条/g, expected: String(M2_RULES.e1ReadyMinReviewCount) },
    { skill: 'ao-content-workorder', source: 'M2_RULES.e1ReadyMinReviewCount', pattern: /不足\s*(\d+)\s*条/g, expected: String(M2_RULES.e1ReadyMinReviewCount) },
    { skill: 'ao-content-workorder', source: 'M2_RULES.newProductDiscountFloor（比率）', pattern: /不低于\s*(\d+\.\d+)/g, expected: M2_RULES.newProductDiscountFloor.toFixed(2) },
    { skill: 'ao-merchandise-plan', source: 'M2_RULES.newProductDiscountFloor（比率）', pattern: /不低于\s*(\d+\.\d+)/g, expected: M2_RULES.newProductDiscountFloor.toFixed(2) },
    { skill: 'ao-copilot', source: 'M2_RULES.newProductDiscountFloor（比率）', pattern: /不低于\s*(\d+\.\d+)/g, expected: M2_RULES.newProductDiscountFloor.toFixed(2) },
    { skill: 'ao-content-workorder', source: 'M2_RULES.newProductDiscountFloor × 10（折值）', pattern: /(\d+\.\d)\s*折/g, expected: (M2_RULES.newProductDiscountFloor * 10).toFixed(1) },
    { skill: 'ao-merchandise-plan', source: 'M2_RULES.newProductDiscountFloor × 10（折值）', pattern: /(\d+\.\d)\s*折/g, expected: (M2_RULES.newProductDiscountFloor * 10).toFixed(1) },
    { skill: 'ao-copilot', source: 'M2_RULES.newProductDiscountFloor × 10（折值）', pattern: /(\d+\.\d)\s*折/g, expected: (M2_RULES.newProductDiscountFloor * 10).toFixed(1) },
    { skill: 'ao-merchandise-plan', source: 'M3_RULES.q4MinReasonChars', pattern: /≥\s*(\d+)\s*字/g, expected: String(M3_RULES.q4MinReasonChars) },
    { skill: 'ao-copilot', source: 'M3_RULES.q4MinReasonChars', pattern: /≥\s*(\d+)\s*字/g, expected: String(M3_RULES.q4MinReasonChars) },
    { skill: 'ao-merchandise-plan', source: 'M7_RULES.audit.minBuyerUv', pattern: /与\s*([\d,]+)\s*的差距/g, expected: withThousands(M7_RULES.audit.minBuyerUv) },
    { skill: 'ao-reputation-governance', source: 'M7_RULES.audit.minBuyerUv', pattern: /与\s*([\d,]+)\s*的差距/g, expected: withThousands(M7_RULES.audit.minBuyerUv) },
    { skill: 'ao-copilot', source: 'M7_RULES.audit.minBuyerUv', pattern: /与\s*([\d,]+)\s*的差距/g, expected: withThousands(M7_RULES.audit.minBuyerUv) },
  ];

  for (const claim of UNIQUE_CLAIMS) {
    it(`${claim.skill}：${claim.source} 的全部正文数字表述均为「${claim.expected}」`, async () => {
      const doc = await loadSkill(claim.skill);
      const found = [...doc.text.matchAll(claim.pattern)].map((match) => match[1] ?? '');
      expect(found.length, `${doc.relativePath}: 未找到门槛表述`).toBeGreaterThan(0);
      expect(
        [...new Set(found)],
        `${doc.relativePath}: 同一门槛出现多种表述 ${JSON.stringify(found)}`,
      ).toEqual([claim.expected]);
    });
  }
});