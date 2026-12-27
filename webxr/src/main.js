import * as THREE from 'three';
import { GameSettings } from './gameSettings.js';
import { WaveField } from './waveField.js';
import { OceanMesh } from './oceanMesh.js';
import { CoastalEnvironment } from './coastalEnv.js';
import { SupBoard } from './supBoard.js';
import { XRSupRig } from './xrRig.js';
import { BoardHud } from './boardHud.js';
import { CoastalAudio } from './coastalAudio.js';
import { inkSharedUniforms } from './inkMaterial.js';
import { initAnalytics, trackEvent, detectVrHeadset } from './analytics.js';

initAnalytics();

const settings = new GameSettings();
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf4f5f0);

const camera = new THREE.PerspectiveCamera(76, window.innerWidth / window.innerHeight, 0.05, 450);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.NoToneMapping;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.appendChild(renderer.domElement);

// Build synchronized coastal surf world & player systems
const waveField = new WaveField(settings);
const oceanMesh = new OceanMesh(waveField, settings);
const coastalEnv = new CoastalEnvironment(waveField, settings);
const supBoard = new SupBoard(waveField, coastalEnv, settings);
const boardHud = new BoardHud(supBoard, settings);
const xrRig = new XRSupRig(renderer, camera, supBoard, boardHud, settings);
const coastalAudio = new CoastalAudio();

scene.add(coastalEnv.group);
scene.add(oceanMesh.group);
scene.add(supBoard.group);
scene.add(boardHud.group);
scene.add(xrRig.originGroup);

const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
let detectedVrHeadset = 'none';
function getDeviceMode() {
  if (settings.isVrActive) return 'vr';
  return isTouchDevice ? 'tablet' : 'desktop';
}

// Wire feedback hooks & GA4 gameplay telemetry
supBoard.onWaveCaught = () => {
  const msg = settings.getBarrelIntensity() > 0.25
    ? 'DROP-IN! CARVE HIGH INTO THE BARREL ->'
    : 'DROP-IN! CARVE THE CLEAN WALL ->';
  boardHud.showToast(msg, 2.4);
  xrRig.pulseBothHaptics(0.42, 90);
  coastalAudio.triggerSplash(0.75);
  trackEvent('wave_caught', {
    wave_preset: settings.getWavePresetName(),
    break_direction: settings.breakDirection > 0 ? 'right' : 'left',
    vr_active: settings.isVrActive,
    device_mode: getDeviceMode(),
    vr_headset: settings.isVrActive ? detectedVrHeadset : 'none',
    waves_caught: settings.wavesCaught,
  });
};
supBoard.onBarrelEntered = () => {
  boardHud.showToast('IN THE BARREL!! HOLD YOUR LINE!', 2.2);
  xrRig.pulseBothHaptics(0.35, 140);
  trackEvent('barrel_entered', {
    wave_preset: settings.getWavePresetName(),
    vr_active: settings.isVrActive,
    device_mode: getDeviceMode(),
    vr_headset: settings.isVrActive ? detectedVrHeadset : 'none',
  });
};
supBoard.onBarrelExited = (tubeDur) => {
  boardHud.showToast(`SPIT OUT! ${tubeDur.toFixed(1)}s TUBE RIDE!`, 2.6);
  xrRig.pulseBothHaptics(0.50, 120);
  trackEvent('tube_ride', {
    tube_time_s: Number(tubeDur.toFixed(1)),
    best_tube_s: Number(settings.bestTubeTime.toFixed(1)),
    tubes_completed: settings.tubesCompleted,
    wave_preset: settings.getWavePresetName(),
    vr_active: settings.isVrActive,
    device_mode: getDeviceMode(),
    vr_headset: settings.isVrActive ? detectedVrHeadset : 'none',
  });
};
supBoard.onFoamCurtainHit = () => {
  xrRig.pulseBothHaptics(0.32, 85);
  coastalAudio.triggerSplash(0.45);
};
supBoard.onWipedOut = (reason = 'wave') => {
  if (reason === 'rock') {
    boardHud.showToast('HIT THE ROCKS! WIPEOUT — HEADING OUT THE BACK...', 2.0);
    xrRig.pulseBothHaptics(1.0, 240);
  } else {
    boardHud.showToast('WIPEOUT — HEADING OUT THE BACK...', 1.8);
    xrRig.pulseBothHaptics(0.75, 180);
  }
  coastalAudio.triggerSplash(1.0);
  trackEvent('wipeout', {
    reason,
    wave_preset: settings.getWavePresetName(),
    device_mode: getDeviceMode(),
    vr_headset: settings.isVrActive ? detectedVrHeadset : 'none',
    ride_time_s: Number(settings.currentRideTime.toFixed(1)),
    top_speed_kmh: Number((settings.topSpeedMps * 3.6).toFixed(1)),
  });
};
supBoard.onReset = () => {
  boardHud.showToast('OUT THE BACK — NEXT SET INCOMING', 2.0);
};
supBoard.onBuoyBounce = (impactSpeed = 4.0) => {
  const strength = Math.min(1.0, Math.max(0.75, impactSpeed / 6.0));
  xrRig.pulseBothHaptics(strength, 175);
  if (coastalAudio.triggerBuoyThud) coastalAudio.triggerBuoyThud(strength);
  else coastalAudio.triggerSplash(0.90);
  boardHud.showToast('THUD! BOUNCED OFF THE CHANNEL BUOY', 1.6);
};

