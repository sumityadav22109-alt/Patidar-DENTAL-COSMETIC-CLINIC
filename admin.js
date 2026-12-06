import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { firebaseConfig } from "./firebase-config.js";
import { siteConfig } from "./site-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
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
const reviewsTableBody = document.querySelector("#reviews-table");
const searchInput = document.querySelector("#booking-search");
const statusFilter = document.querySelector("#booking-status-filter");
const dateFrom = document.querySelector("#booking-date-from");
const dateTo = document.querySelector("#booking-date-to");
const languageButton = document.querySelector("#language-toggle");
const pageSize = 20;

const faqLabels = {
  location: { en: "Address & directions", hi: "पता और रास्ता" },
  hours: { en: "Opening time", hi: "खुलने का समय" },
  appointment: { en: "Appointments", hi: "अपॉइंटमेंट" },
  services: { en: "Dental services", hi: "डेंटल सेवाएँ" },
  payment: { en: "Payment methods", hi: "भुगतान के तरीके" },
  "first-visit": { en: "First visit", hi: "पहली मुलाक़ात" },
  sterilization: { en: "Safety", hi: "सुरक्षा" },
  emergency: { en: "Emergency", hi: "आपात स्थिति" },
  "consultation-fee": { en: "Consultation fee", hi: "परामर्श शुल्क" },
  booking: { en: "Booking process", hi: "बुकिंग प्रक्रिया" },
};
const statuses = {
  new: { en: "New", hi: "नया" },
  approved: { en: "Approved", hi: "मंज़ूर" },
  denied: { en: "Denied", hi: "अस्वीकृत" },
  contacted: { en: "Contacted", hi: "संपर्क किया" },
  confirmed: { en: "Confirmed", hi: "पुष्टि हुई" },
  completed: { en: "Completed", hi: "पूरा हुआ" },
  cancelled: { en: "Cancelled", hi: "रद्द" },
  "no-show": { en: "No-show", hi: "नहीं आए" },
};
const allowedNextStatuses = {
  new: ["approved", "denied", "contacted", "cancelled"],
  approved: ["completed", "cancelled", "no-show"],
  denied: [],
  contacted: ["confirmed", "cancelled"],
  confirmed: ["completed", "cancelled", "no-show"],
  completed: [],
  cancelled: [],
  "no-show": [],
};
const messages = {
  loading: { en: "Loading clinic data…", hi: "क्लिनिक का डेटा लोड हो रहा है…" },
  loadError: { en: "Could not load clinic data. Check server credentials and access.", hi: "क्लिनिक का डेटा लोड नहीं हो सका। सर्वर क्रेडेंशियल और एक्सेस जाँचें।" },
  unauthorized: { en: "This account is not authorized for the admin dashboard.", hi: "इस खाते को एडमिन डैशबोर्ड की अनुमति नहीं है।" },
  saved: { en: "Appointment request updated.", hi: "अपॉइंटमेंट अनुरोध अपडेट किया गया।" },
  deleted: { en: "Appointment request deleted.", hi: "अपॉइंटमेंट अनुरोध हटाया गया।" },
  signInError: { en: "Sign-in failed. Confirm Google sign-in and the authorized domain in Firebase.", hi: "साइन इन विफल हुआ। Firebase में Google साइन इन और अधिकृत डोमेन जाँचें।" },
};

let currentLanguage = siteConfig.settings.defaultLanguage;
let events = [];
let currentBookings = [];
let currentPage = 1;
let totalBookings = 0;
let retentionDays = null;
let inactivityTimer;
let searchTimer;

function bilingual(en, hi) {
  return currentLanguage === "hi" ? hi : en;
}

function setStatus(element, message, state = "") {
  element.textContent = message;
  element.dataset.state = state;
}

function setMessage(element, key, state = "") {
  const message = messages[key];
  if (message) setStatus(element, bilingual(message.en, message.hi), state);
}

