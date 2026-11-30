import RazorpayCheckout from "react-native-razorpay";
import { api } from "./api";

export async function purchaseFocusPass() {
  const order = await api.post<{ keyId: string; amount: number; currency: string; orderId: string }>(
    "/payments/razorpay/order", { planCode: "FOCUS_PASS" },
  );
  const result = await RazorpayCheckout.open({
    key: order.keyId,
    amount: order.amount,
    currency: order.currency,
    order_id: order.orderId,
    name: "Sankalp",
    description: "Focus Pass — Unlimited study rooms for 24 hours",
    theme: { color: "#13b978" },
  });
  const verified = await api.post<{ verified: boolean }>("/payments/razorpay/verify", result);
  if (!verified.verified) throw new Error("Payment verification failed. Please contact support.");
}
