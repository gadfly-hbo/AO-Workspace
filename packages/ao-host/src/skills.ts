/**
 * 6 个 AO Skills 的精确加载（spec §2.7）。
 *
 * 只用官方 `loadSkillsFromDir({ dir, source })`；目录缺项、重名、额外项或官方
 * diagnostics 非空一律 Fail-Closed。当前仓库没有独立签名契约，本 Issue 不新增
 * 签名机制：以精确名称白名单 + 官方 loader + Issue #10 的静态校验为边界。
 */
import { loadSkillsFromDir } from './sdk.js';
import type { Skill } from './sdk.js';
import { AoPiHostError } from './errors.js';

export const AO_SKILL_NAMES = Object.freeze([
  'ao-copilot',
  'ao-audience-pls',
  'ao-product-fabe',
  'ao-merchandise-plan',
  'ao-content-workorder',
  'ao-reputation-governance',
] as const);

export type AoSkillName = (typeof AO_SKILL_NAMES)[number];

export interface AoSkillsLoadResult {
  readonly skills: readonly Skill[];
  readonly names: readonly string[];
}

function skillsError(message: string): AoPiHostError {
  return new AoPiHostError('skills_invalid', message);
}

/**
 * 加载并校验 6 个 Skill。返回的 `skills` 顺序固定为 `AO_SKILL_NAMES` 的顺序，
 * 便于系统提示与状态稳定。
 */
export function loadAoSkills(skillsDir: string): AoSkillsLoadResult {
  const result = loadSkillsFromDir({ dir: skillsDir, source: 'ao-skills' });
  if (result.diagnostics.length > 0) {
    const detail = result.diagnostics.map((item) => item.message).join('；');
    throw skillsError(`AO Skills 加载 diagnostics 非空：${detail}`);
  }
  if (result.skills.length !== AO_SKILL_NAMES.length) {
    throw skillsError(
      `AO Skills 必须精确为 ${String(AO_SKILL_NAMES.length)} 个；实际加载 ${String(result.skills.length)} 个：${result.skills
        .map((skill) => skill.name)
        .join(', ')}`,
    );
  }
  const byName = new Map<string, Skill>();
  for (const skill of result.skills) {
    if (byName.has(skill.name)) {
      throw skillsError(`AO Skills 出现重名：${skill.name}`);
    }
    byName.set(skill.name, skill);
  }
  const ordered: Skill[] = [];
  for (const name of AO_SKILL_NAMES) {
    const skill = byName.get(name);
    if (skill === undefined) {
      throw skillsError(`AO Skills 缺少必需项：${name}`);
    }
    ordered.push(skill);
  }
  for (const name of byName.keys()) {
    if (!(AO_SKILL_NAMES as readonly string[]).includes(name)) {
      throw skillsError(`AO Skills 出现额外项：${name}`);
    }
  }
  return Object.freeze({
    skills: Object.freeze(ordered),
    names: Object.freeze(ordered.map((skill) => skill.name)),
  });
}