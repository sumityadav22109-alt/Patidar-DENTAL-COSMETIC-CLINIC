import { siteConfig } from "./site-config.js";

let language = siteConfig.settings.defaultLanguage;
const toggle = document.querySelector(".language-toggle");

function applyLanguage() {
  document.documentElement.lang = language;
  document.querySelectorAll("[data-en][data-hi]").forEach((element) => {
    element.innerHTML = element.dataset[language];
  });
  toggle.textContent = language === "en" ? "हिंदी" : "English";
  toggle.setAttribute(
    "aria-label",
    language === "en"
      ? "हिंदी — Switch language to Hindi"
      : "English — Switch language to English",
  );
  document.querySelectorAll("[data-phone-link]").forEach((link) => {
    link.href = `tel:${siteConfig.contact.privacyPhone || siteConfig.contact.phoneE164}`;
  });
  document.querySelectorAll("[data-phone-display]").forEach((element) => {
    element.textContent = siteConfig.contact.phoneDisplay;
  });
  const retention = siteConfig.settings.retentionDays;
  document.querySelectorAll("[data-retention]").forEach((element) => {
    element.textContent = Number.isInteger(retention) && retention > 0
      ? language === "en" ? `${retention} days` : `${retention} दिन`
      : language === "en" ? "the retention period still needs to be configured" : "डेटा रखने की अवधि अभी कॉन्फ़िगर की जानी है";
  });
  const privacyEmail = siteConfig.settings.privacyContactEmail;
  document.querySelectorAll("[data-privacy-email]").forEach((element) => {
    if (privacyEmail) {
      element.href = `mailto:${privacyEmail}`;
      element.textContent = privacyEmail;
    } else {
      element.hidden = true;
    }
  });
}

toggle.addEventListener("click", () => {
  language = language === "en" ? "hi" : "en";
  applyLanguage();
});

applyLanguage();
