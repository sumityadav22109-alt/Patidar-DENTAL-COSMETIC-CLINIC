import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";

function getApp() {
  if (getApps().length) return getApps()[0];

  const serviceAccountValue = process.env.FIREBASE_SERVICE_ACCOUNT;
  const databaseURL = process.env.FIREBASE_DATABASE_URL;
  if (!serviceAccountValue || !databaseURL) {
    throw new Error("Firebase server credentials are not configured.");
  }

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(serviceAccountValue);
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT must contain valid JSON.");
  }

  return initializeApp({
    credential: cert(serviceAccount),
    databaseURL,
  });
}

export function getClinicDatabase() {
  return getDatabase(getApp());
}

export async function authorizeRequest(req, role = "admin") {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return null;

  try {
    const identity = await getAuth(getApp()).verifyIdToken(token);
    if (!identity.email_verified || !identity.email) return null;

    const email = identity.email.toLowerCase();
    const admins = readEmailAllowlist("ADMIN_EMAILS");
    if (admins.has(email)) return { ...identity, role: "admin" };

    if (role === "staff" && readEmailAllowlist("STAFF_EMAILS").has(email)) {
      return { ...identity, role: "staff" };
    }
    return null;
  } catch (error) {
    if (error?.code?.startsWith("auth/")) return null;
    throw error;
  }
}

function readEmailAllowlist(variable) {
  return new Set(
    (process.env[variable] || "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}
