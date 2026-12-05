import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const loginView = document.querySelector("#login-view");
const dashboardView = document.querySelector("#dashboard-view");
const authStatus = document.querySelector("#auth-status");
const dashboardStatus = document.querySelector("#dashboard-status");
const signInButton = document.querySelector("#google-sign-in");
const signOutButton = document.querySelector("#sign-out");
const refreshButton = document.querySelector("#refresh-events");
const tableBody = document.querySelector("#events-table");
const languageButton = document.querySelector("#language-toggle");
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

let currentLanguage = "en";
let events = [];
let inactivityTimer;

function bilingual(en, hi) {
  return currentLanguage === "hi" ? hi : en;
}

function setStatus(element, message, state = "") {
  element.textContent = message;
  element.dataset.state = state;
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

async function loadEvents() {
  setStatus(dashboardStatus, bilingual("Loading activity…", "गतिविधि लोड हो रही है…"));
  refreshButton.disabled = true;
  try {
    const token = await auth.currentUser.getIdToken();
    const response = await fetch("/api/faq-events", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401 || response.status === 403) {
      await signOut(auth);
      setStatus(authStatus, bilingual(
        "This account is not approved for staff access.",
        "इस खाते को स्टाफ एक्सेस की अनुमति नहीं है।",
      ), "error");
      return;
    }
    if (!response.ok) throw new Error(result.error || `Activity request failed (${response.status}).`);
    events = result.items;
    renderEvents();
    setStatus(dashboardStatus, "");
  } catch (error) {
    console.error("Could not load clinic FAQ events for staff.", error);
    setStatus(dashboardStatus, bilingual(
      "Could not load activity. Check server access and approved staff settings.",
      "गतिविधि लोड नहीं हुई। सर्वर एक्सेस और स्वीकृत स्टाफ सेटिंग जाँचें।",
    ), "error");
  } finally {
    refreshButton.disabled = false;
  }
}

function renderEvents() {
  if (!tableBody) return;
  tableBody.replaceChildren();
  const start = dateBoundary(document.querySelector("#faq-date-from").value, false);
  const end = dateBoundary(document.querySelector("#faq-date-to").value, true);
  const filtered = events.filter((event) => {
    const timestamp = Number(event.createdAt);
    return (start === null || timestamp >= start) && (end === null || timestamp <= end);
  });
  if (!filtered.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.className = "empty-state";
    cell.colSpan = 3;
    cell.textContent = bilingual("No FAQ activity in this date range.", "इस तारीख़ सीमा में कोई FAQ गतिविधि नहीं है।");
    row.append(cell);
    tableBody.append(row);
  } else {
    filtered.forEach((event) => {
      const row = document.createElement("tr");
      const question = faqLabels[event.faq] || { en: "Other", hi: "अन्य" };
      const values = [
        bilingual(question.en, question.hi),
        event.language === "hi" ? bilingual("Hindi", "हिंदी") : bilingual("English", "अंग्रेज़ी"),
        formatTimestamp(Number(event.createdAt)),
      ];
      values.forEach((value) => {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.append(cell);
      });
      tableBody.append(row);
    });
  }
  document.querySelector("#total-events").textContent = String(filtered.length);
  document.querySelector("#table-count").textContent = bilingual(
    `${filtered.length} event${filtered.length === 1 ? "" : "s"} · Sorted newest first`,
    `${filtered.length} गतिविधियाँ · नई से पुरानी`,
  );
}

function dateBoundary(value, endOfDay) {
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
    console.error("Google staff sign-in failed.", error);
    setStatus(authStatus, bilingual(
      "Sign-in failed. Confirm Google sign-in is enabled and this domain is authorized in Firebase.",
      "साइन इन विफल हुआ। Firebase में Google साइन इन और इस डोमेन की अनुमति जाँचें।",
    ), "error");
  } finally {
    signInButton.disabled = false;
  }
});

signOutButton.addEventListener("click", async () => {
  try {
    await signOut(auth);
    window.clearTimeout(inactivityTimer);
  } catch (error) {
    console.error("Could not sign out the staff account.", error);
    setStatus(dashboardStatus, bilingual("Sign out failed. Please try again.", "साइन आउट विफल हुआ। कृपया दोबारा कोशिश करें।"), "error");
  }
});

languageButton.addEventListener("click", () => {
  currentLanguage = currentLanguage === "en" ? "hi" : "en";
  applyLanguage();
});
refreshButton.addEventListener("click", loadEvents);
document.querySelector("#faq-date-from").addEventListener("change", renderEvents);
document.querySelector("#faq-date-to").addEventListener("change", renderEvents);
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
  document.querySelector("#staff-identity").textContent = user.email || "";
  resetInactivityTimeout();
  await loadEvents();
});
