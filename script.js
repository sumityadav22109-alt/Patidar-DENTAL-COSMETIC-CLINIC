import { siteConfig } from "./site-config.js";

const languageButton = document.querySelector(".language-toggle");
const menuButton = document.querySelector(".menu-toggle");
const navigation = document.querySelector(".navigation");
const chatToggle = document.querySelector(".chat-toggle");
const chatPanel = document.querySelector("#clinic-chat");
const chatClose = document.querySelector(".chat-close");
const chatMessages = document.querySelector(".chat-messages");
const chatStatus = document.querySelector(".chat-status");
const chatComposer = document.querySelector("#chat-composer");
const chatInput = document.querySelector("#chat-input");
const reviewForm = document.querySelector("#review-form");
const reviewStatus = document.querySelector("#review-status");
const reviewSubmit = document.querySelector("#review-submit");
const bookingForm = document.querySelector("#booking-form");
const bookingStatus = document.querySelector("#booking-status");
const bookingSubmit = document.querySelector("#booking-submit");
const appointmentTimeInput = document.querySelector("#booking-time");
const phoneInput = document.querySelector("#booking-phone");
const bookingInputs = {
  name: document.querySelector("#booking-name"),
  email: document.querySelector("#booking-email"),
  phone: phoneInput,
  reason: document.querySelector("#booking-reason"),
  appointmentAt: appointmentTimeInput,
  consent: document.querySelector("#booking-consent"),
};
const maxChatMessages = 41;

let currentLanguage = siteConfig.settings.defaultLanguage;
let pendingSaves = 0;
let saveFailedDuringPendingRequests = false;

const validationMessages = {
  name: {
    en: "Enter your name (at least 2 characters).",
    hi: "अपना नाम दर्ज करें (कम से कम 2 अक्षर)।",
  },
  email: {
    en: "Enter a valid email address, or leave this optional field blank.",
    hi: "सही ईमेल पता दर्ज करें या इस वैकल्पिक फ़ील्ड को खाली छोड़ें।",
  },
  phone: {
    en: "Enter a valid 10-digit Indian mobile number.",
    hi: "सही 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।",
  },
  reason: {
    en: "Choose a reason for your visit.",
    hi: "अपनी मुलाक़ात का कारण चुनें।",
  },
  appointmentAt: {
    en: "Choose a future date and time.",
    hi: "भविष्य की तारीख और समय चुनें।",
  },
  consent: {
    en: "Please agree before sending your request.",
    hi: "अनुरोध भेजने से पहले कृपया सहमति दें।",
  },
};

function setBilingualText(element, english, hindi) {
  element.dataset.en = english;
  element.dataset.hi = hindi;
  element.textContent = currentLanguage === "hi" ? hindi : english;
}

function setChatOpen(isOpen) {
  chatPanel.hidden = !isOpen;
  chatToggle.setAttribute("aria-expanded", String(isOpen));
  chatToggle.setAttribute(
    "aria-label",
    currentLanguage === "hi"
      ? `हमसे चैट करें — क्लिनिक FAQ चैट ${isOpen ? "बंद" : "खोलें"}`
      : `Chat with us — ${isOpen ? "Close" : "Open"} clinic FAQ chat`,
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
  setBilingualText(message, text.en, text.hi);
  message.textContent = text[language];
  chatMessages.append(message);
  while (chatMessages.children.length > maxChatMessages) {
    chatMessages.children[1]?.remove();
  }
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function updateChatStatus(state, text) {
  chatStatus.dataset.state = state;
  setBilingualText(chatStatus, text.en, text.hi);
}

function updateBookingStatus(state, text) {
  bookingStatus.dataset.state = state;
  setBilingualText(bookingStatus, text.en, text.hi);
}

function localDateTimeValue(date) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 16);
}

function setAppointmentTimeMinimum() {
  const nextMinute = new Date(Math.ceil(Date.now() / 60000) * 60000 + 60000);
  appointmentTimeInput.min = localDateTimeValue(nextMinute);
}

function normalizeIndianPhone(value) {
  const raw = value.trim();
  if (!/^[\d+\s().-]+$/.test(raw)) return "";
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("0091")) digits = digits.slice(4);
  else if (digits.startsWith("91") && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : "";
}

function setFieldError(name, invalid) {
  const input = bookingInputs[name];
  if (!input) return;
  const error = document.querySelector(`#booking-${name === "appointmentAt" ? "time" : name}-error`);
  const message = invalid ? validationMessages[name] : { en: "", hi: "" };
  input.setAttribute("aria-invalid", String(invalid));
  if (error) setBilingualText(error, message.en, message.hi);
}

