/**
 * Lightweight Google Analytics 4 (GA4) integration for Surf Aotearoa VR.
 * Reads VITE_GA_MEASUREMENT_ID at build time (set via GitHub Actions Variable GA_MEASUREMENT_ID).
 * No-ops gracefully when no Measurement ID is configured.
 */

const MEASUREMENT_ID = (import.meta.env.VITE_GA_MEASUREMENT_ID || '').trim();
let initialized = false;

export function initAnalytics() {
  if (!MEASUREMENT_ID || initialized || typeof window === 'undefined') {
    return false;
  }

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };

  window.gtag('js', new Date());
  window.gtag('config', MEASUREMENT_ID, {
    page_title: 'Surf Aotearoa VR',
    send_page_view: true,
  });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(MEASUREMENT_ID)}`;
  document.head.appendChild(script);

  initialized = true;
  return true;
}

export function trackEvent(eventName, params = {}) {
  if (!initialized || typeof window.gtag !== 'function') return;
  window.gtag('event', eventName, params);
}
