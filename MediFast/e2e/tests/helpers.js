import { test as base, expect } from "@playwright/test";

export const PASSWORD = "Password@123";
export { expect };

// Signs in through the real login form.
export async function loginUI(page, email) {
  await page.goto("/login");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
}

// `as(email)` opens a separate browser (its own cookies) signed in as that person.
// Every browser it opened is closed when the test ends, so pages left behind
// don't keep polling the API during later tests.
export const test = base.extend({
  as: async ({ browser }, use) => {
    const contexts = [];
    await use(async (email, options = {}) => {
      const context = await browser.newContext(options);
      contexts.push(context);
      const page = await context.newPage();
      await loginUI(page, email);
      return page;
    });
    await Promise.all(contexts.map(c => c.close()));
  }
});

export async function addToCart(page, medicineId) {
  await page.goto(`/medicine/${medicineId}`);
  await page.getByRole("button", { name: /add/i }).first().click();
}
