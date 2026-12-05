import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  get,
  getDatabase,
  ref,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";
import { firebaseConfig, staffEmails } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const database = getDatabase(app);

const loginView = document.querySelector("#login-view");
const dashboardView = document.querySelector("#dashboard-view");
const authStatus = document.querySelector("#auth-status");
const dashboardStatus = document.querySelector("#dashboard-status");
const signInButton = document.querySelector("#google-sign-in");
const switchAccountButton = document.querySelector("#switch-account");
const signOutButton = document.querySelector("#sign-out");
const refreshButton = document.querySelector("#refresh-events");
const tableBody = document.querySelector("#events-table");
const allowedStaffEmails = new Set(staffEmails.map((email) => email.toLowerCase()));

const faqLabels = {
  location: "Address & directions",
  hours: "Opening time",
  appointment: "Appointments",
  services: "Dental services",
};

let events = [];

function setStatus(element, message, state = "") {
  element.textContent = message;
  element.dataset.state = state;
}

function isAuthorizedStaff(user) {
  return user.emailVerified
    && user.email
    && allowedStaffEmails.has(user.email.toLowerCase());
}

function formatTimestamp(timestamp) {
  if (!Number.isFinite(timestamp)) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(timestamp));
}

function makeCell(text, className = "") {
  const cell = document.createElement("td");
  cell.textContent = text;
  if (className) cell.className = className;
  return cell;
}

function renderDashboard() {
  const totalEvents = events.length;
  const today = new Date();
  const todayEvents = events.filter((event) => {
    const date = new Date(event.createdAt);
    return date.getFullYear() === today.getFullYear()
      && date.getMonth() === today.getMonth()
      && date.getDate() === today.getDate();
  }).length;
  const counts = events.reduce((result, event) => {
    result[event.faq] = (result[event.faq] || 0) + 1;
    return result;
  }, {});
  const topQuestion = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];

  document.querySelector("#total-events").textContent = String(totalEvents);
  document.querySelector("#today-events").textContent = String(todayEvents);
  document.querySelector("#top-question").textContent =
    topQuestion ? faqLabels[topQuestion[0]] || "Other" : "—";
  tableBody.replaceChildren();

  if (totalEvents === 0) {
    const row = document.createElement("tr");
    const cell = makeCell("No FAQ activity has been recorded yet.", "empty-state");
    cell.colSpan = 3;
    row.append(cell);
    tableBody.append(row);
  } else {
    events.forEach((event) => {
      const row = document.createElement("tr");
      row.append(
        makeCell(faqLabels[event.faq] || "Other"),
        makeCell(event.language === "hi" ? "Hindi" : "English"),
        makeCell(formatTimestamp(event.createdAt)),
      );
      tableBody.append(row);
    });
  }

  document.querySelector("#table-count").textContent =
    `${totalEvents} ${totalEvents === 1 ? "event" : "events"} · Sorted newest first`;
}

async function loadEvents() {
  setStatus(dashboardStatus, "Loading activity…");
  refreshButton.disabled = true;

  try {
    const snapshot = await get(ref(database, "clinicFaqEvents"));
    const data = snapshot.exists() ? snapshot.val() : {};
    events = Object.entries(data)
      .map(([id, value]) => ({
        id,
        faq: value?.faq,
        language: value?.language,
        createdAt: Number(value?.createdAt),
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
    renderDashboard();
    setStatus(dashboardStatus, "");
  } catch (error) {
    console.error("Could not load clinic FAQ events for staff.", error);
    setStatus(
      dashboardStatus,
      "Could not load activity. Confirm your staff access with the clinic admin.",
      "error",
    );
  } finally {
    refreshButton.disabled = false;
  }
}

signInButton.addEventListener("click", async () => {
  signInButton.disabled = true;
  setStatus(authStatus, "Opening Google sign-in…");
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
    setStatus(authStatus, "");
  } catch (error) {
    console.error("Google staff sign-in failed.", error);
    setStatus(
      authStatus,
      "Sign-in failed. Confirm Google sign-in is enabled and this domain is authorized in Firebase.",
      "error",
    );
  } finally {
    signInButton.disabled = false;
  }
});

async function signOutStaff() {
  try {
    await signOut(auth);
  } catch (error) {
    console.error("Could not sign out the staff account.", error);
    setStatus(authStatus, "Sign out failed. Please try again.", "error");
  }
}

switchAccountButton.addEventListener("click", signOutStaff);
signOutButton.addEventListener("click", signOutStaff);
refreshButton.addEventListener("click", loadEvents);

if (allowedStaffEmails.size === 0) {
  signInButton.hidden = true;
  setStatus(
    authStatus,
    "Staff access is not configured yet. Ask the clinic admin to add approved Google email addresses.",
  );
}

onAuthStateChanged(auth, async (user) => {
  if (allowedStaffEmails.size === 0) {
    loginView.hidden = false;
    dashboardView.hidden = true;
    return;
  }

  if (!user || !isAuthorizedStaff(user)) {
    loginView.hidden = false;
    dashboardView.hidden = true;
    if (user) {
      setStatus(authStatus, "This Google account is not approved for staff access.", "error");
      switchAccountButton.hidden = false;
    }
    return;
  }

  loginView.hidden = true;
  dashboardView.hidden = false;
  document.querySelector("#staff-identity").textContent = user.email;
  await loadEvents();
});
