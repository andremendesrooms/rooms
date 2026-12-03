const CONSENT_KEY = "amr_analytics_consent_v1";
const GTM_ID = document.documentElement.dataset.gtmId || "";
const allowedEventParams = {
  catalog_access: [],
  property_view: ["property_type", "region", "price_band"],
  search_location: ["location_type"],
  search_region: ["region"],
  search_accommodation_type: ["property_type"],
  search_price_range: ["price_period", "price_band"],
  search_no_results: [],
  property_comparison: ["item_count"],
  whatsapp_click: ["source"],
};
const knownRegions = new Set(["FORA DE LONDRES", "Leste", "Noroeste", "Norte", "Oeste", "Sul"]);
const knownPropertyTypes = new Set([
  "quarto", "suite", "studio", "bedrooms-1", "bedrooms-2", "bedrooms-3",
  "bedrooms-4", "bedrooms-5", "outro",
]);
let consentChoice = null;
try {
  const savedChoice = JSON.parse(localStorage.getItem(CONSENT_KEY));
  if (savedChoice && savedChoice.expiresAt > Date.now()) consentChoice = savedChoice.value;
  else localStorage.removeItem(CONSENT_KEY);
} catch { /* Keep consent for this page session. */ }
let gtmLoading = false;
let gtmReady = false;

function updateGoogleConsent(granted) {
  window.gtag("consent", "update", {
    analytics_storage: granted ? "granted" : "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    functionality_storage: "denied",
    personalization_storage: "denied",
    security_storage: "granted",
  });
}

function loadGtm() {
  if (gtmLoading || !/^GTM-[A-Z0-9]+$/.test(GTM_ID)) return false;
  gtmLoading = true;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtm.js?id=" + encodeURIComponent(GTM_ID);
  script.dataset.amrGtm = "true";
  script.dataset.gtmStatus = "loading";
  window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
  script.addEventListener("load", () => {
    gtmReady = true;
    script.dataset.gtmStatus = "loaded";
    trackAnalytics("catalog_access");
  }, { once: true });
  script.addEventListener("error", () => {
    gtmLoading = false;
    script.dataset.gtmStatus = "error";
  }, { once: true });
  document.head.append(script);
  return true;
}

function clearAnalyticsCookies() {
  const names = document.cookie.split(";").map((part) => part.split("=")[0].trim())
    .filter((name) => /^_(?:ga(?:_|$)|gid$|gat|gcl|gac|gcl_au$)/i.test(name));
  const paths = new Set(["/"]);
  const segments = location.pathname.split("/").filter(Boolean);
  let currentPath = "";
  for (const segment of segments) {
    currentPath += "/" + segment;
    paths.add(currentPath);
  }
  for (const name of names) {
    for (const path of paths) {
      document.cookie = `${name}=; Max-Age=0; Path=${path}; SameSite=Lax; Secure`;
    }
  }
}

function safeEventParams(name, params) {
  const allowed = allowedEventParams[name];
  if (!allowed) return null;
  const safe = {};
  for (const key of allowed) {
    const value = params[key];
    if (typeof value === "string" && value.length <= 40) {
      if (key === "region") safe[key] = knownRegions.has(value) ? value : "other";
      else if (key === "property_type") safe[key] = knownPropertyTypes.has(value) ? value : "other";
      else if (key === "price_band" && /^(unspecified|under_100|100_199|200_349|350_plus)$/.test(value)) safe[key] = value;
      else if (key === "price_period" && /^(week|month)$/.test(value)) safe[key] = value;
      else if (key === "location_type" && /^(postcode_or_area)$/.test(value)) safe[key] = value;
      else if (key === "source" && /^(header|search|comparison)$/.test(value)) safe[key] = value;
    } else if (key === "item_count" && Number.isInteger(value) && value >= 2 && value <= 3) {
      safe[key] = value;
    }
  }
  return safe;
}

export function trackAnalytics(name, params = {}) {
  if (consentChoice !== "accepted") return false;
  const safe = safeEventParams(name, params);
  if (!safe) return false;
  window.dataLayer.push({ event: name, ...safe });
  return true;
}

export function hasAnalyticsConsent() {
  return consentChoice === "accepted";
}

function applyChoice(choice) {
  consentChoice = choice;
  try { localStorage.setItem(CONSENT_KEY, JSON.stringify({ value: choice, expiresAt: Date.now() + 180 * 24 * 60 * 60 * 1000 })); } catch { /* Keep consent for this page session. */ }
  updateGoogleConsent(choice === "accepted");
  const banner = document.querySelector("#cookie-consent");
  banner.hidden = true;
  if (choice === "accepted") {
    if (!gtmReady && !gtmLoading && !loadGtm()) console.warn("O contêiner GTM ainda não foi configurado.");
    else if (gtmLoading && !document.querySelector('script[data-amr-gtm="true"]')) loadGtm();
    if (gtmReady) trackAnalytics("catalog_access");
    document.dispatchEvent(new CustomEvent("amr:analytics-consent"));
  } else {
    clearAnalyticsCookies();
  }
}

export function initializePrivacyControls() {
  const banner = document.querySelector("#cookie-consent");
  document.querySelector("#cookie-preferences").addEventListener("click", () => { banner.hidden = false; });
  document.querySelector("#reject-analytics").addEventListener("click", () => applyChoice("rejected"));
  document.querySelector("#accept-analytics").addEventListener("click", () => applyChoice("accepted"));

  if (consentChoice === "accepted") {
    updateGoogleConsent(true);
    loadGtm();
  } else {
    consentChoice = consentChoice === "rejected" ? "rejected" : null;
    updateGoogleConsent(false);
    banner.hidden = false;
  }
}

export function priceBand(minimum, maximum) {
  const amount = maximum ?? minimum;
  if (amount == null || !Number.isFinite(amount)) return "unspecified";
  if (amount < 100) return "under_100";
  if (amount < 200) return "100_199";
  if (amount < 350) return "200_349";
  return "350_plus";
}