boardHud.showToast('SPREAD ARMS — TILT HANDS VS HORIZON TO CARVE', 4.0);

// --- Landing Overlay, Sound Toggle & WebXR Session Management ---
const overlay = document.getElementById('overlay');
const vrStatus = document.getElementById('vr-status');
const btnEnterVr = document.getElementById('btn-enter-vr');
const btnDesktop = document.getElementById('btn-desktop');
const floatingBar = document.getElementById('floating-bar');
const btnReenterVr = document.getElementById('btn-reenter-vr');
const btnWave = document.getElementById('btn-wave');
const btnSound = document.getElementById('btn-sound');
const btnLineup = document.getElementById('btn-lineup');
const btnMenu = document.getElementById('btn-menu');
const touchControls = document.getElementById('touch-controls');
const carvePad = document.getElementById('carve-pad');
const carveKnob = document.getElementById('carve-knob');

let prevWavePresetIndex = settings.wavePresetIndex;
let prevSoundEnabled = settings.soundEnabled;

function syncUIWithSettings() {
  coastalAudio.setEnabled(settings.soundEnabled);
  if (btnSound) btnSound.textContent = settings.soundEnabled ? 'Sound: ON' : 'Sound: OFF';
  if (btnWave) btnWave.textContent = `Wave: ${settings.getWavePresetName()}`;

  if (settings.wavePresetIndex !== prevWavePresetIndex) {
    prevWavePresetIndex = settings.wavePresetIndex;
    trackEvent('wave_preset_changed', {
      wave_preset: settings.getWavePresetName(),
      device_mode: getDeviceMode(),
    });
  }
  if (settings.soundEnabled !== prevSoundEnabled) {
    prevSoundEnabled = settings.soundEnabled;
    trackEvent('sound_toggled', {
      sound_enabled: settings.soundEnabled,
      device_mode: getDeviceMode(),
    });
  }
}
settings.onChange(syncUIWithSettings);
syncUIWithSettings();

if (btnWave) btnWave.addEventListener('click', () => settings.cycleWavePreset());
if (btnSound) btnSound.addEventListener('click', () => settings.toggleSound());

function updateCarveFromClientX(clientX) {
  if (!carvePad || !carveKnob) return;
  const rect = carvePad.getBoundingClientRect();
  const norm = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
  xrRig.touchCarveInput = norm;
  carveKnob.style.left = `${50 + norm * 42}%`;
}

function resetTouchCarve() {
  xrRig.touchCarveInput = 0.0;
  if (carveKnob) carveKnob.style.left = '50%';
}

if (carvePad) {
  let activePointerId = null;
  carvePad.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    activePointerId = e.pointerId;
    carvePad.setPointerCapture(e.pointerId);
    updateCarveFromClientX(e.clientX);
  });
  carvePad.addEventListener('pointermove', (e) => {
    if (e.pointerId !== activePointerId) return;
    e.stopPropagation();
    updateCarveFromClientX(e.clientX);
  });
  const endDrag = (e) => {
    if (e.pointerId !== activePointerId) return;
    activePointerId = null;
    resetTouchCarve();
  };
  carvePad.addEventListener('pointerup', endDrag);
  carvePad.addEventListener('pointercancel', endDrag);
}

