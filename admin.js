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
  remove,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";
import { adminEmail, firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const database = getDatabase(app);

const loginView = document.querySelector("#login-view");
const dashboardView = document.querySelector("#dashboard-view");
const authStatus = document.querySelector("#auth-status");
const dashboardStatus = document.querySelector("#dashboard-status");
const signInButton = document.querySelector("#google-sign-in");
const signOutButton = document.querySelector("#sign-out");
const refreshButton = document.querySelector("#refresh-events");
const exportButton = document.querySelector("#export-events");
const tableBody = document.querySelector("#events-table");
const bookingsTableBody = document.querySelector("#bookings-table");

const faqLabels = {
  location: "Address & directions",
  hours: "Opening time",
  appointment: "Appointments",
  services: "Dental services",
};

let events = [];
let bookings = [];

function setStatus(element, message, state = "") {
  element.textContent = message;
  element.dataset.state = state;
}

function isAuthorizedAdmin(user) {
  return user.emailVerified && user.email?.toLowerCase() === adminEmail.toLowerCase();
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
  document.querySelector("#total-bookings").textContent = String(bookings.length);
  tableBody.replaceChildren();
  bookingsTableBody.replaceChildren();

  if (bookings.length === 0) {
    const row = document.createElement("tr");
    const cell = makeCell("No appointment requests have been received yet.", "empty-state");
    cell.colSpan = 7;
    row.append(cell);
    bookingsTableBody.append(row);
  } else {
    bookings.forEach((booking) => {
      const row = document.createElement("tr");
      row.append(
        makeCell(booking.appointmentNumber),
        makeCell(booking.name),
        makeCell(booking.email),
        makeCell(booking.phone),
        makeCell(formatTimestamp(booking.appointmentAt)),
        makeCell("Awaiting confirmation"),
      );

      const actionCell = document.createElement("td");
      const deleteButton = document.createElement("button");
      deleteButton.className = "delete-event";
      deleteButton.type = "button";
      deleteButton.textContent = "Delete";
      deleteButton.setAttribute("aria-label", `Delete booking ${booking.appointmentNumber}`);
      deleteButton.addEventListener("click", () => deleteBooking(booking.id, deleteButton));
      actionCell.append(deleteButton);
      row.append(actionCell);
      bookingsTableBody.append(row);
    });
  }
  document.querySelector("#bookings-count").textContent =
    `${bookings.length} ${bookings.length === 1 ? "request" : "requests"} · Soonest requested time first`;

  if (totalEvents === 0) {
    const row = document.createElement("tr");
    const cell = makeCell("No FAQ activity has been recorded yet.", "empty-state");
    cell.colSpan = 4;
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

      const actionCell = document.createElement("td");
      const deleteButton = document.createElement("button");
      deleteButton.className = "delete-event";
      deleteButton.type = "button";
      deleteButton.textContent = "Delete";
      deleteButton.setAttribute("aria-label", `Delete ${faqLabels[event.faq] || "FAQ"} event`);
      deleteButton.addEventListener("click", () => deleteEvent(event.id, deleteButton));
      actionCell.append(deleteButton);
      row.append(actionCell);
      tableBody.append(row);
    });
  }

  document.querySelector("#table-count").textContent =
    `${totalEvents} ${totalEvents === 1 ? "event" : "events"} · Sorted newest first`;
}

