import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("clinic pages load on desktop and mobile with all configured treatments", async ({ page }) => {
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await page.goto("/index.html");
  await expect(page.locator("#treatments-grid .care-card")).toHaveCount(8);
  await expect(page.getByRole("heading", { name: /Dentist in Silicon City/ })).toBeVisible();
  await expect(page.locator("#open-status")).toContainText(/Hours unconfirmed|समय की पुष्टि/);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("language switch changes the page language and treatment labels", async ({ page }) => {
  await page.goto("/index.html");
  if (!(await page.locator(".language-toggle").isVisible())) {
    await page.locator(".menu-toggle").click();
  }
  await page.locator(".language-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(page.locator("#treatments-grid")).toContainText("रूट कैनाल");
  await expect(page.locator("#booking-name")).toBeVisible();
  await page.locator(".language-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("gallery labels stock photos as models, not clinic patients", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator("#gallery-grid img[src='images/stock-smile-exam.jpg']"))
    .toHaveAttribute("alt", "Stock photo of a smiling model during a dental check");
  await expect(page.locator("#gallery-grid")).toContainText("Stock photo — model, not a clinic patient");
  await expect(page.locator("#gallery-grid img[src='images/stock-dental-consultation.jpg']")).toBeVisible();
});

test("appointment form shows inline validation for invalid Indian mobile numbers", async ({ page }) => {
  await page.goto("/index.html");
  await page.locator("#booking-name").fill("Test Patient");
  await page.locator("#booking-phone").fill("12345");
  await page.locator("#booking-reason").selectOption("root-canal");
  await page.locator("#booking-time").fill(await tomorrowLocalDateTime(page));
  await page.locator("#booking-consent").check();
  await page.locator("#booking-submit").click();
  await expect(page.locator("#booking-phone")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#booking-phone-error")).toContainText("10-digit");
});

test("appointment success state appears only after the API accepts a valid request", async ({ page }) => {
  let received;
  await page.route("**/api/bookings", async (route) => {
    received = route.request().postDataJSON();
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ appointmentNumber: "PTD-20300101-1234ABCD", notificationSent: true }),
    });
  });
  await page.goto("/index.html");
  await fillValidBooking(page);
  await page.locator("#booking-submit").click();
  await expect(page.locator("#booking-status")).toContainText("PTD-20300101-1234ABCD");
  await expect(page.locator("#booking-status")).toContainText("contact you");
  expect(received.phone).toBe("+919876543210");
  expect(received.consent).toBe(true);
  expect(received.website).toBe("");
  expect(received.email).toBe("");
});

test("honeypot blocks a spam submission before sending it to the API", async ({ page }) => {
  let requestCount = 0;
  await page.route("**/api/bookings", async (route) => {
    requestCount += 1;
    await route.fulfill({ status: 201, contentType: "application/json", body: "{}" });
  });
  await page.goto("/index.html");
  await fillValidBooking(page);
  await page.locator("#booking-website").fill("automated spam");
  await page.locator("#booking-submit").click();
  await expect(page.locator("#booking-status")).toContainText("couldn’t accept");
  expect(requestCount).toBe(0);
});

test("rate limit and API failures have an explicit error state", async ({ page }) => {
  await page.route("**/api/bookings", async (route) => {
    await route.fulfill({
      status: 429,
      contentType: "application/json",
      body: JSON.stringify({ error: "Too many requests." }),
    });
  });
  await page.goto("/index.html");
  await fillValidBooking(page);
  await page.locator("#booking-submit").click();
  await expect(page.locator("#booking-status")).toContainText("Too many requests");
});

test("contact links use the configured call, WhatsApp, and directions targets", async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator(".mobile-contact-bar a[href^='tel:']")).toHaveAttribute("href", "tel:+919993350183");
  await expect(page.locator(".whatsapp-float")).toHaveAttribute("href", /wa\.me\/919993350183\?text=/);
  await expect(page.locator(".mobile-contact-bar a").filter({ hasText: "Directions" })).toHaveAttribute("href", /google\.com\/maps/);
});

test("all local links resolve and the home page has no serious accessibility violations", async ({ page }) => {
  await page.goto("/index.html");
  const brokenLinks = await page.evaluate(async () => {
    const links = [...document.querySelectorAll("a[href]")];
    const local = links
      .map((link) => link.href)
      .filter((href) => href.startsWith(location.origin))
      .filter((href) => !href.includes("#"));
    const results = await Promise.all(local.map(async (href) => {
      const response = await fetch(href, { method: "HEAD" });
      return response.ok ? null : `${response.status} ${href}`;
    }));
    return results.filter(Boolean);
  });
  expect(brokenLinks).toEqual([]);

  const accessibility = await new AxeBuilder({ page }).analyze();
  const seriousViolations = accessibility.violations
    .filter((item) => ["critical", "serious"].includes(item.impact))
    .map((item) => ({ id: item.id, targets: item.nodes.map((node) => node.target) }));
  expect(seriousViolations).toEqual([]);
});

test("privacy, terms, and custom not-found pages provide bilingual content", async ({ page }) => {
  for (const path of ["/privacy.html", "/terms.html", "/404.html"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    await page.locator(".language-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  }
});

async function fillValidBooking(page) {
  await page.locator("#booking-name").fill("Test Patient");
  await page.locator("#booking-email").fill("");
  await page.locator("#booking-phone").fill("+91 98765 43210");
  await page.locator("#booking-reason").selectOption("root-canal");
  await page.locator("#booking-time").fill(await tomorrowLocalDateTime(page));
  await page.locator("#booking-message").fill("Test appointment request");
  await page.locator("#booking-consent").check();
}

async function tomorrowLocalDateTime(page) {
  return page.evaluate(() => {
    const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  });
}