let vrSupported = false;

async function checkWebXR() {
  if (!('xr' in navigator)) {
    vrStatus.textContent = 'WebXR not detected — play right here on Tablet/Desktop, or open in a VR headset browser.';
    return;
  }
  try {
    vrSupported = await navigator.xr.isSessionSupported('immersive-vr');
    if (vrSupported) {
      vrStatus.textContent = 'VR headset ready!';
      btnEnterVr.disabled = false;
      btnReenterVr.style.display = 'inline-block';
    } else {
      vrStatus.textContent = 'No VR headset active — tap below to play on Tablet / Desktop, or open in VR.';
    }
  } catch (err) {
    vrStatus.textContent = `WebXR check note: ${err.message}`;
  }
}

async function startVRSession() {
  coastalAudio.start();
  try {
    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor'],
    });
    await renderer.xr.setSession(session);
    overlay.classList.add('hidden');
    floatingBar.classList.remove('visible');
    if (touchControls) touchControls.classList.remove('visible');
    boardHud.showToast('SPREAD ARMS — TILT HANDS VS HORIZON TO CARVE', 4.2);

    const gl = renderer.getContext();
    detectedVrHeadset = detectVrHeadset(session, gl);
    const refreshHeadset = () => {
      detectedVrHeadset = detectVrHeadset(session, gl);
    };
    session.addEventListener('inputsourceschange', refreshHeadset);

    // Wait briefly for controller profiles if inputSources aren't populated yet
    if (!session.inputSources || session.inputSources.length === 0) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      refreshHeadset();
    }

    trackEvent('vr_session_start', {
      wave_preset: settings.getWavePresetName(),
      vr_headset: detectedVrHeadset,
    });
    session.addEventListener('end', () => {
      overlay.classList.remove('hidden');
      trackEvent('vr_session_end', {
        vr_headset: detectedVrHeadset,
        waves_caught: settings.wavesCaught,
        tubes_completed: settings.tubesCompleted,
        best_tube_s: Number(settings.bestTubeTime.toFixed(1)),
        best_ride_s: Number(settings.bestRideTime.toFixed(1)),
        top_speed_kmh: Number((settings.topSpeedMps * 3.6).toFixed(1)),
      });
    });
  } catch (err) {
    vrStatus.textContent = `Could not start VR session: ${err.message}`;
  }
}

btnEnterVr.addEventListener('click', startVRSession);
btnReenterVr.addEventListener('click', startVRSession);
btnDesktop.addEventListener('click', () => {
  coastalAudio.start();
  overlay.classList.add('hidden');
  floatingBar.classList.add('visible');
  if (isTouchDevice && touchControls) {
    touchControls.classList.add('visible');
  }
  trackEvent(isTouchDevice ? 'tablet_session_start' : 'desktop_preview_start', { wave_preset: settings.getWavePresetName() });
});
btnLineup.addEventListener('click', () => supBoard.resetToLineup());
btnMenu.addEventListener('click', () => boardHud.toggleMenu());

// --- FormGate Feedback Modal (fg_site_9adf9339 + Cloudflare Turnstile) ---
const FORMGATE_ENDPOINT = 'https://formgate-worker.formgate-worker.workers.dev/submit';
const FORMGATE_SITE_KEY = 'fg_site_9adf9339';
const TURNSTILE_SITE_KEY = '0x4AAAAAAGXxYi45DsrmvA7Y';

const feedbackModal = document.getElementById('feedback-modal');
const btnOpenFeedback = document.getElementById('btn-open-feedback');
const btnCloseFeedback = document.getElementById('btn-close-feedback');
const feedbackForm = document.getElementById('feedback-form');
const fbTurnstileEl = document.getElementById('fb-turnstile');
const fbSubmitBtn = document.getElementById('fb-submit');
const fbStatusEl = document.getElementById('fb-status');

let turnstileWidgetId = null;

function ensureTurnstileRendered() {
  if (turnstileWidgetId !== null || !fbTurnstileEl) return;
  if (window.turnstile && typeof window.turnstile.render === 'function') {
    turnstileWidgetId = window.turnstile.render(fbTurnstileEl, {
      sitekey: TURNSTILE_SITE_KEY,
      theme: 'light',
    });
  } else {
    setTimeout(ensureTurnstileRendered, 250);
  }
}

