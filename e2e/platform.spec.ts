// The two sides of running Kgosi: a store owner opening and managing a store,
// and the Kgosi team making and managing stores in the CRM.
import {
  test,
  expect,
  expectNotFound,
  signIn,
  signUp,
  uniqueEmail,
  uniqueSlug,
  waitForHydration,
  wholePageLoad,
} from "./helpers";

const PASSWORD = "e2e owner password 1";

test("an owner starts a free trial, adds a product, sees it in the store and cancels", async ({ page }) => {
  // Step 1: the plan (design FA-plan).
  await page.goto("/signup?plan=starter");
  await waitForHydration(page);
  await expect(page.getByRole("heading", { name: "Pick a plan" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Starter/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /Pro/ })).toBeDisabled();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL((url) => url.pathname === "/signup/details" && url.searchParams.get("plan") === "starter");

  // Step 2: the account, with the terms box (FA-details); then the card step.
  await signUp(page, { name: "E2E Owner", email: uniqueEmail("owner"), password: PASSWORD });

  // Session cookie can't be read by page scripts.
  const cookies = await page.context().cookies();
  const session = cookies.find((c) => /session_token/.test(c.name));
  expect(session?.httpOnly).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toContain("session_token");

  // Step 3: the card goes on PayFast's own page (FA-card). The browser never
  // goes to PayFast here: the form is checked, then the owner names the store.
  await expect(page.getByRole("heading", { name: "Add your card" })).toBeVisible();
  await expect(page.getByText(/charges R575 on/)).toBeVisible();
  const go = page.getByRole("button", { name: "Go to PayFast" });
  await expect(go).toBeVisible();
  await expect(page.locator("form", { has: go })).toHaveAttribute("action", "https://sandbox.payfast.co.za/eng/process");

  // Step 4: name the store (FA-store).
  await page.goto("/signup/store");
  await waitForHydration(page);
  await expect(page.getByRole("heading", { name: "Name your store" })).toBeVisible();
  const slug = uniqueSlug("shop");
  await page.getByLabel("Store name", { exact: true }).fill("E2E Candle Shop");
  const address = page.getByLabel("Web address", { exact: true });
  await address.fill(slug);
  await expect(address).toHaveValue(slug);
  await page.getByLabel("What do you sell?", { exact: true }).selectOption("Home and décor");
  const setup = wholePageLoad(page, (url) => url.pathname === "/signup/setup" && url.searchParams.get("store") === slug);
  await page.getByRole("button", { name: "Create my store" }).click();

  // Step 5: setting up (FA-setup), then the dashboard.
  await setup;
  await page.waitForURL(`**/signup/setup?store=${slug}`, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Setting up your store" })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Setting up your store" })).toHaveAttribute("aria-valuenow", "100");
  await page.getByRole("link", { name: "Continue when ready" }).click();
  await page.waitForURL(`**/dashboard/${slug}?welcome=1`);
  // PayFast never confirmed a card here, so the plan still waits for one: today's
  // older overview shows, with the way to add it.
  await expect(page.getByRole("link", { name: "Add your card" })).toBeVisible();

  // The plan page still asks for the card, since PayFast never confirmed one.
  await page.goto(`/dashboard/${slug}/billing`);
  await expect(page.getByRole("heading", { name: "Add your card" })).toBeVisible();
  await expect(page.getByText("R575").first()).toBeVisible();
  await expect(page.getByText(/Free trial ends/).first()).toBeVisible();

  // Add a product and see it in the shop.
  await page.goto(`/dashboard/${slug}/products/new`);
  await page.getByLabel("Name", { exact: true }).fill("Rooibos Candle");
  await page.getByLabel("Price (rand)", { exact: true }).fill("250");
  await page.getByLabel("Stock", { exact: true }).fill("12");
  const saved = wholePageLoad(
    page,
    (url) => url.pathname === `/dashboard/${slug}/products` && url.searchParams.get("saved") === "1",
  );
  await page.getByRole("button", { name: "Add product" }).click();
  await saved;
  await page.waitForURL(`**/dashboard/${slug}/products?saved=1`);
  await page.goto(`/${slug}`);
  // The store's name is its mark in the header (it has no logo yet), linking
  // to the store's home, and names the page. The page has one main heading.
  const home = page.getByRole("banner").getByRole("link", { name: "E2E Candle Shop home", exact: true });
  await expect(home).toBeVisible();
  await expect(home).toHaveText("E2E Candle Shop");
  await expect(home).toHaveAttribute("href", `/${slug}`);
  await expect(page).toHaveTitle(/^E2E Candle Shop\b/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByText("Rooibos Candle").first()).toBeVisible();
  await expect(page.getByText("R250").first()).toBeVisible();

  // Settings, Look (TH-look): picking Clay shows at once in the Your dashboard
  // panel; Save look keeps it, so Clay is still picked after a reload.
  await page.goto(`/dashboard/${slug}/settings/look`);
  await waitForHydration(page);
  await expect(page.getByRole("heading", { name: "Your dashboard" })).toBeVisible();
  await page.getByRole("radio", { name: "Clay" }).check();
  await expect(page.getByText("#8C5A3C", { exact: true })).toBeVisible();
  const lookSaved = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === `/dashboard/${slug}/settings/look`);
  await page.getByRole("button", { name: "Save look" }).click();
  await lookSaved;
  // Back from Save look, the panel and the picked swatch still show Clay.
  await expect(page.getByText("#8C5A3C", { exact: true })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Clay" })).toBeChecked();
  await page.reload();
  await expect(page.getByRole("radio", { name: "Clay" })).toBeChecked();
  await expect(page.getByRole("radio", { name: /your colour/ })).toHaveCount(0);

  // Settings, Store details (OS-details-error, OS-details-saved): a wrong
  // email isn't saved and is marked; fixed, Save shows the saved note.
  await page.goto(`/dashboard/${slug}/settings/details`);
  await waitForHydration(page);
  await expect(page.getByLabel("Web address")).toHaveValue(`kgosi.shop/${slug}`);
  await page.getByLabel("Contact email").fill("hello@example");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Fix the email address, then press Save again.")).toBeVisible();
  await expect(page.getByLabel("Contact email")).toHaveValue("hello@example");
  await page.getByLabel("Contact email").fill("hello@example.com");
  await page.getByLabel("Tagline").fill("Hand-poured in Joburg");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/[?&]saved=1/);
  await expect(page.getByRole("status")).toHaveText(/Store details saved/);
  await page.goto(`/dashboard/${slug}/settings/details`);
  await expect(page.getByLabel("Tagline")).toHaveValue("Hand-poured in Joburg");

  // Settings, Delivery (OS-delivery, OS-delivery-saved): the fee and Free
  // delivery from are kept, shown in rand as drawn ("80", "600"). A good save
  // comes back with ?saved=1 and the note; the plain address shows the values.
  await page.goto(`/dashboard/${slug}/settings/delivery`);
  await waitForHydration(page);
  await page.getByLabel("Delivery fee").fill("80");
  await page.getByLabel("Free delivery from").fill("600");
  await page.getByRole("button", { name: "Save delivery" }).click();
  await expect(page).toHaveURL(/[?&]saved=1/);
  await expect(page.getByRole("status")).toHaveText(/Delivery saved\. Checkout shows the new fee now\./);
  await page.goto(`/dashboard/${slug}/settings/delivery`);
  await expect(page.getByLabel("Delivery fee")).toHaveValue("80");
  await expect(page.getByLabel("Free delivery from")).toHaveValue("600");

  // Cancel before any card went on: needs the box ticked, nothing is charged
  // and the store doesn't start taking orders.
  await page.goto(`/dashboard/${slug}/billing`);
  await page.getByRole("link", { name: "Cancel my plan" }).click();
  // The link opens the confirm step as a new page: wait until it is ready, as
  // a person would, before ticking the box and pressing the button.
  await page.waitForURL(`**/dashboard/${slug}/billing?cancel=confirm`);
  await waitForHydration(page);
  await page.getByLabel("Yes, cancel my plan").check();
  const cancelled = wholePageLoad(
    page,
    (url) => url.pathname === `/dashboard/${slug}/billing` && url.searchParams.get("cancelled") === "1",
  );
  await page.getByRole("button", { name: "Cancel my plan" }).click();
  await cancelled;
  await page.waitForURL(`**/dashboard/${slug}/billing?cancelled=1**`);
  await expect(page.getByText(/Your plan is cancelled\. No card was added, so nothing was charged/)).toBeVisible();

  // Someone else's store and the CRM stay closed to this owner.
  await expectNotFound(page, "/dashboard/kgosi-demo-streetwear");
  await expect(page.getByText("Kgosi demo: Streetwear")).toHaveCount(0);
  await expectNotFound(page, "/crm/stores/new");
});

