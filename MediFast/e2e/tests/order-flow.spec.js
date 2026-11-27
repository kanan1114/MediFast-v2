// The core journey: a student orders, the pharmacy packs it, a partner delivers it, live.
import { test, expect, addToCart } from "./helpers.js";

test("student orders, pharmacy prepares, delivery partner delivers", async ({ as }) => {
  const student = await as("student@medifast.local");
  await addToCart(student, 2); // Paracetamol 500mg
  await student.goto("/checkout");

  // Choose the delivery point from address search.
  await student.getByLabel("Search for your delivery location").fill("Ganga");
  await student.getByRole("option", { name: /Ganga Hostel/ }).click();
  await expect(student.locator(".pin-home")).toBeVisible();
  await expect(student.locator(".summary")).toContainText("₹35"); // 25 + Campus Chemist's ₹10 fee
  await student.getByRole("button", { name: "Place order" }).click();
  await expect(student).toHaveURL(/\/orders\/\d+$/);
  const orderId = student.url().split("/").pop();
  await expect(student.locator(".page-head .badge")).toHaveText("Order placed");

  // Pharmacy accepts and packs it.
  const pharmacy = await as("pharmacy@medifast.local");
  await pharmacy.goto("/pharmacy");
  const card = pharmacy.locator(".work-card", { hasText: `Order #${orderId},` });
  for (const step of ["Accept", "Start preparing", "Ready for pickup"]) {
    await card.getByRole("button", { name: step, exact: true }).click();
  }
  await expect(card.getByText("Waiting for a delivery partner")).toBeVisible();

  // Delivery partner with location sharing allowed.
  const rider = await as("delivery@medifast.local", {
    geolocation: { latitude: 30.3566, longitude: 76.3655 }, permissions: ["geolocation"]
  });
  await rider.goto("/delivery");
  await rider.locator(".work-card", { hasText: `Order #${orderId}` }).getByRole("button", { name: "Accept delivery" }).click();
  await rider.getByRole("button", { name: "Picked up from pharmacy" }).click();
  await expect(rider.getByText(/Sharing your live location/)).toBeVisible();

  // The student sees the rider, an ETA, and the partner's name.
  await student.reload();
  await expect(student.locator(".page-head .badge")).toHaveText("Picked up");
  await expect(student.locator(".rider")).toBeVisible();
  await expect(student.locator(".eta-box")).toContainText("Arriving in about");
  await expect(student.getByText("Delivery Partner", { exact: true })).toBeVisible();

  await rider.getByRole("button", { name: "Start delivery" }).click();
  await rider.getByRole("button", { name: "Mark delivered" }).click();
  await expect(rider.getByText("No deliveries in progress")).toBeVisible();

  await student.reload();
  await expect(student.locator(".page-head .badge")).toHaveText("Delivered");
  // Every step was logged with a time.
  await expect(student.locator(".tl-time")).toHaveCount(6);
  await student.getByRole("button", { name: /Notifications/ }).click();
  await expect(student.locator(".bell-panel")).toContainText(`Order #${orderId} delivered`);
});
