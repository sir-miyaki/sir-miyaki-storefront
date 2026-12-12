// Accounts: sign up, sign out, sign in, wrong password.
import { test, expect, uniqueEmail } from "./helpers";

test("a shopper creates an account, signs out and signs back in", async ({ page }) => {
  const email = uniqueEmail("account");
  const password = "correct-horse-battery-1";

  await page.goto("/account");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("E2E Shopper");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

  // The session cookie can't be read by page scripts.
  const cookies = await page.context().cookies();
  const session = cookies.find((c) => c.name === "sm_session");
  expect(session).toBeDefined();
  expect(session?.httpOnly).toBe(true);
  expect(session?.sameSite).not.toBe("None");
  expect(await page.evaluate(() => document.cookie)).not.toContain("sm_session");

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("a wrong password is refused without saying whether the email exists", async ({ page, request }) => {
  // A real account, so the check compares a known email with an unknown one.
  const email = uniqueEmail("known");
  const reg = await request.post("/api/auth/register", {
    data: { name: "E2E Known", email, password: "correct-horse-battery-2" },
  });
  expect(reg.ok()).toBe(true);

  const known = await request.post("/api/auth/login", { data: { email, password: "not-the-password" } });
  const unknown = await request.post("/api/auth/login", {
    data: { email: uniqueEmail("nobody"), password: "not-the-password" },
  });
  expect(known.status()).toBe(401);
  expect(unknown.status()).toBe(known.status());
  expect(await unknown.json()).toEqual(await known.json());

  // And the sign-in form shows the same neutral message.
  await page.goto("/account");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("not-the-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page.getByText("Incorrect email or password")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
});
