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

/**
 * Best-effort WebXR headset & controller identification using:
 * 1. User-Agent hints (Quest 3S/3/2/Pro, Pico, Vision Pro)
 * 2. WebXR inputSource controller profiles (meta-quest-touch-plus, oculus-touch-v3, pico-4, valve-index, etc.)
 * 3. WebGL GPU renderer (Adreno 650 = Quest 2, Adreno 740 = Quest 3/3S, desktop GPU = PCVR)
 */
export function detectVrHeadset(session, gl = null) {
  if (typeof navigator === 'undefined') return 'Unknown VR';
  const ua = navigator.userAgent || '';

  const profiles = [];
  if (session && session.inputSources) {
    for (const src of session.inputSources) {
      if (Array.isArray(src.profiles)) profiles.push(...src.profiles);
    }
  }
  const profStr = profiles.join(' ').toLowerCase();

  let gpu = '';
  if (gl) {
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) gpu = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      else gpu = String(gl.getParameter(gl.RENDERER) || '');
    } catch {
      gpu = '';
    }
  }
  const gpuLow = gpu.toLowerCase();
  const isMobileVr = /android|oculusbrowser|quest|pico|wolvic/i.test(ua) || /adreno|mali/i.test(gpuLow);

  // 1. Standalone Meta Quest family
  if (/quest\s*3s/i.test(ua)) return 'Meta Quest 3S';
  if (/quest\s*3/i.test(ua)) return 'Meta Quest 3';
  if (/quest\s*pro/i.test(ua)) return 'Meta Quest Pro';
  if (/quest\s*2/i.test(ua)) return 'Meta Quest 2';

  if (isMobileVr && /meta-quest-touch-pro/.test(profStr)) return 'Meta Quest Pro';
  if (isMobileVr && /meta-quest-touch-plus/.test(profStr)) {
    return /adreno.*740/i.test(gpuLow) ? 'Meta Quest 3 / 3S' : 'Meta Quest 3 / 3S';
  }
  if (isMobileVr && /oculus-touch-v3/.test(profStr)) return 'Meta Quest 2';
  if (isMobileVr && /oculus-touch-v2/.test(profStr)) return 'Meta Quest 1';

  if (/oculusbrowser|quest/i.test(ua)) {
    if (/adreno.*740/i.test(gpuLow)) return 'Meta Quest 3 / 3S';
    if (/adreno.*650/i.test(gpuLow)) return 'Meta Quest 2';
    return 'Meta Quest';
  }

  // 2. PICO / Vision Pro / Other standalone
  if (/pico\s*4/i.test(ua) || /pico-4/.test(profStr)) return 'PICO 4';
  if (/pico/i.test(ua) || /pico/.test(profStr)) return 'PICO VR';
  if (/vision\s*pro|apple\s*vision/i.test(ua)) return 'Apple Vision Pro';

  // 3. Desktop PCVR headsets (via controller profile)
  if (/valve-index/.test(profStr)) return 'PCVR (Valve Index)';
  if (/htc-vive|vive-/.test(profStr)) return 'PCVR (HTC Vive)';
  if (/windows-mixed-reality|hp-mixed-reality/.test(profStr)) return 'PCVR (WMR / Reverb)';
  if (/meta-quest-touch-plus/.test(profStr)) return 'PCVR (Quest 3/3S Link)';
  if (/oculus-touch-v3/.test(profStr)) return 'PCVR (Quest 2 Link)';
  if (/oculus-touch/.test(profStr)) return 'PCVR (Oculus / Quest Link)';
  if (/pico/.test(profStr)) return 'PCVR (PICO Streaming)';

  if (!isMobileVr && gpuLow) return 'PCVR (Other)';
  return 'Other WebXR Headset';
}
