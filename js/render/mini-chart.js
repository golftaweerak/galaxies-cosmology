/**
 * Galaxies & Cosmology Lab — Contextual Corner Mini-Chart Renderer (v1)
 * Pure computeMiniChartSeries(state) covering all 8 sub-views (1A–4B)
 * with explicit Thai axis labels, physical units, pad.t: 22 & live marker dots.
 */

import { prepChartCanvas, getChartPalette, drawChartFrame, drawSeriesCurve } from '../../share/physics-charts-core.js?v=13';
import { sampleRotationCurve, solveRotationCurvePoint } from '../core/physics-galaxies.js?v=5';
import { sampleHubbleDiagram, solveHubbleRedshift } from '../core/physics-hubble.js?v=5';
import { COSMIC_EPOCHS, solveCmbBlackbody, integrateScaleFactorHistory, solveCosmicEpoch, solveCosmologyState } from '../core/physics-cosmology.js?v=5';
import { getActiveParamSubview } from '../core/scenarios.js?v=5';

export function computeMiniChartSeries(state) {
  const sub = getActiveParamSubview(state);

  if (sub === '1A' || sub === '1B') {
    const pts = sampleRotationCurve({
      diskMass10: state.diskMass10,
      dmHaloMass12: state.dmHaloMass12,
      includeDarkMatter: state.includeDarkMatter
    }, { rMinKpc: 0.5, rMaxKpc: 30, steps: 48 });
    const cur = solveRotationCurvePoint({
      rKpc: state.probeRKpc,
      diskMass10: state.diskMass10,
      dmHaloMass12: state.dmHaloMass12,
      includeDarkMatter: state.includeDarkMatter
    });
    const maxV = Math.max(240, ...pts.map((p) => Math.max(p.vTotKms, p.vLumKms))) * 1.15;
    return {
      sub,
      xMin: 0, xMax: 30, yMin: 0, yMax: maxV,
      xLabel: 'r (kpc)', yLabel: 'v (km/s)',
      xTicks: 3, yTicks: 3,
      xFormat: (v) => String(Math.round(v)),
      yFormat: (v) => String(Math.round(v)),
      primary: pts.map((p) => ({ x: p.rKpc, y: p.vTotKms })),
      secondary: pts.map((p) => ({ x: p.rKpc, y: p.vLumKms })),
      secondaryDashed: true,
      markerPt: { x: cur.rKpc, y: cur.vTotKms }
    };
  }

  if (sub === '2A' || sub === '2B') {
    const pts = sampleHubbleDiagram({ h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL, zMax: 1.8, steps: 40 });
    const cur = solveHubbleRedshift({ z: state.redshiftZ, h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL });
    const xMax = Math.max(6000, ...pts.map((p) => p.dLumMpc));
    const yMax = Math.max(320, ...pts.map((p) => p.vRecKms / 1000)) * 1.1;
    return {
      sub,
      xMin: 0, xMax, yMin: 0, yMax,
      xLabel: 'dL (Mpc)', yLabel: 'v (พัน km/s)',
      xTicks: 3, yTicks: 3,
      xFormat: (v) => `${(v / 1000).toFixed(0)}k`,
      yFormat: (v) => String(Math.round(v)),
      primary: pts.map((p) => ({ x: p.dLumMpc, y: p.vRecKms / 1000 })),
      secondary: pts.map((p) => ({ x: p.dLumMpc, y: p.vLinearKms / 1000 })),
      secondaryDashed: true,
      markerPt: { x: Math.min(xMax, cur.dLumMpc), y: Math.min(yMax, cur.vRecKms / 1000) }
    };
  }

  if (sub === '3A') {
    const ep = solveCosmicEpoch(state.logTimeSec);
    const pts = [];
    for (let i = 0; i <= 40; i += 1) {
      const lt = -36 + (i / 40) * (17.65 + 36);
      const s = solveCosmicEpoch(lt);
      pts.push({ x: lt, y: s.scaleBellR });
    }
    return {
      sub,
      xMin: -36, xMax: 18, yMin: 0, yMax: 1.15,
      xLabel: 'log₁₀(t/s)', yLabel: 'สเกลขยาย a',
      xTicks: 3, yTicks: 3,
      xFormat: (v) => String(Math.round(v)),
      yFormat: (v) => v.toFixed(1),
      primary: pts,
      secondary: [{ x: COSMIC_EPOCHS[3].logEnd, y: 0 }, { x: COSMIC_EPOCHS[3].logEnd, y: 1.1 }],
      secondaryDashed: true,
      markerPt: { x: ep.logTimeSec, y: ep.scaleBellR }
    };
  }

  if (sub === '3B') {
    const cmb = solveCmbBlackbody({ z: state.cmbZ, includeDipole: state.includeDipole });
    const fMax = cmb.curve[cmb.curve.length - 1]?.freqGHz || 600;
    return {
      sub,
      xMin: 0, xMax: fMax, yMin: 0, yMax: 1.18,
      xLabel: 'ν (GHz)', yLabel: 'Bν (สัมพัทธ์)',
      xTicks: 3, yTicks: 3,
      xFormat: (v) => (v > 1500 ? `${(v / 1000).toFixed(0)}T` : String(Math.round(v))),
      yFormat: (v) => v.toFixed(1),
      primary: cmb.curve.map((p) => ({ x: p.freqGHz, y: p.intensityNorm })),
      secondary: null,
      markerPt: { x: cmb.freqPeakGHz, y: 1.0 }
    };
  }

  if (sub === '4A') {
    const pts = [];
    for (let i = 0; i <= 32; i += 1) {
      const om = 0.05 + (i / 32) * 2.25;
      const st = solveCosmologyState({ h0: state.h0, omegaM: om, omegaL: state.omegaL });
      pts.push({ x: om + state.omegaL, y: st.triangleSumDeg });
    }
    const cur = solveCosmologyState({ h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL });
    return {
      sub,
      xMin: 0, xMax: Math.max(2.4, cur.omegaTot + 0.3), yMin: 145, yMax: 220,
      xLabel: 'Ωรวม', yLabel: 'Σθ (°)',
      xTicks: 3, yTicks: 3,
      xFormat: (v) => v.toFixed(1),
      yFormat: (v) => String(Math.round(v)),
      primary: pts,
      secondary: [{ x: 0, y: 180 }, { x: 2.8, y: 180 }],
      secondaryDashed: true,
      markerPt: { x: cur.omegaTot, y: cur.triangleSumDeg }
    };
  }

  // 4B: Active Friedmann a(t)
  const hist = integrateScaleFactorHistory({ h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL, tSpanFutureGyr: 20, steps: 64 });
  const maxT = Math.max(25, ...hist.points.map((p) => p.tGyr));
  const maxA = Math.max(1.5, ...hist.points.map((p) => p.a)) * 1.12;
  return {
    sub: '4B',
    xMin: 0, xMax: maxT, yMin: 0, yMax: maxA,
    xLabel: 't (Gyr)', yLabel: 'ตัวประกอบสเกล a',
    xTicks: 3, yTicks: 3,
    xFormat: (v) => String(Math.round(v)),
    yFormat: (v) => v.toFixed(1),
    primary: hist.points.map((p) => ({ x: p.tGyr, y: p.a })),
    secondary: [{ x: 0, y: 1 }, { x: maxT, y: 1 }],
    secondaryDashed: true,
    markerPt: { x: hist.t0Gyr, y: 1.0 }
  };
}

