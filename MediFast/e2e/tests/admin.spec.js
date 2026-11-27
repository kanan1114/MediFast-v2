// Admin manages the catalogue; students see the change at once.
import { test, expect } from "./helpers.js";

test("admin adds a medicine, then removes it from the catalogue", async ({ as }) => {
  const name = `Cetirizine ${Date.now()}`; // unique, so repeated runs don't collide
  const admin = await as("admin@medifast.local");
  await admin.goto("/admin?tab=medicines");
  await admin.getByRole("button", { name: "Add medicine" }).click();
  const form = admin.getByRole("dialog");
  await form.getByLabel("Name").fill(name);
  await form.getByLabel(/Base price/).fill("30");
  await form.getByRole("button", { name: "Add medicine" }).click();
  await expect(admin.locator(".data-row", { hasText: name })).toBeVisible();

  const student = await as("student@medifast.local");
  await student.goto("/search");
  await student.getByLabel("Search medicines").fill(name);
  await expect(student.getByText(name)).toBeVisible();

  await admin.locator(".data-row", { hasText: name }).getByRole("button", { name: "Deactivate" }).click();
  await expect(admin.locator(".data-row", { hasText: name }).locator(".badge")).toHaveText("Inactive");

  await student.reload();
  await student.getByLabel("Search medicines").fill(name);
  await expect(student.getByText(name)).toHaveCount(0);
});

test("admin creates a staff account, and deactivating it signs that person out", async ({ as }) => {
  const email = `rider${Date.now()}@medifast.local`; // fresh account each run
  const admin = await as("admin@medifast.local");
  await admin.goto("/admin?tab=users");
  await admin.getByRole("button", { name: "Add staff account" }).click();
  const form = admin.getByRole("dialog");
  await form.getByLabel("Name").fill("Test Rider");
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Temporary password").fill("Password@123");
  await form.getByLabel("Role").selectOption("DELIVERY");
  await form.getByRole("button", { name: "Create account" }).click();
  const row = admin.locator(".data-row", { hasText: email });
  await expect(row).toBeVisible();

  const rider = await as(email);
  await rider.goto("/delivery");
  await expect(rider.getByRole("heading", { name: "Deliveries", exact: true })).toBeVisible();

  await row.getByRole("button", { name: "Deactivate" }).click();
  await expect(row.locator(".badge")).toHaveText("Inactive");

  await rider.reload();
  await rider.goto("/delivery");
  await expect(rider).toHaveURL(/\/login/);
});
