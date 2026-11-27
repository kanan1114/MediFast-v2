// Opens Razorpay Checkout (https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/)
// and confirms the payment with our server. The script is loaded only when someone pays.
import api from "../api";

let scriptPromise = null;
function loadScript() {
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(window.Razorpay);
    s.onerror = () => { scriptPromise = null; reject(new Error("Couldn't load the payment window. Check your connection.")); };
    document.body.appendChild(s);
  });
  return scriptPromise;
}

/**
 * Resolves "paid" once the server has verified the payment, or "dismissed" if the
 * student closed the window. Rejects if the payment failed or couldn't be verified.
 */
export async function payOnline(orderId, payment) {
  const Razorpay = await loadScript();
  return new Promise((resolve, reject) => {
    const rzp = new Razorpay({
      key: payment.keyId,
      order_id: payment.razorpayOrderId,
      amount: payment.amount,
      currency: payment.currency,
      name: payment.name,
      description: payment.description,
      prefill: payment.prefill,
      theme: { color: "#0b6b57" },
      // Razorpay calls this with the payment id and a signature only our server can check.
      handler: async result => {
        try {
          await api.post(`/orders/${orderId}/payment/verify`, result);
          resolve("paid");
        } catch (err) { reject(err); }
      },
      modal: { ondismiss: () => resolve("dismissed"), confirm_close: true }
    });
    rzp.on("payment.failed", e => reject(new Error(e.error?.description || "The payment failed. You can try again.")));
    rzp.open();
  });
}

export const PAYMENT_LABEL = {
  NOT_REQUIRED: "Pay on delivery",
  PENDING: "Awaiting payment",
  PAID: "Paid online",
  FAILED: "Payment failed",
  REFUNDED: "Refunded",
  REFUND_FAILED: "Refund pending"
};
export const paymentTone = s => ({ PAID: "good", REFUNDED: "live", PENDING: "wait", FAILED: "bad", REFUND_FAILED: "bad" }[s] || "wait");
