import test from 'node:test';
import assert from 'node:assert/strict';
import { checkout, plans, limitReached, accessTitle } from './lib/billing.ts';

const receipt = {
  razorpay_payment_id: 'payment',
  razorpay_order_id: 'order',
  razorpay_signature: 'signature',
};
function mock(plan, overrides = {}) {
  const calls = [];
  return {
    calls,
    async post(path, body) {
      calls.push([path, body]);
      if (path.endsWith('/verify')) return { verified: true };
      if (path.endsWith('/subscription')) return { subscriptionId: 'sub', keyId: 'key' };
      return {
        orderId: 'order',
        keyId: 'key',
        planCode: plan.code,
        amount: plan.price * 100,
        currency: 'INR',
      };
    },
    async open(options) {
      calls.push(['open', options]);
      return receipt;
    },
    ...overrides,
  };
}
test('free limit uses heartbeat or remaining seconds, never a paid zero balance', () => {
  assert.equal(limitReached({ isPaid: false, remainingFreeSeconds: 1 }), false);
  assert.equal(limitReached({ isPaid: false, remainingFreeSeconds: 0 }), true);
  assert.equal(limitReached({ isPaid: false, remainingFreeSeconds: 5, exhausted: true }), true);
  assert.equal(limitReached({ isPaid: true, remainingFreeSeconds: 0 }), false);
});
test('effective plan overrides stale active subscription rows', () => {
  assert.equal(
    accessTitle({ subscription: { status: 'active' }, planName: 'Focus Pass', isPaid: false }),
    'Free',
  );
  assert.equal(accessTitle({ planName: 'Monthly', isPaid: true }), 'Monthly');
});
for (const p of plans.filter((plan) => plan.code !== 'MONTHLY')) {
  test(p.code + ' uses the server order and verifies the receipt', async () => {
    const gateway = mock(p);
    assert.equal(await checkout(p, {}, gateway), 'verified');
    assert.deepEqual(gateway.calls[0], ['/payments/razorpay/order', { planCode: p.code }]);
    assert.equal(gateway.calls[1][1].amount, p.price * 100);
    assert.equal(gateway.calls[1][1].order_id, 'order');
    assert.deepEqual(gateway.calls[2], ['/payments/razorpay/verify', receipt]);
  });
}
test('monthly waits for webhook and does not call order verification', async () => {
  const p = plans[1],
    gateway = mock(p);
  assert.equal(await checkout(p, {}, gateway), 'pending');
  assert.deepEqual(gateway.calls[0], ['/payments/razorpay/subscription', {}]);
  assert.equal(gateway.calls[1][1].subscription_id, 'sub');
  assert.equal(gateway.calls.length, 2);
});
test('cancelled checkout does not call verification', async () => {
  const gateway = mock(plans[0], {
    open: async () => {
      throw new Error('cancelled');
    },
  });
  await assert.rejects(checkout(plans[0], {}, gateway), /cancelled/);
  assert.equal(gateway.calls.length, 1);
});
test('mismatched amount stops before checkout', async () => {
  const gateway = mock(plans[0], {
    post: async () => ({
      keyId: 'key',
      orderId: 'order',
      planCode: 'FOCUS_PASS',
      currency: 'INR',
      amount: 1500,
    }),
  });
  await assert.rejects(checkout(plans[0], {}, gateway), /price/);
  assert.equal(gateway.calls.length, 0);
});
test('verification timeout does not report success or create another order', async () => {
  const gateway = mock(plans[0]);
  const original = gateway.post.bind(gateway);
  gateway.post = async (path, body) => {
    if (path.endsWith('/verify')) throw new Error('timeout');
    return original(path, body);
  };
  assert.equal(await checkout(plans[0], {}, gateway), 'pending');
  assert.equal(gateway.calls.length, 2);
});
test('a mismatched receipt never unlocks access', async () => {
  const gateway = mock(plans[0], { open: async () => ({ ...receipt, razorpay_order_id: 'wrong' }) });
  assert.equal(await checkout(plans[0], {}, gateway), 'pending');
  assert.equal(gateway.calls.length, 1);
});