async function loadEvents() {
  setStatus(dashboardStatus, "Loading clinic activity…");
  refreshButton.disabled = true;

  try {
    const [faqSnapshot, bookingsSnapshot] = await Promise.all([
      get(ref(database, "clinicFaqEvents")),
      get(ref(database, "clinicBookings")),
    ]);
    const faqData = faqSnapshot.exists() ? faqSnapshot.val() : {};
    const bookingData = bookingsSnapshot.exists() ? bookingsSnapshot.val() : {};
    events = Object.entries(faqData)
      .map(([id, value]) => ({
        id,
        faq: value?.faq,
        language: value?.language,
        createdAt: Number(value?.createdAt),
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
    bookings = Object.entries(bookingData)
      .map(([id, value]) => ({
        id,
        appointmentNumber: String(value?.appointmentNumber || ""),
        name: String(value?.name || ""),
        email: String(value?.email || ""),
        phone: String(value?.phone || ""),
        appointmentAt: Number(value?.appointmentAt),
      }))
      .sort((a, b) => a.appointmentAt - b.appointmentAt);
    renderDashboard();
    setStatus(dashboardStatus, "");
  } catch (error) {
    console.error("Could not load clinic activity.", error);
    setStatus(
      dashboardStatus,
      "Could not load clinic activity. Check the Firebase Auth provider and database access rules.",
      "error",
    );
  } finally {
    refreshButton.disabled = false;
  }
}

async function deleteBooking(bookingId, button) {
  const booking = bookings.find((entry) => entry.id === bookingId);
  if (!booking || !window.confirm(`Delete appointment request ${booking.appointmentNumber}? This cannot be undone.`)) {
    return;
  }

  button.disabled = true;
  setStatus(dashboardStatus, "Deleting appointment request…");
  try {
    await remove(ref(database, `clinicBookings/${bookingId}`));
    bookings = bookings.filter((entry) => entry.id !== bookingId);
    renderDashboard();
    setStatus(dashboardStatus, "Appointment request deleted.", "success");
  } catch (error) {
    console.error("Could not delete the appointment request.", error);
    setStatus(dashboardStatus, "Could not delete this request. Check your admin access.", "error");
    button.disabled = false;
  }
}

async function deleteEvent(eventId, button) {
  if (!window.confirm("Delete this FAQ activity record? This cannot be undone.")) return;

  button.disabled = true;
  setStatus(dashboardStatus, "Deleting activity…");
  try {
    await remove(ref(database, `clinicFaqEvents/${eventId}`));
    events = events.filter((event) => event.id !== eventId);
    renderDashboard();
    setStatus(dashboardStatus, "Activity record deleted.", "success");
  } catch (error) {
    console.error("Could not delete the FAQ activity record.", error);
    setStatus(dashboardStatus, "Could not delete this record. Check your admin access.", "error");
    button.disabled = false;
  }
}

function exportCsv() {
  const rows = [
    ["Question", "Language", "Created at"],
    ...events.map((event) => [
      faqLabels[event.faq] || "Other",
      event.language === "hi" ? "Hindi" : "English",
      Number.isFinite(event.createdAt) ? new Date(event.createdAt).toISOString() : "",
    ]),
  ];
  const csv = rows
    .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(","))
    .join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "patidar-clinic-faq-activity.csv";
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

signInButton.addEventListener("click", async () => {
  signInButton.disabled = true;
  setStatus(authStatus, "Opening Google sign-in…");
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
    setStatus(authStatus, "");
  } catch (error) {
    console.error("Google admin sign-in failed.", error);
    setStatus(
      authStatus,
      "Sign-in failed. Confirm Google sign-in is enabled and this domain is authorized in Firebase.",
      "error",
    );
  } finally {
    signInButton.disabled = false;
  }
});

signOutButton.addEventListener("click", async () => {
  try {
    await signOut(auth);
  } catch (error) {
    console.error("Could not sign out the admin.", error);
    setStatus(dashboardStatus, "Sign out failed. Please try again.", "error");
  }
});

refreshButton.addEventListener("click", loadEvents);
exportButton.addEventListener("click", exportCsv);

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    loginView.hidden = false;
    dashboardView.hidden = true;
    return;
  }

  if (!isAuthorizedAdmin(user)) {
    await signOut(auth);
    loginView.hidden = false;
    dashboardView.hidden = true;
    setStatus(authStatus, "This Google account is not authorized to use the admin panel.", "error");
    return;
  }

  loginView.hidden = true;
  dashboardView.hidden = false;
  document.querySelector("#admin-identity").textContent = user.email;
  await loadEvents();
});
