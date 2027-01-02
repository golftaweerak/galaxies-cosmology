/**
 * Galaxies & Cosmology Lab — Main App Controller (v1 Flagship)
 * Strict On-Demand rAF (IdleRAF = 0 when paused), ?embed=1 boots in 2D Diagram (0 WebGL),
 * 4-arg exportDiagramPng adapter, scoped Quiz Bridge + notifyReady() + touchOrbit,
 * 8 Auto-Checked Missions (0/8 initial), 2-way MissionHud <-> MechBar exclusion,
 * click-any-galaxy observer shift (2A), throttled aria-live DOM updates, keyboard & compare-pane scoping.
 */

import { HUBBLE_TYPES, applyTurntableDrag, inferHubbleTypeFromParams, solveGalaxyMorphology, solveRotationCurvePoint } from './core/physics-galaxies.js?v=5';
import { solveHubbleRedshift, solveComovingLattice } from './core/physics-hubble.js?v=5';
import { COSMO_PRESETS, integrateScaleFactorHistory, solveCosmologyState, solveCosmicEpoch, solveCmbBlackbody } from './core/physics-cosmology.js?v=5';
import {
  GC_BRIDGE_SCHEMA,
  QUICK_SCENARIOS,
  GLOSSARY_TERMS,
  getActiveParamSubview,
  computeDynamicMechanismSummary
} from './core/scenarios.js?v=5';
import {
  createInitialState,
  LAB_MISSIONS,
  canUnlockMissionSolve,
  evaluateMission
} from './core/missions.js?v=5';
import { renderDiagram2D, hitTestLattice2D, hitTestTuningFork, setDiagram2DRedrawCallback } from './render/diagram-2d.js?v=5';
import {
  renderCosmology3D,
  hideCosmologyCallouts,
  setCosmology3DRedrawCallback,
  projectLatticeHitTargets,
  disposeCosmology3D
} from './render/diorama-cosmology-3d.js?v=5';
import { renderMiniChart } from './render/mini-chart.js?v=5';
import { renderLiveCharts } from './render/charts.js?v=5';
import { renderStaticMath, texToHtml } from '../share/math-core.js?v=13';
import { parseSimBridgeParams } from '../share/sim-bridge.js?v=13';
import { attachSharedLabControls, initPhysicsGoldenUx, syncCameraHintTip } from '../share/physics-lab-shell.js?v=13';
import { applyExternalThemeSync } from '../share/aurora-sidebar.js?v=13';
import { onWebGLContextChange } from '../share/realworld/diorama-core.js?v=13';
import {
  registerLabMissions,
  recordMissionComplete,
  markMissionAssisted,
  clearMissionAssisted,
  isMissionAssisted,
  recordSimInteract,
  bindSimInteractListeners
} from '../share/sim-gamification.js?v=13';

const LAB_KEY = 'galaxies-cosmology';
const STANDALONE_URL = 'https://golftaweerak.github.io/galaxies-cosmology/';
const MISSIONS_DONE_KEY = 'gc_missions_done_v1';
const TIP_KEY = 'gc_tip_dismissed_v1';
const SPEEDS = [0.25, 0.5, 1, 2];

const SUB_VIEWS = {
  mode1: [
    { key: '1A', label: 'สัณฐานกาแล็กซี' },
    { key: '1B', label: 'กลดสสารมืด' }
  ],
  mode2: [
    { key: '2A', label: 'เอกภพไร้ศูนย์กลาง' },
    { key: '2B', label: 'สเปกตรัม & ฮับเบิล' }
  ],
  mode3: [
    { key: '3A', label: 'เส้นเวลาเอกภพ' },
    { key: '3B', label: 'ทรงกลมฟ้า CMB' }
  ],
  mode4: [
    { key: '4A', label: 'ความโค้งอวกาศ' },
    { key: '4B', label: 'สมการฟรีดแมนน์' }
  ]
};

function isDarkMode() {
  const root = document.documentElement;
  return root.classList.contains('dark')
    || root.getAttribute('data-color-mode') === 'dark'
    || root.getAttribute('data-theme') === 'dark';
}

function syncThemeMeta() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDarkMode() ? '#060b19' : '#eef2f9');
}

