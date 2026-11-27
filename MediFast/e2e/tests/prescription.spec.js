// Prescriptions are private to the chosen pharmacy and unlock prescription medicines there.
import { test, expect, addToCart } from "./helpers.js";

// A unique name per run, so leftovers from earlier runs can't be mistaken for this one.
const NAME = `rx-${Date.now()}.pdf`;
const PDF = { name: NAME, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% e2e test\n") };

test("upload, privacy between pharmacies, verification, then ordering", async ({ as }) => {
  const student = await as("student@medifast.local");
  await student.goto("/prescription");
  await student.getByLabel("Send to pharmacy").selectOption({ label: "Campus Chemist" });
  await student.locator("input[type=file]").setInputFiles(PDF);
  await student.getByRole("button", { name: "Upload prescription" }).click();
  await expect(student.locator(".rx-row", { hasText: NAME })).toContainText("Under review");

  // Another pharmacy can't see it.
  const other = await as("pharmacy2@medifast.local");
  await other.goto("/pharmacy");
  await other.getByRole("tab", { name: /Prescriptions/ }).click();
  await expect(other.locator(".work-card").first()).toBeVisible().catch(() => {}); // list (or empty state) loaded
  await expect(other.getByText(NAME)).toHaveCount(0);

  // The chosen pharmacy verifies it.
  const pharmacy = await as("pharmacy@medifast.local");
  await pharmacy.goto("/pharmacy");
  await pharmacy.getByRole("tab", { name: /Prescriptions/ }).click();
  const row = pharmacy.locator(".work-card", { hasText: NAME });
  await row.getByRole("button", { name: "Verify" }).click();
  await expect(row.locator(".badge")).toHaveText("Verified");

  // Now the student can check out a prescription medicine from that pharmacy.
  await addToCart(student, 11); // Prescription Medicine A
  await student.goto("/checkout");
  await expect(student.getByText(NAME)).toBeVisible();
  await student.getByRole("button", { name: "Place order" }).click();
  await expect(student).toHaveURL(/\/orders\/\d+$/);
});