function validateBookingForm() {
  const formData = new FormData(bookingForm);
  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim();
  const phone = normalizeIndianPhone(String(formData.get("phone") || ""));
  const reason = String(formData.get("reason") || "");
  const appointmentAt = new Date(String(formData.get("appointmentAt") || "")).getTime();
  const invalid = {
    name: name.length < 2,
    email: Boolean(email) && !bookingInputs.email.validity.valid,
    phone: !phone,
    reason: !siteConfig.treatments.some((treatment) => treatment.id === reason)
      && reason !== "other",
    appointmentAt: !Number.isFinite(appointmentAt) || appointmentAt <= Date.now(),
    consent: !document.querySelector("#booking-consent").checked,
  };

  Object.entries(invalid).forEach(([field, isInvalid]) => setFieldError(field, isInvalid));
  const firstInvalid = Object.keys(invalid).find((field) => invalid[field]);
  if (firstInvalid) bookingInputs[firstInvalid]?.focus();
  return { valid: !firstInvalid, formData, phone, appointmentAt };
}

function renderTreatments() {
  const grid = document.querySelector("#treatments-grid");
  const reasonSelect = document.querySelector("#booking-reason");
  const placeholder = reasonSelect.querySelector('option[value=""]');
  const previousValue = reasonSelect.value;
  grid.replaceChildren();
  reasonSelect.replaceChildren(placeholder);

  siteConfig.treatments.forEach((treatment, index) => {
    const card = document.createElement("article");
    card.className = `care-card care-card-${["green", "peach", "sand"][index % 3]}`;
    const number = document.createElement("span");
    number.className = "card-number";
    number.textContent = String(index + 1).padStart(2, "0");
    const icon = document.createElement("span");
    icon.className = "service-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "✦";
    const title = document.createElement("h3");
    setBilingualText(title, treatment.en, treatment.hi);
    const description = document.createElement("p");
    setBilingualText(description, treatment.descriptionEn, treatment.descriptionHi);
    const button = document.createElement("button");
    button.className = "button button-small treatment-book";
    button.type = "button";
    setBilingualText(button, "Book this", "यह उपचार चुनें");
    button.addEventListener("click", () => {
      reasonSelect.value = treatment.id;
      setFieldError("reason", false);
      document.querySelector("#appointment").scrollIntoView({ behavior: "smooth" });
      reasonSelect.focus({ preventScroll: true });
    });
    card.append(number, icon, title, description, button);
    grid.append(card);

    const option = document.createElement("option");
    option.value = treatment.id;
    setBilingualText(option, treatment.en, treatment.hi);
    reasonSelect.append(option);
  });

  const otherOption = document.createElement("option");
  otherOption.value = "other";
  setBilingualText(otherOption, "Other", "अन्य");
  reasonSelect.append(otherOption);
  if ([...reasonSelect.options].some((option) => option.value === previousValue)) {
    reasonSelect.value = previousValue;
  }
  setBilingualText(placeholder, "Choose a treatment", "उपचार चुनें");
}

function renderDoctor() {
  const doctor = siteConfig.doctor;
  document.querySelector(".doctor-copy h2").dataset.en =
    `Care led by <em>${doctor.name}.</em>`;
  document.querySelector(".doctor-copy h2").dataset.hi =
    `<em>${doctor.nameHindi}</em> के मार्गदर्शन में देखभाल।`;
  document.querySelector(".doctor-copy h2").innerHTML =
    document.querySelector(".doctor-copy h2").dataset[currentLanguage];

  [
    ["#doctor-qualifications", doctor.qualifications, doctor.qualificationsHindi],
    ["#doctor-experience", doctor.experience, doctor.experienceHindi],
    ["#doctor-registration", doctor.registrationNumber, doctor.registrationNumberHindi],
  ].forEach(([selector, english, hindi]) => {
    setBilingualText(document.querySelector(selector), english, hindi);
  });

  const photo = document.querySelector("#doctor-photo");
  if (!doctor.photo) return;
  const image = document.createElement("img");
  image.src = doctor.photo;
  image.alt = currentLanguage === "hi" ? `${doctor.nameHindi} की फ़ोटो` : `Photo of ${doctor.name}`;
  image.width = 480;
  image.height = 520;
  image.loading = "lazy";
  image.decoding = "async";
  photo.replaceChildren(image);
  photo.removeAttribute("role");
}

