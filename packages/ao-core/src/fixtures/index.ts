import type { FixtureId, SyntheticFixture } from './types.js';
import { FIXTURE_IDS } from './types.js';
import { MOCK_01 } from './mock-01.js';
import { MOCK_02 } from './mock-02.js';
import { MOCK_03 } from './mock-03.js';
import { MOCK_04 } from './mock-04.js';
import { MOCK_05 } from './mock-05.js';
import { MOCK_06 } from './mock-06.js';
import { MOCK_07 } from './mock-07.js';
import { assertSyntheticFixture } from './validate.js';

export { FIXTURE_IDS } from './types.js';
export type { FixtureId, FixtureModule, SyntheticFixture } from './types.js';

/** 夹具集在模块加载时逐个过校验器（构造即校验），并整体冻结。 */
const VALIDATED_FIXTURES: readonly SyntheticFixture[] = Object.freeze([
  MOCK_01,
  MOCK_02,
  MOCK_03,
  MOCK_04,
  MOCK_05,
  MOCK_06,
  MOCK_07,
].map((fixture) => assertSyntheticFixture(fixture)));

export const GOLDEN_FIXTURES: readonly SyntheticFixture[] = VALIDATED_FIXTURES;

const FIXTURES_BY_ID: Readonly<Record<FixtureId, SyntheticFixture>> = Object.freeze({
  'MOCK-01': MOCK_01,
  'MOCK-02': MOCK_02,
  'MOCK-03': MOCK_03,
  'MOCK-04': MOCK_04,
  'MOCK-05': MOCK_05,
  'MOCK-06': MOCK_06,
  'MOCK-07': MOCK_07,
} as const);

export function getFixture(id: FixtureId): SyntheticFixture;
export function getFixture(id: string): SyntheticFixture;
export function getFixture(id: string): SyntheticFixture {
  if (!(FIXTURE_IDS as readonly string[]).includes(id)) {
    throw new Error(`未知的合成夹具编号：${JSON.stringify(id)}；允许值：${FIXTURE_IDS.join(', ')}`);
  }
  return FIXTURES_BY_ID[id as FixtureId];
}