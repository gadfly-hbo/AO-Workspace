import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AO_SKILL_NAMES, loadAoSkills } from './skills.js';
import { REPO_ROOT } from './test-support.js';

const tempDirs: string[] = [];

function makeSkill(root: string, dirName: string, name: string): void {
  const dir = join(root, dirName);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'SKILL.md'),
    `---\nname: ${name}\ndescription: 合成测试 Skill ${name}\n---\n\n# ${name}\n`,
    'utf8',
  );
}

function makeSkillsRoot(names: readonly string[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'ao-skills-test-'));
  tempDirs.push(dir);
  names.forEach((name, index) => {
    makeSkill(dir, `skill-${String(index)}`, name);
  });
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('6 个 AO Skills 精确加载（H02）', () => {
  it('仓库 skills/ 精确加载 6 个名称并按白名单顺序返回', () => {
    const result = loadAoSkills(join(REPO_ROOT, 'skills'));
    expect(result.names).toEqual([...AO_SKILL_NAMES]);
    expect(result.skills).toHaveLength(6);
    for (const skill of result.skills) {
      expect(skill.filePath.endsWith('SKILL.md')).toBe(true);
    }
  });

  it('缺少任一 Skill 时 Fail-Closed', () => {
    const dir = makeSkillsRoot(AO_SKILL_NAMES.slice(0, 5));
    expect(() => loadAoSkills(dir)).toThrowError(/skills_invalid|必须精确|缺少/);
    try {
      loadAoSkills(dir);
    } catch (error) {
      expect((error as { code?: string }).code).toBe('skills_invalid');
    }
  });

  it('出现额外 Skill 时 Fail-Closed', () => {
    const dir = makeSkillsRoot([...AO_SKILL_NAMES, 'ao-extra-skill']);
    expect(() => loadAoSkills(dir)).toThrowError(/skills_invalid|必须精确|额外/);
  });

  it('重名 Skill 时 Fail-Closed', () => {
    const dir = makeSkillsRoot(['ao-copilot', 'ao-copilot', ...AO_SKILL_NAMES.slice(1, 5)]);
    expect(() => loadAoSkills(dir)).toThrowError(/skills_invalid|重名|必须精确/);
  });
});