function setFbStatus(type, msg) {
  if (!fbStatusEl) return;
  fbStatusEl.className = `fb-status visible ${type}`;
  fbStatusEl.textContent = msg;
}

if (btnOpenFeedback && feedbackModal) {
  btnOpenFeedback.addEventListener('click', () => {
    feedbackModal.classList.add('open');
    ensureTurnstileRendered();
  });
}
if (btnCloseFeedback && feedbackModal) {
  btnCloseFeedback.addEventListener('click', () => {
    feedbackModal.classList.remove('open');
  });
}
if (feedbackModal) {
  feedbackModal.addEventListener('click', (e) => {
    if (e.target === feedbackModal) feedbackModal.classList.remove('open');
  });
}
if (feedbackForm) {
  feedbackForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData(feedbackForm);
    const name = String(formData.get('name') || '').trim();
    const email = String(formData.get('email') || '').trim();
    const headset = String(formData.get('headset') || '').trim();
    const message = String(formData.get('message') || '').trim();
    const website = String(formData.get('website') || '').trim();
    const token =
      (window.turnstile && turnstileWidgetId !== null && window.turnstile.getResponse(turnstileWidgetId)) ||
      String(formData.get('cf-turnstile-response') || '');

    if (!name || !email || !message) {
      setFbStatus('error', 'Please fill in your name, email, and message.');
      return;
    }
    if (!token) {
      setFbStatus('error', 'Please complete the quick verification check first.');
      return;
    }

    if (fbSubmitBtn) {
      fbSubmitBtn.disabled = true;
      fbSubmitBtn.textContent = 'Sending…';
    }
    setFbStatus('success', 'Sending your feedback…');

    try {
      const resp = await fetch(FORMGATE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          site_key: FORMGATE_SITE_KEY,
          turnstile_token: token,
          subject: 'Surf Aotearoa VR Feedback',
          name,
          email,
          headset,
          message,
          website,
        }),
      });
      const result = await resp.json();
      if (resp.ok && result.ok) {
        setFbStatus('success', result.message || 'Thanks! Your feedback has been sent to Guy.');
        feedbackForm.reset();
        if (window.turnstile && turnstileWidgetId !== null) window.turnstile.reset(turnstileWidgetId);
        trackEvent('feedback_submitted', { headset, device_mode: getDeviceMode() });
      } else {
        const fieldMsg = result.fields ? Object.values(result.fields).join(' ') : '';
        setFbStatus('error', fieldMsg || result.error || 'Could not send feedback. Please try again.');
        if (result.turnstile_reset && window.turnstile && turnstileWidgetId !== null) {
          window.turnstile.reset(turnstileWidgetId);
        }
      }
    } catch {
      setFbStatus('error', 'Could not reach the server. Please check your connection and try again.');
    } finally {
      if (fbSubmitBtn) {
        fbSubmitBtn.disabled = false;
        fbSubmitBtn.textContent = 'Send Feedback';
      }
    }
  });
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

checkWebXR();

// --- Fixed-Timestep Physics Loop (72Hz) ---
const FIXED_DT = 1.0 / 72.0;
let accumulator = 0.0;
let prevTimeMs = performance.now();

renderer.setAnimationLoop((nowMs) => {
  const frameDt = Math.min((nowMs - prevTimeMs) / 1000, 0.05);
  prevTimeMs = nowMs;

  if (frameDt > 0.0) {
    accumulator += frameDt;
    let steps = 0;
    while (accumulator >= FIXED_DT && steps < 4) {
      waveField.step(FIXED_DT);
      supBoard.step(FIXED_DT);
      xrRig.step(FIXED_DT);
      accumulator -= FIXED_DT;
      steps++;
    }

    inkSharedUniforms.u_time.value = waveField.simTime;
    inkSharedUniforms.u_base_height.value = waveField.baseWaveHeight * waveField.heightScale;
    coastalEnv.update(waveField.simTime);
    oceanMesh.update(frameDt, supBoard.position);
    boardHud.update(frameDt);
    coastalAudio.update(frameDt, supBoard.velocity.length(), supBoard.isRidingWave, supBoard.isInBarrel);
  }

  renderer.render(scene, camera);
});