export function renderMiniChart(canvas, state, isDark = true) {
  if (!canvas) return;
  const targetId = canvas.id || 'gcMiniChartCanvas';
  const c = prepChartCanvas(targetId, 260, 128);
  if (!c) return;
  const { ctx, w, h } = c;
  const pal = getChartPalette(isDark);
  const pCol = isDark ? '#38bdf8' : '#0369a1';
  const sCol = isDark ? '#fb923c' : '#c2410c';
  const spec = computeMiniChartSeries(state);
  const frame = drawChartFrame(ctx, w, h, {
    pad: { l: 44, r: 12, t: 24, b: 28 },
    xMin: spec.xMin, xMax: spec.xMax, yMin: spec.yMin, yMax: spec.yMax,
    xLabel: spec.xLabel, yLabel: spec.yLabel,
    xTicks: spec.xTicks, yTicks: spec.yTicks,
    xFormat: spec.xFormat, yFormat: spec.yFormat,
    pal: { ...pal, ink: pCol }
  });
  drawSeriesCurve(ctx, frame, spec.primary, { color: pCol, lineWidth: 2.0, markerPt: spec.markerPt });
  if (spec.secondary) {
    drawSeriesCurve(ctx, frame, spec.secondary, { color: sCol, lineWidth: 1.5, dashed: Boolean(spec.secondaryDashed) });
  }
}
