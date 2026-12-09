import type { RuntimeStore } from '../runtime/store.js';
import { M5KernelError } from './errors.js';
import { M5_RULES } from './rules.js';

const WORK_ORDER_TABLE = 'ao_content_work_order' as const;
const SEQUENCE_PATTERN = /^\d{5}$/;

/** 必须在签发同步事务内调用；读取与随后的 insert 共用同一事务视图。 */
export function nextWorkOrderCode(tx: RuntimeStore, executedAt: string): string {
  const yearMonth = executedAt.slice(2, 4) + executedAt.slice(5, 7);
  const prefix = `CG-${yearMonth}-`;
  let maximum = 0;
  for (const record of tx.list(WORK_ORDER_TABLE)) {
    if (!record.id.startsWith(prefix)) continue;
    const suffix = record.id.slice(prefix.length);
    if (!SEQUENCE_PATTERN.test(suffix)) continue;
    maximum = Math.max(maximum, Number(suffix));
  }
  const next = maximum + 1;
  if (next > M5_RULES.workOrderMonthlySequenceMax) {
    throw new M5KernelError(
      'WO_SEQUENCE_EXHAUSTED',
      `${prefix} 月度工单序号已达到 ${String(M5_RULES.workOrderMonthlySequenceMax)}，无法继续签发`,
    );
  }
  return `${prefix}${String(next).padStart(M5_RULES.workOrderSequenceDigits, '0')}`;
}
