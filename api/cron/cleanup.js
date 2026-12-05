import { timingSafeEqual } from "node:crypto";
import { getClinicDatabase } from "../_lib/firebase-admin.js";
import { sendJson } from "../_lib/http.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  const configuredSecret = process.env.CRON_SECRET || "";
  const suppliedSecret = req.headers.authorization?.replace(/^Bearer /i, "") || "";
  if (!safeEqual(configuredSecret, suppliedSecret)) {
    return sendJson(res, 401, { error: "Unauthorized." });
  }

  const retentionDays = Number(process.env.BOOKING_RETENTION_DAYS);
  if (!Number.isInteger(retentionDays) || retentionDays < 1) {
    return sendJson(res, 503, { error: "Set BOOKING_RETENTION_DAYS before enabling cleanup." });
  }

  try {
    const database = getClinicDatabase();
    const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    const bookingSnapshot = await database.ref("clinicBookings").get();
    const oldBookings = [];
    bookingSnapshot.forEach((child) => {
      if (Number(child.child("createdAt").val()) < cutoff) oldBookings.push(child.ref.remove());
    });

    const rateSnapshot = await database.ref("clinicRateLimits").get();
    const expiredLimits = [];
    rateSnapshot.forEach((child) => {
      if (Number(child.child("updatedAt").val()) < Date.now() - 48 * 60 * 60 * 1000) {
        expiredLimits.push(child.ref.remove());
      }
    });
    await Promise.all([...oldBookings, ...expiredLimits]);
    return sendJson(res, 200, {
      deletedBookings: oldBookings.length,
      deletedRateLimitRecords: expiredLimits.length,
    });
  } catch (error) {
    console.error("Scheduled clinic data cleanup failed.", error);
    return sendJson(res, 500, { error: "Data cleanup could not be completed." });
  }
}

function safeEqual(expected, actual) {
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);
  return expectedBuffer.length > 0
    && expectedBuffer.length === actualBuffer.length
    && timingSafeEqual(expectedBuffer, actualBuffer);
}
