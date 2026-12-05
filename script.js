const languageButton = document.querySelector(".language-toggle");
const menuButton = document.querySelector(".menu-toggle");
const navigation = document.querySelector(".navigation");
const chatToggle = document.querySelector(".chat-toggle");
const chatPanel = document.querySelector("#clinic-chat");
const chatClose = document.querySelector(".chat-close");
const chatMessages = document.querySelector(".chat-messages");
const chatStatus = document.querySelector(".chat-status");
const bookingForm = document.querySelector("#booking-form");
const bookingStatus = document.querySelector("#booking-status");
const bookingSubmit = document.querySelector("#booking-submit");
const appointmentTimeInput = document.querySelector("#booking-time");
const phoneInput = document.querySelector("#booking-phone");
const firebaseDatabaseUrl =
  "https://dential-website-default-rtdb.asia-southeast1.firebasedatabase.app";
const maxChatMessages = 41;

let currentLanguage = "en";
let pendingSaves = 0;
let saveFailedDuringPendingRequests = false;

const faqAnswers = {
  location: {
    en: "We’re at A -17, Silicon City, Indore, Madhya Pradesh 452012, located in Apna Sweets. Use the directions link below to find us.",
    hi: "हमारा पता है A -17, सिलिकॉन सिटी, इंदौर, मध्य प्रदेश 452012 — अपना स्वीट्स में। रास्ता देखने के लिए नीचे दिए लिंक का उपयोग करें।",
  },
  hours: {
    en: "The clinic listing says open and closes at 9:30 PM. Please call to confirm today’s hours.",
    hi: "क्लिनिक की लिस्टिंग के अनुसार यह खुला है और रात 9:30 बजे बंद होता है। आज का समय पक्का करने के लिए कृपया कॉल करें।",
  },
  appointment: {
    en: "Use the booking form on this page to request a time. The clinic will contact you to confirm. You can also call 099933 50183.",
    hi: "समय का अनुरोध करने के लिए इस पृष्ठ पर बुकिंग फ़ॉर्म भरें। क्लिनिक पुष्टि के लिए आपसे संपर्क करेगा। आप 099933 50183 पर कॉल भी कर सकते हैं।",
  },
  services: {
    en: "The clinic is listed as a multi-speciality dental clinic and cosmetic dentist. Please call to ask about a specific service.",
    hi: "क्लिनिक की लिस्टिंग में इसे मल्टी-स्पेशलिटी डेंटल क्लिनिक और कॉस्मेटिक डेंटिस्ट बताया गया है। किसी विशेष सेवा की जानकारी के लिए कॉल करें।",
  },
};

function setChatOpen(isOpen) {
  chatPanel.hidden = !isOpen;
  chatToggle.setAttribute("aria-expanded", String(isOpen));
  chatToggle.setAttribute(
    "aria-label",
    isOpen ? "Close clinic FAQ chat" : "Open clinic FAQ chat",
  );
  if (isOpen) {
    const firstAvailableQuestion = chatPanel.querySelector(".chat-questions button:not(:disabled)");
    (firstAvailableQuestion || chatClose).focus();
  } else {
    chatToggle.focus();
  }
}

function addChatMessage(text, language, className) {
  const message = document.createElement("p");
  message.className = `chat-bubble ${className}`;
  message.dataset.en = text.en;
  message.dataset.hi = text.hi;
  message.textContent = text[language];
  chatMessages.append(message);
  while (chatMessages.children.length > maxChatMessages) {
    chatMessages.children[1]?.remove();
  }
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function updateChatStatus(state, text) {
  chatStatus.dataset.state = state;
  chatStatus.dataset.en = text.en;
  chatStatus.dataset.hi = text.hi;
  chatStatus.textContent = text[currentLanguage];
}

function updateBookingStatus(state, text) {
  bookingStatus.dataset.state = state;
  bookingStatus.dataset.en = text.en;
  bookingStatus.dataset.hi = text.hi;
  bookingStatus.textContent = text[currentLanguage];
}

function localDateTimeValue(date) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 16);
}

function setAppointmentTimeMinimum() {
  const nextMinute = new Date(Math.ceil(Date.now() / 60000) * 60000 + 60000);
  appointmentTimeInput.min = localDateTimeValue(nextMinute);
}

function validateBookingPhone() {
  const phone = phoneInput.value.trim();
  const digits = phone.replace(/\D/g, "");
  const validCharacters = /^[0-9+() -]+$/.test(phone);
  phoneInput.setCustomValidity(
    phone && (!validCharacters || digits.length < 8 || digits.length > 15)
      ? "Enter a valid mobile number with 8 to 15 digits."
      : "",
  );
}

function createAppointmentNumber(date) {
  const dateCode = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("");
  const randomCode = crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase();
  return `PTD-${dateCode}-${randomCode}`;
}

async function saveFaqSelection(faq) {
  const eventId = crypto.randomUUID();
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(`${firebaseDatabaseUrl}/clinicFaqEvents/${eventId}.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        faq,
        language: currentLanguage,
        createdAt: { ".sv": "timestamp" },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Firebase rejected the FAQ event (${response.status}).`);
    }
  } finally {
    window.clearTimeout(timeoutId);
  }
}

