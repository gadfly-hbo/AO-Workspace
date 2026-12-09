import { M1_RULES } from './rules.js';
import type {
  M1DegradedDimension,
  M1GateResult,
  M1GateStatus,
  M1Light,
  M1Platform,
  M1PlatformLights,
  M1Portrait,
  M1PortraitsByPlatform,
  M1WarningCode,
} from './types.js';

const NA_LIGHTS: M1PlatformLights = Object.freeze({
  age_light: 'na',
  sex_light: 'na',
  ios_light: 'na',
  province_light: 'na',
});

function atMost(value: number, threshold: number): boolean {
  return value <= threshold + M1_RULES.EPS;
}

function spread(values: readonly number[]): number {
  return (Math.max(...values) - Math.min(...values)) * 100;
}

function thresholdLight(
  value: number,
  thresholds: Readonly<{ green_max_pp: number; yellow_max_pp: number }>,
): M1Light {
  if (atMost(value, thresholds.green_max_pp)) return 'green';
  if (atMost(value, thresholds.yellow_max_pp)) return 'yellow';
  return 'red';
}

function portraitAt(
  portraitsByPlatform: M1PortraitsByPlatform,
  platform: M1Platform,
): M1Portrait {
  return portraitsByPlatform[platform] as M1Portrait;
}

function resultOf(
  platformLights: M1PlatformLights,
  availablePlatforms: readonly M1Platform[],
  removed: ReadonlySet<M1Platform>,
): M1GateResult {
  const removedPlatforms = availablePlatforms.filter((platform) => removed.has(platform));
  const validCount = availablePlatforms.length - removedPlatforms.length;
  const lights = Object.values(platformLights);
  let gateStatus: M1GateStatus;
  if (availablePlatforms.length === 0) {
    gateStatus = 'unsupported';
  } else if (availablePlatforms.length === 1) {
    gateStatus = 'proxy';
  } else if (validCount === 0) {
    gateStatus = 'unsupported';
  } else if (validCount === 1) {
    gateStatus = 'proxy';
  } else if (
    lights.some((light) => light === 'red' || light === 'yellow') ||
    availablePlatforms.length < M1_RULES.platforms.length
  ) {
    gateStatus = 'degraded';
  } else {
    gateStatus = 'full';
  }

  const degradedDimensions: M1DegradedDimension[] = [];
  for (const dimension of M1_RULES.dimensions) {
    const lightKey = `${dimension}_light` as keyof M1PlatformLights;
    const light = platformLights[lightKey];
    if (light === 'red' || light === 'yellow') degradedDimensions.push(dimension);
  }
  for (const platform of M1_RULES.platforms) {
    if (!availablePlatforms.includes(platform)) {
      degradedDimensions.push(`${platform}_missing`);
    }
  }

  let warningCodes: readonly M1WarningCode[];
  switch (gateStatus) {
    case 'unsupported':
      warningCodes = ['UNSUPPORTED_ENTITY'];
      break;
    case 'proxy':
      warningCodes = ['PROXY_SCORE_DISABLED'];
      break;
    case 'degraded':
      warningCodes = ['DEGRADED_DIMENSION_WEIGHTED'];
      break;
    case 'full':
      warningCodes = [];
      break;
  }

  return Object.freeze({
    gate_status: gateStatus,
    allow_enter_m3: gateStatus !== 'unsupported',
    platform_lights: Object.freeze({ ...platformLights }),
    available_platforms: Object.freeze([...availablePlatforms]),
    removed_platforms: Object.freeze(removedPlatforms),
    degraded_dimensions: Object.freeze(degradedDimensions),
    warning_codes: Object.freeze([...warningCodes]),
  });
}

export function evaluateM1Gate(portraitsByPlatform: M1PortraitsByPlatform): M1GateResult {
  const availablePlatforms = M1_RULES.platforms.filter(
    (platform) => portraitsByPlatform[platform] !== undefined,
  );
  if (availablePlatforms.length < 2) {
    return resultOf(NA_LIGHTS, availablePlatforms, new Set());
  }

  const portraits = availablePlatforms.map((platform) =>
    portraitAt(portraitsByPlatform, platform),
  );
  const ageSpread = Math.max(
    ...(['age_le30', 'age_31_40', 'age_ge41'] as const).map((bucket) =>
      spread(portraits.map((portrait) => portrait[bucket])),
    ),
  );
  const ageLight = thresholdLight(ageSpread, M1_RULES.age);

  const removed = new Set<M1Platform>();
  if (ageLight === 'red') {
    for (const platform of availablePlatforms) removed.add(platform);
  }

  const sexPairs = [
    {
      first: 'douyin',
      second: 'jd',
      thresholds: M1_RULES.sex.douyin_jd,
    },
    {
      first: 'tmall',
      second: 'douyin',
      thresholds: M1_RULES.sex.tmall_douyin,
    },
  ] as const;
  const usableSexPairs = sexPairs.filter(
    (pair) =>
      portraitsByPlatform[pair.first] !== undefined &&
      portraitsByPlatform[pair.second] !== undefined,
  );
  let sexLight: M1Light = usableSexPairs.length === 0 ? 'na' : 'green';
  for (const pair of usableSexPairs) {
    const first = portraitAt(portraitsByPlatform, pair.first);
    const second = portraitAt(portraitsByPlatform, pair.second);
    const difference = spread([first.female_ratio, second.female_ratio]);
    const inverted =
      (first.female_ratio - 0.5) * (second.female_ratio - 0.5) < 0;
    if (inverted || !atMost(difference, pair.thresholds.yellow_max_pp)) {
      sexLight = 'red';
      removed.add(pair.first);
      removed.add(pair.second);
    } else if (
      sexLight === 'green' &&
      !atMost(difference, pair.thresholds.green_max_pp)
    ) {
      sexLight = 'yellow';
    }
  }

  const douyin = portraitsByPlatform.douyin;
  const jd = portraitsByPlatform.jd;
  let iosLight: M1Light = 'na';
  if (douyin !== undefined && jd !== undefined) {
    iosLight = thresholdLight(
      spread([douyin.ios_ratio, jd.ios_ratio]),
      M1_RULES.ios,
    );
    if (iosLight === 'red') {
      removed.add('douyin');
      removed.add('jd');
    }
  }

  const provinces = new Set(portraits.map((portrait) => portrait.top1_province));
  let provinceLight: M1Light;
  if (provinces.size > 1) {
    provinceLight = 'red';
    const counts = new Map<string, number>();
    for (const portrait of portraits) {
      counts.set(portrait.top1_province, (counts.get(portrait.top1_province) ?? 0) + 1);
    }
    const maximum = Math.max(...counts.values());
    const modes = [...counts].filter(([, count]) => count === maximum);
    const mode = modes.length === 1 ? modes[0]?.[0] : undefined;
    for (const platform of availablePlatforms) {
      if (mode === undefined || portraitAt(portraitsByPlatform, platform).top1_province !== mode) {
        removed.add(platform);
      }
    }
  } else {
    provinceLight = atMost(
      spread(portraits.map((portrait) => portrait.top1_province_ratio)),
      M1_RULES.province.green_max_pp,
    )
      ? 'green'
      : 'yellow';
  }

  return resultOf(
    {
      age_light: ageLight,
      sex_light: sexLight,
      ios_light: iosLight,
      province_light: provinceLight,
    },
    availablePlatforms,
    removed,
  );
}