test("the Kgosi admin makes a complimentary store in the CRM", async ({ page }) => {
  // One fixed admin for the whole run: the first project creates and claims
  // it, later ones sign in to it.
  const admin = { name: "E2E Admin", email: "e2e-admin@example.com", password: "e2e admin password 1" };
  const signedIn = await signIn(page, { ...admin, next: "/crm" });
  if (!signedIn) await signUp(page, { ...admin, next: "/crm" });

  // The first time through, /crm offers to make this account the admin
  // (staging only, while there is none); after that it shows the stores.
  const claim = page.getByRole("button", { name: "Make me the Kgosi admin" });
  const stores = page.getByRole("heading", { level: 1, name: "Stores" });
  await expect(claim.or(stores)).toBeVisible({ timeout: 20_000 });
  if (await claim.isVisible()) {
    await claim.click();
  }
  await expect(stores).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("link", { name: "Kgosi demo: Streetwear" }).first()).toBeVisible();

  const slug = uniqueSlug("crm");
  await page.goto("/crm/stores/new");
  await page.getByLabel("Store name", { exact: true }).fill("E2E CRM Store");
  await page.getByLabel("Address", { exact: true }).fill(slug);
  await page.getByLabel("Owner's email address", { exact: true }).fill(uniqueEmail("crm-owner"));
  await page.getByLabel(/Complimentary/).check();
  await page.getByRole("button", { name: "Create store" }).click();
  await expect(page.getByText(`kgosi.shop/${slug}`)).toBeVisible();
  await page.getByRole("link", { name: "Open the store in the CRM" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "E2E CRM Store" })).toBeVisible();
});

