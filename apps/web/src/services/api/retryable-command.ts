import type { CommandResult } from './operation';

type Fields = Record<string, unknown>;
interface Attempt {
  key: string;
  startedAt: string;
  payment?: { amount: number; method: 'CASH' | 'BANK_TRANSFER' };
}

const paymentKey = (actor: string, path: string) => 'icd.pending.payment.' + actor + ':' + path;

export function pendingPayment(actor: string, invoiceId: string): Attempt['payment'] {
  try {
    const item = JSON.parse(
      localStorage.getItem(paymentKey(actor, '/invoices/' + invoiceId + '/payments')) ?? 'null',
    );
    const payment = item?.payment;
    if (
      typeof payment?.amount === 'number' && Number.isFinite(payment.amount) && payment.amount > 0 &&
      (payment.method === 'CASH' || payment.method === 'BANK_TRANSFER')
    ) return { amount: payment.amount, method: payment.method };
    return undefined;
  } catch {
    return undefined;
  }
}

/** Persist before dispatch so a lost response or page reload can reuse the original request. */
export async function retryableCommand<T extends Record<string, unknown>>(
  userId: string,
  path: string,
  fields: Fields,
  send: (fields: Fields, key: string) => Promise<CommandResult<T>>,
  payment = false,
): Promise<CommandResult<T>> {
  const bytes = new TextEncoder().encode(JSON.stringify([userId, path, fields]));
  let storageKey: string;
  let attempt: Attempt;
  try {
    if (payment) {
      storageKey = paymentKey(userId, path);
    } else {
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      storageKey =
        'icd.pending.v1.' + Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
    }
    const previous = localStorage.getItem(storageKey);
    if (previous !== null) {
      attempt = JSON.parse(previous) as Attempt;
      if (
        typeof attempt.key !== 'string' ||
        !attempt.key ||
        !Number.isFinite(Date.parse(attempt.startedAt))
      )
        throw new Error('Invalid pending command');
      if (
        payment &&
        (attempt.payment?.amount !== fields.amount || attempt.payment?.method !== fields.method)
      )
        return {
          success: false,
          outcome: 'unknown',
          message: 'Hóa đơn còn khoản thu chờ xác nhận. Mở lại phiếu để kiểm tra khoản thu trước.',
        };
    } else {
      attempt = { key: crypto.randomUUID(), startedAt: new Date().toISOString() };
      if (payment) {
        if (
          typeof fields.amount !== 'number' ||
          (fields.method !== 'CASH' && fields.method !== 'BANK_TRANSFER')
        )
          throw new Error('Invalid payment');
        attempt.payment = { amount: fields.amount, method: fields.method };
      }
      localStorage.setItem(storageKey, JSON.stringify(attempt));
    }
  } catch {
    return {
      success: false,
      message: 'Không lưu được mã giao dịch. Kiểm tra bộ nhớ trình duyệt trước khi gửi.',
    };
  }
  const payload = payment
    ? { ...fields, paidAt: attempt.startedAt, referenceNo: 'WEB-' + attempt.key }
    : fields;
  const result = await send(payload, attempt.key);
  if (result.success && (typeof result.data?.id !== 'string' || !result.data.id.trim())) {
    return {
      success: false,
      outcome: 'unknown',
      message: 'Phản hồi thiếu mã chứng từ. Gửi lại yêu cầu đã lưu để xác nhận kết quả.',
    };
  }
  if (result.success || result.rejectedBeforeCommit) {
    // A failed cleanup must not turn a confirmed transaction into a second payment.
    try {
      if (JSON.parse(localStorage.getItem(storageKey) ?? 'null')?.key === attempt.key)
        localStorage.removeItem(storageKey);
    } catch {
      /* retaining a completed key makes a later retry safe */
    }
  }
  return result;
}
