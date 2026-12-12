export const plans = [
  { id: 'focus_pass', code: 'FOCUS_PASS', name: 'Focus Pass', price: 14, period: '24 hours' },
  { id: 'monthly', code: 'MONTHLY', name: 'Monthly', price: 179, period: 'Renews monthly' },
  { id: 'halfyear', code: 'SIX_MONTH', name: '6 Months', price: 699, period: 'One-time payment' },
  { id: 'yearly', code: 'YEARLY', name: 'Yearly', price: 999, period: 'One-time payment' },
] as const;

export type Plan = (typeof plans)[number];
export type Access = {
  subscription: { plan: string; status: string; renewsAt?: string };
  isPaid: boolean;
  planName: string;
  planExpiresAt: string | null;
  remainingFreeSeconds: number;
  allowanceSeconds: number;
  windowResetsAt: string;
};
export type Payment = {
  id: string;
  plan: string;
  amount: number;
  currency: string;
  status: string;
  createdAt: string;
  razorpayPaymentId?: string;
};

export function limitReached(state: { isPaid: boolean; remainingFreeSeconds: number; exhausted?: boolean }) {
  return !state.isPaid && (state.exhausted === true || state.remainingFreeSeconds <= 0);
}

export function accessTitle(access: Access) {
  return access.isPaid ? access.planName : 'Free';
}

type Order = { keyId: string; orderId: string; amount: number; currency: string; planCode: string };
type Receipt = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
type Gateway = {
  post: <T>(path: string, body: unknown) => Promise<T>;
  open: (options: Record<string, unknown>) => Promise<Receipt>;
};

export async function checkout(plan: Plan, prefill: { name?: string; email?: string }, gateway: Gateway) {
  const base = {
    name: 'Sankalp',
    description: plan.name + ' · ' + plan.period,
    prefill,
    theme: { color: '#5055CB' },
  };
  if (plan.code === 'MONTHLY') {
    const sub = await gateway.post<{ keyId: string; subscriptionId: string }>(
      '/payments/razorpay/subscription',
      {},
    );
    if (!sub.keyId || !sub.subscriptionId) throw new Error('Unable to start monthly checkout.');
    await gateway.open({ ...base, key: sub.keyId, subscription_id: sub.subscriptionId });
    // The subscription webhook is the only confirmation of recurring access.
    return 'pending';
  }
  const order = await gateway.post<Order>('/payments/razorpay/order', { planCode: plan.code });
  if (
    !order.orderId ||
    !order.keyId ||
    order.currency !== 'INR' ||
    order.planCode !== plan.code ||
    order.amount !== plan.price * 100
  ) {
    throw new Error('Plan details changed. Please check the latest price before paying.');
  }
  const receipt = await gateway.open({
    ...base,
    key: order.keyId,
    order_id: order.orderId,
    amount: order.amount,
    currency: order.currency,
  });
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = receipt;
  if (razorpay_order_id !== order.orderId || !razorpay_payment_id || !razorpay_signature) return 'pending';
  try {
    const result = await gateway.post<{ verified: boolean; status?: string }>('/payments/razorpay/verify', {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    });
    if (result.verified) return 'verified';
    return result.status === 'failed' ? 'failed' : 'pending';
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      ['SIGNATURE_INVALID', 'AMOUNT_MISMATCH', 'PAYMENT_OWNERSHIP_MISMATCH', 'CURRENCY_MISMATCH'].includes(
        String(error.code),
      )
    ) {
      throw new Error('Payment could not be verified. Contact support before paying again.');
    }
    // Checkout completed but the server could not confirm it. Avoid prompting a second charge.
    return 'pending';
  }
}
