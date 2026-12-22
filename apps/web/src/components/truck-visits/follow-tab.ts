// apps/web/src/components/truck-visits/follow-tab.ts

/**
 * After a command moves a trip to `next`, the status tab that keeps it in view,
 * or null when the current tab (`''` = "Tất cả") already shows it.
 */
export function tabToFollow(current: string, next: string): string | null {
  return current === '' || current === next ? null : next;
}
