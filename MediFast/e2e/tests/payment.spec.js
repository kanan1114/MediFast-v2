// Paying online. Razorpay's checkout script is swapped for a stand-in with the same API
// that signs results the way Razorpay does; the real server then verifies the signature.
import crypto from "crypto";
import { test, expect, addToCart } from "./helpers.js";

const fakeCheckout = mode => `
window.Razorpay = function (opts) {
  this.on = () => {};
  this.open = async () => {
    if (${JSON.stringify(mode)} === "dismiss") return setTimeout(() => opts.modal.ondismiss(), 200);
    const res = await fetch("/__sign?o=" + opts.order_id);
    setTimeout(async () => opts.handler(await res.json()), 200);
  };
};`;

async function stubRazorpay(page, mode) {
  await page.route("https://checkout.razorpay.com/**", r => r.fulfill({ contentType: "application/javascript", body: fakeCheckout(mode) }));
  // Signs like Razorpay's servers would, with the test key secret the API was started with.
  await page.route("**/__sign?**", r => {
    const order = new URL(r.request().url()).searchParams.get("o");
    const payment = `pay_E2E${Date.now()}`;
    const signature = crypto.createHmac("sha256", "e2e_key_secret").update(`${order}|${payment}`).digest("hex");
    r.fulfill({ json: { razorpay_order_id: order, razorpay_payment_id: payment, razorpay_signature: signature } });
  });
}

test("pays online at checkout", async ({ as }) => {
  const student = await as("student@medifast.local");
  await stubRazorpay(student, "pay");
  await addToCart(student, 3);
  await student.goto("/checkout");
  await student.getByText("Pay online now").click();
  await student.getByRole("button", { name: /^Pay ₹/ }).click();
  await expect(student).toHaveURL(/\/orders\/\d+$/);
  await expect(student.locator(".summary")).toContainText("Paid online");
});

test("an unpaid order waits, and can be paid later", async ({ as }) => {
  const student = await as("student@medifast.local");
  await stubRazorpay(student, "dismiss");
  await addToCart(student, 4);
  await student.goto("/checkout");
  await student.getByText("Pay online now").click();
  await student.getByRole("button", { name: /^Pay ₹/ }).click();
  await expect(student).toHaveURL(/\/orders\/\d+$/);
  const orderId = student.url().split("/").pop();
  await expect(student.locator(".summary")).toContainText("Awaiting payment");

  const pharmacy = await as("pharmacy@medifast.local");
  await pharmacy.goto("/pharmacy");
  const card = pharmacy.locator(".work-card", { hasText: `Order #${orderId},` });
  await expect(card.getByText("Waiting for payment")).toBeVisible();
  await expect(card.getByRole("button", { name: "Accept", exact: true })).toHaveCount(0);

  await student.unroute("https://checkout.razorpay.com/**");
  await stubRazorpay(student, "pay");
  await student.reload();
  await student.getByRole("button", { name: /Pay ₹\d+ now/ }).click();
  await expect(student.locator(".summary")).toContainText("Paid online");

  await pharmacy.reload();
  await expect(card.getByRole("button", { name: "Accept", exact: true })).toBeVisible();
});