async function renderReviews() {
  const container = document.querySelector("#reviews-list");
  container.replaceChildren();
  let approvedReviews = [];
  const isLocalPreview = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  if (!isLocalPreview) {
    try {
      const response = await fetch("/api/reviews", { headers: { Accept: "application/json" } });
      if (response.ok) {
        const payload = await response.json();
        approvedReviews = Array.isArray(payload.items) ? payload.items : [];
      }
    } catch (error) {
      console.warn("Could not load submitted clinic reviews.", error);
    }
  }

  const reviews = [
    ...siteConfig.reviews,
    ...approvedReviews.map((review) => ({
      quoteEn: review.text,
      quoteHi: review.text,
      authorEn: `${review.name} · ${"★".repeat(Number(review.rating) || 5)}`,
      authorHi: `${review.name} · ${"★".repeat(Number(review.rating) || 5)}`,
    })),
  ];

  if (reviews.length === 0) {
    const empty = document.createElement("p");
    empty.className = "review-placeholder";
    setBilingualText(
      empty,
      "Add clinic-approved, permission-checked review quotes in site-config.js.",
      "site-config.js में क्लिनिक द्वारा स्वीकृत और अनुमति प्राप्त समीक्षा उद्धरण जोड़ें।",
    );
    container.append(empty);
    return;
  }

  reviews.forEach((review) => {
    const article = document.createElement("article");
    article.className = "review-quote";
    const quote = document.createElement("blockquote");
    setBilingualText(quote, review.quoteEn, review.quoteHi);
    const attribution = document.createElement("p");
    setBilingualText(attribution, review.authorEn, review.authorHi);
    article.append(quote, attribution);
    container.append(article);
  });
}

function renderGallery() {
  const container = document.querySelector("#gallery-grid");
  container.replaceChildren();
  const placeholders = siteConfig.gallery.length
    ? siteConfig.gallery
    : [
      {
        kind: "stock",
        src: "images/stock-smile-exam.jpg",
        altEn: "Stock photo of a smiling model during a dental check",
        altHi: "डेंटल जाँच के दौरान मुस्कुराते मॉडल की स्टॉक फ़ोटो",
        labelEn: "Stock photo — model, not a clinic patient",
        labelHi: "स्टॉक फ़ोटो — मॉडल, क्लिनिक का मरीज़ नहीं",
      },
      {
        kind: "stock",
        src: "images/stock-dental-consultation.jpg",
        altEn: "Stock photo of a model speaking with a dental professional",
        altHi: "डेंटल प्रोफेशनल से बात करते मॉडल की स्टॉक फ़ोटो",
        labelEn: "Stock photo — model, not a clinic patient",
        labelHi: "स्टॉक फ़ोटो — मॉडल, क्लिनिक का मरीज़ नहीं",
      },
      { kind: "clinic", labelEn: "Clinic photo placeholder", labelHi: "क्लिनिक की फ़ोटो का स्थान" },
      { kind: "treatment", labelEn: "Treatment room placeholder", labelHi: "उपचार कक्ष की फ़ोटो का स्थान" },
      { kind: "before", labelEn: "Before treatment — patient consent required", labelHi: "उपचार से पहले — मरीज़ की सहमति आवश्यक" },
      { kind: "after", labelEn: "After treatment — patient consent required", labelHi: "उपचार के बाद — मरीज़ की सहमति आवश्यक" },
    ];

  placeholders.forEach((item) => {
    const figure = document.createElement("figure");
    figure.className = `gallery-item gallery-${item.kind || "clinic"}`;
    if (item.src) {
      const image = document.createElement("img");
      image.src = item.src;
      image.alt = currentLanguage === "hi" ? item.altHi : item.altEn;
      image.width = 640;
      image.height = 440;
      image.loading = "lazy";
      image.decoding = "async";
      figure.append(image);
    } else {
      const placeholder = document.createElement("div");
      placeholder.className = "gallery-placeholder";
      placeholder.setAttribute("aria-hidden", "true");
      placeholder.textContent = "✦";
      figure.append(placeholder);
    }
    const caption = document.createElement("figcaption");
    setBilingualText(caption, item.labelEn, item.labelHi);
    figure.append(caption);
    container.append(figure);
  });
}

