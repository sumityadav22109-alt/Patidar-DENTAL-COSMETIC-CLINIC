# Patidar Dental & Cosmetic Clinic

Responsive English/Hindi clinic website for Silicon City, Indore. The project keeps the existing vanilla HTML/CSS/JavaScript design and Firebase Google sign-in while moving private database operations to Vercel serverless functions.

## Stack and data flow

- Static HTML pages styled with the existing DM Sans / Playfair Display fonts and green, cream, and peach palette.
- Browser ES modules use Firebase Authentication for Google sign-in. Firebase client configuration in `firebase-config.js` is public browser configuration, not a server credential.
- `api/bookings.js` validates public booking requests, applies a honeypot and per-IP rate limit, stores data through Firebase Admin SDK, and sends an email through Resend.
- Admin and staff pages send Firebase ID tokens to API functions. The API verifies token signatures and verified email addresses against server-only `ADMIN_EMAILS` and `STAFF_EMAILS`.
- `api/faq-events.js` records anonymous FAQ category/language/timestamp activity and returns activity only to verified admin/staff accounts.
- `database.rules.json` denies all direct browser access. The Firebase Admin SDK in Vercel functions bypasses these client rules.
- Appointment requests are not confirmed until the clinic contacts the visitor.

## Requirements and local setup

Use Node.js 20 or newer. Install dependencies:

```sh
npm ci
```

For static-page editing, serve the repository over HTTP rather than opening files with `file://`. To run Vercel Functions locally, install the Vercel CLI and use `vercel dev`; do not use Python's static server for API/form testing.

```sh
copy .env.example .env.local
vercel dev
```

Add real values to `.env.local` or Vercel project settings. Never commit `.env.local`, service-account keys, or provider secrets.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `FIREBASE_DATABASE_URL` | Yes | Realtime Database URL for the clinic project. |
| `FIREBASE_SERVICE_ACCOUNT` | Yes | Firebase service-account JSON for server-side Admin SDK access. Store only in Vercel secrets. |
| `ADMIN_EMAILS` | Yes | Comma-separated, verified Google email allowlist for full dashboard access. |
| `STAFF_EMAILS` | Optional | Comma-separated, verified Google email allowlist for read-only FAQ activity. |
| `RESEND_API_KEY` | For email notifications | Secret Resend API key. |
| `EMAIL_FROM` | For email notifications | Verified sender address/domain configured with Resend. |
| `NOTIFICATION_EMAIL` | For email notifications | Clinic inbox that receives new appointment requests. |
| `BOOKING_RETENTION_DAYS` | Before handling real data | Positive integer; old requests are removed by the daily Vercel cron. |
| `CRON_SECRET` | Yes for scheduled cleanup | Long random value used to authorize the scheduled cleanup endpoint. |

`FIREBASE_SERVICE_ACCOUNT` should be the complete JSON object supplied by Firebase, stored as a single environment-variable value. Do not put it in `firebase-config.js` or source control. Configure the Google sign-in provider and authorized domains in Firebase Authentication.

## Editing clinic content

Edit `site-config.js` for clinic name, verified doctor details, contact numbers, map/profile links, confirmed weekly hours, treatment labels/descriptions, approved review quotes, gallery images, color palette, notification response-time wording, retention display, and privacy contact email.

- Keep unknown doctor qualifications, experience, registration, hours, response time, and contact details as the explicit placeholders until the clinic verifies them.
- `reviews` and `gallery` start empty. Add only real clinic-approved quotes and images; get documented patient consent before publishing identifiable or before/after photos.
- The currently supplied public phone number and Google rating/count are prefilled from the clinic listing. Verify that the number is WhatsApp-enabled before relying on the WhatsApp links, and re-check the rating/count before launch.
- If weekly hours are blank, the site intentionally displays “Hours unconfirmed” rather than guessing.
- Keep `siteConfig.settings.retentionDays` aligned with `BOOKING_RETENTION_DAYS`. The clinic must approve the retention period.
- `firebase-config.js` contains only the public Firebase web-app configuration. Do not add allowlists or server secrets there.

## Deployment to Vercel

1. Connect the GitHub repository to Vercel and select the project root.
2. Set all required Vercel environment variables for Preview and Production. Add Resend variables after verifying the sender domain.
3. Configure `ADMIN_EMAILS` with the clinic's verified Google accounts and `STAFF_EMAILS` only if staff read-only access is needed.
4. In Firebase Authentication, enable Google sign-in and add the production and preview domains to Authorized domains.
5. Publish `database.rules.json` to the Firebase Realtime Database. This denies direct client reads and writes; the Vercel API uses the server Admin SDK.
6. Deploy. Verify `/`, `/privacy.html`, `/terms.html`, `/admin.html`, `/staff.html`, `/404.html`, and the protected API routes.
7. Test a real notification only with clinic approval and remove any test appointment afterward.

`vercel.json` configures security headers and a daily cleanup cron. Scheduled retention will not delete anything until `BOOKING_RETENTION_DAYS` and `CRON_SECRET` are configured. Confirm that the Vercel plan supports the scheduled function cadence.

## Client checks and handover

- Replace all doctor, hours, review, image, privacy-contact, and response-time placeholders with clinic-approved details.
- Confirm with the clinic whether `099933 50183` can receive WhatsApp messages.
- Set up Firebase service credentials, Google authorized domains, database rules, Resend sender verification, and the receiving inbox.
- Choose a retention period and have the clinic/privacy adviser approve the privacy notice and terms for the clinic's actual processing.
- Verify email notifications, booking receipt, admin search/status/notes/export, staff read-only access (if enabled), inactivity sign-out, and cleanup.
- Review mobile layout, accessibility, page metadata, and the production custom domain after deployment.

## Checks

```sh
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

The Playwright suite covers mobile/desktop rendering, language switching, client form validation, mocked successful and rejected submissions, honeypot behavior, contact links, local links, accessibility, signed-out/unauthorized dashboard states, admin workflow actions, and CSV export. Real Firebase authorization, email delivery, scheduled deletion, Lighthouse scores, and provider/API behavior require configured Vercel/Firebase/Resend credentials and must be checked in the deployed environment. No claim of those live checks is made by this source package.
