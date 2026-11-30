declare module 'react-native-razorpay' {
  type CheckoutOptions = Record<string, unknown>;
  type CheckoutResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
  const RazorpayCheckout: { open(options: CheckoutOptions): Promise<CheckoutResponse> };
  export default RazorpayCheckout;
}
