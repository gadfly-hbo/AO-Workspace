/**
 * `@ao/host` 公开面。
 *
 * 只导出 Host 公共 API、7 类事件/SSE 编码、5 类卡片常量与脱敏/解析工具；
 * 不把官方 Pi SDK 符号再导出到产品公共面（`sdk.ts` 是 Host 内部唯一导入面）。
 */
export { createAoPiHost, OPEN_READINESS_TIMEOUT_MS } from './host.js';
export type {
  AoPiExecuteToolInput,
  AoPiExecuteToolResult,
  AoPiHost,
  AoPiHostConfigurePatch,
  AoPiHostListener,
  AoPiHostOptions,
  AoPiHostStatus,
  AoPiModelConfig,
  AoPiOpenResult,
  AoPiPromptOptions,
  AoPiPromptResult,
} from './host.js';

export { AO_PI_HOST_ERROR_CODES, AoPiHostError, isAoPiHostError } from './errors.js';
export type { AoPiHostErrorCode } from './errors.js';

export {
  CARD_TYPES,
  PRESENTATION_EVENT_TYPES,
  RUN_OUTCOMES,
  isCardType,
  isPresentationEventType,
  toSse,
} from './events.js';
export type {
  CardRenderEvent,
  CardType,
  MessageFinalEvent,
  PresentationEvent,
  PresentationEventInput,
  PresentationEventType,
  RunOutcome,
  RunSettledEvent,
  RuntimeMutatedPresentationEvent,
  SettledError,
  TextDeltaEvent,
  ToolCallEvent,
  ToolResultEvent,
  TraceabilityShape,
} from './events.js';

export { SECRET_PLACEHOLDER, createSecretRedactor, redactDeep } from './redactor.js';
export type { SecretRedactor } from './redactor.js';

export {
  AO_MCP_SERVERS,
  AO_MCP_TOOL_NAMES,
  AO_MCP_TOOL_NAME_SET,
  FAIL_CLOSED_ERROR_CODES,
  isAllowedAoMcpTool,
  mcpToolName,
  namespaceOf,
  parseMcpToolName,
  parseToolResult,
  toCardRender,
} from './result.js';
export type {
  AoMcpServerName,
  CardRender,
  CardRenderInput,
  ParsedMcpToolName,
  ParsedToolError,
  ParsedToolResult,
} from './result.js';

export { AO_SKILL_NAMES, loadAoSkills } from './skills.js';
export type { AoSkillName, AoSkillsLoadResult } from './skills.js';

export { SUPPORTED_PI_SDK_VERSION, assertSupportedSdkVersion } from './sdk.js';