test("a signed-out visitor to the CRM can make an account and lands back in the CRM", async ({ page }) => {
  // The way Tshepo found the CRM on staging: no account yet.
  await page.goto("/crm");
  await page.waitForURL((url) => url.pathname === "/signin" && url.searchParams.get("next") === "/crm");
  await expect(page.getByText("Sign in to the Kgosi CRM.", { exact: false })).toBeVisible();

  const create = page.getByRole("link", { name: "Create an account" });
  await expect(create).toHaveAttribute("href", "/signup?next=%2Fcrm");
  await create.click();
  await page.waitForURL((url) => url.pathname === "/signup" && url.searchParams.get("next") === "/crm");
  await expect(page.getByRole("heading", { level: 1, name: "Create your account" })).toBeVisible();
  await waitForHydration(page);

  // The sign-up page links back to sign-in, keeping the way to the CRM.
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Create account" }) });
  await expect(form.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/signin?next=%2Fcrm");

  await page.getByLabel("Your name", { exact: true }).fill("E2E Visitor");
  await page.getByLabel("Email", { exact: true }).fill(uniqueEmail("crm-visitor"));
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  const button = page.getByRole("button", { name: "Create account" });
  await expect(button).toBeEnabled();
  await button.click();
  await page.waitForURL((url) => url.pathname === "/crm", { timeout: 20_000 });
  // Back in the CRM, signed in: either the staging admin offer, or (once an
  // admin exists) the CRM's not-found screen for a non-admin. Never sign-in again.
  await expect(page).not.toHaveURL(/\/signin/);
  await expect(
    page.getByRole("button", { name: "Make me the Kgosi admin" }).or(page.getByText("This page sold out, or never existed")),
  ).toBeVisible({ timeout: 20_000 });
});