function renderHours() {
  const table = document.querySelector("#hours-table");
  table.replaceChildren();
  const nowParts = new Intl.DateTimeFormat("en-US", {
    timeZone: siteConfig.hours.timeZone,
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const values = Object.fromEntries(nowParts.map((part) => [part.type, part.value]));
  const todayKey = values.weekday?.toLowerCase();
  const currentMinutes = Number(values.hour) * 60 + Number(values.minute);
  const today = siteConfig.hours.days.find((day) => day.key === todayKey);
  let statusEn = "Hours unconfirmed — please call the clinic.";
  let statusHi = "समय की पुष्टि नहीं हुई है — कृपया क्लिनिक को कॉल करें।";

  siteConfig.hours.days.forEach((day) => {
    const row = document.createElement("tr");
    const name = document.createElement("th");
    name.scope = "row";
    setBilingualText(name, day.en, day.hi);
    const hours = document.createElement("td");
    if (day.closed) setBilingualText(hours, "Closed", "बंद");
    else if (day.open && day.close) {
      const time = `${day.open} – ${day.close}`;
      setBilingualText(hours, time, time);
    } else setBilingualText(hours, "Please call to confirm", "पुष्टि के लिए कॉल करें");
    row.append(name, hours);
    table.append(row);
  });

  if (today?.closed) {
    statusEn = "Closed today.";
    statusHi = "आज बंद है।";
  } else if (today?.open && today?.close) {
    const [openHour, openMinute] = today.open.split(":").map(Number);
    const [closeHour, closeMinute] = today.close.split(":").map(Number);
    const opening = openHour * 60 + openMinute;
    const closing = closeHour * 60 + closeMinute;
    if (currentMinutes >= opening && currentMinutes < closing) {
      statusEn = `Open now · Closes at ${formatHour(today.close)}.`;
      statusHi = `अभी खुला है · ${formatHour(today.close)} बजे बंद होगा।`;
    } else {
      statusEn = currentMinutes < opening
        ? `Closed now · Opens at ${formatHour(today.open)}.`
        : "Closed now.";
      statusHi = currentMinutes < opening
        ? `अभी बंद है · ${formatHour(today.open)} बजे खुलेगा।`
        : "अभी बंद है।";
    }
  }
  setBilingualText(document.querySelector("#open-status"), statusEn, statusHi);
  setBilingualText(document.querySelector("#topline-hours"), statusEn, statusHi);
  const visitHours = document.querySelector("#visit-hours");
  setBilingualText(visitHours, statusEn, statusHi);
}

function formatHour(value) {
  const [hour, minute] = value.split(":").map(Number);
  return new Intl.DateTimeFormat(currentLanguage === "hi" ? "hi-IN" : "en-IN", {
    timeZone: siteConfig.hours.timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(2000, 0, 1, hour, minute));
}

function renderFaqs() {
  const container = document.querySelector("#faq-items");
  container.replaceChildren();
  siteConfig.faqs.forEach((faq) => {
    const item = document.createElement("details");
    item.className = "faq-item";
    const question = document.createElement("summary");
    setBilingualText(question, faq.questionEn, faq.questionHi);
    const answer = document.createElement("p");
    setBilingualText(answer, faq.answerEn, faq.answerHi);
    item.append(question, answer);
    container.append(item);
  });
}

function updateClinicLinks() {
  document.querySelectorAll('a[href^="tel:"]').forEach((link) => {
    link.href = `tel:${siteConfig.contact.phoneE164}`;
    const text = link.querySelector("[data-phone-display]");
    if (text) text.textContent = siteConfig.contact.phoneDisplay;
  });
  document.querySelectorAll('a[href*="google.com/maps"]').forEach((link) => {
    link.href = siteConfig.contact.mapUrl;
  });
  document.querySelectorAll(".whatsapp-float, .mobile-whatsapp-link").forEach((link) => {
    const phone = siteConfig.contact.whatsappPhone.replace(/\D/g, "");
    if (!phone) {
      link.hidden = true;
      return;
    }
    link.hidden = false;
    const message = encodeURIComponent(siteConfig.contact.whatsappMessage);
    link.href = `https://wa.me/${phone}?text=${message}`;
  });

  document.querySelector("#clinic-address").textContent =
    currentLanguage === "hi" ? siteConfig.clinic.addressHindi : siteConfig.clinic.address;
  document.querySelector("#map-address").textContent =
    currentLanguage === "hi" ? siteConfig.clinic.addressHindi : siteConfig.clinic.address;
  document.querySelector(".map-caption strong").textContent = siteConfig.clinic.name;
  document.querySelectorAll(".brand-clinic-name").forEach((element) => {
    element.textContent = siteConfig.clinic.shortName;
  });
  document.querySelectorAll(".brand-clinic-tagline").forEach((element) => {
    setBilingualText(element, siteConfig.clinic.brandTaglineEn, siteConfig.clinic.brandTaglineHi);
  });
  document.querySelector(".hero-proof strong").textContent = siteConfig.clinic.googleRating.toFixed(1);
  setBilingualText(
    document.querySelector(".hero-proof p span"),
    ` · from ${siteConfig.clinic.googleReviewCount} Google reviews`,
    ` · ${siteConfig.clinic.googleReviewCount} Google समीक्षाओं के आधार पर`,
  );
  setBilingualText(
    document.querySelector(".trust-item:first-child small"),
    `${siteConfig.clinic.googleReviewCount} Google reviews`,
    `${siteConfig.clinic.googleReviewCount} Google समीक्षाएँ`,
  );
  setBilingualText(
    document.querySelector(".review-rating small"),
    `${siteConfig.clinic.googleReviewCount} Google reviews`,
    `${siteConfig.clinic.googleReviewCount} Google समीक्षाएँ`,
  );
  const phoneLink = document.querySelector(".chat-footer a[href^='tel:']");
  setBilingualText(
    phoneLink,
    `Call ${siteConfig.contact.phoneDisplay}`,
    `${siteConfig.contact.phoneDisplay} पर कॉल करें`,
  );
  const canonical = document.querySelector('link[rel="canonical"]');
  canonical.href = siteConfig.clinic.canonicalUrl;
  document.querySelector('meta[property="og:url"]').content = siteConfig.clinic.canonicalUrl;
  const structuredData = document.querySelector('script[type="application/ld+json"]');
  const business = JSON.parse(structuredData.textContent);
  business.name = siteConfig.clinic.legalName;
  business.url = siteConfig.clinic.canonicalUrl;
  business.telephone = siteConfig.contact.phoneE164;
  business.address.streetAddress = siteConfig.clinic.address;
  business.address.addressLocality = siteConfig.clinic.city;
  business.address.addressRegion = siteConfig.clinic.region;
  business.address.postalCode = siteConfig.clinic.postalCode;
  business.address.addressCountry = siteConfig.clinic.country;
  business.sameAs = [siteConfig.clinic.profileUrl];
  business.aggregateRating.ratingValue = String(siteConfig.clinic.googleRating);
  business.aggregateRating.reviewCount = String(siteConfig.clinic.googleReviewCount);
  const daySchemaNames = {
    monday: "https://schema.org/Monday",
    tuesday: "https://schema.org/Tuesday",
    wednesday: "https://schema.org/Wednesday",
    thursday: "https://schema.org/Thursday",
    friday: "https://schema.org/Friday",
    saturday: "https://schema.org/Saturday",
    sunday: "https://schema.org/Sunday",
  };
  const confirmedHours = siteConfig.hours.days
    .filter((day) => day.open && day.close)
    .map((day) => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: daySchemaNames[day.key],
      opens: day.open,
      closes: day.close,
    }));
  if (confirmedHours.length) business.openingHoursSpecification = confirmedHours;
  else delete business.openingHoursSpecification;
  structuredData.textContent = JSON.stringify(business);
  document.title = `Dentist in ${siteConfig.clinic.locality}, ${siteConfig.clinic.city} | ${siteConfig.clinic.name}`;
  document.querySelector("#clinic-location-hint").textContent = currentLanguage === "hi"
    ? siteConfig.clinic.locationHintHi
    : siteConfig.clinic.locationHintEn;
  document.querySelector("#footer-copy").textContent =
    `© ${new Date().getFullYear()} ${siteConfig.clinic.name} · ${siteConfig.clinic.city}`;
  document.documentElement.style.setProperty("--ink", siteConfig.settings.colors.ink);
  document.documentElement.style.setProperty("--paper", siteConfig.settings.colors.paper);
  document.documentElement.style.setProperty("--white", siteConfig.settings.colors.white);
  document.documentElement.style.setProperty("--green-soft", siteConfig.settings.colors.greenSoft);
  document.documentElement.style.setProperty("--peach", siteConfig.settings.colors.peach);
  document.documentElement.style.setProperty("--sand", siteConfig.settings.colors.sand);
  document.documentElement.style.setProperty("--gold", siteConfig.settings.colors.gold);
}

function renderDynamicContent() {
  renderTreatments();
  renderDoctor();
  renderReviews();
  renderGallery();
  renderHours();
  renderFaqs();
  updateClinicLinks();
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
  chatToggle.setAttribute(
    "aria-label",
    currentLanguage === "en"
      ? `Chat with us — ${chatPanel.hidden ? "Open" : "Close"} clinic FAQ chat`
      : `हमसे चैट करें — क्लिनिक FAQ चैट ${chatPanel.hidden ? "खोलें" : "बंद करें"}`,
  );
  chatClose.setAttribute(
    "aria-label",
    currentLanguage === "en" ? "Close chat" : "चैट बंद करें",
  );
  navigation.setAttribute(
    "aria-label",
    currentLanguage === "en" ? "Main navigation" : "मुख्य नेविगेशन",
  );
  menuButton.setAttribute(
    "aria-label",
    menuButton.getAttribute("aria-expanded") === "true"
      ? currentLanguage === "en" ? "Close navigation" : "नेविगेशन बंद करें"
      : currentLanguage === "en" ? "Open navigation" : "नेविगेशन खोलें",
  );
  renderDynamicContent();
}

async function saveFaqSelection(faq) {
  const response = await fetch("/api/faq-events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ faq, language: currentLanguage }),
  });
  if (!response.ok) throw new Error(`FAQ API rejected the selection (${response.status}).`);
}

