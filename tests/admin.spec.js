import { expect, test } from "@playwright/test";

const firebaseBase = "https://www.gstatic.com/firebasejs/11.10.0/";
const booking = {
  id: "request-123",
  appointmentNumber: "PTD-20300101-1234ABCD",
  name: "Test Patient",
  email: "patient@example.com",
  phone: "+919876543210",
  appointmentAt: Date.now() + 86400000,
  createdAt: Date.now(),
  reason: "root-canal",
  notes: "",
  status: "new",
};

test.beforeEach(async ({ page }) => {
  await page.route(`${firebaseBase}firebase-app.js`, (route) => route.fulfill({
    status: 200,
    contentType: "text/javascript",
    body: "export function initializeApp(){return {}}",
  }));
  await page.route(`${firebaseBase}firebase-auth.js`, (route) => route.fulfill({
    status: 200,
    contentType: "text/javascript",
    body: `
      const auth = { currentUser: globalThis.__TEST_USER__ || null, listeners: [] };
      export function getAuth(){ return auth; }
      export class GoogleAuthProvider {}
      export function onAuthStateChanged(instance, callback){
        instance.listeners.push(callback);
        queueMicrotask(() => callback(instance.currentUser));
        return () => {};
      }
      export async function signInWithPopup(instance){
        instance.currentUser = globalThis.__TEST_USER__ || null;
        instance.listeners.forEach((callback) => callback(instance.currentUser));
      }
      export async function signOut(instance){
        instance.currentUser = null;
        instance.listeners.forEach((callback) => callback(null));
      }
    `,
  }));
});

test("signed-out admin page reveals no customer records", async ({ page }) => {
  await page.addInitScript(() => { globalThis.__TEST_USER__ = null; });
  await page.goto("/admin.html");
  await expect(page.locator("#login-view")).toBeVisible();
  await expect(page.locator("#dashboard-view")).toBeHidden();
  await expect(page.locator("#bookings-table")).not.toContainText("Test Patient");
});

test("non-allowlisted identity is signed out after the server denies its request", async ({ page }) => {
  await page.addInitScript(() => {
    globalThis.__TEST_USER__ = {
      email: "visitor@example.com",
      getIdToken: async () => "not-allowlisted-token",
    };
  });
  await page.route("**/api/bookings**", (route) => route.fulfill({
    status: 401,
    contentType: "application/json",
    body: JSON.stringify({ error: "Admin access is required." }),
  }));
  await page.route("**/api/faq-events", (route) => route.fulfill({
    status: 401,
    contentType: "application/json",
    body: JSON.stringify({ error: "Approved staff access is required." }),
  }));
  await page.goto("/admin.html");
  await expect(page.locator("#login-view")).toBeVisible();
  await expect(page.locator("#auth-status")).toContainText("not authorized");
  await expect(page.locator("#bookings-table")).not.toContainText("Test Patient");
});

test("admin can update booking status, export CSV, and open customer contact actions", async ({ page }) => {
  await page.addInitScript(() => {
    globalThis.__TEST_USER__ = {
      email: "owner@example.com",
      getIdToken: async () => "verified-test-token",
    };
  });
  let bookingStatus = "new";
  let updatePayload;
  await page.route("**/api/bookings**", async (route) => {
    const request = route.request();
    if (request.method() === "PATCH") {
      updatePayload = request.postDataJSON();
      bookingStatus = updatePayload.status;
      await route.fulfill({ status: 200, contentType: "application/json", body: '{"updated":true}' });
      return;
    }
    const url = new URL(request.url());
    const isNewCount = url.searchParams.get("status") === "new";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [{ ...booking, status: bookingStatus }],
        total: 1,
        page: 1,
        pageSize: 20,
        retentionDays: null,
        ...(isNewCount ? { total: bookingStatus === "new" ? 1 : 0, items: [] } : {}),
      }),
    });
  });
  await page.route("**/api/faq-events", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      items: [{ id: "faq-1", faq: "location", language: "en", createdAt: Date.now() }],
    }),
  }));
  await page.goto("/admin.html");
  await expect(page.locator("#bookings-table")).toContainText("Test Patient");
  await expect(page.locator("#bookings-table a[href^='tel:']")).toHaveAttribute("href", "tel:+919876543210");
  await expect(page.locator("#bookings-table a[href^='https://wa.me/']")).toHaveCount(1);
  await page.locator(".appointment-card .table-wrap").evaluate((element) => {
    element.scrollLeft = element.scrollWidth;
  });
  await page.getByLabel("Status for PTD-20300101-1234ABCD").selectOption("contacted");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#dashboard-status")).toContainText("updated");
  expect(updatePayload.status).toBe("contacted");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("patidar-clinic-appointment-requests.csv");
});

test("staff dashboard also gates activity on a server authorization response", async ({ page }) => {
  await page.addInitScript(() => {
    globalThis.__TEST_USER__ = {
      email: "visitor@example.com",
      getIdToken: async () => "not-allowlisted-token",
    };
  });
  await page.route("**/api/faq-events", (route) => route.fulfill({
    status: 401,
    contentType: "application/json",
    body: JSON.stringify({ error: "Approved staff access is required." }),
  }));
  await page.goto("/staff.html");
  await expect(page.locator("#login-view")).toBeVisible();
  await expect(page.locator("#events-table")).not.toContainText("Address & directions");
});
