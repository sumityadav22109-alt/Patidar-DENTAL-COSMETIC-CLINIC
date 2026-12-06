import { authorizeRequest, getClinicDatabase } from "./_lib/firebase-admin.js";
import { parseBody, sendJson } from "./_lib/http.js";

export default async function handler(req, res) {
  try {
    if (req.method === "POST") return await createReview(req, res);
    if (req.method === "GET") return await listReviews(req, res);
    if (req.method === "PATCH") return await updateReview(req, res);
    if (req.method === "DELETE") return await deleteReview(req, res);
    res.setHeader("Allow", "GET, POST, PATCH, DELETE");
    return sendJson(res, 405, { error: "Method not allowed." });
  } catch (error) {
    console.error("Review API request failed.", error);
    return sendJson(res, 500, { error: "The request could not be completed." });
  }
}

async function createReview(req, res) {
  const body = parseBody(req);
  const name = cleanText(body?.name, 2, 80);
  const text = cleanText(body?.text, 10, 1000);
  const rating = Number(body?.rating);
  if (!name || !text || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return sendJson(res, 400, { error: "Choose a valid rating and enter a valid name and review." });
  }

  const database = getClinicDatabase();
  const now = Date.now();
  const reviewRef = database.ref("clinicReviews").push();
  await reviewRef.set({
    name,
    text,
    rating,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  });
  return sendJson(res, 201, { submitted: true });
}

async function listReviews(req, res) {
  const identity = await authorizeRequest(req);
  const snapshot = await getClinicDatabase().ref("clinicReviews").get();
  const records = snapshot.exists() ? snapshot.val() : {};
  const all = Object.entries(records)
    .map(([id, value]) => ({ id, ...value }))
    .sort((a, b) => Number(b.createdAt) - Number(a.createdAt));

  if (identity) {
    return sendJson(res, 200, { items: all });
  }

  const items = all
    .filter((review) => review.status === "approved")
    .map(({ id, name, text, rating, createdAt }) => ({ id, name, text, rating, createdAt }));
  return sendJson(res, 200, { items });
}

async function updateReview(req, res) {
  const identity = await authorizeRequest(req);
  if (!identity) return sendJson(res, 401, { error: "Admin access is required." });
  const body = parseBody(req);
  const id = String(body?.id || "");
  const status = String(body?.status || "");
  if (!/^[\w-]{1,128}$/.test(id) || !["approved", "denied", "pending"].includes(status)) {
    return sendJson(res, 400, { error: "The review update is invalid." });
  }
  const ref = getClinicDatabase().ref(`clinicReviews/${id}`);
  const snapshot = await ref.get();
  if (!snapshot.exists()) return sendJson(res, 404, { error: "Review not found." });
  await ref.update({ status, updatedAt: Date.now() });
  return sendJson(res, 200, { updated: true });
}

async function deleteReview(req, res) {
  const identity = await authorizeRequest(req);
  if (!identity) return sendJson(res, 401, { error: "Admin access is required." });
  const body = parseBody(req);
  const id = String(body?.id || "");
  if (!/^[\w-]{1,128}$/.test(id)) {
    return sendJson(res, 400, { error: "A valid review ID is required." });
  }
  await getClinicDatabase().ref(`clinicReviews/${id}`).remove();
  return sendJson(res, 200, { deleted: true });
}

function cleanText(value, minimum, maximum) {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean.length >= minimum && clean.length <= maximum ? clean : null;
}
