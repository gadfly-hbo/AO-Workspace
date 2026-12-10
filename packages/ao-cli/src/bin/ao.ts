#!/usr/bin/env node
/**
 * `ao` 可执行入口（分段 C）。
 *
 * 只执行不导出：解析与分发全部在 `runCli` 内，这里只负责注入 `process` 三件套
 * （stdout / stderr / env）并按返回码设置 `process.exitCode`。
 *
 * 退出码：0 成功；1 Fail-Closed / 工具错误；2 参数错误（便于脚本与 Agent 判定）。
 */
import { runCli } from '../cli.js';

process.exitCode = await runCli(process.argv.slice(2), {
  stdout: process.stdout,
  stderr: process.stderr,
  env: process.env,
});