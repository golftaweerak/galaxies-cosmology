/**
 * Galaxies & Cosmology Lab — 4 Dual-Axis Analytical Charts (v1)
 * Explicit Thai axis labels & physical units on every chart:
 *  - Chart 1: Rotation Curve v(r) (km/s) & Enclosed Mass M(<r) (10¹⁰ M⊙, right Y)
 *  - Chart 2: Hubble Diagram v_rec (พัน km/s) & Distance Modulus μ (mag, right Y)
 *  - Chart 3: CMB Planck Blackbody Bν (สัมพัทธ์) & Temperature T(z) (K, right Y)
 *  - Chart 4: Friedmann Scale Factor a(t) (4 models) & Hubble Rate H(t) (km/s/Mpc, right Y)
 */

import { prepChartCanvas, getChartPalette, drawChartFrame, drawSeriesCurve } from '../../share/physics-charts-core.js?v=13';
import { sampleRotationCurve, solveRotationCurvePoint } from '../core/physics-galaxies.js?v=4';
import { sampleHubbleDiagram, solveHubbleRedshift, C_KMS } from '../core/physics-hubble.js?v=4';
import { COSMO_PRESETS, solveCmbBlackbody, integrateScaleFactorHistory } from '../core/physics-cosmology.js?v=4';

function getGcSeriesColors(isDark) {
  return isDark
    ? { cyan: '#38bdf8', orange: '#fb923c', violet: '#c084fc', emerald: '#34d399', amber: '#fbbf24', rose: '#fb7185' }
    : { cyan: '#0369a1', orange: '#c2410c', violet: '#6d28d9', emerald: '#047857', amber: '#b45309', rose: '#be123c' };
}

function drawRightYAxis(ctx, frame, { ticks = [], color = '#fbbf24', title = '' } = {}) {
  const x = frame.pad.l + frame.pw;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(x, frame.pad.t);
  ctx.lineTo(x, frame.pad.t + frame.ph);
  ctx.stroke();

  ctx.font = "700 10.5px 'Sarabun', 'Kanit', sans-serif";
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const tk of ticks) {
    const py = frame.toY(tk.yVal);
    ctx.beginPath();
    ctx.moveTo(x, py);
    ctx.lineTo(x + 4, py);
    ctx.stroke();
    ctx.fillText(tk.label, x + 6, py);
  }
  if (title) {
    ctx.font = "700 11px 'Sarabun', 'Kanit', sans-serif";
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(title, x + frame.pad.r - 2, frame.pad.t - 8);
  }
  ctx.restore();
}

