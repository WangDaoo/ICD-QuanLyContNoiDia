// Every real transport must finish before the dispatcher's 300 second stale lease.
// Cap historical routing snapshots as well as newly validated route settings.
export function getEdiDeliveryTimeoutMs(configured: number): number {
  return Number.isFinite(configured) && configured > 0
    ? Math.min(configured, 120_000)
    : 10_000;
}
