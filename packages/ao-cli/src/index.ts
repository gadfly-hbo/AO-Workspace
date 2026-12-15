/**
 * `@ao/cli` 公开面：`ao` 命令解析 / 分发（15 命令，复用 @ao/mcp 的同一 handler）。
 *
 * 公开声明面不泄漏 Node 内建类型（spec §9.9）：`runCli` 只接收结构化 `CliIo`。
 */
export { CLI_EXIT_OK, CLI_EXIT_TOOL_ERROR, CLI_EXIT_USAGE, runCli } from './cli.js';
export type {
  CliIo,
  CliRuntimeOverrides,
  CliTextSink,
} from './cli.js';
export { ALL_CLI_COMMANDS, CLI_COMMANDS, RECALL_CLI_COMMANDS, findCliCommand } from './commands.js';
export type {
  CliCommandSpec,
  CliFlagKind,
  CliFlagSpec,
  CliServer,
} from './commands.js';