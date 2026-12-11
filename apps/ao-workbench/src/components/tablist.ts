import type { KeyboardEvent } from 'react';

const KEYS = ['ArrowRight', 'ArrowLeft', 'Home', 'End'] as const;

/**
 * WAI-ARIA Tabs 键盘行为：左右方向键循环、Home/End 跳到首尾，
 * 同步选中态并把焦点移到目标 Tab（冻结 Demo 的 tablist 行为）。
 */
export function onTablistKeyDown<T extends string>(
  event: KeyboardEvent<HTMLElement>,
  order: readonly T[],
  current: T,
  select: (next: T) => void,
): void {
  if (!KEYS.includes(event.key as (typeof KEYS)[number])) return;
  const index = order.indexOf(current);
  if (index === -1 || order.length === 0) return;
  event.preventDefault();

  let nextIndex = index;
  if (event.key === 'ArrowRight') nextIndex = (index + 1) % order.length;
  else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + order.length) % order.length;
  else if (event.key === 'Home') nextIndex = 0;
  else nextIndex = order.length - 1;

  const next = order[nextIndex];
  if (next === undefined) return;
  select(next);
  const list = event.currentTarget.closest('[role="tablist"]');
  const target = list?.querySelector<HTMLElement>(`[role="tab"][data-tab="${next}"]`);
  target?.focus();
}