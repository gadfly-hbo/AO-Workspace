import { describe, expect, it } from 'vitest';
import { FAIL_CLOSED_ERROR_CODES } from '@ao/core';
import {
  CLASSIC_MODULES,
  FAIL_CLOSED_CODES,
  MCP_SERVERS,
  PROVENANCE_FIELDS,
  SCENARIOS,
  SKILLS,
  routePrompt,
  scenarioById,
} from './scenarios';

describe('六场景与运营能力目录', () => {
  it('恰好 6 个快捷入口，按钮文案 ≤6 字，提示词唯一且非空', () => {
    expect(SCENARIOS).toHaveLength(6);
    for (const scenario of SCENARIOS) {
      expect([...scenario.label].length).toBeLessThanOrEqual(6);
      expect(scenario.prompt.trim().length).toBeGreaterThan(8);
      expect(scenario.skill).not.toBe('');
    }
    expect(new Set(SCENARIOS.map((scenario) => scenario.label)).size).toBe(6);
    expect(new Set(SCENARIOS.map((scenario) => scenario.prompt)).size).toBe(6);
  });

  it('6 个 Skill 与 2 个 MCP Server（7+8=15 工具）与 Host open 结果一致', () => {
    expect(SKILLS).toHaveLength(6);
    expect(SKILLS.map((skill) => skill.code)).toEqual(['总控', '画像', '卖点', '选品', '工单', '复盘']);
    expect(MCP_SERVERS.map((server) => server.id).sort()).toEqual([
      'ao-runtime-mcp',
      'upstream-readonly-mcp',
    ]);
    expect(MCP_SERVERS.reduce((sum, server) => sum + server.tools, 0)).toBe(15);
  });

  it('s5/s6 快捷入口逐字使用冻结 Demo 提示词', () => {
    expect(scenarioById('s5')?.prompt).toBe(
      '巡检满 2,000 人购买的错配库存给跨店调拨建议，并对比 D02 预测与真实买家差异',
    );
    expect(scenarioById('s6')?.prompt).toBe(
      '复盘 D02 买家好评并采纳抱娃不勾丝升级卖点，顺便检查 J03 评价是否达标',
    );
  });

  it('冻结六场景提示词可确定路由，未知文本返回 null', () => {
    for (const scenario of SCENARIOS) {
      expect(routePrompt(scenario.prompt)?.id).toBe(scenario.id);
      expect(scenarioById(scenario.id)?.label).toBe(scenario.label);
    }
    expect(routePrompt('昆明店画像')).toMatchObject({ id: 's1' });
    expect(routePrompt('新品 D01 背书')).toMatchObject({ id: 's2' });
    expect(routePrompt('不建议推的冲锋衣')).toMatchObject({ id: 's3' });
    expect(routePrompt('25 坑位波段排品')).toMatchObject({ id: 's4' });
    expect(routePrompt('2000 UV 跨店调拨')).toMatchObject({ id: 's5' });
    expect(routePrompt('口碑复盘 好评')).toMatchObject({ id: 's6' });
    expect(routePrompt('复盘 D02 买家好评')).toMatchObject({ id: 's6' });
    expect(routePrompt('今天天气怎么样')).toBeNull();
  });

  it('5 项前台溯源字段与 7 类 Fail-Closed 与内核完全一致', () => {
    expect(PROVENANCE_FIELDS).toHaveLength(5);
    expect(PROVENANCE_FIELDS).toEqual([
      'dda_contract_version',
      'dda_snapshot_id',
      'doa_contract_version',
      'ao_rule_version',
      'external_model_version',
    ]);
    expect([...FAIL_CLOSED_CODES].sort()).toEqual([...FAIL_CLOSED_ERROR_CODES].sort());
  });

  it('传统模式底座恰为 M1–M7 七个模块', () => {
    expect(CLASSIC_MODULES.map((module) => module.id)).toEqual([
      'm1',
      'm2',
      'm3',
      'm4',
      'm5',
      'm6',
      'm7',
    ]);
    for (const module of CLASSIC_MODULES) expect([...module.label].length).toBeLessThanOrEqual(6);
  });
});