export function renderLiveCharts(state, isDark = true) {
  const pal = getChartPalette(isDark);
  const sc = getGcSeriesColors(isDark);

  // Chart 1: Rotation Curve v(r) & Enclosed Mass M(<r) — 4 distinct high-contrast colors
  const c1 = prepChartCanvas('gcChartRotation', 280, 195);
  if (c1) {
    const { ctx, w, h } = c1;
    const pts = sampleRotationCurve({
      diskMass10: state.diskMass10,
      dmHaloMass12: state.dmHaloMass12,
      includeDarkMatter: state.includeDarkMatter
    }, { rMinKpc: 0.5, rMaxKpc: 30, steps: 60 });
    const cur = solveRotationCurvePoint({
      rKpc: state.probeRKpc,
      diskMass10: state.diskMass10,
      dmHaloMass12: state.dmHaloMass12,
      includeDarkMatter: state.includeDarkMatter
    });
    const maxV = Math.max(260, ...pts.map((p) => p.vTotKms)) * 1.15;
    const maxM = Math.max(12, ...pts.map((p) => p.enclosedMass10)) * 1.15;
    const mToY = (m) => (m / maxM) * maxV;
    const frame = drawChartFrame(ctx, w, h, {
      pad: { l: 46, r: 50, t: 30, b: 34 },
      xMin: 0, xMax: 30, yMin: 0, yMax: maxV,
      xLabel: 'รัศมี r (kpc)', yLabel: 'v (km/s)',
      xTicks: 5, yTicks: 4,
      xFormat: (v) => String(Math.round(v)),
      yFormat: (v) => String(Math.round(v)),
      pal: { ...pal, ink: sc.cyan }
    });
    drawSeriesCurve(ctx, frame, pts.map((p) => ({ x: p.rKpc, y: p.vTotKms })), { color: sc.cyan, lineWidth: 2.4, markerPt: { x: cur.rKpc, y: cur.vTotKms } });
    drawSeriesCurve(ctx, frame, pts.map((p) => ({ x: p.rKpc, y: p.vLumKms })), { color: sc.orange, lineWidth: 1.8, dashed: true });
    if (state.includeDarkMatter) {
      drawSeriesCurve(ctx, frame, pts.map((p) => ({ x: p.rKpc, y: p.vDmKms })), { color: sc.violet, lineWidth: 1.8, dashed: true });
    }
    drawSeriesCurve(ctx, frame, pts.map((p) => ({ x: p.rKpc, y: mToY(p.enclosedMass10) })), { color: sc.emerald, lineWidth: 1.8, dashed: true });
    drawRightYAxis(ctx, frame, {
      ticks: [
        { yVal: mToY(0), label: '0' },
        { yVal: mToY(maxM * 0.5), label: String(Math.round(maxM * 0.5)) },
        { yVal: mToY(maxM), label: String(Math.round(maxM)) }
      ],
      color: sc.emerald,
      title: '10¹⁰M⊙'
    });
  }

  // Chart 2: Hubble Diagram v_rec (พัน km/s) & Distance Modulus μ (mag)
  const c2 = prepChartCanvas('gcChartHubble', 280, 195);
  if (c2) {
    const { ctx, w, h } = c2;
    const pts = sampleHubbleDiagram({ h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL, zMax: 2.0, steps: 48 });
    const cur = solveHubbleRedshift({ z: state.redshiftZ, h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL });
    const xMax = Math.max(8000, ...pts.map((p) => p.dLumMpc));
    const yMax = Math.max(360, ...pts.map((p) => p.vRecKms / 1000)) * 1.12;
    const muToY = (mu) => Math.max(0, Math.min(yMax, ((mu - 30) / 18) * yMax));
    const frame = drawChartFrame(ctx, w, h, {
      pad: { l: 46, r: 48, t: 30, b: 34 },
      xMin: 0, xMax, yMin: 0, yMax,
      xLabel: 'ระยะส่องสว่าง dL (Mpc)', yLabel: 'v (พัน km/s)',
      xTicks: 4, yTicks: 4,
      xFormat: (v) => `${(v / 1000).toFixed(0)}k`,
      yFormat: (v) => String(Math.round(v)),
      pal: { ...pal, ink: sc.cyan }
    });
    const cY = frame.toY(C_KMS / 1000);
    ctx.save();
    ctx.strokeStyle = sc.rose;
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(frame.toX(0), cY); ctx.lineTo(frame.toX(xMax), cY); ctx.stroke();
    ctx.restore();

    drawSeriesCurve(ctx, frame, pts.map((p) => ({ x: p.dLumMpc, y: p.vRecKms / 1000 })), { color: sc.cyan, lineWidth: 2.4, markerPt: { x: Math.min(xMax, cur.dLumMpc), y: Math.min(yMax, cur.vRecKms / 1000) } });
    drawSeriesCurve(ctx, frame, pts.map((p) => ({ x: p.dLumMpc, y: muToY(p.muMag) })), { color: sc.amber, lineWidth: 1.9, dashed: true });
    drawRightYAxis(ctx, frame, {
      ticks: [
        { yVal: muToY(30), label: '30' },
        { yVal: muToY(39), label: '39' },
        { yVal: muToY(48), label: '48' }
      ],
      color: sc.amber,
      title: 'μ (mag)'
    });
  }

  // Chart 3: CMB Planck Blackbody Bν(ν) & T(z) indicator
  const c3 = prepChartCanvas('gcChartCmb', 280, 195);
  if (c3) {
    const { ctx, w, h } = c3;
    const cmb = solveCmbBlackbody({ z: state.cmbZ, includeDipole: state.includeDipole });
    const fMax = cmb.curve[cmb.curve.length - 1]?.freqGHz || 600;
    const frame = drawChartFrame(ctx, w, h, {
      pad: { l: 46, r: 18, t: 30, b: 34 },
      xMin: 0, xMax: fMax, yMin: 0, yMax: 1.22,
      xLabel: 'ความถี่ ν (GHz)', yLabel: 'Bν (สัมพัทธ์)',
      xTicks: 4, yTicks: 4,
      xFormat: (v) => (v >= 2000 ? `${(v / 1000).toFixed(0)}T` : String(Math.round(v))),
      yFormat: (v) => v.toFixed(1),
      pal: { ...pal, ink: sc.violet }
    });
    drawSeriesCurve(ctx, frame, cmb.curve.map((p) => ({ x: p.freqGHz, y: p.intensityNorm })), { color: sc.violet, lineWidth: 2.4, markerPt: { x: cmb.freqPeakGHz, y: 1.0 } });
    ctx.save();
    ctx.font = "700 10.5px 'Sarabun', 'Kanit', sans-serif";
    ctx.fillStyle = sc.cyan;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    const lamTxt = cmb.lambdaPeakMm >= 0.05 ? `${cmb.lambdaPeakMm.toFixed(2)} mm` : `${(cmb.lambdaPeakMm * 1000).toFixed(1)} μm`;
    ctx.fillText(`T = ${cmb.tempK.toFixed(cmb.tempK > 20 ? 0 : 2)} K • λpeak = ${lamTxt}`, frame.pad.l + frame.pw - 2, frame.pad.t - 6);
    ctx.restore();
  }

  // Chart 4: Friedmann Scale Factor a(t) (4 models) & Active H(t)
  const c4 = prepChartCanvas('gcChartFriedmann', 280, 195);
  if (c4) {
    const { ctx, w, h } = c4;
    const isCrunchView = state.cosmoPresetId === 'big-crunch' || (state.omegaM > 1.2 && state.omegaL < 0.1);
    const tFuture = isCrunchView ? 62 : 22;
    const xMax = isCrunchView ? 70 : 36;
    const presetColors = {
      concordance: sc.violet,
      'einstein-desitter': sc.amber,
      'big-crunch': sc.orange,
      coasting: sc.emerald
    };
    const models = Object.values(COSMO_PRESETS).map((pr) => ({
      preset: pr,
      color: presetColors[pr.id] || pr.color,
      hist: integrateScaleFactorHistory({ h0: state.h0, omegaM: pr.omegaM, omegaL: pr.omegaL, tSpanFutureGyr: pr.id === 'big-crunch' ? 62 : tFuture, steps: 112 })
    }));
    const activeHist = integrateScaleFactorHistory({ h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL, tSpanFutureGyr: tFuture, steps: 112 });
    const hMax = Math.max(120, state.h0 * 2.2);
    const hToY = (hk) => Math.max(0, Math.min(3.2, (hk / hMax) * 3.0));
    const frame = drawChartFrame(ctx, w, h, {
      pad: { l: 46, r: 54, t: 30, b: 34 },
      xMin: 0, xMax, yMin: 0, yMax: 3.3,
      xLabel: 'อายุเอกภพ t (Gyr)', yLabel: 'ตัวประกอบสเกล a',
      xTicks: 4, yTicks: 4,
      xFormat: (v) => String(Math.round(v)),
      yFormat: (v) => v.toFixed(1),
      pal: { ...pal, ink: sc.cyan }
    });
    for (const m of models) {
      drawSeriesCurve(ctx, frame, m.hist.points.filter((p) => p.tGyr <= xMax).map((p) => ({ x: p.tGyr, y: p.a })), { color: m.color, lineWidth: 1.7, dashed: m.preset.id !== state.cosmoPresetId });
    }
    drawSeriesCurve(ctx, frame, activeHist.points.filter((p) => p.tGyr <= xMax).map((p) => ({ x: p.tGyr, y: p.a })), { color: sc.cyan, lineWidth: 2.5, markerPt: { x: Math.min(xMax, activeHist.t0Gyr), y: 1.0 } });
    drawSeriesCurve(ctx, frame, activeHist.points.filter((p) => p.tGyr <= xMax && p.tGyr >= 2).map((p) => ({ x: p.tGyr, y: hToY(p.hKmsMpc) })), { color: sc.emerald, lineWidth: 1.5, dashed: true });
    drawRightYAxis(ctx, frame, {
      ticks: [
        { yVal: hToY(0), label: '0' },
        { yVal: hToY(state.h0), label: String(Math.round(state.h0)) },
        { yVal: hToY(hMax), label: String(Math.round(hMax)) }
      ],
      color: sc.emerald,
      title: 'H (km/s/Mpc)'
    });
  }
}