setAppointmentTimeMinimum();
applyLanguage();
document.querySelector("#rating-link").href = siteConfig.clinic.googleReviewsUrl;
document.querySelector("#doctor-profile-link").href = siteConfig.clinic.profileUrl;

languageButton.addEventListener("click", () => {
  currentLanguage = currentLanguage === "en" ? "hi" : "en";
  applyLanguage();
});

bookingForm.addEventListener("input", (event) => {
  const inputName = event.target.name;
  if (inputName === "name" && event.target.value.trim().length >= 2) setFieldError("name", false);
  if (inputName === "email" && (!event.target.value || event.target.validity.valid)) setFieldError("email", false);
  if (inputName === "phone" && normalizeIndianPhone(event.target.value)) setFieldError("phone", false);
  if (inputName === "reason" && event.target.value) setFieldError("reason", false);
  if (inputName === "appointmentAt" && new Date(event.target.value).getTime() > Date.now()) {
    setFieldError("appointmentAt", false);
  }
  if (inputName === "consent" && event.target.checked) setFieldError("consent", false);
});

bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (bookingSubmit.disabled) return;
  setAppointmentTimeMinimum();
  const validation = validateBookingForm();
  if (!validation.valid) return;

  if (String(validation.formData.get("website") || "").trim()) {
    updateBookingStatus("error", {
      en: "We couldn’t accept that request. Please try again or call the clinic.",
      hi: "यह अनुरोध स्वीकार नहीं हो सका। कृपया दोबारा कोशिश करें या क्लिनिक को कॉल करें।",
    });
    return;
  }

  const booking = {
    name: String(validation.formData.get("name")).trim(),
    email: String(validation.formData.get("email")).trim(),
    phone: validation.phone,
    reason: String(validation.formData.get("reason")),
    appointmentAt: validation.appointmentAt,
    message: String(validation.formData.get("message") || "").trim(),
    consent: document.querySelector("#booking-consent").checked,
    website: "",
  };

  bookingSubmit.disabled = true;
  updateBookingStatus("saving", {
    en: "Sending your appointment request…",
    hi: "आपका अपॉइंटमेंट अनुरोध भेजा जा रहा है…",
  });
  try {
    const response = await fetch("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(booking),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(result.error || "The appointment request could not be sent.");
      error.status = response.status;
      throw error;
    }

    bookingForm.reset();
    Object.keys(validationMessages).forEach((field) => setFieldError(field, false));
    setAppointmentTimeMinimum();
    if (result.notificationSent) {
      const hours = siteConfig.settings.responseTimeHours;
      const timingEn = Number.isInteger(hours) && hours > 0
        ? `within ${hours} hours`
        : "as soon as possible";
      const timingHi = Number.isInteger(hours) && hours > 0
        ? `${hours} घंटे के भीतर`
        : "जल्द से जल्द";
      updateBookingStatus("success", {
        en: `Request received. Reference: ${result.appointmentNumber}. The clinic will contact you ${timingEn} to confirm the appointment.`,
        hi: `अनुरोध मिल गया। संदर्भ: ${result.appointmentNumber}। अपॉइंटमेंट की पुष्टि के लिए क्लिनिक आपसे ${timingHi} संपर्क करेगा।`,
      });
    } else {
      updateBookingStatus("error", {
        en: `Your request was recorded (${result.appointmentNumber}), but the clinic notification could not be sent. Please call ${siteConfig.contact.phoneDisplay} to confirm.`,
        hi: `आपका अनुरोध दर्ज हो गया (${result.appointmentNumber}), लेकिन क्लिनिक को सूचना नहीं भेजी जा सकी। पुष्टि के लिए ${siteConfig.contact.phoneDisplay} पर कॉल करें।`,
      });
    }
  } catch (error) {
    console.error("Could not save the appointment request.", error);
    const isRateLimited = error.status === 429;
    updateBookingStatus("error", isRateLimited
      ? {
        en: "Too many requests from this connection. Please call the clinic to arrange a visit.",
        hi: "इस कनेक्शन से बहुत अधिक अनुरोध आए हैं। मुलाक़ात तय करने के लिए कृपया क्लिनिक को कॉल करें।",
      }
      : {
        en: "We couldn’t send your request right now. Please try again, or call the clinic.",
        hi: "अभी आपका अनुरोध नहीं भेजा जा सका। कृपया दोबारा कोशिश करें या क्लिनिक को कॉल करें।",
      });
  } finally {
    bookingSubmit.disabled = false;
  }
});