export function initGalaxiesCosmologyApp({ initAuroraSidebar, toggleColorMode }) {
  if (document.documentElement.getAttribute('data-theme') === 'night-vision') {
    document.documentElement.removeAttribute('data-theme');
  }

  const state = createInitialState();
  const parsedBridge = parseSimBridgeParams(window.location.search, { ...GC_BRIDGE_SCHEMA, speeds: SPEEDS });
  const isEmbed = parsedBridge.isEmbed;
  if (parsedBridge.meta.preset) {
    const sc = QUICK_SCENARIOS.find((x) => x.id === parsedBridge.meta.preset);
    if (sc?.patch) Object.assign(state, sc.patch);
  }
  Object.assign(state, parsedBridge.patch);
  if (isEmbed && !parsedBridge.meta.explicitView) {
    state.viewMode = 'diagram';
  }
  if (parsedBridge.meta.mechOverride !== null) {
    state.layers.showMechBar = parsedBridge.meta.mechOverride;
  }
  if (parsedBridge.meta.chart) {
    state.activeMode = 'charts';
  }
  if (parsedBridge.meta.theme || parsedBridge.meta.shop) {
    applyExternalThemeSync({ colorMode: parsedBridge.meta.theme, shopTheme: parsedBridge.meta.shop });
  }
  syncThemeMeta();

  const cam = { yawDeg: 28, pitchDeg: 38, zoom: 1.0 };
  let activeMissionId = null;
  let missionAttempts = 0;
  let missionHintViewed = false;
  let lastLiveDomMs = 0;
  let lastMechSig = '';
  let lastMissionSig = '';
  let completedMissions = new Set();
  try {
    const saved = JSON.parse(localStorage.getItem(MISSIONS_DONE_KEY) || '[]');
    if (Array.isArray(saved)) completedMissions = new Set(saved);
  } catch { /* ignore */ }
  const saveMissions = () => {
    try { localStorage.setItem(MISSIONS_DONE_KEY, JSON.stringify([...completedMissions])); } catch { /* ignore */ }
  };

  initAuroraSidebar?.({
    sidebarId: 'controlSidebar',
    toggleBtnId: 'ggSidebarToggleBtn',
    closeBtnId: 'ggSidebarCloseBtn',
    defaultOpenDesktop: !isEmbed,
    currentLab: LAB_KEY
  });

  registerLabMissions(LAB_KEY, LAB_MISSIONS.length);
  bindSimInteractListeners(LAB_KEY);

  const goldenUx = initPhysicsGoldenUx({
    storageKey: 'gc_show_all_params_v1',
    glossaryTerms: GLOSSARY_TERMS,
    sidebarId: 'controlSidebar',
    popoverId: 'gcTermPopover',
    showAllId: 'chkShowAllParams',
    chartsSheetBtnId: 'gcChartsSheetBtn',
    onBeforeOpenSheet: () => {
      if (quickBarOpen) setQuickBarOpen(false);
    }
  });

  const canvas = document.getElementById('gcCanvas');
  const ctx = canvas?.getContext('2d');
  const panelStage = document.getElementById('panelStage');
  const panelCharts = document.getElementById('panelCharts');
  const subViewBar = document.getElementById('gcSubViewBar');
  const stageTop = document.querySelector('.pl-stage-top');
  const mechBar = document.getElementById('gcMechanismBar');
  const tipEl = document.getElementById('gcFirstTimeTip');
  const displayPop = document.getElementById('gcDisplayPopover');
  const displayBtn = document.getElementById('gcDisplayBtn');
  const playBtn = document.getElementById('gcPlayBtn');
  const speedBtn = document.getElementById('gcSpeedBtn');
  const dockStatus = document.getElementById('gcDockStatus');
  const miniCard = document.getElementById('gcMiniChartCard');
  const miniCanvas = document.getElementById('gcMiniChartCanvas');
  const splitBtn = document.getElementById('gcSplitBtn');
  const quickWrap = document.getElementById('gcQuickWrap');
  const quickBar = document.getElementById('gcQuickBar');
  const quickToggleBtn = document.getElementById('gcQuickToggleBtn');

  let webglFellBack = false;
  let rafId = 0;
  let dampRafId = 0;
  let lastFrameMs = 0;
  let dampLastMs = 0;
  let velYaw = 0;
  let velPitch = 0;
  let quickBarOpen = false;
  let cachedW = 0;
  let cachedH = 0;
  let miniUserToggled = false;
  let sharedControls = null;

  const syncStageTopOffset = () => {
    if (!stageTop || !panelStage) return;
    const h = Math.round(stageTop.getBoundingClientRect().height || 56);
    panelStage.style.setProperty('--gc-stage-top-h', `${Math.max(58, h + 14)}px`);
  };

  const syncMiniCollapseLabel = () => {
    const btn = document.getElementById('gcMiniCollapseBtn');
    if (btn && miniCard) {
      const collapsed = miniCard.classList.contains('is-collapsed');
      btn.textContent = collapsed ? 'กราฟ' : 'พับ';
      btn.setAttribute('aria-expanded', String(!collapsed));
    }
  };
  const syncMiniCollapseForViewport = () => {
    if (!miniCard || miniUserToggled) return;
    const sub = getActiveParamSubview(state);
    const hasInset = ['1A', '2B', '3B', '4B'].includes(sub);
    if (hasInset || window.innerWidth < 1024 || window.innerHeight < 760) {
      miniCard.classList.add('is-collapsed');
    } else {
      miniCard.classList.remove('is-collapsed');
    }
    syncMiniCollapseLabel();
  };
  syncMiniCollapseForViewport();

  const syncAllSliderFills = () => {
    document.querySelectorAll('#controlSidebar input[type="range"], #gcQuickBar input[type="range"]').forEach((el) => {
      const min = Number(el.min || 0);
      const max = Number(el.max || 100);
      const val = Number(el.value || 0);
      const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
      el.style.setProperty('--gg-slider-pct', `${pct.toFixed(1)}%`);
    });
  };

  const syncLayerCheckboxes = () => {
    const pairs = [
      ['chkShowHalo', 'popShowHalo', Boolean(state.layers.showHalo)],
      ['chkShowVectors', 'popShowVectors', Boolean(state.layers.showVectors)],
      ['chkShowLabels', 'popShowLabels', Boolean(state.layers.showLabels)],
      ['chkShowMechBar', 'popShowMechBar', Boolean(state.layers.showMechBar)]
    ];
    for (const [id1, id2, val] of pairs) {
      const a = document.getElementById(id1);
      const b = document.getElementById(id2);
      if (a) a.checked = val;
      if (b) b.checked = val;
    }
    const tb = document.getElementById('gcMechToggleBtn');
    if (tb) tb.setAttribute('aria-pressed', String(state.layers.showMechBar));
  };

  const measureStageHudAvoidRects = () => {
    if (!canvas) return [];
    const cRect = canvas.getBoundingClientRect();
    const out = [];
    const sels = ['#gcMechanismBar', '#gcMissionHud', '#gcMiniChartCard', '#gcControlDock', '#gcQuickWrap', '.pl-stage-top', '#gcFirstTimeTip'];
    for (const sel of sels) {
      const el = document.querySelector(sel);
      if (!el || el.hidden) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      out.push({ x: r.left - cRect.left, y: r.top - cRect.top, w: r.width, h: r.height });
    }
    return out;
  };

  const invalidateMetrics = () => { cachedW = 0; cachedH = 0; };

  function resizeCanvas() {
    if (!canvas) return { w: 0, h: 0 };
    const r = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(r.width || canvas.clientWidth || 800));
    const h = Math.max(200, Math.round(r.height || canvas.clientHeight || 500));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    cachedW = w;
    cachedH = h;
    syncStageTopOffset();
    return { w, h };
  }

  function apply2DFallbackUi() {
    webglFellBack = true;
    state.viewMode = 'diagram';
    document.documentElement.setAttribute('data-webgl-fallback', 'true');
    document.body.classList.add('is-2d-mode');
    document.body.setAttribute('data-view-mode', 'diagram');
    document.querySelectorAll('[data-view-mode]').forEach((btn) => {
      const m = btn.getAttribute('data-view-mode');
      if (m === '3d' || m === 'compare') {
        btn.disabled = true;
        btn.setAttribute('aria-disabled', 'true');
        btn.classList.remove('is-active');
        btn.setAttribute('aria-pressed', 'false');
      } else {
        btn.classList.add('is-active');
        btn.setAttribute('aria-pressed', 'true');
      }
    });
    document.querySelectorAll('[data-webgl-only], [id^="btnResetCam"]').forEach((b) => { b.hidden = true; });
    const span = document.querySelector('.pl-first-tip > span');
    if (span) span.textContent = 'โหมด Diagram 2 มิติ • ลากสไลเดอร์หรือกดเล่นเพื่อดูการเคลื่อนที่';
  }

  function syncViewModeUi() {
    const is2D = state.viewMode === 'diagram' || webglFellBack;
    document.body.classList.toggle('is-2d-mode', is2D);
    document.body.setAttribute('data-view-mode', state.viewMode);
    document.querySelectorAll('[data-view-mode]').forEach((btn) => {
      const m = btn.getAttribute('data-view-mode');
      if (!webglFellBack) {
        btn.disabled = false;
        btn.removeAttribute('aria-disabled');
      }
      const active = m === state.viewMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    if (!webglFellBack) {
      document.querySelectorAll('[data-webgl-only], [id^="btnResetCam"]').forEach((b) => { b.hidden = is2D; });
    }
    sharedControls?.applyTouchPolicyToCanvas?.(canvas);
    syncCameraHintTip({ state, fellBack: webglFellBack });
    if (is2D) {
      const tipSpan = document.querySelector('.pl-first-tip > span');
      if (tipSpan) tipSpan.textContent = 'โหมด Diagram 2 มิติ • ลากสไลเดอร์หรือกดเล่นเพื่อดูการเคลื่อนที่';
    }
  }

  function renderFrame() {
    const dark = isDarkMode();
    if (state.activeMode === 'charts') {
      hideCosmologyCallouts();
      renderLiveCharts(state, dark);
      return;
    }
    const { w, h } = cachedW > 0 && cachedH > 0 ? { w: cachedW, h: cachedH } : resizeCanvas();
    if (!ctx || w < 100 || h < 80) return;

    window.__ggCanvasOverlayRects = [];
    state._hudAvoidRects = measureStageHudAvoidRects();
    const stRect = stageTop?.getBoundingClientRect?.();
    const cRect = canvas?.getBoundingClientRect?.();
    state._insetTopY = (stRect && cRect && stRect.height > 8) ? Math.max(68, Math.ceil(stRect.bottom - cRect.top) + 10) : 68;
    state._miniChartExpanded = Boolean(miniCard && !miniCard.hidden && !miniCard.classList.contains('is-collapsed') && !isEmbed);

    if (state.viewMode === 'diagram' || webglFellBack) {
      hideCosmologyCallouts();
      renderDiagram2D(ctx, w, h, state, dark);
    } else if (state.viewMode === 'compare') {
      const half = Math.floor(w * 0.5);
      state._suppressRightInsets = true;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, half, h); ctx.clip();
      const res = renderCosmology3D(ctx, half, h, state, cam, dark);
      ctx.restore();
      state._suppressRightInsets = false;
      if (res?.fellBack) {
        hideCosmologyCallouts();
        apply2DFallbackUi();
        renderDiagram2D(ctx, w, h, state, dark);
      } else {
        ctx.save();
        ctx.translate(half, 0);
        ctx.beginPath(); ctx.rect(0, 0, w - half, h); ctx.clip();
        renderDiagram2D(ctx, w - half, h, state, dark, { resetOverlays: false, xOffset: half });
        ctx.restore();
        ctx.strokeStyle = dark ? 'rgba(125,211,252,0.45)' : 'rgba(7,89,133,0.4)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(half, 0); ctx.lineTo(half, h); ctx.stroke();
      }
    } else {
      state._suppressRightInsets = false;
      const res = renderCosmology3D(ctx, w, h, state, cam, dark);
      if (res?.fellBack) {
        hideCosmologyCallouts();
        apply2DFallbackUi();
        renderDiagram2D(ctx, w, h, state, dark);
      }
    }

    if (miniCard && !miniCard.hidden && miniCanvas && !miniCard.classList.contains('is-collapsed')) {
      renderMiniChart(miniCanvas, state, dark);
    }
    if (state.splitActive) {
      renderLiveCharts(state, dark);
    }
  }

  function updateReadoutsAndHud({ fromAnimation = false } = {}) {
    const sub = getActiveParamSubview(state);
    const setVal = (id, text) => { const el = document.getElementById(id); if (el && el.textContent !== text) el.textContent = text; };
    const setHtml = (id, html) => { const el = document.getElementById(id); if (el && el.innerHTML !== html) el.innerHTML = html; };
    const setIn = (id, val) => { const el = document.getElementById(id); if (el && document.activeElement !== el) el.value = String(val); };

    const morph = solveGalaxyMorphology({ hubbleType: state.hubbleType, bulgeFrac: state.bulgeFrac, armPitchDeg: state.armPitchDeg, barStrength: state.barStrength });
    const selHt = document.getElementById('selHubbleType');
    if (selHt) selHt.value = morph.id;
    setIn('slBulge', state.bulgeFrac); setVal('slBulgeVal', `${Math.round(state.bulgeFrac * 100)}%`);
    setIn('slPitch', state.armPitchDeg); setVal('slPitchVal', `${Math.round(state.armPitchDeg)}°`);
    setIn('slBar', state.barStrength); setVal('slBarVal', `${Math.round(state.barStrength * 100)}%`);
    setVal('gc1AReadout', morph.armCount > 0 ? `${morph.id} • กระเปาะกลาง ${Math.round(morph.bulgeFrac * 100)}% • แขน ${Math.round(morph.armPitchDeg)}°` : `${morph.id} • ${morph.family === 'elliptical' ? `ความแป้น ε ≈ ${(morph.ellipticity || 0).toFixed(2)}` : `กระเปาะกลาง ${Math.round(morph.bulgeFrac * 100)}%`}`);

    const dmChk = document.getElementById('chkDarkMatter');
    if (dmChk) dmChk.checked = Boolean(state.includeDarkMatter);
    const rc = solveRotationCurvePoint({ rKpc: state.probeRKpc, diskMass10: state.diskMass10, dmHaloMass12: state.dmHaloMass12, includeDarkMatter: state.includeDarkMatter });
    setIn('slProbeR', state.probeRKpc); setVal('slProbeRVal', `${state.probeRKpc.toFixed(1)} kpc`);
    setIn('slDmMass', state.dmHaloMass12); setVal('slDmMassVal', state.dmHaloMass12.toFixed(2));
    setIn('slDiskMass', state.diskMass10); setVal('slDiskMassVal', state.diskMass10.toFixed(1));
    setVal('gc1BReadout', `v = ${rc.vTotKms.toFixed(0)} km/s • สสารมืด ${Math.round(rc.dmFraction * 100)}%`);

    const lat = solveComovingLattice({ scaleFactorA: state.latticeScaleA, h0: state.h0, observerIdx: state.observerIdx });
    setIn('slLatticeA', state.latticeScaleA); setVal('slLatticeAVal', state.latticeScaleA.toFixed(2));
    setIn('slH02A', state.h0); setVal('slH02AVal', state.h0.toFixed(1));
    setVal('gc2AReadout', `ผู้สังเกต: ${lat.observerLabel} • คลิกกาแล็กซีบนภาพได้`);

    const hb = solveHubbleRedshift({ z: state.redshiftZ, h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL });
    setIn('slRedshiftZ', state.redshiftZ); setVal('slRedshiftZVal', state.redshiftZ.toFixed(2));
    setIn('slH02B', state.h0); setVal('slH02BVal', state.h0.toFixed(1));
    setHtml('gc2BReadout', `<i>d</i><sub>L</sub> = ${Math.round(hb.dLumMpc).toLocaleString()} Mpc • μ = ${hb.muMag.toFixed(1)} mag${hb.isSuperluminal ? ' • <i>v</i> &gt; <i>c</i>' : ''}`);

    const ep = solveCosmicEpoch(state.logTimeSec);
    setIn('slLogTime', state.logTimeSec); setVal('slLogTimeVal', state.logTimeSec.toFixed(2));
    setVal('gc3AReadout', `${ep.epoch.nameTh} • ${ep.epoch.tLabelTh}`);

    const dipChk = document.getElementById('chkDipole');
    if (dipChk) dipChk.checked = Boolean(state.includeDipole);
    const cmb = solveCmbBlackbody({ z: state.cmbZ, includeDipole: state.includeDipole });
    setIn('slCmbZ', state.cmbZ); setVal('slCmbZVal', String(Math.round(state.cmbZ)));
    setHtml('gc3BReadout', `<i>T</i> = ${cmb.tempK.toFixed(cmb.z > 1 ? 0 : 3)} K • ν<sub>peak</sub> ≈ ${Math.round(cmb.freqPeakGHz)} GHz`);

    const cs = solveCosmologyState({ h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL });
    setIn('slOmegaM4A', state.omegaM); setVal('slOmegaM4AVal', state.omegaM.toFixed(2));
    setIn('slOmegaL4A', state.omegaL); setVal('slOmegaL4AVal', state.omegaL.toFixed(2));
    setVal('gc4AReadout', `${cs.curvatureLabelTh} • Σθ = ${cs.triangleSumDeg.toFixed(1)}°`);

    setIn('slOmegaM4B', state.omegaM); setVal('slOmegaM4BVal', state.omegaM.toFixed(2));
    setIn('slOmegaL4B', state.omegaL); setVal('slOmegaL4BVal', state.omegaL.toFixed(2));
    setIn('slTimeFrac', state.cosmicTimeFrac); setVal('slTimeFracVal', `${Math.round(state.cosmicTimeFrac * 100)}%`);
    const hist4B = integrateScaleFactorHistory({ h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL, tSpanFutureGyr: 22, steps: 96 });
    const idx4B = Math.min(hist4B.points.length - 1, Math.max(0, Math.floor((state.cosmicTimeFrac || 0.35) * (hist4B.points.length - 1))));
    const cur4B = hist4B.points[idx4B] || { tGyr: cs.ageGyr, a: 1.0 };
    setHtml('gc4BReadout', `t ≈ ${cur4B.tGyr.toFixed(1)} พันล้านปี • <i>a</i> = ${cur4B.a.toFixed(2)} • <i>q</i><sub>0</sub> = ${cs.q0.toFixed(2)}`);

    document.querySelectorAll('[data-ht-jump]').forEach((b) => b.classList.toggle('is-active', b.getAttribute('data-ht-jump') === state.hubbleType));
    document.querySelectorAll('[data-obs-jump]').forEach((b) => b.classList.toggle('is-active', Number(b.getAttribute('data-obs-jump')) === state.observerIdx));
    document.querySelectorAll('[data-cosmo-preset]').forEach((b) => b.classList.toggle('is-active', b.getAttribute('data-cosmo-preset') === state.cosmoPresetId));
    document.querySelectorAll('[data-cmbz-jump]').forEach((b) => b.classList.toggle('is-active', Math.abs(Number(b.getAttribute('data-cmbz-jump')) - state.cmbZ) < 1));
    {
      const epochBtns = [...document.querySelectorAll('[data-epoch-jump]')];
      let bestBtn = null; let bestDiff = Infinity;
      for (const b of epochBtns) {
        const d = Math.abs(Number(b.getAttribute('data-epoch-jump')) - state.logTimeSec);
        if (d < bestDiff) { bestDiff = d; bestBtn = b; }
      }
      epochBtns.forEach((b) => b.classList.toggle('is-active', b === bestBtn));
    }

    const defHt = HUBBLE_TYPES[state.hubbleType] || HUBBLE_TYPES.Sa;
    goldenUx.syncAdvancedBadges({
      '1A': (Math.abs(state.bulgeFrac - defHt.bulgeFrac) > 0.03 ? 1 : 0) + (Math.abs(state.armPitchDeg - defHt.armPitchDeg) > 1 ? 1 : 0) + (Math.abs(state.barStrength - defHt.barStrength) > 0.08 ? 1 : 0),
      '1B': (Math.abs(state.dmHaloMass12 - 1.1) > 0.08 ? 1 : 0) + (Math.abs(state.diskMass10 - 5.4) > 0.3 ? 1 : 0),
      '2A': Math.abs(state.h0 - 67.4) > 0.5 ? 1 : 0,
      '2B': Math.abs(state.h0 - 67.4) > 0.5 ? 1 : 0,
      '4B': Math.abs(state.cosmicTimeFrac - 0.35) > 0.03 ? 1 : 0
    });

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const allowLiveUpdate = !fromAnimation || (now - lastLiveDomMs >= 180);
    if (allowLiveUpdate) {
      lastLiveDomMs = now;
      const mech = computeDynamicMechanismSummary(state);
      const sig = `${mech.title}|${mech.formulaLatex}|${mech.body}`;
      if (sig !== lastMechSig) {
        lastMechSig = sig;
        setVal('gcMechTitle', mech.title);
        const fEl = document.getElementById('gcMechFormula');
        if (fEl) fEl.innerHTML = texToHtml(mech.formulaLatex, false);
        setVal('gcMechBody', mech.body);
      }
      evaluateActiveMission();
    }

    const missionHudEl = document.getElementById('gcMissionHud');
    const missionOpen = Boolean(activeMissionId && missionHudEl && !missionHudEl.hidden);
    if (mechBar) mechBar.hidden = missionOpen || !state.layers.showMechBar || state.activeMode === 'charts';

    if (quickBarOpen) {
      const qMap = [
        ['qbBulge', 'qbBulgeVal', state.bulgeFrac, (v) => `${Math.round(v * 100)}%`],
        ['qbR', 'qbRVal', state.probeRKpc, (v) => `${v.toFixed(1)} kpc`],
        ['qbA', 'qbAVal', state.latticeScaleA, (v) => v.toFixed(2)],
        ['qbZ', 'qbZVal', state.redshiftZ, (v) => v.toFixed(2)],
        ['qbEp', 'qbEpVal', state.logTimeSec, (v) => v.toFixed(2)],
        ['qbCmbZ', 'qbCmbZVal', state.cmbZ, (v) => String(Math.round(v))],
        ['qbOm', 'qbOmVal', state.omegaM, (v) => v.toFixed(2)]
      ];
      for (const [id, vid, val, fmt] of qMap) {
        const qe = document.getElementById(id);
        if (qe && document.activeElement !== qe) qe.value = String(val);
        const qv = document.getElementById(vid);
        if (qv) qv.textContent = fmt(val);
      }
    }

    syncAllSliderFills();

    if (dockStatus) {
      if (sub === '1A') dockStatus.textContent = morph.family === 'elliptical' ? `${morph.id} • ε ${(morph.ellipticity || 0).toFixed(2)}` : `${morph.id} • กระเปาะกลาง ${Math.round(morph.bulgeFrac * 100)}%`;
      else if (sub === '1B') dockStatus.textContent = `v ${rc.vTotKms.toFixed(0)} km/s • DM ${Math.round(rc.dmFraction * 100)}%`;
      else if (sub === '2A') dockStatus.textContent = `a ${lat.scaleFactorA.toFixed(2)} • จุด #${lat.observerIdx}`;
      else if (sub === '2B') dockStatus.textContent = `z ${hb.z.toFixed(2)} • dʟ ${Math.round(hb.dLumMpc)} Mpc`;
      else if (sub === '3A') dockStatus.textContent = `${ep.epoch.tLabelTh} • ${ep.epoch.nameTh}`;
      else if (sub === '3B') dockStatus.textContent = `T ${cmb.tempK.toFixed(cmb.z > 1 ? 0 : 2)} K • z ${Math.round(cmb.z)}`;
      else if (sub === '4A') dockStatus.textContent = `${cs.curvatureLabelTh} • Σθ ${cs.triangleSumDeg.toFixed(0)}°`;
      else dockStatus.textContent = `t ${cur4B.tGyr.toFixed(1)} Gyr • a ${cur4B.a.toFixed(2)} • q₀ ${cs.q0.toFixed(2)}`;
    }
  }

  function renderSubViewBar() {
    if (!subViewBar) return;
    const list = SUB_VIEWS[state.activeMode] || [];
    subViewBar.hidden = list.length === 0 || state.activeMode === 'charts';
    const cur = getActiveParamSubview(state);
    subViewBar.innerHTML = list.map((sv) =>
      `<button type="button" class="pl-chip-btn${sv.key === cur ? ' is-active' : ''}" data-sub-btn="${sv.key}" data-subview="${sv.key}" aria-pressed="${sv.key === cur}">${sv.label}</button>`
    ).join('');
    subViewBar.querySelectorAll('[data-sub-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-sub-btn');
        if (state.activeMode === 'mode1') state.mode1SubView = key;
        if (state.activeMode === 'mode2') state.mode2SubView = key;
        if (state.activeMode === 'mode3') state.mode3SubView = key;
        if (state.activeMode === 'mode4') state.mode4SubView = key;
        syncParamGroups();
        renderSubViewBar();
        miniUserToggled = false;
        syncMiniCollapseForViewport();
        if (quickBarOpen) renderQuickBar();
        updateReadoutsAndHud();
        renderFrame();
      });
    });
  }

  function syncParamGroups() {
    const isCharts = state.activeMode === 'charts';
    const wrap = document.getElementById('gcChartsParamWrap');
    const sw = document.getElementById('gcChartsParamSwitch');
    if (wrap) wrap.hidden = !isCharts;
    if (sw) sw.hidden = !isCharts;
    const activeSub = getActiveParamSubview(state);
    document.querySelectorAll('[data-param-subview]').forEach((el) => {
      el.hidden = el.getAttribute('data-param-subview') !== activeSub;
    });
    document.querySelectorAll('[data-chart-param]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-chart-param') === state.chartParamSub);
    });
  }

  function setMode(mode) {
    stopDamp();
    if (displayPop && !displayPop.hidden) {
      displayPop.hidden = true;
      displayBtn?.setAttribute('aria-expanded', 'false');
    }
    state.activeMode = mode;
    const isCharts = mode === 'charts';
    document.body.classList.toggle('is-charts-mode', isCharts);
    if (panelStage) panelStage.hidden = isCharts && !state.splitActive;
    if (panelCharts) panelCharts.hidden = !isCharts && !state.splitActive;
    if (isCharts && quickBarOpen) setQuickBarOpen(false);
    document.querySelectorAll('[data-mode]').forEach((btn) => {
      const active = btn.getAttribute('data-mode') === mode;
      btn.setAttribute('aria-selected', String(active));
      btn.classList.toggle('is-active', active);
    });
    syncParamGroups();
    renderSubViewBar();
    miniUserToggled = false;
    syncMiniCollapseForViewport();
    if (quickBarOpen) renderQuickBar();
    updateReadoutsAndHud();
    invalidateMetrics();
    renderFrame();
  }

  function expandForPatch(patch) {
    if (!patch || !goldenUx?.expandAdvancedFor) return;
    const map = {
      bulgeFrac: '1A', armPitchDeg: '1A', barStrength: '1A',
      dmHaloMass12: '1B', diskMass10: '1B',
      h0: '2B',
      cosmicTimeFrac: '4B'
    };
    const groups = new Set();
    for (const k of Object.keys(patch)) {
      if (map[k]) groups.add(map[k]);
    }
    if (groups.size) {
      groups.forEach((g) => goldenUx.expandAdvancedFor(g));
    }
  }

  function renderMissionsAndScenarios() {
    const mList = document.getElementById('gcMissionList');
    const prog = document.getElementById('gcMissionProgress');
    if (prog) prog.textContent = `ภารกิจสำเร็จ ${completedMissions.size}/${LAB_MISSIONS.length}`;
    if (mList) {
      mList.innerHTML = LAB_MISSIONS.map((m) => {
        const done = completedMissions.has(m.id);
        return `<button type="button" class="pl-mission-btn${done ? ' is-done' : ''}" data-mission-id="${m.id}"><strong>${done ? '✓ ' : ''}${m.titleTh}</strong><small>${m.goalTh}</small></button>`;
      }).join('');
      mList.querySelectorAll('[data-mission-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-mission-id');
          const m = LAB_MISSIONS.find((x) => x.id === id);
          if (!m) return;
          activeMissionId = id;
          missionAttempts = 0;
          missionHintViewed = false;
          lastMissionSig = '';
          if (tipEl) tipEl.hidden = true;
          if (window.innerWidth < 1100 && miniCard) {
            miniCard.classList.add('is-collapsed');
            syncMiniCollapseLabel();
          }
          if (m.solvePatch?.activeMode) {
            state.activeMode = m.solvePatch.activeMode;
            ['mode1SubView', 'mode2SubView', 'mode3SubView', 'mode4SubView'].forEach((k) => {
              if (k in m.solvePatch) state[k] = m.solvePatch[k];
            });
            setMode(state.activeMode);
          }
          const hud = document.getElementById('gcMissionHud');
          if (hud) hud.hidden = false;
          if (mechBar) mechBar.hidden = true;
          document.getElementById('gcMissionHudHint')?.setAttribute('hidden', '');
          document.getElementById('gcMissionHudExplain')?.setAttribute('hidden', '');
          const sb = document.getElementById('gcMissionSolveBtn');
          if (sb) sb.disabled = true;
          updateReadoutsAndHud();
          renderFrame();
        });
      });
    }

    const sList = document.getElementById('gcScenarioList');
    if (sList) {
      sList.innerHTML = QUICK_SCENARIOS.map((sc) =>
        `<button type="button" class="pl-preset-btn" data-scenario-id="${sc.id}"><strong>${sc.titleTh}</strong><small>${sc.descTh}</small></button>`
      ).join('');
      sList.querySelectorAll('[data-scenario-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sc = QUICK_SCENARIOS.find((x) => x.id === btn.getAttribute('data-scenario-id'));
          if (!sc) return;
          Object.assign(state, sc.patch);
          expandForPatch(sc.patch);
          setMode(state.activeMode);
          renderFrame();
        });
      });
    }
  }

  function evaluateActiveMission() {
    const hud = document.getElementById('gcMissionHud');
    if (!activeMissionId || !hud) return;
    const m = LAB_MISSIONS.find((x) => x.id === activeMissionId);
    if (!m) return;
    const res = evaluateMission(m.id, state);
    const passCount = res.results.filter((r) => r.pass).length;
    const sig = `${m.id}|${passCount}|${res.results.map((r) => r.pass ? 1 : 0).join('')}|${res.completed ? 1 : 0}`;
    if (sig === lastMissionSig) return;
    lastMissionSig = sig;
    const tEl = document.getElementById('gcMissionHudTitle');
    const bEl = document.getElementById('gcMissionHudBadge');
    const gEl = document.getElementById('gcMissionHudGoal');
    const cEl = document.getElementById('gcMissionHudChecks');
    const eEl = document.getElementById('gcMissionHudExplain');
    if (tEl) tEl.textContent = m.titleTh;
    if (bEl) bEl.textContent = `ขั้นตอนย่อย ${passCount}/${res.results.length}`;
    if (gEl) gEl.textContent = m.goalTh;
    if (cEl) {
      cEl.innerHTML = res.results.map((r) =>
        `<li class="${r.pass ? 'is-pass' : ''}">${r.pass ? '✓' : '○'} ${r.label}</li>`
      ).join('');
    }
    if (res.completed) {
      if (eEl) { eEl.textContent = m.explainTh; eEl.hidden = false; }
      if (!completedMissions.has(m.id)) {
        completedMissions.add(m.id);
        saveMissions();
        recordMissionComplete(LAB_KEY, m.id, { solvedBySelf: !isMissionAssisted(LAB_KEY, m.id) });
        renderMissionsAndScenarios();
      }
    }
  }

  const noteAttempt = () => {
    recordSimInteract(LAB_KEY, 'param');
    if (!activeMissionId) return;
    missionAttempts += 1;
    const sb = document.getElementById('gcMissionSolveBtn');
    if (sb) sb.disabled = !canUnlockMissionSolve({ attempts: missionAttempts, hintViewed: missionHintViewed });
  };

  function stepAnimation(nowMs) {
    if (!state.playing) {
      rafId = 0;
      lastFrameMs = 0;
      return;
    }
    const dtSec = lastFrameMs ? Math.min(0.08, (nowMs - lastFrameMs) / 1000) : 0.016;
    lastFrameMs = nowMs;
    const mult = SPEEDS[state.speedIdx] ?? 1;
    const sub = getActiveParamSubview(state);

    if (sub === '1A' || sub === '1B') state.galaxySpinRad = (state.galaxySpinRad + dtSec * 0.42 * mult) % (Math.PI * 2);
    else if (sub === '2A') {
      state.latticeScaleA += dtSec * 0.14 * mult;
      if (state.latticeScaleA > 2.0) state.latticeScaleA = 0.65;
    } else if (sub === '2B') {
      state.redshiftZ += dtSec * 0.22 * mult;
      if (state.redshiftZ > 2.8) state.redshiftZ = 0.05;
    } else if (sub === '3A') {
      state.logTimeSec += dtSec * 4.2 * mult;
      if (state.logTimeSec > 17.64) state.logTimeSec = -34;
    } else if (sub === '3B') {
      state.galaxySpinRad = (state.galaxySpinRad + dtSec * 0.32 * mult) % (Math.PI * 2);
    } else if (sub === '4A') {
      state.galaxySpinRad = (state.galaxySpinRad + dtSec * 0.35 * mult) % (Math.PI * 2);
    } else {
      state.cosmicTimeFrac += dtSec * 0.09 * mult;
      if (state.cosmicTimeFrac > 0.98) state.cosmicTimeFrac = 0.06;
    }

    updateReadoutsAndHud({ fromAnimation: true });
    renderFrame();
    rafId = requestAnimationFrame(stepAnimation);
  }

  function setPlaying(on) {
    state.playing = Boolean(on);
    playBtn?.classList.toggle('is-playing', state.playing);
    playBtn?.setAttribute('aria-pressed', String(state.playing));
    if (state.playing) {
      if (!rafId) {
        lastFrameMs = 0;
        rafId = requestAnimationFrame(stepAnimation);
      }
    } else if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
      lastFrameMs = 0;
    }
  }

  const bindRange = (id, key, onAfter) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => {
      state[key] = Number(el.value);
      noteAttempt();
      onAfter?.();
      updateReadoutsAndHud();
      renderFrame();
    });
  };
  const syncInferredHubbleType = () => {
    const inferred = inferHubbleTypeFromParams(state);
    if (inferred && inferred !== state.hubbleType) state.hubbleType = inferred;
  };
  bindRange('slBulge', 'bulgeFrac', syncInferredHubbleType);
  bindRange('slPitch', 'armPitchDeg', syncInferredHubbleType);
  bindRange('slBar', 'barStrength', syncInferredHubbleType);
  bindRange('slProbeR', 'probeRKpc');
  bindRange('slDmMass', 'dmHaloMass12');
  bindRange('slDiskMass', 'diskMass10');
  bindRange('slLatticeA', 'latticeScaleA');
  bindRange('slH02A', 'h0');
  bindRange('slRedshiftZ', 'redshiftZ');
  bindRange('slH02B', 'h0');
  bindRange('slLogTime', 'logTimeSec');
  bindRange('slCmbZ', 'cmbZ');
  bindRange('slOmegaM4A', 'omegaM');
  bindRange('slOmegaL4A', 'omegaL');
  bindRange('slOmegaM4B', 'omegaM');
  bindRange('slOmegaL4B', 'omegaL');
  bindRange('slTimeFrac', 'cosmicTimeFrac');

  const applyHubbleType = (ht) => {
    const spec = HUBBLE_TYPES[ht];
    if (!spec) return;
    state.hubbleType = ht;
    state.bulgeFrac = spec.bulgeFrac;
    state.armPitchDeg = spec.armPitchDeg;
    state.barStrength = spec.barStrength;
    noteAttempt(); updateReadoutsAndHud(); renderFrame();
  };
  document.getElementById('selHubbleType')?.addEventListener('change', (e) => applyHubbleType(e.target.value));
  document.querySelectorAll('[data-ht-jump]').forEach((b) => b.addEventListener('click', () => applyHubbleType(b.getAttribute('data-ht-jump'))));
  document.querySelectorAll('[data-obs-jump]').forEach((b) => b.addEventListener('click', () => {
    state.observerIdx = Number(b.getAttribute('data-obs-jump'));
    noteAttempt(); updateReadoutsAndHud(); renderFrame();
  }));
  document.querySelectorAll('[data-z-jump]').forEach((b) => b.addEventListener('click', () => {
    state.redshiftZ = Number(b.getAttribute('data-z-jump'));
    noteAttempt(); updateReadoutsAndHud(); renderFrame();
  }));
  document.querySelectorAll('[data-epoch-jump]').forEach((b) => b.addEventListener('click', () => {
    state.logTimeSec = Number(b.getAttribute('data-epoch-jump'));
    noteAttempt(); updateReadoutsAndHud(); renderFrame();
  }));
  document.querySelectorAll('[data-cmbz-jump]').forEach((b) => b.addEventListener('click', () => {
    state.cmbZ = Number(b.getAttribute('data-cmbz-jump'));
    noteAttempt(); updateReadoutsAndHud(); renderFrame();
  }));
  document.querySelectorAll('[data-cosmo-preset]').forEach((b) => b.addEventListener('click', () => {
    const id = b.getAttribute('data-cosmo-preset');
    const pr = COSMO_PRESETS[id];
    if (!pr) return;
    state.cosmoPresetId = id;
    state.omegaM = pr.omegaM;
    state.omegaL = pr.omegaL;
    state.h0 = pr.h0;
    noteAttempt(); updateReadoutsAndHud(); renderFrame();
  }));
  document.getElementById('chkDarkMatter')?.addEventListener('change', (e) => {
    state.includeDarkMatter = Boolean(e.target.checked);
    noteAttempt(); updateReadoutsAndHud(); renderFrame();
  });
  document.getElementById('chkDipole')?.addEventListener('change', (e) => {
    state.includeDipole = Boolean(e.target.checked);
    noteAttempt(); updateReadoutsAndHud(); renderFrame();
  });

  // Auto-switch active subview when "เปิดทุกตัวแปร" is enabled and user tweaks another group
  const sbEl = document.getElementById('controlSidebar');
  sbEl?.addEventListener('input', (e) => {
    const chkAll = document.getElementById('chkShowAllParams');
    if (!chkAll?.checked) return;
    const grp = e.target?.closest?.('[data-param-subview]');
    const targetSub = grp?.getAttribute('data-param-subview');
    if (!targetSub || state.activeMode === 'charts' || targetSub === getActiveParamSubview(state)) return;
    const targetMode = `mode${targetSub[0]}`;
    state[`${targetMode}SubView`] = targetSub;
    if (state.activeMode !== targetMode) setMode(targetMode);
    else { renderSubViewBar(); renderFrame(); }
  });

  document.querySelectorAll('[data-mode]').forEach((btn) => btn.addEventListener('click', () => setMode(btn.getAttribute('data-mode'))));
  document.querySelectorAll('[data-sb-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.getAttribute('data-sb-tab');
      document.querySelectorAll('[data-sb-tab]').forEach((b) => {
        const active = b.getAttribute('data-sb-tab') === t;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      document.querySelectorAll('[data-sb-pane]').forEach((p) => { p.hidden = p.getAttribute('data-sb-pane') !== t; });
    });
  });
  document.querySelectorAll('[data-chart-param]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.chartParamSub = btn.getAttribute('data-chart-param');
      document.querySelectorAll('[data-chart-param]').forEach((b) => b.classList.toggle('is-active', b === btn));
      syncParamGroups();
      renderFrame();
    });
  });

  document.querySelectorAll('[data-view-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.getAttribute('data-view-mode');
      if (webglFellBack && m !== 'diagram') return;
      state.viewMode = m;
      syncViewModeUi();
      renderFrame();
    });
  });

  const bindDualCheck = (id1, id2, applyFn) => {
    const a = document.getElementById(id1);
    const b = document.getElementById(id2);
    const sync = (val) => {
      if (a) a.checked = val;
      if (b) b.checked = val;
      applyFn(val);
      updateReadoutsAndHud();
      renderFrame();
    };
    a?.addEventListener('change', () => sync(a.checked));
    b?.addEventListener('change', () => sync(b.checked));
  };
  const setMechBarVisible = (val) => {
    state.layers.showMechBar = Boolean(val);
    syncLayerCheckboxes();
    updateReadoutsAndHud();
  };
  bindDualCheck('chkShowHalo', 'popShowHalo', (v) => { state.layers.showHalo = v; });
  bindDualCheck('chkShowVectors', 'popShowVectors', (v) => { state.layers.showVectors = v; });
  bindDualCheck('chkShowLabels', 'popShowLabels', (v) => { state.layers.showLabels = v; });
  bindDualCheck('chkShowMechBar', 'popShowMechBar', setMechBarVisible);

  playBtn?.addEventListener('click', () => setPlaying(!state.playing));
  speedBtn?.addEventListener('click', () => {
    state.speedIdx = (state.speedIdx + 1) % SPEEDS.length;
    speedBtn.textContent = `${SPEEDS[state.speedIdx]}×`;
  });

  const setSplitActive = (on) => {
    state.splitActive = Boolean(on && window.innerWidth >= 1100);
    document.body.classList.toggle('pl-split-active', state.splitActive);
    if (state.splitActive && sbEl?.classList.contains('is-open')) {
      document.getElementById('ggSidebarCloseBtn')?.click();
    }
    if (splitBtn) {
      splitBtn.setAttribute('aria-pressed', String(state.splitActive));
      splitBtn.textContent = state.splitActive ? 'ปิดคู่' : 'ขยาย';
    }
    if (panelCharts) panelCharts.hidden = !state.splitActive && state.activeMode !== 'charts';
    if (panelStage) panelStage.hidden = state.activeMode === 'charts' && !state.splitActive;
    invalidateMetrics();
    resizeCanvas();
    renderFrame();
  };
  splitBtn?.addEventListener('click', () => setSplitActive(!state.splitActive));

  const splitMq = typeof window !== 'undefined' ? window.matchMedia?.('(min-width: 1100px)') : null;
  const onSplitMq = (ev) => { if (!ev.matches && state.splitActive) setSplitActive(false); };
  splitMq?.addEventListener?.('change', onSplitMq);

  document.getElementById('gcResetBtn')?.addEventListener('click', () => {
    setPlaying(false);
    stopDamp();
    const keepMode = state.activeMode;
    const keepSub1 = state.mode1SubView;
    const keepSub2 = state.mode2SubView;
    const keepSub3 = state.mode3SubView;
    const keepSub4 = state.mode4SubView;
    const keepChartParam = state.chartParamSub;
    const keepView = state.viewMode;
    if (state.splitActive) setSplitActive(false);
    Object.assign(state, createInitialState(), {
      activeMode: keepMode,
      mode1SubView: keepSub1,
      mode2SubView: keepSub2,
      mode3SubView: keepSub3,
      mode4SubView: keepSub4,
      chartParamSub: keepChartParam,
      viewMode: keepView
    });
    if (speedBtn) speedBtn.textContent = `${SPEEDS[state.speedIdx]}×`;
    if (activeMissionId) clearMissionAssisted(LAB_KEY, activeMissionId);
    lastMechSig = '';
    lastMissionSig = '';
    syncLayerCheckboxes();
    syncViewModeUi();
    syncParamGroups();
    renderSubViewBar();
    if (quickBarOpen) renderQuickBar();
    updateReadoutsAndHud();
    renderFrame();
  });

  document.getElementById('gcMechCloseBtn')?.addEventListener('click', () => setMechBarVisible(false));
  document.getElementById('gcMechToggleBtn')?.addEventListener('click', () => setMechBarVisible(!state.layers.showMechBar));
  document.getElementById('gcMissionHudCloseBtn')?.addEventListener('click', () => {
    activeMissionId = null;
    const h = document.getElementById('gcMissionHud');
    if (h) h.hidden = true;
    state.layers.showMechBar = true;
    syncLayerCheckboxes();
    lastMechSig = '';
    updateReadoutsAndHud();
    renderFrame();
  });
  document.getElementById('gcMissionHintBtn')?.addEventListener('click', () => {
    const m = LAB_MISSIONS.find((x) => x.id === activeMissionId);
    const el = document.getElementById('gcMissionHudHint');
    if (m && el) { el.textContent = m.hintTh; el.hidden = false; }
    missionHintViewed = true;
    const sb = document.getElementById('gcMissionSolveBtn');
    if (sb) sb.disabled = false;
  });
  document.getElementById('gcMissionSolveBtn')?.addEventListener('click', () => {
    const m = LAB_MISSIONS.find((x) => x.id === activeMissionId);
    if (!m) return;
    markMissionAssisted(LAB_KEY, m.id);
    Object.assign(state, m.solvePatch);
    expandForPatch(m.solvePatch);
    setMode(state.activeMode);
    renderFrame();
  });

  document.getElementById('gcMiniCollapseBtn')?.addEventListener('click', () => {
    miniUserToggled = true;
    miniCard?.classList.toggle('is-collapsed');
    syncMiniCollapseLabel();
    renderFrame();
  });

  displayBtn?.addEventListener('click', () => {
    const open = displayPop.hidden;
    displayPop.hidden = !open;
    displayBtn.setAttribute('aria-expanded', String(open));
  });
  document.getElementById('gcDisplayCloseBtn')?.addEventListener('click', () => {
    displayPop.hidden = true;
    displayBtn?.setAttribute('aria-expanded', 'false');
    displayBtn?.focus?.();
  });
  document.addEventListener('pointerdown', (e) => {
    if (!displayPop || displayPop.hidden) return;
    if (displayPop.contains(e.target) || displayBtn?.contains(e.target)) return;
    displayPop.hidden = true;
    displayBtn?.setAttribute('aria-expanded', 'false');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const pop = document.getElementById('gcTermPopover');
    if (pop && !pop.hidden) return;
    if (displayPop && !displayPop.hidden) {
      e.stopImmediatePropagation();
      displayPop.hidden = true;
      displayBtn?.setAttribute('aria-expanded', 'false');
      displayBtn?.focus?.();
      return;
    }
    if (state.splitActive) {
      e.stopImmediatePropagation();
      setSplitActive(false);
    }
  }, true);
  document.getElementById('openGuideBtn')?.addEventListener('click', () => document.getElementById('guideDialog')?.showModal?.());
  document.getElementById('closeGuideBtn')?.addEventListener('click', () => document.getElementById('guideDialog')?.close?.());
  document.getElementById('gcTipCloseBtn')?.addEventListener('click', () => {
    if (tipEl) tipEl.hidden = true;
    try { localStorage.setItem(TIP_KEY, '1'); } catch { /* ignore */ }
  });
  document.getElementById('ggColorModeBtn')?.addEventListener('click', () => {
    toggleColorMode?.();
    syncThemeMeta();
    renderFrame();
  });
  document.getElementById('btnResetCam')?.addEventListener('click', () => {
    cam.yawDeg = 28; cam.pitchDeg = 38; cam.zoom = 1.0;
    renderFrame();
  });

  function renderQuickBar() {
    if (!quickBar) return;
    const sub = getActiveParamSubview(state);
    let html = '';
    if (sub === '1A') {
      html = `<div class="pl-quick-item"><label for="qbBulge"><span class="pl-q-lbl">กระเปาะกลาง</span><strong id="qbBulgeVal">${Math.round(state.bulgeFrac * 100)}%</strong></label><input type="range" id="qbBulge" min="0.05" max="0.95" step="0.01" value="${state.bulgeFrac}"></div>`;
    } else if (sub === '1B') {
      html = `<div class="pl-quick-item"><label for="qbR"><span class="pl-q-lbl">ระยะวัด <i>r</i></span><strong id="qbRVal">${state.probeRKpc.toFixed(1)} kpc</strong></label><input type="range" id="qbR" min="1" max="28" step="0.5" value="${state.probeRKpc}"></div>`;
    } else if (sub === '2A') {
      html = `<div class="pl-quick-item"><label for="qbA"><span class="pl-q-lbl">ตัวประกอบสเกล <i>a</i></span><strong id="qbAVal">${state.latticeScaleA.toFixed(2)}</strong></label><input type="range" id="qbA" min="0.5" max="2.0" step="0.02" value="${state.latticeScaleA}"></div>`;
    } else if (sub === '2B') {
      html = `<div class="pl-quick-item"><label for="qbZ"><span class="pl-q-lbl">เลื่อนทางแดง <i>z</i></span><strong id="qbZVal">${state.redshiftZ.toFixed(2)}</strong></label><input type="range" id="qbZ" min="0" max="3.0" step="0.02" value="${state.redshiftZ}"></div>`;
    } else if (sub === '3A') {
      html = `<div class="pl-quick-item"><label for="qbEp"><span class="pl-q-lbl">log<sub>10</sub>(<i>t</i>)</span><strong id="qbEpVal">${state.logTimeSec.toFixed(2)}</strong></label><input type="range" id="qbEp" min="-36" max="17.64" step="0.1" value="${state.logTimeSec}"></div>`;
    } else if (sub === '3B') {
      html = `<div class="pl-quick-item"><label for="qbCmbZ"><span class="pl-q-lbl">สังเกตที่ <i>z</i></span><strong id="qbCmbZVal">${Math.round(state.cmbZ)}</strong></label><input type="range" id="qbCmbZ" min="0" max="1100" step="5" value="${state.cmbZ}"></div>`;
    } else {
      html = `<div class="pl-quick-item"><label for="qbOm"><span class="pl-q-lbl">สสาร Ω<sub>m</sub></span><strong id="qbOmVal">${state.omegaM.toFixed(2)}</strong></label><input type="range" id="qbOm" min="0.05" max="2.4" step="0.05" value="${state.omegaM}"></div>`;
    }
    html += `<button type="button" class="pl-quick-sheet-btn" id="qbAllBtn">ปรับค่าทั้งหมด</button>`;
    quickBar.innerHTML = html;
    syncAllSliderFills();
    const bind = (id, valId, fmt, fn) => document.getElementById(id)?.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      fn(v);
      const ve = document.getElementById(valId);
      if (ve) ve.textContent = fmt(v);
      noteAttempt(); updateReadoutsAndHud(); renderFrame();
    });
    bind('qbBulge', 'qbBulgeVal', (v) => `${Math.round(v * 100)}%`, (v) => { state.bulgeFrac = v; syncInferredHubbleType(); });
    bind('qbR', 'qbRVal', (v) => `${v.toFixed(1)} kpc`, (v) => { state.probeRKpc = v; });
    bind('qbA', 'qbAVal', (v) => v.toFixed(2), (v) => { state.latticeScaleA = v; });
    bind('qbZ', 'qbZVal', (v) => v.toFixed(2), (v) => { state.redshiftZ = v; });
    bind('qbEp', 'qbEpVal', (v) => v.toFixed(2), (v) => { state.logTimeSec = v; });
    bind('qbCmbZ', 'qbCmbZVal', (v) => String(Math.round(v)), (v) => { state.cmbZ = v; });
    bind('qbOm', 'qbOmVal', (v) => v.toFixed(2), (v) => { state.omegaM = v; });
    document.getElementById('qbAllBtn')?.addEventListener('click', () => { setQuickBarOpen(false); goldenUx.openBottomSheet?.(); });
  }

  function setQuickBarOpen(show) {
    quickBarOpen = Boolean(show);
    if (quickWrap) quickWrap.hidden = !quickBarOpen;
    panelStage?.classList.toggle('pl-quick-open', quickBarOpen);
    quickToggleBtn?.setAttribute('aria-expanded', String(quickBarOpen));
    if (quickBarOpen) renderQuickBar();
    invalidateMetrics();
    renderFrame();
  }
  quickToggleBtn?.addEventListener('click', () => setQuickBarOpen(!quickBarOpen));

  // Turntable drag + ~160ms settle + click-any-galaxy observer shift in 2A
  let dragging = false; let downX = 0; let downY = 0; let lastX = 0; let lastY = 0; let lastMoveMs = 0; let movedPx = 0;
  const stopDamp = () => { if (dampRafId) { cancelAnimationFrame(dampRafId); dampRafId = 0; dampLastMs = 0; } };
  const isOver3DPane = (e) => {
    if (state.viewMode !== 'compare' || !canvas) return true;
    const r = canvas.getBoundingClientRect();
    return (e.clientX - r.left) < r.width * 0.5;
  };
  const trySelectLatticeGalaxy = (clientX, clientY) => {
    if (!canvas || getActiveParamSubview(state) !== '2A') return false;
    const r = canvas.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    const is2DPane = state.viewMode === 'diagram' || webglFellBack || (state.viewMode === 'compare' && x >= r.width * 0.5);
    if (is2DPane) {
      const localX = state.viewMode === 'compare' ? x - r.width * 0.5 : x;
      const hitIdx = hitTestLattice2D(localX, y);
      if (hitIdx !== null) {
        state.observerIdx = hitIdx;
        noteAttempt(); updateReadoutsAndHud(); renderFrame();
        return true;
      }
      return false;
    }
    const paneW = state.viewMode === 'compare' ? Math.floor(r.width * 0.5) : r.width;
    const targets = projectLatticeHitTargets(paneW, r.height, state, cam);
    let bestIdx = null;
    let bestDist = 22;
    for (const t of targets) {
      const d = Math.hypot(t.sx - x, t.sy - y);
      if (d < bestDist) { bestDist = d; bestIdx = t.idx; }
    }
    if (bestIdx !== null) {
      state.observerIdx = bestIdx;
      noteAttempt(); updateReadoutsAndHud(); renderFrame();
      return true;
    }
    return false;
  };
  const stepDamp = (nowMs) => {
    const dt = dampLastMs ? Math.min(0.05, (nowMs - dampLastMs) / 1000) : 0.016;
    dampLastMs = nowMs;
    const decay = Math.exp(-dt * 18);
    velYaw *= decay; velPitch *= decay;
    if (Math.abs(velYaw) < 0.01 && Math.abs(velPitch) < 0.01) { velYaw = 0; velPitch = 0; dampRafId = 0; dampLastMs = 0; return; }
    const next = applyTurntableDrag(cam, velYaw * dt * 60, velPitch * dt * 60);
    cam.yawDeg = next.yawDeg; cam.pitchDeg = next.pitchDeg;
    renderFrame();
    dampRafId = requestAnimationFrame(stepDamp);
  };
  canvas?.addEventListener('pointerdown', (e) => {
    downX = e.clientX; downY = e.clientY; movedPx = 0;
    if (state.viewMode === 'diagram' || webglFellBack || !isOver3DPane(e)) return;
    stopDamp(); velYaw = 0; velPitch = 0;
    dragging = true; lastX = e.clientX; lastY = e.clientY; lastMoveMs = performance.now();
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas?.addEventListener('pointermove', (e) => {
    movedPx = Math.max(movedPx, Math.hypot(e.clientX - downX, e.clientY - downY));
    if (!dragging) return;
    const dx = e.clientX - lastX; const dy = e.clientY - lastY;
    const now = performance.now(); const dt = Math.max(8, now - lastMoveMs);
    lastX = e.clientX; lastY = e.clientY; lastMoveMs = now;
    if (Math.abs(dx) + Math.abs(dy) > 4 && tipEl && !tipEl.hidden) { tipEl.hidden = true; try { localStorage.setItem(TIP_KEY, '1'); } catch { /* ignore */ } }
    const next = applyTurntableDrag(cam, dx, dy);
    cam.yawDeg = next.yawDeg; cam.pitchDeg = next.pitchDeg;
    velYaw = (dx / dt) * 16; velPitch = (dy / dt) * 16;
    renderFrame();
  });
  const endDrag = (e) => {
    if (movedPx < 6 && e && typeof e.clientX === 'number') {
      const subNow = getActiveParamSubview(state);
      if (subNow === '1A' && canvas) {
        const cr = canvas.getBoundingClientRect();
        const hitHt = hitTestTuningFork(e.clientX - cr.left, e.clientY - cr.top);
        if (hitHt && HUBBLE_TYPES[hitHt]) {
          applyHubbleType(hitHt);
          if (dragging) dragging = false;
          return;
        }
      }
      trySelectLatticeGalaxy(e.clientX, e.clientY);
    }
    if (!dragging) return;
    dragging = false;
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches && (Math.abs(velYaw) > 0.25 || Math.abs(velPitch) > 0.25)) {
      dampLastMs = 0; dampRafId = requestAnimationFrame(stepDamp);
    }
  };
  canvas?.addEventListener('pointerup', endDrag);
  canvas?.addEventListener('pointercancel', endDrag);
  canvas?.addEventListener('wheel', (e) => {
    if (state.viewMode === 'diagram' || webglFellBack || !isOver3DPane(e)) return;
    e.preventDefault();
    cam.zoom = Math.max(0.55, Math.min(2.6, cam.zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
    renderFrame();
  }, { passive: false });

  canvas?.addEventListener('keydown', (e) => {
    if (e.key === ' ') { e.preventDefault(); setPlaying(!state.playing); return; }
    if (state.viewMode === 'diagram' || webglFellBack) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); cam.yawDeg = ((cam.yawDeg - 8) % 360 + 360) % 360; renderFrame(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); cam.yawDeg = (cam.yawDeg + 8) % 360; renderFrame(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); cam.pitchDeg = Math.min(82, cam.pitchDeg + 6); renderFrame(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); cam.pitchDeg = Math.max(-45, cam.pitchDeg - 6); renderFrame(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); cam.zoom = Math.min(2.6, cam.zoom * 1.1); renderFrame(); }
    else if (e.key === '-') { e.preventDefault(); cam.zoom = Math.max(0.55, cam.zoom * 0.9); renderFrame(); }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopDamp();
  });

  let resizeObs = null;
  if (typeof ResizeObserver !== 'undefined' && canvas?.parentElement) {
    let roRaf = 0;
    resizeObs = new ResizeObserver(() => {
      if (roRaf) return;
      roRaf = requestAnimationFrame(() => { roRaf = 0; invalidateMetrics(); resizeCanvas(); renderFrame(); });
    });
    resizeObs.observe(canvas.parentElement);
  }
  let themeObs = null;
  if (typeof MutationObserver !== 'undefined') {
    themeObs = new MutationObserver(() => { syncThemeMeta(); renderFrame(); });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-color-mode'] });
  }

  const offCtxRestore = onWebGLContextChange((ev) => {
    if (ev === 'lost') disposeCosmology3D();
    else if (ev === 'restored') {
      webglFellBack = false;
      document.documentElement.removeAttribute('data-webgl-fallback');
      disposeCosmology3D();
      syncViewModeUi();
      renderFrame();
    }
  });

  setCosmology3DRedrawCallback(() => renderFrame());
  setDiagram2DRedrawCallback(() => renderFrame());
  sharedControls = attachSharedLabControls({
    labSlug: LAB_KEY,
    standaloneUrl: STANDALONE_URL,
    state,
    bridgeSchema: GC_BRIDGE_SCHEMA,
    isEmbed,
    ids: { embedOpenBtn: 'gcEmbedOpenBtn', touchOrbitBtn: 'gcTouchOrbitBtn' },
    getActiveSubView: () => getActiveParamSubview(state),
    // Exact 4-arg exportDiagramPng adapter (c, rect, s, opts)
    renderDiagram2D: (c, rect, s, opts) => renderDiagram2D(c, rect.w, rect.h, s, opts?.printWhite ? false : isDarkMode(), { resetOverlays: false, printWhite: Boolean(opts?.printWhite) }),
    setPlaying,
    syncViewModeUi,
    updateHud: updateReadoutsAndHud,
    drawCurrent: renderFrame,
    invalidateMetrics,
    onResize: () => { syncMiniCollapseForViewport(); resizeCanvas(); renderFrame(); },
    syncThemeMetaFn: syncThemeMeta,
    dispose3D: () => {
      stopDamp();
      resizeObs?.disconnect?.();
      themeObs?.disconnect?.();
      offCtxRestore?.();
      disposeCosmology3D();
    }
  });

  document.fonts?.ready?.then(() => renderFrame());
  window.addEventListener('gg-fonts-ready', () => renderFrame());

  try {
    if (!isEmbed && !localStorage.getItem(TIP_KEY) && tipEl) tipEl.hidden = false;
  } catch { /* ignore */ }

  renderStaticMath(document);
  renderMissionsAndScenarios();
  syncLayerCheckboxes();
  syncViewModeUi();
  setMode(state.activeMode);
  if (parsedBridge.meta.play) setPlaying(true);
  sharedControls?.notifyReady?.();
}
