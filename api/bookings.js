import { createHash, randomBytes } from "node:crypto";
import { authorizeRequest, getClinicDatabase } from "./_lib/firebase-admin.js";
import { escapeHtml, parseBody, sendJson } from "./_lib/http.js";

const allowedStatuses = new Set([
  "new",
  "approved",
  "denied",
  "contacted",
  "confirmed",
  "completed",
  "cancelled",
  "no-show",
]);
const statusTransitions = {
  new: new Set(["approved", "denied", "contacted", "cancelled"]),
  approved: new Set(["completed", "cancelled", "no-show"]),
  denied: new Set(),
  contacted: new Set(["confirmed", "cancelled"]),
  confirmed: new Set(["completed", "cancelled", "no-show"]),
  completed: new Set(),
  cancelled: new Set(),
  "no-show": new Set(),
};
const allowedReasons = new Set([
  "root-canal",
  "braces-aligners",
  "teeth-whitening",
  "dental-implants",
  "scaling-cleaning",
  "fillings",
  "kids-dentistry",
  "smile-makeover",
  "other",
]);

export default async function handler(req, res) {
  try {
    if (req.method === "POST") return await createBooking(req, res);
    if (req.method === "GET") return await listBookings(req, res);
    if (req.method === "PATCH") return await updateBooking(req, res);
    if (req.method === "DELETE") return await deleteBooking(req, res);
    res.setHeader("Allow", "GET, POST, PATCH, DELETE");
    return sendJson(res, 405, { error: "Method not allowed." });
  } catch (error) {
    console.error("Booking API request failed.", error);
    return sendJson(res, 500, { error: "The request could not be completed." });
  }
}

async function createBooking(req, res) {
  const body = parseBody(req);
  if (!body || typeof body !== "object") {
    return sendJson(res, 400, { error: "Send a valid appointment request." });
  }
  if (String(body.website || "").trim()) {
    return sendJson(res, 400, { error: "The request could not be accepted." });
  }

  const name = cleanText(body.name, 2, 80);
  const phone = normalizeIndianPhone(body.phone);
  const email = String(body.email || "").trim().toLowerCase();
  const reason = String(body.reason || "");
  const message = cleanText(body.message, 0, 1000);
  const appointmentAt = Number(body.appointmentAt);
  if (
    !name
    || !phone
    || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    || email.length > 254
    || !allowedReasons.has(reason)
    || !Number.isFinite(appointmentAt)
    || appointmentAt <= Date.now()
    || message === null
    || body.consent !== true
  ) {
    return sendJson(res, 400, { error: "Check the appointment details and consent, then try again." });
  }

  const database = getClinicDatabase();
  const rateResult = await checkRateLimit(database, req);
  if (!rateResult) return sendJson(res, 429, { error: "Too many requests. Please call the clinic to arrange a visit." });

  const now = Date.now();
  const appointmentNumber = makeAppointmentNumber(now);
  const bookingRef = database.ref("clinicBookings").push();
  const booking = {
    appointmentNumber,
    name,
    email,
    phone,
    reason,
    message,
    appointmentAt,
    createdAt: now,
    updatedAt: now,
    status: "new",
    notes: "",
    consent: true,
  };
  await bookingRef.set(booking);

  let notificationSent = false;
  try {
    await sendNotification(booking);
    notificationSent = true;
  } catch (error) {
    console.error("Appointment was saved, but clinic email notification failed.", error);
  }

  return sendJson(res, 201, {
    appointmentNumber,
    notificationSent,
  });
}

async function listBookings(req, res) {
  const identity = await authorizeRequest(req);
  if (!identity) return sendJson(res, 401, { error: "Admin access is required." });

  const snapshot = await getClinicDatabase().ref("clinicBookings").get();
  const records = snapshot.exists() ? snapshot.val() : {};
  const status = String(req.query.status || "");
  const query = String(req.query.search || "").trim().toLowerCase();
  const from = dateBoundary(req.query.from, false);
  const to = dateBoundary(req.query.to, true);
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 20));
  const page = Math.max(1, Number(req.query.page) || 1);
  const all = Object.entries(records)
    .map(([id, value]) => ({ id, ...value, status: normalizeStatus(value.status) }))
    .filter((booking) => !status || booking.status === status)
    .filter((booking) => Number.isFinite(Number(booking.appointmentAt))
      && (from === null || Number(booking.appointmentAt) >= from)
      && (to === null || Number(booking.appointmentAt) <= to))
    .filter((booking) => !query || [
      booking.name,
      booking.email,
      booking.phone,
      booking.appointmentNumber,
    ].some((value) => String(value || "").toLowerCase().includes(query)))
    .sort((a, b) => Number(a.appointmentAt) - Number(b.appointmentAt));

  return sendJson(res, 200, {
    items: all.slice((page - 1) * pageSize, page * pageSize),
    total: all.length,
    page,
    pageSize,
    retentionDays: positiveInteger(process.env.BOOKING_RETENTION_DAYS),
  });
}