menuButton.addEventListener("click", () => {
  const isExpanded = menuButton.getAttribute("aria-expanded") === "true";
  menuButton.setAttribute("aria-expanded", String(!isExpanded));
  menuButton.setAttribute(
    "aria-label",
    currentLanguage === "en"
      ? isExpanded ? "Open navigation" : "Close navigation"
      : isExpanded ? "नेविगेशन खोलें" : "नेविगेशन बंद करें",
  );
  navigation.classList.toggle("is-open", !isExpanded);
});

navigation.querySelectorAll('a[href^="#"]').forEach((link) => {
  link.addEventListener("click", () => {
    navigation.classList.remove("is-open");
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.setAttribute(
      "aria-label",
      currentLanguage === "en" ? "Open navigation" : "नेविगेशन खोलें",
    );
  });
});

chatToggle.addEventListener("click", () => setChatOpen(chatPanel.hidden));
chatClose.addEventListener("click", () => setChatOpen(false));

const chatFaqAnswers = {
  location: {
    en: `We’re at ${siteConfig.clinic.address}. Use the directions link below to find us.`,
    hi: `हमारा पता है ${siteConfig.clinic.addressHindi}। रास्ता देखने के लिए नीचे दिए लिंक का उपयोग करें।`,
  },
  hours: {
    en: "Please call to confirm today’s clinic hours before visiting.",
    hi: "आने से पहले आज के क्लिनिक समय की पुष्टि के लिए कृपया कॉल करें।",
  },
  appointment: {
    en: "Use the booking form to request a time. This is a request, not a confirmed appointment; the clinic will contact you.",
    hi: "समय का अनुरोध करने के लिए बुकिंग फ़ॉर्म भरें। यह अनुरोध है, पक्का अपॉइंटमेंट नहीं; क्लिनिक आपसे संपर्क करेगा।",
  },
  services: {
    en: "Choose a treatment above or call the clinic to ask about a specific service.",
    hi: "ऊपर उपचार चुनें या किसी विशेष सेवा की जानकारी के लिए क्लिनिक को कॉल करें।",
  },
};