function applyLanguage() {
  document.documentElement.lang = currentLanguage;
  document.querySelectorAll("[data-en][data-hi]").forEach((element) => {
    element.innerHTML = element.dataset[currentLanguage];
  });
  languageButton.textContent = currentLanguage === "en" ? "हिंदी" : "English";
  languageButton.setAttribute(
    "aria-label",
    currentLanguage === "en"
      ? "हिंदी — Switch language to Hindi"
      : "English — Switch language to English",
  );
  renderBookings();
  renderEvents();
}

function formatTimestamp(timestamp) {
  if (!Number.isFinite(Number(timestamp))) return "—";
  return new Intl.DateTimeFormat(currentLanguage === "hi" ? "hi-IN" : "en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(Number(timestamp)));
}

function makeCell(text, className = "") {
  const cell = document.createElement("td");
  cell.textContent = String(text ?? "");
  if (className) cell.className = className;
  return cell;
}

function emptyRow(body, message, colspan) {
  const row = document.createElement("tr");
  const cell = makeCell(message, "empty-state");
  cell.colSpan = colspan;
  row.append(cell);
  body.append(row);
}

async function apiRequest(path, options = {}) {
  const user = auth.currentUser;
  const token = user ? await user.getIdToken() : null;
  const headers = new Headers(options.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...options, headers, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || `Request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return payload;
}

function bookingQuery(page = currentPage, size = pageSize) {
  const query = new URLSearchParams({
    page: String(page),
    pageSize: String(size),
    search: searchInput.value.trim(),
    status: statusFilter.value,
    from: dateFrom.value,
    to: dateTo.value,
  });
  return `/api/bookings?${query}`;
}

async function loadDashboard() {
  setMessage(dashboardStatus, "loading");
  refreshButton.disabled = true;
  try {
    const [bookingResult, newResult, faqResult] = await Promise.all([
      apiRequest(bookingQuery()),
      apiRequest("/api/bookings?status=new&page=1&pageSize=1"),
      apiRequest("/api/faq-events"),
    ]);
    currentBookings = bookingResult.items;
    totalBookings = bookingResult.total;
    retentionDays = bookingResult.retentionDays;
    events = faqResult.items;
    document.querySelector("#total-bookings").textContent = String(newResult.total);
    const banner = document.querySelector("#new-request-banner");
    banner.hidden = newResult.total === 0;
    banner.textContent = bilingual(
      `${newResult.total} new appointment request${newResult.total === 1 ? "" : "s"} need first contact.`,
      `${newResult.total} नए अपॉइंटमेंट अनुरोध${newResult.total === 1 ? " को" : "ों को"} पहले संपर्क की आवश्यकता है।`,
    );
    renderBookings();
    renderEvents();
    if (!["localhost", "127.0.0.1"].includes(window.location.hostname)) {
      try {
        const reviewResult = await apiRequest("/api/reviews");
        renderReviews(reviewResult.items || []);
      } catch (error) {
        console.warn("Could not load clinic reviews.", error);
        renderReviews([]);
      }
    } else {
      renderReviews([]);
    }
    renderRetention();
    setStatus(dashboardStatus, "");
  } catch (error) {
    console.error("Could not load clinic data.", error);
    if (error.status === 401 || error.status === 403) {
      setMessage(authStatus, "unauthorized", "error");
      await signOut(auth);
      return;
    }
    setMessage(dashboardStatus, "loadError", "error");
  } finally {
    refreshButton.disabled = false;
  }
}

function renderReviews(reviews) {
  reviewsTableBody.replaceChildren();
  if (!reviews.length) {
    emptyRow(reviewsTableBody, bilingual("No submitted reviews.", "कोई समीक्षा नहीं मिली।"), 5);
    return;
  }
  reviews.forEach((review) => {
    const row = document.createElement("tr");
    const actions = document.createElement("td");
    const actionWrap = document.createElement("div");
    actionWrap.className = "review-admin-actions";
    if (review.status !== "approved") {
      const approve = document.createElement("button");
      approve.type = "button";
      approve.className = "review-approve";
      approve.textContent = bilingual("Approve", "मंज़ूर करें");
      approve.addEventListener("click", () => moderateReview(review.id, "approved"));
      actionWrap.append(approve);
    }
    if (review.status !== "denied") {
      const deny = document.createElement("button");
      deny.type = "button";
      deny.className = "review-deny";
      deny.textContent = bilingual("Deny", "अस्वीकार करें");
      deny.addEventListener("click", () => moderateReview(review.id, "denied"));
      actionWrap.append(deny);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "review-deny";
    remove.textContent = bilingual("Delete", "हटाएँ");
    remove.addEventListener("click", () => deleteReview(review.id));
    actionWrap.append(remove);
    actions.append(actionWrap);
    row.append(
      makeCell(review.name),
      makeCell(`${"★".repeat(Number(review.rating) || 0)}${"☆".repeat(5 - (Number(review.rating) || 0))}`),
      makeCell(review.text),
      makeCell(bilingual(
        String(review.status || "pending"),
        String(review.status || "pending"),
      )),
      actions,
    );
    reviewsTableBody.append(row);
  });
}

async function moderateReview(id, status) {
  try {
    await apiRequest("/api/reviews", {
      method: "PATCH",
      body: JSON.stringify({ id, status }),
    });
    await loadDashboard();
    setStatus(dashboardStatus, bilingual("Review updated.", "समीक्षा अपडेट हुई।"), "success");
  } catch (error) {
    console.error("Could not moderate review.", error);
    setStatus(dashboardStatus, bilingual("Could not update this review.", "यह समीक्षा अपडेट नहीं हुई।"), "error");
  }
}

async function deleteReview(id) {
  if (!window.confirm(bilingual("Delete this review? This cannot be undone.", "यह समीक्षा हटाएँ? यह वापस नहीं होगी।"))) return;
  try {
    await apiRequest("/api/reviews", { method: "DELETE", body: JSON.stringify({ id }) });
    await loadDashboard();
    setStatus(dashboardStatus, bilingual("Review deleted.", "समीक्षा हटाई गई।"), "success");
  } catch (error) {
    console.error("Could not delete review.", error);
    setStatus(dashboardStatus, bilingual("Could not delete this review.", "यह समीक्षा हटाई नहीं जा सकी।"), "error");
  }
}

function renderBookings() {
  if (!bookingsTableBody) return;
  bookingsTableBody.replaceChildren();
  if (currentBookings.length === 0) {
    emptyRow(
      bookingsTableBody,
      bilingual("No appointment requests match these filters.", "इन फ़िल्टर से कोई अपॉइंटमेंट अनुरोध नहीं मिला।"),
      7,
    );
  } else {
    currentBookings.forEach((booking) => {
      const row = document.createElement("tr");
      const contactCell = document.createElement("td");
      const email = document.createElement("span");
      email.className = "booking-email";
      email.textContent = booking.email || bilingual("No email provided", "ईमेल नहीं दिया");
      const phone = document.createElement("span");
      phone.className = "booking-phone";
      phone.textContent = booking.phone;
      const actionLinks = document.createElement("div");
      actionLinks.className = "booking-contact-links";
      const callLink = document.createElement("a");
      callLink.href = `tel:${booking.phone}`;
      callLink.textContent = bilingual("Call", "कॉल");
      const whatsappLink = document.createElement("a");
      const phoneDigits = String(booking.phone).replace(/\D/g, "");
      whatsappLink.href = `https://wa.me/${phoneDigits}?text=${encodeURIComponent(
        bilingual(
          `Hello ${booking.name}, we are contacting you about appointment request ${booking.appointmentNumber}.`,
          `नमस्ते ${booking.name}, हम आपके अपॉइंटमेंट अनुरोध ${booking.appointmentNumber} के बारे में संपर्क कर रहे हैं।`,
        ),
      )}`;
      whatsappLink.target = "_blank";
      whatsappLink.rel = "noreferrer";
      whatsappLink.textContent = "WhatsApp";
      actionLinks.append(callLink, whatsappLink);
      contactCell.append(phone, email, actionLinks);

      const statusCell = document.createElement("td");
      const statusSelect = document.createElement("select");
      statusSelect.className = "booking-row-status";
      statusSelect.setAttribute("aria-label", bilingual(
        `Status for ${booking.appointmentNumber}`,
        `${booking.appointmentNumber} की स्थिति`,
      ));
      [booking.status, ...(allowedNextStatuses[booking.status] || [])].forEach((value) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = bilingual(statuses[value].en, statuses[value].hi);
        statusSelect.append(option);
      });
      statusSelect.value = statuses[booking.status] ? booking.status : "new";
      const notes = document.createElement("textarea");
      notes.className = "booking-notes";
      notes.rows = 2;
      notes.maxLength = 2000;
      notes.value = booking.notes || "";
      notes.setAttribute("aria-label", bilingual(
        `Private notes for ${booking.appointmentNumber}`,
        `${booking.appointmentNumber} के निजी नोट्स`,
      ));
      const saveButton = document.createElement("button");
      saveButton.type = "button";
      saveButton.className = "booking-save-button";
      saveButton.textContent = bilingual("Save", "सहेजें");
      saveButton.addEventListener("click", () => updateBooking(booking, statusSelect, notes, saveButton));
      statusCell.append(statusSelect, notes, saveButton);

      const actionCell = document.createElement("td");
      if (booking.status === "new") {
        const decisions = document.createElement("div");
        decisions.className = "booking-decisions";
        const approveButton = document.createElement("button");
        approveButton.type = "button";
        approveButton.className = "booking-approve";
        approveButton.textContent = bilingual("Approve", "मंज़ूर करें");
        approveButton.addEventListener("click", () => setBookingDecision(booking, "approved"));
        const denyButton = document.createElement("button");
        denyButton.type = "button";
        denyButton.className = "booking-deny";
        denyButton.textContent = bilingual("Deny", "अस्वीकार करें");
        denyButton.addEventListener("click", () => setBookingDecision(booking, "denied"));
        decisions.append(approveButton, denyButton);
        actionCell.append(decisions);
      }
      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "delete-event";
      deleteButton.textContent = bilingual("Delete", "हटाएँ");
      deleteButton.setAttribute("aria-label", bilingual(
        `Delete booking ${booking.appointmentNumber}`,
        `बुकिंग ${booking.appointmentNumber} हटाएँ`,
      ));
      deleteButton.addEventListener("click", () => deleteBooking(booking));
      actionCell.append(deleteButton);

      row.append(
        makeCell(booking.appointmentNumber),
        makeCell(booking.name),
        contactCell,
        makeCell(formatTimestamp(Number(booking.appointmentAt))),
        makeCell(booking.reason || "—"),
        statusCell,
        actionCell,
      );
      bookingsTableBody.append(row);
    });
  }

  const pageCount = Math.max(1, Math.ceil(totalBookings / pageSize));
  document.querySelector("#bookings-count").textContent = bilingual(
    `${totalBookings} request${totalBookings === 1 ? "" : "s"} · Sorted by requested time`,
    `${totalBookings} अनुरोध · माँगे गए समय के अनुसार क्रमबद्ध`,
  );
  document.querySelector("#bookings-page").textContent =
    bilingual(`Page ${currentPage} of ${pageCount}`, `पृष्ठ ${currentPage} / ${pageCount}`);
  document.querySelector("#bookings-prev").disabled = currentPage <= 1;
  document.querySelector("#bookings-next").disabled = currentPage >= pageCount;
}

function renderEvents() {
  if (!tableBody) return;
  tableBody.replaceChildren();
  const from = dateFromTimestamp(document.querySelector("#faq-date-from").value, false);
  const to = dateFromTimestamp(document.querySelector("#faq-date-to").value, true);
  const filtered = events.filter((event) => {
    const time = Number(event.createdAt);
    return (from === null || time >= from) && (to === null || time <= to);
  });
  if (filtered.length === 0) {
    emptyRow(tableBody, bilingual("No FAQ activity in this date range.", "इस तारीख़ सीमा में कोई FAQ गतिविधि नहीं है।"), 4);
  } else {
    filtered.forEach((event) => {
      const label = faqLabels[event.faq] || { en: "Other", hi: "अन्य" };
      const language = event.language === "hi" ? bilingual("Hindi", "हिंदी") : bilingual("English", "अंग्रेज़ी");
      const row = document.createElement("tr");
      row.append(
        makeCell(bilingual(label.en, label.hi)),
        makeCell(language),
        makeCell(formatTimestamp(Number(event.createdAt))),
      );
      const actionCell = document.createElement("td");
      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "delete-event";
      deleteButton.textContent = bilingual("Delete", "हटाएँ");
      deleteButton.setAttribute("aria-label", bilingual(
        `Delete ${label.en} FAQ event`,
        `${label.hi} FAQ गतिविधि हटाएँ`,
      ));
      deleteButton.addEventListener("click", () => deleteFaqEvent(event));
      actionCell.append(deleteButton);
      row.append(actionCell);
      tableBody.append(row);
    });
  }
  document.querySelector("#total-events").textContent = String(filtered.length);
  const today = new Date();
  const todayCount = filtered.filter((event) => {
    const eventDate = new Date(Number(event.createdAt));
    return eventDate.toDateString() === today.toDateString();
  }).length;
  document.querySelector("#today-events").textContent = String(todayCount);
  const counts = filtered.reduce((result, event) => {
    result[event.faq] = (result[event.faq] || 0) + 1;
    return result;
  }, {});
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const topLabel = top ? faqLabels[top[0]] : null;
  document.querySelector("#top-question").textContent = topLabel
    ? bilingual(topLabel.en, topLabel.hi)
    : "—";
  document.querySelector("#table-count").textContent = bilingual(
    `${filtered.length} event${filtered.length === 1 ? "" : "s"} · Sorted newest first`,
    `${filtered.length} गतिविधियाँ · नई से पुरानी`,
  );
}

async function setBookingDecision(booking, status) {
  if (status === "denied" && !window.confirm(bilingual(
    `Deny appointment request ${booking.appointmentNumber}?`,
    `अपॉइंटमेंट अनुरोध ${booking.appointmentNumber} अस्वीकार करें?`,
  ))) return;
  try {
    await apiRequest("/api/bookings", {
      method: "PATCH",
      body: JSON.stringify({ id: booking.id, status, notes: booking.notes || "" }),
    });
    await loadDashboard();
    setStatus(
      dashboardStatus,
      status === "approved"
        ? bilingual("Booking approved.", "बुकिंग मंज़ूर हुई।")
        : bilingual("Booking denied.", "बुकिंग अस्वीकार हुई।"),
      "success",
    );
  } catch (error) {
    console.error("Could not update appointment request.", error);
    setStatus(dashboardStatus, bilingual("Could not save this decision.", "यह निर्णय सहेजा नहीं जा सका।"), "error");
  }
}

async function updateBooking(booking, statusSelect, notes, button) {
  button.disabled = true;
  try {
    await apiRequest("/api/bookings", {
      method: "PATCH",
      body: JSON.stringify({
        id: booking.id,
        status: statusSelect.value,
        notes: notes.value,
      }),
    });
    await loadDashboard();
    setMessage(dashboardStatus, "saved", "success");
  } catch (error) {
    console.error("Could not update appointment request.", error);
    setStatus(
      dashboardStatus,
      bilingual("Could not save this update. Please try again.", "यह अपडेट सहेजा नहीं जा सका। कृपया दोबारा कोशिश करें।"),
      "error",
    );
  } finally {
    button.disabled = false;
  }
}

async function deleteBooking(booking) {
  const confirmed = window.confirm(bilingual(
    `Delete appointment request ${booking.appointmentNumber}? This cannot be undone.`,
    `अपॉइंटमेंट अनुरोध ${booking.appointmentNumber} हटाएँ? यह वापस नहीं किया जा सकता।`,
  ));
  if (!confirmed) return;
  try {
    await apiRequest("/api/bookings", {
      method: "DELETE",
      body: JSON.stringify({ id: booking.id }),
    });
    await loadDashboard();
    setMessage(dashboardStatus, "deleted", "success");
  } catch (error) {
    console.error("Could not delete the appointment request.", error);
    setStatus(dashboardStatus, bilingual("Could not delete this request.", "यह अनुरोध हटाया नहीं जा सका।"), "error");
  }
}

async function deleteFaqEvent(event) {
  if (!window.confirm(bilingual(
    "Delete this FAQ activity record? This cannot be undone.",
    "यह FAQ गतिविधि रिकॉर्ड हटाएँ? यह वापस नहीं किया जा सकता।",
  ))) return;
  try {
    await apiRequest("/api/faq-events", {
      method: "DELETE",
      body: JSON.stringify({ id: event.id }),
    });
    events = events.filter((item) => item.id !== event.id);
    renderEvents();
    setStatus(dashboardStatus, bilingual("FAQ activity deleted.", "FAQ गतिविधि हटाई गई।"), "success");
  } catch (error) {
    console.error("Could not delete the FAQ activity record.", error);
    setStatus(dashboardStatus, bilingual("Could not delete this FAQ activity.", "यह FAQ गतिविधि हटाई नहीं जा सकी।"), "error");
  }
}

async function exportCsv() {
  try {
    const allBookings = [];
    const first = await apiRequest(bookingQuery(1, 100));
    allBookings.push(...first.items);
    const pageCount = Math.ceil(first.total / first.pageSize);
    for (let page = 2; page <= pageCount; page += 1) {
      const result = await apiRequest(bookingQuery(page, 100));
      allBookings.push(...result.items);
    }
    const headers = [
      "Appointment number",
      "Name",
      "Email",
      "Phone",
      "Requested time",
      "Reason",
      "Status",
      "Notes",
      "Created at",
    ];
    const rows = allBookings.map((booking) => [
      booking.appointmentNumber,
      booking.name,
      booking.email,
      booking.phone,
      new Date(Number(booking.appointmentAt)).toISOString(),
      booking.reason,
      booking.status,
      booking.notes,
      new Date(Number(booking.createdAt)).toISOString(),
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");
    downloadCsv(csv, "patidar-clinic-appointment-requests.csv");
  } catch (error) {
    console.error("Could not export appointment requests.", error);
    setStatus(dashboardStatus, bilingual("Could not export requests. Please retry.", "अनुरोध निर्यात नहीं हो सके। कृपया दोबारा कोशिश करें।"), "error");
  }
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function downloadCsv(csv, filename) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportFaqCsv() {
  const rows = [
    ["Question", "Language", "Created at"],
    ...events.map((event) => [
      (faqLabels[event.faq] || { en: "Other" }).en,
      event.language === "hi" ? "Hindi" : "English",
      Number.isFinite(Number(event.createdAt)) ? new Date(Number(event.createdAt)).toISOString() : "",
    ]),
  ];
  downloadCsv(rows.map((row) => row.map(csvCell).join(",")).join("\r\n"), "patidar-clinic-faq-activity.csv");
}

function renderRetention() {
  const section = document.querySelector("#retention-card");
  section.hidden = !retentionDays;
  if (!retentionDays) return;
  document.querySelector("#retention-note").textContent = bilingual(
    `Requests older than ${retentionDays} days are automatically removed by the scheduled retention job.`,
    `${retentionDays} दिनों से पुराने अनुरोध निर्धारित डेटा-हटाने की प्रक्रिया से अपने-आप मिटा दिए जाते हैं।`,
  );
}

async function cleanupOldBookings() {
  if (!retentionDays) return;
  if (!window.confirm(bilingual(
    `Permanently delete all requests older than ${retentionDays} days?`,
    `${retentionDays} दिनों से पुराने सभी अनुरोध हमेशा के लिए हटाएँ?`,
  ))) return;
  try {
    const result = await apiRequest("/api/bookings", {
      method: "DELETE",
      body: JSON.stringify({ olderThanDays: retentionDays }),
    });
    setStatus(
      dashboardStatus,
      bilingual(`${result.deleted} old request(s) deleted.`, `${result.deleted} पुराने अनुरोध हटाए गए।`),
      "success",
    );
    await loadDashboard();
  } catch (error) {
    console.error("Could not remove old booking data.", error);
    setStatus(dashboardStatus, bilingual("Could not remove old data.", "पुराना डेटा हटाया नहीं जा सका।"), "error");
  }
}

function dateFromTimestamp(value, endOfDay) {
  if (!value) return null;
  const timestamp = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}`).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

