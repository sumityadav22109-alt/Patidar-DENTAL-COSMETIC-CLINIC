const languageButton = document.querySelector(".language-toggle");
const menuButton = document.querySelector(".menu-toggle");
const navigation = document.querySelector(".navigation");
const chatToggle = document.querySelector(".chat-toggle");
const chatPanel = document.querySelector("#clinic-chat");
const chatClose = document.querySelector(".chat-close");
const chatMessages = document.querySelector(".chat-messages");
const chatStatus = document.querySelector(".chat-status");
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
    en: "For appointment details, please call the clinic at 099933 50183.",
    hi: "अपॉइंटमेंट की जानकारी के लिए क्लिनिक को 099933 50183 पर कॉल करें।",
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