setAppointmentTimeMinimum();
phoneInput.addEventListener("input", validateBookingPhone);
appointmentTimeInput.addEventListener("focus", setAppointmentTimeMinimum);
bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (bookingSubmit.disabled) return;
  validateBookingPhone();
  if (!bookingForm.reportValidity()) return;
  setAppointmentTimeMinimum();

  const formData = new FormData(bookingForm);
  const appointmentAt = new Date(String(formData.get("appointmentAt"))).getTime();
  if (!Number.isFinite(appointmentAt) || appointmentAt <= Date.now()) {
    updateBookingStatus("error", {
      en: "Choose a future appointment time.",
      hi: "कृपया भविष्य का अपॉइंटमेंट समय चुनें।",
    });
    appointmentTimeInput.focus();
    return;
  }

  const bookingId = crypto.randomUUID();
  const appointmentNumber = createAppointmentNumber(new Date());
  const booking = {
    appointmentNumber,
    name: String(formData.get("name")).trim(),
    email: String(formData.get("email")).trim(),
    phone: String(formData.get("phone")).trim(),
    appointmentAt,
    createdAt: { ".sv": "timestamp" },
    status: "requested",
    consent: true,
  };
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 10000);
  bookingSubmit.disabled = true;
  updateBookingStatus("saving", {
    en: "Sending your appointment request…",
    hi: "आपका अपॉइंटमेंट अनुरोध भेजा जा रहा है…",
  });

  try {
    const response = await fetch(`${firebaseDatabaseUrl}/clinicBookings/${bookingId}.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(booking),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Firebase rejected the booking request (${response.status}).`);
    }

    bookingForm.reset();
    setAppointmentTimeMinimum();
    updateBookingStatus("success", {
      en: `Request received. Your appointment number is ${appointmentNumber}. The clinic will contact you to confirm the time.`,
      hi: `अनुरोध मिल गया। आपका अपॉइंटमेंट नंबर ${appointmentNumber} है। समय पक्का करने के लिए क्लिनिक आपसे संपर्क करेगा।`,
    });
  } catch (error) {
    console.error("Could not save the appointment request to Firebase.", error);
    updateBookingStatus("error", {
      en: "We couldn’t confirm that your request was saved. Please call 099933 50183 before submitting again.",
      hi: "आपका अनुरोध सहेजा गया या नहीं, इसकी पुष्टि नहीं हो सकी। दोबारा भेजने से पहले 099933 50183 पर कॉल करें।",
    });
  } finally {
    window.clearTimeout(timeoutId);
    bookingSubmit.disabled = false;
  }
});

languageButton.addEventListener("click", () => {
  currentLanguage = currentLanguage === "en" ? "hi" : "en";
  document.documentElement.lang = currentLanguage;

  document.querySelectorAll("[data-en][data-hi]").forEach((element) => {
    element.innerHTML = element.dataset[currentLanguage];
  });

  languageButton.textContent = currentLanguage === "en" ? "हिंदी" : "English";
  languageButton.setAttribute(
    "aria-label",
    currentLanguage === "en" ? "Switch language to Hindi" : "Switch language to English",
  );
});

menuButton.addEventListener("click", () => {
  const isExpanded = menuButton.getAttribute("aria-expanded") === "true";
  menuButton.setAttribute("aria-expanded", String(!isExpanded));
  menuButton.setAttribute("aria-label", isExpanded ? "Open navigation" : "Close navigation");
  navigation.classList.toggle("is-open", !isExpanded);
});

navigation.querySelectorAll('a[href^="#"]').forEach((link) => {
  link.addEventListener("click", () => {
    navigation.classList.remove("is-open");
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.setAttribute("aria-label", "Open navigation");
  });
});

document.querySelector("#current-year").textContent = String(new Date().getFullYear());

chatToggle.addEventListener("click", () => {
  setChatOpen(chatPanel.hidden);
});

chatClose.addEventListener("click", () => {
  setChatOpen(false);
});

chatPanel.querySelectorAll("[data-faq]").forEach((button) => {
  button.addEventListener("click", async () => {
    if (button.disabled) return;

    const question = { en: button.dataset.en, hi: button.dataset.hi };
    addChatMessage(question, currentLanguage, "visitor-bubble");
    addChatMessage(faqAnswers[button.dataset.faq], currentLanguage, "assistant-bubble");
    button.disabled = true;
    if (pendingSaves === 0) saveFailedDuringPendingRequests = false;
    pendingSaves += 1;
    updateChatStatus("saving", {
      en: "Saving this FAQ selection anonymously…",
      hi: "इस FAQ चयन को गुमनाम रूप से सहेजा जा रहा है…",
    });

    try {
      await saveFaqSelection(button.dataset.faq);
    } catch (error) {
      saveFailedDuringPendingRequests = true;
      console.error("Could not save the FAQ selection to Firebase.", error);
    } finally {
      pendingSaves -= 1;
      button.disabled = false;
      if (pendingSaves !== 0) return;

      if (!saveFailedDuringPendingRequests) {
        updateChatStatus("saved", {
          en: "Saved anonymously. No personal details were collected.",
          hi: "गुमनाम रूप से सहेजा गया। कोई व्यक्तिगत जानकारी नहीं ली गई।",
        });
      } else {
        updateChatStatus("error", {
          en: "The FAQ still works, but Firebase could not save this selection. Check the database rules.",
          hi: "FAQ काम कर रहा है, लेकिन Firebase यह चयन सहेज नहीं सका। डेटाबेस नियम जाँचें।",
        });
      }
    }
  });
});

chatPanel.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    setChatOpen(false);
  }
});
