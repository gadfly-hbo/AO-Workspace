/**
 * 滑动窗口密钥脱敏（spec §4）。
 *
 * - 完整 secret 替换为 `[密钥已隐藏]`；
 * - `pendingText` 窗口按最长 secret 保留，跨 chunk 的 secret 在拼接后仍被替换；
 * - 正常结束（flush）时仍构成任一 secret 前缀的片段也占位，绝不输出部分密钥；
 * - 中断（discard）直接丢弃 pending，不输出可能构成 secret 的前缀；
 * - 不记录 secret 原文，只在内存中保留用于匹配的 secret 列表。
 */
export const SECRET_PLACEHOLDER = '[密钥已隐藏]';

export interface SecretRedactor {
  /** 输入流式片段，返回可安全写出的文本（可能为空串）。 */
  push(chunk: string): string;
  /** 正常结束：把尚在 pending 的前缀替换为占位符并返回；之后不可再用。 */
  flush(): string;
  /** 中断/丢弃：清空 pending，不返回任何内容；之后不可再用。 */
  discard(): void;
  /** 对完整字符串脱敏（独立窗口，不影响流式状态）。 */
  redact(value: string): string;
}

interface SecretMatch {
  readonly index: number;
  readonly secret: string;
}

function normalizeSecrets(secrets: readonly string[]): readonly string[] {
  const unique = new Set<string>();
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret.length > 0) unique.add(secret);
  }
  return Object.freeze([...unique].sort((a, b) => b.length - a.length || a.localeCompare(b)));
}

/** 从 `from` 起最早的完整 secret；同一位置取更长者，保证不会留下更长的部分明文。 */
function findEarliestMatch(
  buffer: string,
  from: number,
  secrets: readonly string[],
): SecretMatch | null {
  let best: SecretMatch | null = null;
  for (const secret of secrets) {
    const index = buffer.indexOf(secret, from);
    if (index === -1) continue;
    if (best === null || index < best.index || (index === best.index && secret.length > best.secret.length)) {
      best = { index, secret };
    }
  }
  return best;
}

/** 最长「仍是某个 secret 的真前缀」的后缀长度（不含完整 secret）。 */
function heldSuffixLength(text: string, secrets: readonly string[]): number {
  const limit = Math.min(
    text.length,
    secrets.reduce((max, secret) => Math.max(max, secret.length - 1), 0),
  );
  for (let length = limit; length > 0; length -= 1) {
    const suffix = text.slice(text.length - length);
    if (secrets.some((secret) => secret.length > length && secret.startsWith(suffix))) {
      return length;
    }
  }
  return 0;
}

function isSecretPrefix(text: string, secrets: readonly string[]): boolean {
  return text.length > 0 && secrets.some((secret) => secret.length > text.length && secret.startsWith(text));
}

export function createSecretRedactor(secrets: readonly string[]): SecretRedactor {
  const list = normalizeSecrets(secrets);
  let pending = '';
  let closed = false;

  const scan = (buffer: string): { safe: string; hold: string } => {
    let safe = '';
    let cursor = 0;
    for (;;) {
      const match = findEarliestMatch(buffer, cursor, list);
      if (match === null) break;
      safe += buffer.slice(cursor, match.index) + SECRET_PLACEHOLDER;
      cursor = match.index + match.secret.length;
    }
    const tail = buffer.slice(cursor);
    const holdLength = heldSuffixLength(tail, list);
    safe += tail.slice(0, tail.length - holdLength);
    return { safe, hold: tail.slice(tail.length - holdLength) };
  };

  const assertOpen = (): void => {
    if (closed) throw new Error('redactor 已结束，不能再写入');
  };

  return {
    push(chunk: string): string {
      assertOpen();
      if (chunk === '') return '';
      pending += chunk;
      const { safe, hold } = scan(pending);
      pending = hold;
      return safe;
    },
    flush(): string {
      assertOpen();
      closed = true;
      const rest = pending;
      pending = '';
      return isSecretPrefix(rest, list) ? SECRET_PLACEHOLDER : '';
    },
    discard(): void {
      assertOpen();
      closed = true;
      pending = '';
    },
    redact(value: string): string {
      if (list.length === 0) return value;
      const { safe, hold } = scan(value);
      // 完整字符串没有跨 chunk 的 pending 语义：只替换完整 secret。
      // 若把末尾“恰好是 secret 前缀”的普通文本也占位，会破坏 tool 名等协议标识
      // （例如工具名以 `s` 结尾，而 secret 以 `sk-` 开头）。流式前缀由 flush 负责。
      return safe + hold;
    },
  };
}

/** 深拷贝并逐字符串脱敏；保留普通对象/数组结构，不修改输入。 */
export function redactDeep<T>(value: T, redact: (text: string) => string): T {
  if (typeof value === 'string') return redact(value) as T;
  if (Array.isArray(value)) {
    return value.map((item) => redactDeep(item, redact)) as T;
  }
  if (value !== null && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      output[key] = redactDeep(entry, redact);
    }
    return output as T;
  }
  return value;
}