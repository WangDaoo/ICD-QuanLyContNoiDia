import type { HandoverStatus } from '../types';

// Khớp TransportHandoverStatePolicy.assertDisputable ở API.
const DISPUTABLE: readonly HandoverStatus[] = ['IN_TRANSIT', 'PARTNER_CONFIRMED', 'DELIVERY_FAILED'];
// Khớp HandoverService.recover (CANCEL) ở API.
const CANCELLABLE: readonly HandoverStatus[] = ['DELIVERY_FAILED', 'PARTNER_REJECTED', 'DISPUTED'];

export function handoverExceptionActions(status: HandoverStatus) {
  return { mayDispute: DISPUTABLE.includes(status), mayCancel: CANCELLABLE.includes(status) };
}
