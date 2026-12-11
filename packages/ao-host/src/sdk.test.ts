import { describe, expect, it } from 'vitest';
import { VERSION, assertSupportedSdkVersion, SUPPORTED_PI_SDK_VERSION } from './sdk.js';
import { AoPiHostError } from './errors.js';

describe('Pi SDK 版本锁定（H01）', () => {
  it('当前加载的 Pi SDK 精确为 1.9.1', () => {
    expect(SUPPORTED_PI_SDK_VERSION).toBe('1.9.1');
    expect(VERSION).toBe('1.9.1');
    expect(() => assertSupportedSdkVersion()).not.toThrow();
  });

  it('版本漂移 Fail-Closed 为 sdk_version_unsupported', () => {
    try {
      assertSupportedSdkVersion('1.9.2');
      expect.unreachable('版本漂移必须抛错');
    } catch (error) {
      expect(error).toBeInstanceOf(AoPiHostError);
      expect((error as AoPiHostError).code).toBe('sdk_version_unsupported');
      expect((error as Error).message).toContain('1.9.1');
    }
  });
});