async function updateBooking(req, res) {
  const identity = await authorizeRequest(req);
  if (!identity) return sendJson(res, 401, { error: "Admin access is required." });

  const body = parseBody(req);
  const id = String(body?.id || "");
  const status = String(body?.status || "");
  const notes = cleanText(body?.notes, 0, 2000);
  if (!/^[\w-]{1,128}$/.test(id) || !allowedStatuses.has(status) || notes === null) {
    return sendJson(res, 400, { error: "The booking update is invalid." });
  }

  const bookingRef = getClinicDatabase().ref(`clinicBookings/${id}`);
  const snapshot = await bookingRef.get();
  if (!snapshot.exists()) return sendJson(res, 404, { error: "Appointment request not found." });
  const currentStatus = normalizeStatus(snapshot.child("status").val());
  if (status !== currentStatus && !statusTransitions[currentStatus]?.has(status)) {
    return sendJson(res, 409, { error: "This status change is not allowed in the appointment workflow." });
  }
  await bookingRef.update({ status, notes, updatedAt: Date.now() });
  return sendJson(res, 200, { updated: true });
}

async function deleteBooking(req, res) {
  const identity = await authorizeRequest(req);
  if (!identity) return sendJson(res, 401, { error: "Admin access is required." });

  const body = parseBody(req);
  if (Number.isInteger(body?.olderThanDays) && body.olderThanDays > 0) {
    const cutoff = Date.now() - body.olderThanDays * 24 * 60 * 60 * 1000;
    const snapshot = await getClinicDatabase().ref("clinicBookings").get();
    const removals = [];
    snapshot.forEach((child) => {
      if (Number(child.child("createdAt").val()) < cutoff) removals.push(child.ref.remove());
    });
    await Promise.all(removals);
    return sendJson(res, 200, { deleted: removals.length });
  }

  const id = String(body?.id || "");
  if (!/^[\w-]{1,128}$/.test(id)) {
    return sendJson(res, 400, { error: "A valid appointment request ID is required." });
  }

  const bookingRef = getClinicDatabase().ref(`clinicBookings/${id}`);
  const snapshot = await bookingRef.get();
  if (!snapshot.exists()) return sendJson(res, 404, { error: "Appointment request not found." });
  await bookingRef.remove();
  return sendJson(res, 200, { deleted: true });
}

async function checkRateLimit(database, req) {
  const forwardedFor = String(req.headers["x-forwarded-for"] || "");
  const clientIp = forwardedFor.split(",")[0].trim();
  if (!clientIp) return false;
  const key = createHash("sha256").update(clientIp).digest("hex");
  const rateRef = database.ref(`clinicRateLimits/${key}`);
  const now = Date.now();
  const transaction = await rateRef.transaction((current) => {
    if (!current || now - Number(current.windowStart) >= 60 * 60 * 1000) {
      return { windowStart: now, count: 1, updatedAt: now };
    }
    if (Number(current.count) >= 5) return;
    return { ...current, count: Number(current.count) + 1, updatedAt: now };
  });
  return transaction.committed;
}

async function sendNotification(booking) {
  const { RESEND_API_KEY, EMAIL_FROM, NOTIFICATION_EMAIL } = process.env;
  if (!RESEND_API_KEY || !EMAIL_FROM || !NOTIFICATION_EMAIL) {
    throw new Error("Resend email settings are not configured.");
  }

  const fields = [
    ["Appointment", booking.appointmentNumber],
    ["Name", booking.name],
    ["Phone", booking.phone],
    ["Email", booking.email || "Not provided"],
    ["Reason", booking.reason],
    ["Requested time", new Date(booking.appointmentAt).toISOString()],
    ["Message", booking.message || "Not provided"],
  ];
  const text = fields.map(([label, value]) => `${label}: ${value}`).join("\n");
  const html = fields
    .map(([label, value]) => `<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>`)
    .join("");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to: [NOTIFICATION_EMAIL],
      subject: `New appointment request ${booking.appointmentNumber}`,
      text,
      html,
    }),
  });
  if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}.`);
}

function normalizeIndianPhone(value) {
  const raw = String(value || "").trim();
  if (!/^[\d+\s().-]+$/.test(raw)) return "";
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("0091")) digits = digits.slice(4);
  else if (digits.startsWith("91") && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : "";
}

function cleanText(value, minimum, maximum) {
  if (value === undefined || value === null || value === "") return minimum === 0 ? "" : null;
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean.length >= minimum && clean.length <= maximum ? clean : null;
}

function dateBoundary(value, endOfDay) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return null;
  const timestamp = Date.parse(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function normalizeStatus(status) {
  return status === "requested" ? "new" : allowedStatuses.has(status) ? status : "new";
}

function positiveInteger(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function makeAppointmentNumber(timestamp) {
  const dateCode = new Date(timestamp).toISOString().slice(0, 10).replaceAll("-", "");
  return `PTD-${dateCode}-${randomBytes(4).toString("hex").toUpperCase()}`;
}
