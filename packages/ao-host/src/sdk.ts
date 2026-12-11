/**
 * 唯一官方 Pi SDK 导入面（spec §2.1–§2.3）。
 *
 * 其它 Host 模块只从 `./sdk.js` 取得官方符号；本文件是 `packages/ao-host/src` 中
 * 唯一允许出现 `@earendil-works/*` 导入的源码文件。只使用官方根入口与官方公开子路径
 * `@earendil-works/pi-mcp/testing`，不深层导入 `node_modules`、不复制 SDK 实现。
 */
import {
  AgentSession,
  ModelRuntime,
  VERSION,
} from '@earendil-works/pi-coding-agent';
import { AoPiHostError } from './errors.js';

export const SUPPORTED_PI_SDK_VERSION = '1.9.1' as const;

/** 启动校验：版本漂移 Fail-Closed。 */
export function assertSupportedSdkVersion(version: string = VERSION): void {
  if (version !== SUPPORTED_PI_SDK_VERSION) {
    throw new AoPiHostError(
      'sdk_version_unsupported',
      `AO Host 仅支持 Pi SDK ${SUPPORTED_PI_SDK_VERSION}；实际加载 ${version}。未经用户授权不得升级三方 SDK`,
    );
  }
}

export { VERSION };

export {
  AgentSession,
  DefaultResourceLoader,
  ModelRuntime,
  SessionManager,
  SettingsManager,
  createAgentSession,
  createExtensionRuntime,
  createMcpExtension,
  loadSkillsFromDir,
} from '@earendil-works/pi-coding-agent';

export type {
  AgentSessionConfig,
  AgentSessionEvent,
  CreateModelRuntimeOptions,
  LoadedMcpConfig,
  McpServerEntry,
  McpTransportFactory,
  ProviderConfig,
  ProviderModelConfig,
  SessionStartEvent,
  Skill,
} from '@earendil-works/pi-coding-agent';

export { McpClient } from '@earendil-works/pi-mcp';
export type { McpTransport } from '@earendil-works/pi-mcp';

export { InMemoryTransport, createInMemoryTransportPair } from '@earendil-works/pi-mcp/testing';

/** 凭证存储类型从官方公开 options 推导，避免新增导入面。 */
export type PiCredentialStore = NonNullable<
  NonNullable<Parameters<typeof ModelRuntime.create>[0]>['credentials']
>;

/** 会话结果中 extensionRunner / ToolContext 的官方类型由返回值推导。 */
export type PiExtensionRunner = AgentSession['extensionRunner'];
export type PiToolContext = ReturnType<PiExtensionRunner['createToolContext']>;