siteConfig.faqs.forEach((faq) => {
  chatFaqAnswers[faq.id] = { en: faq.answerEn, hi: faq.answerHi };
});

function getSmartChatAnswer(question) {
  const text = question.toLowerCase();
  const has = (...words) => words.some((word) => text.includes(word));

  if (has("address", "location", "where", "directions", "direction", "पता", "कहां", "कहाँ", "रास्ता")) {
    return chatFaqAnswers.location;
  }
  if (has("hour", "hours", "open", "opening", "timing", "समय", "खुल")) {
    return chatFaqAnswers.hours;
  }
  if (has("appointment", "booking", "book", "schedule", "visit", "अपॉइंटमेंट", "बुक", "मुलाकात", "मुलाक़ात")) {
    return chatFaqAnswers.appointment;
  }
  if (has("payment", "cash", "upi", "card", "bhugtan", "भुगतान")) {
    return chatFaqAnswers.payment;
  }
  if (has("emergency", "pain", "bleeding", "दर्द", "इमरजेंसी", "खून")) {
    return chatFaqAnswers.emergency;
  }
  if (has("fee", "cost", "price", "charge", "शुल्क", "कीमत", "पैसे")) {
    return chatFaqAnswers["consultation-fee"];
  }
  if (has("root canal", "rct", "रूट कैनाल")) {
    return { en: "Root canal treatment is available. Please share the symptoms by phone or include them in the appointment request.", hi: "रूट कैनाल उपचार उपलब्ध है। कृपया लक्षण फोन पर बताएं या अपॉइंटमेंट अनुरोध में लिखें।" };
  }
  if (has("braces", "aligner", "bryce", "ब्रेसेज़", "अलाइन")) {
    return { en: "Braces and aligners are among the clinic services. An examination is needed to discuss the most suitable option.", hi: "क्लिनिक में ब्रेसेज़ और अलाइनर्स की सेवाएँ हैं। उपयुक्त विकल्प के लिए जाँच आवश्यक है।" };
  }
  if (has("whiten", "scaling", "cleaning", "implant", "filling", "सफेदी", "सफ़ेदी", "इम्प्लांट", "फिलिंग", "सफाई", "सफ़ाई")) {
    return chatFaqAnswers.services;
  }
  if (has("phone", "call", "contact", "number", "फोन", "कॉल", "संपर्क", "नंबर")) {
    return { en: `Call the clinic at ${siteConfig.contact.phoneDisplay}.`, hi: `क्लिनिक को ${siteConfig.contact.phoneDisplay} पर कॉल करें।` };
  }
  if (has("review", "rating", "rate", "समीक्षा", "रेटिंग")) {
    return { en: "The clinic currently shows its Google rating and clinic-approved patient reviews below. You can also submit a review for moderation.", hi: "क्लिनिक नीचे उसकी Google रेटिंग और स्वीकृत मरीज़ समीक्षाएँ दिखाता है। आप मॉडरेशन के लिए नई समीक्षा भी भेज सकते हैं।" };
  }
  return {
    en: "I can help with the clinic address, opening time, appointments, treatments, fees, payments, and emergencies. Please call the clinic for personal medical advice.",
    hi: "मैं पता, खुलने का समय, अपॉइंटमेंट, उपचार, शुल्क, भुगतान और आपात स्थिति की जानकारी दे सकता हूँ। व्यक्तिगत मेडिकल सलाह के लिए क्लिनिक को कॉल करें।",
  };
}