function resetInactivityTimeout() {
  window.clearTimeout(inactivityTimer);
  inactivityTimer = window.setTimeout(async () => {
    await signOut(auth);
    setStatus(authStatus, bilingual(
      "You were signed out after 15 minutes without activity.",
      "15 मिनट तक गतिविधि न होने के कारण आपको साइन आउट कर दिया गया।",
    ));
  }, 15 * 60 * 1000);
}

signInButton.addEventListener("click", async () => {
  signInButton.disabled = true;
  setStatus(authStatus, bilingual("Opening Google sign-in…", "Google साइन इन खुल रहा है…"));
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
    setStatus(authStatus, "");
  } catch (error) {
    console.error("Google admin sign-in failed.", error);
    setMessage(authStatus, "signInError", "error");
  } finally {
    signInButton.disabled = false;
  }
});

signOutButton.addEventListener("click", async () => {
  try {
    await signOut(auth);
    window.clearTimeout(inactivityTimer);
  } catch (error) {
    console.error("Could not sign out the admin.", error);
    setStatus(dashboardStatus, bilingual("Sign out failed. Please try again.", "साइन आउट विफल हुआ। कृपया दोबारा कोशिश करें।"), "error");
  }
});

languageButton.addEventListener("click", () => {
  currentLanguage = currentLanguage === "en" ? "hi" : "en";
  applyLanguage();
});
refreshButton.addEventListener("click", loadDashboard);
exportButton.addEventListener("click", exportCsv);
document.querySelector("#export-faq").addEventListener("click", exportFaqCsv);
document.querySelector("#bookings-prev").addEventListener("click", () => {
  if (currentPage > 1) {
    currentPage -= 1;
    loadDashboard();
  }
});
document.querySelector("#bookings-next").addEventListener("click", () => {
  if (currentPage < Math.ceil(totalBookings / pageSize)) {
    currentPage += 1;
    loadDashboard();
  }
});
document.querySelector("#cleanup-bookings").addEventListener("click", cleanupOldBookings);
document.querySelector("#faq-date-from").addEventListener("change", renderEvents);
document.querySelector("#faq-date-to").addEventListener("change", renderEvents);
[statusFilter, dateFrom, dateTo].forEach((input) => {
  input.addEventListener("change", () => {
    currentPage = 1;
    loadDashboard();
  });
});
searchInput.addEventListener("input", () => {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    currentPage = 1;
    loadDashboard();
  }, 300);
});
["pointerdown", "keydown", "touchstart"].forEach((eventName) => {
  document.addEventListener(eventName, resetInactivityTimeout, { passive: true });
});

applyLanguage();
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.clearTimeout(inactivityTimer);
    loginView.hidden = false;
    dashboardView.hidden = true;
    return;
  }
  loginView.hidden = true;
  dashboardView.hidden = false;
  document.querySelector("#admin-identity").textContent = user.email || "";
  resetInactivityTimeout();
  await loadDashboard();
});
