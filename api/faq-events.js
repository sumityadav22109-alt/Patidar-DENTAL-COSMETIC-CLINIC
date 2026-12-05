import { authorizeRequest, getClinicDatabase } from "./_lib/firebase-admin.js";
import { parseBody, sendJson } from "./_lib/http.js";

const allowedFaqs = new Set([
  "location",
  "hours",
  "appointment",
  "services",
  "payment",
  "first-visit",
  "sterilization",
  "emergency",
  "consultation-fee",
  "booking",
]);

export default async function handler(req, res) {
  try {
    if (req.method === "POST") {
      const body = parseBody(req);
      if (!allowedFaqs.has(body?.faq) || !["en", "hi"].includes(body?.language)) {
        return sendJson(res, 400, { error: "Invalid FAQ selection." });
      }

      const eventRef = getClinicDatabase().ref("clinicFaqEvents").push();
      await eventRef.set({
        faq: body.faq,
        language: body.language,
        createdAt: Date.now(),
      });
      return sendJson(res, 201, { saved: true });
    }

    if (req.method === "DELETE") {
      const identity = await authorizeRequest(req);
      if (!identity) return sendJson(res, 401, { error: "Admin access is required." });
      const body = parseBody(req);
      const id = String(body?.id || "");
      if (!/^[\w-]{1,128}$/.test(id)) {
        return sendJson(res, 400, { error: "A valid FAQ event ID is required." });
      }
      const eventRef = getClinicDatabase().ref(`clinicFaqEvents/${id}`);
      const snapshot = await eventRef.get();
      if (!snapshot.exists()) return sendJson(res, 404, { error: "FAQ event not found." });
      await eventRef.remove();
      return sendJson(res, 200, { deleted: true });
    }

    if (req.method !== "GET") {
      res.setHeader("Allow", "GET, POST, DELETE");
      return sendJson(res, 405, { error: "Method not allowed." });
    }

    const identity = await authorizeRequest(req, "staff");
    if (!identity) return sendJson(res, 401, { error: "Approved staff access is required." });

    const snapshot = await getClinicDatabase().ref("clinicFaqEvents").get();
    const events = snapshot.exists() ? snapshot.val() : {};
    return sendJson(res, 200, {
      items: Object.entries(events)
        .map(([id, value]) => ({ id, ...value }))
        .sort((a, b) => Number(b.createdAt) - Number(a.createdAt)),
    });
  } catch (error) {
    console.error("FAQ activity API request failed.", error);
    return sendJson(res, 500, { error: "The request could not be completed." });
  }
}