chatPanel.querySelectorAll("[data-faq]").forEach((button) => {
  button.addEventListener("click", async () => {
    if (button.disabled) return;
    const question = { en: button.dataset.en, hi: button.dataset.hi };
    const answer = chatFaqAnswers[button.dataset.faq];
    if (!answer) return;
    addChatMessage(question, currentLanguage, "visitor-bubble");
    addChatMessage(answer, currentLanguage, "assistant-bubble");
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
      console.error("Could not save the FAQ selection.", error);
    } finally {
      pendingSaves -= 1;
      button.disabled = false;
      if (pendingSaves !== 0) return;
      updateChatStatus(saveFailedDuringPendingRequests ? "error" : "saved", saveFailedDuringPendingRequests
        ? {
          en: "The FAQ still works, but this selection could not be saved.",
          hi: "FAQ काम कर रहा है, लेकिन यह चयन सहेजा नहीं जा सका।",
        }
        : {
          en: "Saved anonymously. No personal details were collected.",
          hi: "गुमनाम रूप से सहेजा गया। कोई व्यक्तिगत जानकारी नहीं ली गई।",
        });
    }
  });
});

chatComposer.addEventListener("submit", (event) => {
  event.preventDefault();
  const question = chatInput.value.trim();
  if (!question) return;
  addChatMessage(
    { en: question, hi: question },
    currentLanguage,
    "visitor-bubble",
  );
  const answer = getSmartChatAnswer(question);
  addChatMessage(answer, currentLanguage, "assistant-bubble");
  chatInput.value = "";
  chatInput.focus();
});

reviewForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(reviewForm);
  const name = String(formData.get("name") || "").trim();
  const text = String(formData.get("text") || "").trim();
  const rating = Number(formData.get("rating"));
  if (name.length < 2 || text.length < 10 || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    setBilingualText(
      reviewStatus,
      "Choose a rating and enter your name and a review of at least 10 characters.",
      "रेटिंग चुनें और कम से कम 10 अक्षरों में अपना नाम और समीक्षा लिखें।",
    );
    reviewStatus.dataset.state = "error";
    return;
  }

  reviewSubmit.disabled = true;
  setBilingualText(reviewStatus, "Submitting your review…", "आपकी समीक्षा भेजी जा रही है…");
  reviewStatus.dataset.state = "saving";
  try {
    const response = await fetch("/api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, text, rating }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Review could not be submitted.");
    reviewForm.reset();
    setBilingualText(
      reviewStatus,
      "Thank you. Your review is awaiting clinic approval.",
      "धन्यवाद। आपकी समीक्षा क्लिनिक की मंज़ूरी की प्रतीक्षा में है।",
    );
    reviewStatus.dataset.state = "success";
  } catch (error) {
    console.error("Could not submit clinic review.", error);
    setBilingualText(
      reviewStatus,
      "The review could not be submitted. Please try again.",
      "समीक्षा भेजी नहीं जा सकी। कृपया दोबारा कोशिश करें।",
    );
    reviewStatus.dataset.state = "error";
  } finally {
    reviewSubmit.disabled = false;
  }
});

chatPanel.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setChatOpen(false);
});
