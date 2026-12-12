import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Clock3, CreditCard, ShieldCheck } from 'lucide-react-native';
import RazorpayCheckout from 'react-native-razorpay';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import {
  accessTitle,
  checkout,
  limitReached,
  plans,
  type Access,
  type Payment,
  type Plan,
} from '../lib/billing';
import { useAppColors } from '../lib/theme';
import { Button, Card, styles } from './ui';

const date = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }) + ' IST';

export function useAccess() {
  const focused = useIsFocused();
  const q = useQuery({
    queryKey: ['subscription'],
    queryFn: () => api.get<Access>('/subscriptions'),
    enabled: focused,
    staleTime: 0,
  });
  const { data, refetch } = q;
  useEffect(() => {
    if (!focused) return;
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch();
    });
    const end = data?.isPaid ? data.planExpiresAt : data?.windowResetsAt;
    const delay = end ? Date.parse(end) - Date.now() : 0;
    const timer = delay > 0 && delay < 2147480000 ? setTimeout(() => void refetch(), delay + 500) : undefined;
    return () => {
      listener.remove();
      clearTimeout(timer);
    };
  }, [focused, data, refetch]);
  return q;
}

let checkoutOpen = false;
export function Billing({
  roomId,
  expired = false,
  full = false,
  onReturn,
}: {
  roomId?: string;
  expired?: boolean;
  full?: boolean;
  onReturn?: () => void;
}) {
  const c = useAppColors();
  const { me } = useAuth();
  const cache = useQueryClient();
  const access = useAccess();
  const { data } = access;
  const history = useQuery({
    queryKey: ['payments'],
    queryFn: () => api.get<{ payments: Payment[] }>('/payments/history'),
    staleTime: 0,
  });
  const [receipt, setReceipt] = useState<string>();
  const [expanded, setExpanded] = useState(full);
  const [busy, setBusy] = useState<Plan>();
  const [notice, setNotice] = useState('');
  const pending = useQuery<number>({
    queryKey: ['payment-awaiting', me?.id],
    enabled: false,
    initialData: 0,
    staleTime: Infinity,
  });
  const waiting = Boolean(pending.data && !data?.isPaid);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const refresh = useCallback(async () => {
    await Promise.all(
      ['subscription', 'payments', 'profile', 'entitlement', 'room-usage'].map((key) =>
        cache.invalidateQueries({ queryKey: [key] }),
      ),
    );
  }, [cache]);
  useFocusEffect(
    useCallback(() => {
      if (!waiting || !pending.data) return;
      const timer = setInterval(() => {
        if (Date.now() - pending.data > 60000) clearInterval(timer);
        else void refresh();
      }, 4000);
      return () => clearInterval(timer);
    }, [waiting, pending.data, refresh]),
  );
  useEffect(() => {
    if (data?.isPaid && pending.data) {
      cache.setQueryData(['payment-awaiting', me?.id], 0);
      setNotice('Payment confirmed. Unlimited rooms are ready.');
    }
  }, [data?.isPaid, pending.data, cache, me?.id]);

  async function buy(plan: Plan) {
    if (checkoutOpen || !data || data.isPaid || waiting || AppState.currentState !== 'active') return;
    checkoutOpen = true;
    setBusy(plan);
    setNotice('');
    try {
      const result = await checkout(
        plan,
        { email: me?.email, name: me?.profile.displayName },
        {
          post: api.post,
          open: (options) => RazorpayCheckout.open(options),
        },
      );
      if (result === 'failed') setNotice('Payment failed. Check your payment history before retrying.');
      else {
        cache.setQueryData(['payment-awaiting', me?.id], Date.now());
        setNotice('');
      }
    } catch (error) {
      const problem = error as { code?: number | string; description?: string; message?: string };
      setNotice(
        Number(problem.code) === 0 || /cancel|dismiss/i.test(problem.description ?? '')
          ? 'Checkout closed. Your plan has not changed.'
          : problem.message || 'Checkout could not finish. Check your payment history before retrying.',
      );
    } finally {
      checkoutOpen = false;
      if (mounted.current) setBusy(undefined);
      void refresh();
    }
  }
  const payments = history.data?.payments ?? [];
  const blocked = !!busy || !!data?.isPaid || waiting || !data || access.isError;
  const ended = expired && access.isFetching && !data?.isPaid ? true : data ? limitReached(data) : expired;
  return (
    <>
      {ended && (
        <Card style={{ backgroundColor: c.tint, gap: 6 }}>
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="assertive"
            style={{ fontSize: 18, fontWeight: '800', color: c.accentStrong }}
          >
            Your free room time has ended
          </Text>
          <Text style={[styles.body, { color: c.ink }]}>
            Choose a plan to continue in a room. Solo study stays free.
          </Text>
        </Card>
      )}
      <Card style={{ backgroundColor: c.hero, gap: 8, padding: 18 }}>
        <View style={[styles.row, { gap: 8 }]}>
          <CreditCard size={18} color={c.heroAccent} />
          <Text style={{ fontSize: 13, color: c.heroAccent, fontWeight: '700' }}>Current plan</Text>
        </View>
        {data ? (
          <View style={{ gap: 4 }}>
            <Text style={{ color: c.heroInk, fontSize: 24, fontWeight: '800' }}>
              {accessTitle(data)}
              {data.isPaid ? ' · Unlimited rooms' : ''}
            </Text>
            <Text style={{ color: c.heroInk, fontWeight: '600' }}>
              {data.isPaid
                ? data.subscription.renewsAt
                  ? 'Renews ' + date(data.subscription.renewsAt)
                  : data.planExpiresAt
                    ? 'Valid until ' + date(data.planExpiresAt)
                    : 'Active'
                : Math.ceil(data.remainingFreeSeconds / 60) +
                  ' of ' +
                  Math.ceil(data.allowanceSeconds / 60) +
                  ' free room minutes left'}
            </Text>
            {!data.isPaid && (
              <Text style={{ color: c.heroMuted, fontSize: 13 }}>Resets {date(data.windowResetsAt)}</Text>
            )}
          </View>
        ) : access.isLoading ? (
          <ActivityIndicator color={c.heroAccent} />
        ) : null}
        {access.isError && (
          <Button title="Retry access check" variant="hero" onPress={() => void access.refetch()} />
        )}
        {data && !ended && roomId && (
          <Button title="Return to room" variant="hero" onPress={() => onReturn?.()} />
        )}
      </Card>
      {!!notice && (
        <Text accessibilityRole="alert" style={[styles.body, { color: c.accentStrong, marginBottom: 10 }]}>
          {notice}
        </Text>
      )}
      {waiting && (
        <Card style={{ gap: 8 }}>
          <Text accessibilityLiveRegion="polite" style={[styles.body, { color: c.ink }]}>
            Waiting for payment confirmation. If you were charged, please don’t pay again.
          </Text>
          <Button
            title="Check payment status"
            loading={access.isFetching}
            variant="secondary"
            onPress={() => void refresh()}
          />
          <Button
            title="Payment didn’t go through?"
            variant="ghost"
            onPress={() =>
              Alert.alert(
                'Check your bank first',
                'If you were charged, wait for confirmation. Only retry if you have confirmed the payment failed.',
                [
                  { text: 'Keep waiting' },
                  {
                    text: 'Payment failed',
                    onPress: () => cache.setQueryData(['payment-awaiting', me?.id], 0),
                  },
                ],
              )
            }
          />
        </Card>
      )}
      <View style={[styles.row, { justifyContent: 'space-between', marginVertical: 10 }]}>
        <Text style={{ fontWeight: '800', fontSize: 18, color: c.ink }}>Room plans</Text>
        <View style={[styles.row, { gap: 4 }]}>
          <ShieldCheck color={c.accent} size={16} />
          <Text style={{ color: c.muted }}>Razorpay</Text>
        </View>
      </View>
      <Card style={{ paddingVertical: 2 }}>
        {plans.map((plan, index) => {
          const current = data?.isPaid && data.subscription.plan === plan.id;
          return (
            <Pressable
              key={plan.id}
              accessibilityRole="button"
              disabled={blocked}
              accessibilityLabel={
                plan.name +
                ', ' +
                plan.period +
                ', ₹' +
                plan.price +
                (current ? ', current plan' : ', pay with Razorpay')
              }
              onPress={() => void buy(plan)}
              style={({ pressed }) => [
                styles.row,
                {
                  gap: 8,
                  minHeight: 66,
                  paddingVertical: 9,
                  borderTopWidth: index ? 1 : 0,
                  borderColor: c.line,
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ color: c.ink, fontSize: 16, fontWeight: '700' }}>{plan.name}</Text>
                <Text style={{ color: c.muted, fontSize: 13 }}>{plan.period}</Text>
              </View>
              {busy === plan ? (
                <ActivityIndicator color={c.accent} />
              ) : (
                <View
                  style={[
                    styles.row,
                    {
                      gap: 2,
                      backgroundColor: blocked ? 'transparent' : c.tint,
                      paddingHorizontal: 11,
                      paddingVertical: 10,
                      borderRadius: 12,
                    },
                  ]}
                >
                  <Text style={{ color: c.accentStrong, fontWeight: '800' }}>
                    {current ? 'Active · ' : blocked ? '' : 'Pay '}₹{plan.price}
                  </Text>
                  {!blocked && <ChevronRight size={15} color={c.accentStrong} />}
                </View>
              )}
            </Pressable>
          );
        })}
      </Card>
      <Text style={[styles.body, { color: c.muted, marginBottom: 12 }]}>
        {data?.isPaid
          ? 'You can purchase another plan when your current access ends.'
          : 'All plans include unlimited rooms. Only Monthly renews automatically.'}
      </Text>
      <View style={[styles.row, { gap: 8, marginVertical: 10 }]}>
        <Clock3 color={c.accent} size={18} />
        <Text style={{ color: c.ink, fontWeight: '800', fontSize: 18 }}>Payment history</Text>
      </View>
      <Card>
        {history.isError ? (
          <Button title="Retry history" onPress={() => void history.refetch()} />
        ) : history.isLoading ? (
          <ActivityIndicator color={c.accent} />
        ) : !payments.length ? (
          <Text style={{ color: c.muted }}>No payments yet.</Text>
        ) : null}
        {payments.slice(0, expanded ? 50 : 2).map((p, index) => (
          <View
            key={p.id}
            style={{ paddingVertical: 8, gap: 4, borderTopWidth: index ? 1 : 0, borderColor: c.line }}
          >
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
              <Text style={{ color: c.ink, fontWeight: '700' }}>
                {plans.find((plan) => plan.id === p.plan)?.name ?? p.plan} · ₹{p.amount / 100}
              </Text>
              <Text style={{ color: c.accentStrong, textTransform: 'capitalize' }}>{p.status}</Text>
            </View>
            <View style={[styles.row, { justifyContent: 'space-between', gap: 4, flexWrap: 'wrap' }]}>
              <Text style={{ color: c.muted, fontSize: 13 }}>{date(p.createdAt)}</Text>
              {!!p.razorpayPaymentId && (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => setReceipt(receipt === p.id ? undefined : p.id)}
                >
                  <Text style={{ fontSize: 13, fontWeight: '700', color: c.accentStrong }}>
                    {receipt === p.id ? 'Hide ID' : 'Show ID'}
                  </Text>
                </Pressable>
              )}
            </View>
            {receipt === p.id && !!p.razorpayPaymentId && (
              <Text selectable style={{ color: c.muted, fontSize: 12 }}>
                {p.razorpayPaymentId}
              </Text>
            )}
          </View>
        ))}
        {payments.length > 2 && (
          <Button
            variant="ghost"
            title={expanded ? 'Show recent payments' : 'View all payments'}
            onPress={() => setExpanded(!expanded)}
          />
        )}
      </Card>
    </>
  );
}
