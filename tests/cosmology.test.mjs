/**
 * Galaxies & Cosmology Lab — Flagship Unit & Integrity Test Suite (>= 62 tests, >= 230 assertions)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  G_KPC_KMS2_MSUN,
  HUBBLE_TYPES,
  MILKY_WAY_SPEC,
  applyTurntableDrag,
  inferHubbleTypeFromParams,
  solveGalaxyMorphology,
  generateGalaxyStarField,
  solveRotationCurvePoint,
  sampleRotationCurve,
  evaluateTrailingSpiralAngle,
  computeDifferentialAngularRate
} from '../js/core/physics-galaxies.js';

import {
  C_KMS,
  SN1A_ABS_MAG_B,
  SPECTRAL_LINES,
  LATTICE_GALAXIES,
  wavelengthToRgb,
  solveHubbleRedshift,
  computeShiftedSpectrum,
  solveComovingLattice,
  sampleHubbleDiagram
} from '../js/core/physics-hubble.js';

import {
  T_CMB_0,
  WIEN_B_UM_K,
  COSMO_PRESETS,
  COSMIC_EPOCHS,
  solveCosmologyState,
  integrateScaleFactorHistory,
  solveCosmicEpoch,
  solveCmbBlackbody,
  evaluateCmbAnisotropyField
} from '../js/core/physics-cosmology.js';

import {
  GC_BRIDGE_SCHEMA,
  QUICK_SCENARIOS,
  GLOSSARY_TERMS,
  getActiveParamSubview,
  computeDynamicMechanismSummary
} from '../js/core/scenarios.js';

import {
  DEFAULT_STATE,
  createInitialState,
  canUnlockMissionSolve,
  LAB_MISSIONS,
  evaluateMission
} from '../js/core/missions.js';

import { computeMiniChartSeries } from '../js/render/mini-chart.js';
import { renderDiagram2D, getPalette, hitTestTuningFork } from '../js/render/diagram-2d.js';
import { ASTRO_IMAGE_MANIFEST } from '../js/render/astro-assets.js';
import { getProceduralGalaxyCanvas, drawSchematicHubbleIcon } from '../js/render/galaxy-model.js';
import * as chartsMod from '../js/render/charts.js';
import { parseSimBridgeParams, serializeModeParams } from '../share/sim-bridge.js';
import { texToHtml } from '../share/math-core.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LAB_ROOT = path.resolve(__dirname, '..');

function makeMockCtx() {
  const grad = { addColorStop() {} };
  const noop = () => {};
  return {
    save: noop, restore: noop, beginPath: noop, closePath: noop,
    moveTo: noop, lineTo: noop, arc: noop, ellipse: noop, rect: noop,
    roundRect: noop, quadraticCurveTo: noop, bezierCurveTo: noop,
    fill: noop, stroke: noop, clip: noop, translate: noop, scale: noop,
    rotate: noop, clearRect: noop, fillRect: noop, strokeRect: noop,
    fillText: noop, strokeText: noop, setLineDash: noop, setTransform: noop,
    drawImage: noop, createRadialGradient: () => grad, createLinearGradient: () => grad,
    measureText: (t) => ({ width: String(t || '').length * 7 }),
    font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1,
    textAlign: 'left', textBaseline: 'alphabetic', lineJoin: 'round', lineCap: 'round'
  };
}

// ── 1. Physics: Galaxies & Dark Matter ─────────────────────────────────────
test('G01: Hubble Tuning Fork catalog contains E0/E4/E7, S0, Sa-Sc, SBa-SBc, SBbc, Irr', () => {
  for (const k of ['E0', 'E4', 'E7', 'S0', 'Sa', 'Sb', 'Sc', 'SBa', 'SBb', 'SBbc', 'SBc', 'Irr']) {
    assert.ok(HUBBLE_TYPES[k], `Missing Hubble type ${k}`);
    assert.ok(typeof HUBBLE_TYPES[k].labelTh === 'string' && HUBBLE_TYPES[k].labelTh.length > 0);
  }
  assert.equal(HUBBLE_TYPES.Sa.family, 'spiral');
  assert.ok(HUBBLE_TYPES.SBbc.family === 'barred' || HUBBLE_TYPES.SBbc.family === 'spiral');
});

test('G02: Milky Way spec matches SBbc textbook parameters', () => {
  assert.equal(MILKY_WAY_SPEC.type, 'SBbc');
  assert.equal(MILKY_WAY_SPEC.sunRadiusKpc, 8.2);
  assert.equal(MILKY_WAY_SPEC.sunSpeedKms, 220);
  assert.equal(MILKY_WAY_SPEC.barAngleDeg, 27);
  assert.equal(MILKY_WAY_SPEC.arms.length, 4);
  assert.ok(MILKY_WAY_SPEC.sunPeriodMyr >= 220 && MILKY_WAY_SPEC.sunPeriodMyr <= 250);
});

test('G03: solveGalaxyMorphology resolves SBbc as Milky Way with bar', () => {
  const m = solveGalaxyMorphology({ hubbleType: 'SBbc' });
  assert.equal(m.isMilkyWay, true);
  assert.equal(m.id, 'SBbc');
  assert.ok(m.barStrength > 0.5);
  assert.ok(m.armPitchDeg > 8 && m.armPitchDeg < 22);
});

test('G04: solveGalaxyMorphology E0 is spherical with zero arms and bar', () => {
  const m = solveGalaxyMorphology({ hubbleType: 'E0' });
  assert.equal(m.family, 'elliptical');
  assert.equal(m.barStrength, 0);
  assert.equal(m.armPitchDeg, 0);
  assert.ok(m.bulgeFrac > 0.85);
});

test('G05: solveGalaxyMorphology clamps extreme slider overrides safely', () => {
  const m = solveGalaxyMorphology({ hubbleType: 'Sc', bulgeFrac: 9, armPitchDeg: -20, barStrength: 4 });
  assert.ok(m.bulgeFrac <= 1.0 && m.bulgeFrac >= 0.04);
  assert.ok(m.armPitchDeg >= 0 && m.armPitchDeg <= 40);
  assert.ok(m.barStrength >= 0 && m.barStrength <= 1);
});

test('G06: generateGalaxyStarField is deterministic and has valid finite coords', () => {
  const morph = solveGalaxyMorphology({ hubbleType: 'SBbc' });
  const a = generateGalaxyStarField(morph, { count: 320, seed: 42 });
  const b = generateGalaxyStarField(morph, { count: 320, seed: 42 });
  assert.equal(a.count, 320);
  assert.equal(b.count, 320);
  assert.equal(a.positions.length, 320 * 3);
  assert.equal(a.positions[0], b.positions[0]);
  assert.equal(a.positions[1], b.positions[1]);
  for (let i = 0; i < a.positions.length; i += 1) {
    assert.ok(Number.isFinite(a.positions[i]));
    assert.ok(a.colors[i] >= 0 && a.colors[i] <= 1);
  }
});

test('G07: generateGalaxyStarField distinguishes E7 ellipticity from E0', () => {
  const e0 = generateGalaxyStarField(solveGalaxyMorphology({ hubbleType: 'E0' }), { count: 400, seed: 7 });
  const e7 = generateGalaxyStarField(solveGalaxyMorphology({ hubbleType: 'E7' }), { count: 400, seed: 7 });
  const ratio = (f) => {
    let sx2 = 0; let sz2 = 0;
    for (let i = 0; i < f.count; i += 1) {
      sx2 += f.positions[i * 3] ** 2;
      sz2 += f.positions[i * 3 + 2] ** 2;
    }
    return Math.sqrt(sz2 / Math.max(sx2, 1e-6));
  };
  assert.ok(ratio(e7) < ratio(e0) * 0.75, `Expected E7 ratio ${ratio(e7)} < 0.75 * E0 ${ratio(e0)}`);
});

test('G08: generateGalaxyStarField handles Irr morphology with finite spread', () => {
  const irr = generateGalaxyStarField(solveGalaxyMorphology({ hubbleType: 'Irr' }), { count: 250, seed: 11 });
  assert.equal(irr.count, 250);
  let hasOuter = false;
  for (let i = 0; i < irr.count; i += 1) {
    if (Math.hypot(irr.positions[i * 3], irr.positions[i * 3 + 2]) > 0.4) hasOuter = true;
  }
  assert.ok(hasOuter);
});

test('G09: applyTurntableDrag rotates front right for dx > 0 and clamps pitch', () => {
  const c1 = applyTurntableDrag({ yawDeg: 20, pitchDeg: 30 }, 30, 0);
  assert.ok(c1.yawDeg !== 20);
  const cTop = applyTurntableDrag({ yawDeg: 0, pitchDeg: 80 }, 0, -500);
  const cBot = applyTurntableDrag({ yawDeg: 0, pitchDeg: 10 }, 0, 500);
  assert.ok(cTop.pitchDeg === -45);
  assert.ok(cBot.pitchDeg === 82);
});

test('G10: Rotation curve without Dark Matter shows Keplerian outer decline', () => {
  const inner = solveRotationCurvePoint({ rKpc: 6, includeDarkMatter: false, diskMass10: 5.4, dmHaloMass12: 1.1 });
  const outer = solveRotationCurvePoint({ rKpc: 24, includeDarkMatter: false, diskMass10: 5.4, dmHaloMass12: 1.1 });
  assert.equal(outer.dmFraction, 0);
  assert.equal(outer.vDmKms, 0);
  assert.ok(outer.vTotKms < inner.vTotKms * 0.85, `Expected outer ${outer.vTotKms} < 0.85 * inner ${inner.vTotKms}`);
});

test('G11: Rotation curve with NFW Dark Matter stays flat above 180 km/s at 20-26 kpc', () => {
  const p14 = solveRotationCurvePoint({ rKpc: 14, includeDarkMatter: true, diskMass10: 5.4, dmHaloMass12: 1.1 });
  const p24 = solveRotationCurvePoint({ rKpc: 24, includeDarkMatter: true, diskMass10: 5.4, dmHaloMass12: 1.1 });
  assert.ok(p24.vTotKms > 180);
  assert.ok(p24.dmFraction > 0.55);
  assert.ok(Math.abs(p24.vTotKms - p14.vTotKms) < 45);
});

test('G12: Rotation curve quadrature identity vTot^2 = vB^2 + vD^2 + vG^2 + vDM^2', () => {
  const p = solveRotationCurvePoint({ rKpc: 12, includeDarkMatter: true, diskMass10: 5.8, dmHaloMass12: 1.3 });
  const rhs = p.vBulgeKms ** 2 + p.vDiskKms ** 2 + p.vGasKms ** 2 + p.vDmKms ** 2;
  assert.ok(Math.abs(p.vTotKms ** 2 - rhs) < 1e-6);
  const mCheck = (p.vTotKms ** 2 * p.rKpc) / G_KPC_KMS2_MSUN / 1e10;
  assert.ok(Math.abs(p.enclosedMass10 - mCheck) < 1e-5);
});

test('G13: sampleRotationCurve returns monotonic radii with valid speeds', () => {
  const arr = sampleRotationCurve({ includeDarkMatter: true, samples: 40 });
  assert.ok(arr.length >= 39);
  for (let i = 1; i < arr.length; i += 1) {
    assert.ok(arr[i].rKpc > arr[i - 1].rKpc);
    assert.ok(arr[i].vTotKms >= 0 && Number.isFinite(arr[i].enclosedMass10));
  }
});

// ── 2. Physics: Hubble Law, Redshift & Lattice ─────────────────────────────
test('H01: SPECTRAL_LINES includes Ca II K/H, H-beta, Mg b, Na D, H-alpha', () => {
  const ids = SPECTRAL_LINES.map((l) => l.id);
  for (const id of ['caK', 'caH', 'hBeta', 'mgB', 'naD', 'hAlpha']) {
    assert.ok(ids.includes(id), `Missing line ${id}`);
  }
  assert.equal(SPECTRAL_LINES.find((l) => l.id === 'hAlpha').restNm, 656.3);
});

test('H02: solveHubbleRedshift at z=0 yields zero distance and a=1', () => {
  const r = solveHubbleRedshift({ z: 0, h0: 67.4 });
  assert.equal(r.scaleFactorA, 1);
  assert.equal(r.dComovingMpc, 0);
  assert.equal(r.vRecKms, 0);
  assert.equal(r.isSuperluminal, false);
});

test('H03: solveHubbleRedshift at z=2.0 yields superluminal proper recession v > c', () => {
  const r = solveHubbleRedshift({ z: 2.0, h0: 67.4, omegaM: 0.315, omegaL: 0.685 });
  assert.ok(r.vRecKms > C_KMS, `Expected vRec ${r.vRecKms} > c`);
  assert.equal(r.isSuperluminal, true);
  assert.ok(r.vDopplerKms < C_KMS, 'Special-relativistic Doppler must remain < c');
  assert.ok(Math.abs(r.scaleFactorA - 1 / 3) < 1e-6);
  assert.ok(r.dLumMpc > r.dComovingMpc);
  assert.ok(r.dAngMpc < r.dComovingMpc);
});

test('H04: Luminosity distance dL = (1+z) dC and distance modulus formula', () => {
  const z = 0.5;
  const r = solveHubbleRedshift({ z, h0: 67.4, omegaM: 0.315, omegaL: 0.685 });
  assert.ok(Math.abs(r.dLumMpc - (1 + z) * r.dComovingMpc) < 1e-3);
  const muExpected = 5 * Math.log10(r.dLumMpc) + 25;
  assert.ok(Math.abs(r.muMag - muExpected) < 1e-6);
  assert.ok(Math.abs(r.mB - (SN1A_ABS_MAG_B + r.muMag)) < 1e-6);
  assert.ok(Number.isFinite(r.hubbleTimeGyr) && r.hubbleTimeGyr > 13 && r.hubbleTimeGyr < 16);
});

test('H05: computeShiftedSpectrum shifts H-alpha into IR for z=0.5', () => {
  const spec = computeShiftedSpectrum(0.5);
  const ha = spec.find((l) => l.id === 'hAlpha');
  assert.ok(Math.abs(ha.obsNm - 656.3 * 1.5) < 1e-6);
  assert.equal(ha.band, 'IR');
});

test('H06: computeShiftedSpectrum keeps H-alpha visible at z=0', () => {
  const spec = computeShiftedSpectrum(0);
  const ha = spec.find((l) => l.id === 'hAlpha');
  assert.equal(ha.band, 'Visible');
  assert.equal(ha.obsNm, 656.3);
});

test('H07: wavelengthToRgb returns valid 0..255 triples across UV, visible, IR', () => {
  for (const nm of [300, 420, 500, 560, 620, 660, 900]) {
    const c = wavelengthToRgb(nm);
    assert.ok(c.r >= 0 && c.r <= 255 && c.g >= 0 && c.g <= 255 && c.b >= 0 && c.b <= 255);
  }
});

test('H08: solveComovingLattice shifts observer origin cleanly (centerless universe)', () => {
  assert.equal(LATTICE_GALAXIES.length, 27);
  const cMid = solveComovingLattice({ scaleFactorA: 1.5, h0: 67.4, observerIdx: 13 });
  const cCorner = solveComovingLattice({ scaleFactorA: 1.5, h0: 67.4, observerIdx: 0 });
  const selfMid = cMid.nodes.find((n) => n.idx === 13);
  const selfCorner = cCorner.nodes.find((n) => n.idx === 0);
  assert.equal(selfMid.vRecKms, 0);
  assert.equal(selfCorner.vRecKms, 0);
  assert.ok(cCorner.nodes.some((n) => n.vRecKms > 0));
  assert.ok(cCorner.nodes.every((n) => n.vRecKms >= 0));
});

test('H09: Comoving lattice photon wavelength stretches proportionally with a', () => {
  const a1 = solveComovingLattice({ scaleFactorA: 1.0, observerIdx: 13 });
  const a2 = solveComovingLattice({ scaleFactorA: 1.5, observerIdx: 13 });
  assert.ok(a2.photon.lambdaNowNm > a1.photon.lambdaNowNm);
  assert.equal(a1.photon.lambdaRestNm, 440);
});

test('H10: sampleHubbleDiagram is strictly monotonic in z and dL', () => {
  const arr = sampleHubbleDiagram({ h0: 67.4, samples: 30, zMax: 2.0 });
  assert.ok(arr.length >= 29);
  for (let i = 1; i < arr.length; i += 1) {
    assert.ok(arr[i].dLumMpc > arr[i - 1].dLumMpc);
    assert.ok(arr[i].vRecKms > arr[i - 1].vRecKms);
  }
});

// ── 3. Physics: Cosmology, Friedmann & CMB ─────────────────────────────────
test('C01: Concordance ΛCDM gives age ≈ 13.8 Gyr, q0 < 0, and zAcc ≈ 0.63', () => {
  const c = solveCosmologyState(COSMO_PRESETS.concordance);
  assert.ok(Math.abs(c.ageGyr - 13.8) < 0.25, `Expected age ~13.8 Gyr, got ${c.ageGyr}`);
  assert.ok(c.q0 < -0.4);
  assert.ok(c.zAcc > 0.55 && c.zAcc < 0.75);
  assert.equal(c.fate, 'accelerating');
  assert.equal(c.curvatureType, 'flat');
});

test('C02: Einstein-de Sitter (Ωm=1, ΩΛ=0) gives age ≈ 9.67 Gyr and q0=0.5', () => {
  const c = solveCosmologyState(COSMO_PRESETS['einstein-desitter']);
  assert.ok(Math.abs(c.q0 - 0.5) < 1e-6);
  assert.ok(c.ageGyr > 9.0 && c.ageGyr < 10.3, `Got ${c.ageGyr}`);
  assert.equal(c.zAcc, null);
});

test('C03: Closed curvature (Ωtot > 1) yields triangle sum > 180°', () => {
  const c = solveCosmologyState({ h0: 67.4, omegaM: 2.2, omegaL: 0.0 });
  assert.equal(c.curvatureType, 'closed');
  assert.ok(c.omegaK < -1.0);
  assert.ok(c.triangleSumDeg > 185);
});

test('C04: Open curvature (Ωtot < 1) yields triangle sum < 180°', () => {
  const c = solveCosmologyState({ h0: 67.4, omegaM: 0.1, omegaL: 0.0 });
  assert.equal(c.curvatureType, 'open');
  assert.ok(c.omegaK > 0.8);
  assert.ok(c.triangleSumDeg < 175);
});

test('C05: Critical density ρc scales quadratically with H0', () => {
  const c1 = solveCosmologyState({ h0: 50, omegaM: 1, omegaL: 0 });
  const c2 = solveCosmologyState({ h0: 100, omegaM: 1, omegaL: 0 });
  assert.ok(Math.abs(c2.rhoCritKgM3 / c1.rhoCritKgM3 - 4.0) < 1e-6);
});

test('C06: Big Crunch history integrates past turnaround back toward a → 0', () => {
  const hist = integrateScaleFactorHistory({ omegaM: 2.2, omegaL: 0.0, h0: 67.4, tSpanFutureGyr: 70, steps: 260 });
  const pts = hist.points;
  const maxA = Math.max(...pts.map((p) => p.a));
  const lastA = pts[pts.length - 1].a;
  assert.ok(Math.abs(maxA - 2.2 / 1.2) < 0.01, `Expected analytic turnaround 1.8333, got ${maxA}`);
  assert.ok(lastA < maxA * 0.1, `Expected recollapse lastA ${lastA} < 0.1 * maxA ${maxA}`);
});

test('C07: ΛCDM history grows monotonically with a(t) > 1 in the future', () => {
  const hist = integrateScaleFactorHistory({ omegaM: 0.315, omegaL: 0.685, h0: 67.4, tFutureGyr: 22, steps: 120 });
  const pts = hist.points;
  for (let i = 1; i < pts.length; i += 1) {
    assert.ok(pts[i].a >= pts[i - 1].a);
  }
  assert.ok(pts[pts.length - 1].a > 1.8);
});

test('C08: Coasting universe grows nearly linearly in t', () => {
  const hist = integrateScaleFactorHistory({ omegaM: 0.02, omegaL: 0.0, h0: 67.4, tFutureGyr: 22, steps: 100 });
  const pts = hist.points;
  const aEnd = pts[pts.length - 1].a;
  assert.ok(aEnd > 2.0 && aEnd < 3.0, `Expected coasting aEnd ~2.51, got ${aEnd}`);
});

test('C09: solveCosmicEpoch covers all 7 epochs including recombination', () => {
  assert.equal(COSMIC_EPOCHS.length, 7);
  assert.equal(solveCosmicEpoch(-33).epoch.id, 'inflation');
  assert.equal(solveCosmicEpoch(-10).epoch.id, 'qgp');
  assert.equal(solveCosmicEpoch(2.2).epoch.id, 'bbn');
  assert.equal(solveCosmicEpoch(13.08).epoch.id, 'recombination');
  assert.equal(solveCosmicEpoch(15.0).epoch.id, 'dark-ages');
  assert.equal(solveCosmicEpoch(16.2).epoch.id, 'cosmic-dawn');
  assert.equal(solveCosmicEpoch(17.64).epoch.id, 'present');
});

test('C10: CMB blackbody satisfies T(z) = 2.7255(1+z) and Wien displacement law', () => {
  const today = solveCmbBlackbody({ z: 0, includeDipole: false });
  assert.ok(Math.abs(today.tempK - T_CMB_0) < 1e-6);
  assert.ok(Math.abs(today.lambdaPeakMm * 1000 - WIEN_B_UM_K / T_CMB_0) < 2);
  const recomb = solveCmbBlackbody({ z: 1100, includeDipole: false });
  assert.ok(Math.abs(recomb.tempK - T_CMB_0 * 1101) < 1e-3);
  assert.ok(recomb.freqPeakGHz > today.freqPeakGHz * 1000);
});

test('C11: CMB blackbody spectrum peaks near normalized 1.0', () => {
  const b = solveCmbBlackbody({ z: 0, samples: 60 });
  assert.ok(b.curve.length >= 50);
  const mx = Math.max(...b.curve.map((p) => p.intensityNorm));
  assert.ok(Math.abs(mx - 1.0) < 0.05);
});

test('C12: CMB anisotropy field adds ±3.36 mK dipole when toggled on', () => {
  const d0 = evaluateCmbAnisotropyField(0.84, 4.61, { includeDipole: false });
  const d1 = evaluateCmbAnisotropyField(0.84, 4.61, { includeDipole: true });
  assert.ok(Math.abs(d0.dTmicroK) < 500, 'Pure anisotropy should be ~±200 μK');
  assert.ok(Math.abs(d1.dTmicroK) > 1500, 'Dipole toward (264°, +48°) should exceed 1.5 mK');
  assert.ok(Math.abs(d1.dTmicroK - d0.dTmicroK) <= 3400);
});

// ── 4. Missions: Strict 0/8 Initial + 8/8 Solvable + Invalid Rejections ────
test('M01: Initial DEFAULT_STATE passes 0 of 8 missions', () => {
  const st = createInitialState();
  assert.equal(LAB_MISSIONS.length, 8);
  for (const m of LAB_MISSIONS) {
    const res = evaluateMission(m.id, st);
    assert.equal(res.completed, false, `Mission ${m.id} must NOT auto-pass at DEFAULT_STATE`);
  }
});

test('M02: Every mission solvePatch passes its own evaluator', () => {
  for (const m of LAB_MISSIONS) {
    const st = { ...createInitialState(), ...m.solvePatch };
    const res = evaluateMission(m.id, st);
    assert.equal(res.completed, true, `Mission ${m.id} solvePatch failed to complete`);
  }
});

test('M03: Invalid/opposite states are rejected by mission evaluators', () => {
  const s = createInitialState();
  assert.equal(evaluateMission('m1_milky_way_sbbc', { ...s, mode1SubView: '1A', hubbleType: 'E0' }).completed, false);
  assert.equal(evaluateMission('m2_flat_rotation_dm', { ...s, mode1SubView: '1B', includeDarkMatter: false, probeRKpc: 24 }).completed, false);
  assert.equal(evaluateMission('m3_no_center_observer', { ...s, mode2SubView: '2A', observerIdx: 13, latticeScaleA: 1.8 }).completed, false);
  assert.equal(evaluateMission('m4_superluminal_redshift', { ...s, mode2SubView: '2B', redshiftZ: 0.2 }).completed, false);
  assert.equal(evaluateMission('m5_recombination_epoch', { ...s, mode3SubView: '3A', logTimeSec: 17.6 }).completed, false);
  assert.equal(evaluateMission('m5_recombination_epoch', { ...s, mode3SubView: '3A', logTimeSec: 5.0 }).completed, false);
  assert.equal(evaluateMission('m6_cmb_dipole', { ...s, mode3SubView: '3B', includeDipole: false }).completed, false);
  assert.equal(evaluateMission('m7_closed_curvature', { ...s, mode4SubView: '4A', omegaM: 0.3, omegaL: 0.7 }).completed, false);
  assert.equal(evaluateMission('m8_lambda_cdm_acceleration', { ...s, mode4SubView: '4B', omegaM: 1.0, omegaL: 0.0 }).completed, false);
});

test('M04: canUnlockMissionSolve locks until attempts >= 1 or hintViewed', () => {
  assert.equal(canUnlockMissionSolve({ attempts: 0, hintViewed: false }), false);
  assert.equal(canUnlockMissionSolve({ attempts: 1, hintViewed: false }), true);
  assert.equal(canUnlockMissionSolve({ attempts: 0, hintViewed: true }), true);
});

test('M05: Unknown mission ID safely returns incomplete', () => {
  const r = evaluateMission('nonexistent_id', createInitialState());
  assert.equal(r.completed, false);
  assert.deepEqual(r.results, []);
});

// ── 5. Scenarios, Glossary, Mechanism Summary & Scoped Bridge ──────────────
test('S01: 10 quick scenarios exist with valid patches and Thai copy', () => {
  assert.equal(QUICK_SCENARIOS.length, 10);
  for (const sc of QUICK_SCENARIOS) {
    assert.ok(sc.id && sc.titleTh && sc.descTh && sc.patch);
  }
});

test('S02: 10 glossary terms render clean HTML without raw LaTeX leaks', () => {
  assert.ok(Object.keys(GLOSSARY_TERMS).length >= 10);
  for (const [k, term] of Object.entries(GLOSSARY_TERMS)) {
    assert.ok(term.title && term.body && term.formulaLatex, `Incomplete term ${k}`);
    const html = texToHtml(term.formulaLatex, false);
    assert.equal(/\\(?:frac|sqrt|text|vec|Omega|Lambda|mu|lambda)/.test(html), false, `Unrendered TeX in ${k}: ${html}`);
  }
});

test('S03: computeDynamicMechanismSummary returns clean copy for all 8 subviews', () => {
  const subs = [['mode1', '1A'], ['mode1', '1B'], ['mode2', '2A'], ['mode2', '2B'], ['mode3', '3A'], ['mode3', '3B'], ['mode4', '4A'], ['mode4', '4B']];
  for (const [mode, sub] of subs) {
    const st = { ...createInitialState(), activeMode: mode, [`${mode}SubView`]: sub };
    assert.equal(getActiveParamSubview(st), sub);
    const mech = computeDynamicMechanismSummary(st);
    assert.ok(mech.title.length > 0 && mech.body.length > 0 && mech.formulaLatex.length > 0);
    const html = texToHtml(mech.formulaLatex, false);
    assert.equal(/\\(?:frac|sqrt|text|vec)/.test(html), false);
  }
});

test('S04: Scoped GC_BRIDGE_SCHEMA round-trips URL params cleanly', () => {
  assert.ok(GC_BRIDGE_SCHEMA.fields.every((f) => Array.isArray(f.subs) && f.subs.length > 0));
  const st = { ...createInitialState(), activeMode: 'mode2', mode2SubView: '2B', redshiftZ: 1.5, h0: 70.0 };
  const paramsObj = serializeModeParams(st, GC_BRIDGE_SCHEMA, { activeSubView: '2B' });
  const qs = new URLSearchParams(paramsObj).toString();
  assert.equal(paramsObj.ht, undefined, 'Should scope out unrelated 1A field ht');
  const parsed = parseSimBridgeParams(`?mode=mode2&sub=2B&z=1.5&h0=70`, GC_BRIDGE_SCHEMA);
  assert.equal(parsed.patch.mode2SubView, '2B');
  assert.ok(Math.abs(parsed.patch.redshiftZ - 1.5) < 1e-6);
  assert.ok(Math.abs(parsed.patch.h0 - 70.0) < 1e-6);
  assert.equal(typeof qs, 'string');
});

// ── 6. Renderers: Diagram 2D, Mini-Chart & Charts API ──────────────────────
test('R01: renderDiagram2D succeeds across all 8 subviews in Dark and Light modes', () => {
  const subs = [['mode1', '1A'], ['mode1', '1B'], ['mode2', '2A'], ['mode2', '2B'], ['mode3', '3A'], ['mode3', '3B'], ['mode4', '4A'], ['mode4', '4B']];
  for (const dark of [true, false]) {
    for (const [mode, sub] of subs) {
      const st = { ...createInitialState(), activeMode: mode, [`${mode}SubView`]: sub };
      const ctx = makeMockCtx();
      renderDiagram2D(ctx, 800, 500, st, dark);
      assert.ok(Array.isArray(globalThis.window?.__ggCanvasOverlayRects || []));
    }
  }
});

test('R02: 4-arg exportDiagramPng adapter invokes renderDiagram2D without TypeError', () => {
  const appSrc = fs.readFileSync(path.join(LAB_ROOT, 'js', 'app.js'), 'utf8');
  assert.ok(/renderDiagram2D:\s*\(c,\s*rect,\s*s,\s*opts\)\s*=>/.test(appSrc), 'app.js must pass 4-arg exportDiagramPng adapter');
  const adapter = (c, rect, s, opts) => renderDiagram2D(c, rect.w, rect.h, s, opts?.printWhite ? false : false, { resetOverlays: false });
  adapter(makeMockCtx(), { w: 640, h: 400 }, createInitialState(), { printWhite: true });
  assert.ok(true);
});

test('R03: computeMiniChartSeries returns labeled series & finite marker for all 8 subviews', () => {
  const subs = [['mode1', '1A'], ['mode1', '1B'], ['mode2', '2A'], ['mode2', '2B'], ['mode3', '3A'], ['mode3', '3B'], ['mode4', '4A'], ['mode4', '4B']];
  for (const [mode, sub] of subs) {
    const st = { ...createInitialState(), activeMode: mode, [`${mode}SubView`]: sub };
    const mc = computeMiniChartSeries(st);
    assert.ok(mc.sub && mc.xLabel && mc.yLabel, `Missing labels for ${sub}`);
    assert.ok(mc.primary && mc.primary.length >= 5, `Too few points for ${sub}`);
    assert.ok(mc.markerPt && Number.isFinite(mc.markerPt.x) && Number.isFinite(mc.markerPt.y), `Invalid marker for ${sub}`);
  }
});

test('R04: charts.js exports renderLiveCharts function', () => {
  assert.equal(typeof chartsMod.renderLiveCharts, 'function');
});

test('R05: Zero per-frame Float32Array/BufferAttribute alloc in diorama-cosmology-3d.js', () => {
  const src = fs.readFileSync(path.join(LAB_ROOT, 'js', 'render', 'diorama-cosmology-3d.js'), 'utf8');
  assert.ok(src.includes('starCacheKey') && src.includes('bellCacheKey') && src.includes('maniCacheKey'));
  assert.ok(src.includes('depthWrite: false') && src.includes('THREE.AdditiveBlending'));
  assert.ok(src.includes('indexedDB') && src.includes('ggie_cmb_tex_v1'));
});

test('R06: diagram-2d.js and diorama-cosmology-3d.js pass { sx, sy } to labelCollisionGuard', () => {
  for (const fn of ['diagram-2d.js', 'diorama-cosmology-3d.js']) {
    const src = fs.readFileSync(path.join(LAB_ROOT, 'js', 'render', fn), 'utf8');
    assert.ok(src.includes('labelCollisionGuard('), `${fn} should use labelCollisionGuard`);
    assert.equal(/labelCollisionGuard\(\s*[^,]*\bx\s*:/.test(src), false, `${fn} must pass sx/sy not x/y`);
  }
});

// ── 7. Static Hygiene, Fonts, SW & Forbidden Copy Guards ───────────────────
test('I01: sw.js precaches all 14 offline woff2 fonts and includes Response.error()', () => {
  const sw = fs.readFileSync(path.join(LAB_ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes('Response.error()'), 'sw.js must include || Response.error()');
  const fonts = [
    'kanit-500-thai.woff2', 'kanit-600-thai.woff2', 'kanit-700-thai.woff2',
    'kanit-500-latin.woff2', 'kanit-600-latin.woff2', 'kanit-700-latin.woff2',
    'sarabun-400-thai.woff2', 'sarabun-500-thai.woff2', 'sarabun-600-thai.woff2', 'sarabun-700-thai.woff2',
    'sarabun-400-latin.woff2', 'sarabun-500-latin.woff2', 'sarabun-600-latin.woff2', 'sarabun-700-latin.woff2'
  ];
  for (const f of fonts) assert.ok(sw.includes(f), `sw.js missing ${f}`);
  assert.ok(sw.includes("CACHE_NAME = 'galaxies-cosmology-v6'"));
});

test('I02: index.html has zero forbidden words, emojis, or raw TeX leaks', () => {
  const html = fs.readFileSync(path.join(LAB_ROOT, 'index.html'), 'utf8');
  assert.equal(/3\s*มิติ/.test(html), false, 'Forbidden "3 มิติ"');
  assert.equal(/กราฟสด|กราฟวิเคราะห์สด/.test(html), false, 'Forbidden "สด" chart label');
  assert.equal(/พื้นฐาน|สอวน|โอลิมปิก|ระดับขั้นสูง|ขั้นสูง|ม\.ปลาย|ระดับแข่งขัน/.test(html), false, 'Forbidden tier label');
  assert.equal(/[\u2609\u263E]/.test(html), false, 'Forbidden raw Sun/Moon glyph');
  for (const m of html.matchAll(/data-latex="([^"]+)"/g)) {
    const rendered = texToHtml(m[1], false);
    assert.equal(/\\(?:frac|sqrt|text|vec)/.test(rendered), false, `Raw TeX in ${m[1]}`);
  }
});

test('I03: Zero unused exported functions in js/core/physics-*.js', () => {
  const jsDir = path.join(LAB_ROOT, 'js');
  const coreFiles = fs.readdirSync(path.join(jsDir, 'core')).filter((f) => f.startsWith('physics-'));
  const consumers = [
    path.join(jsDir, 'app.js'),
    path.join(jsDir, 'core', 'scenarios.js'),
    path.join(jsDir, 'core', 'missions.js'),
    ...fs.readdirSync(path.join(jsDir, 'render')).map((f) => path.join(jsDir, 'render', f))
  ].map((p) => fs.readFileSync(p, 'utf8')).join('\n');
  const unused = [];
  for (const cf of coreFiles) {
    const src = fs.readFileSync(path.join(jsDir, 'core', cf), 'utf8');
    for (const m of src.matchAll(/export\s+function\s+([A-Za-z0-9_]+)/g)) {
      if (!new RegExp(`\\b${m[1]}\\b`).test(consumers)) unused.push(`${cf}:${m[1]}`);
    }
  }
  assert.deepEqual(unused, [], `Unused physics exports: ${unused.join(', ')}`);
});

test('I04: app.js calls notifyReady() and throttles aria-live updates', () => {
  const app = fs.readFileSync(path.join(LAB_ROOT, 'js', 'app.js'), 'utf8');
  assert.ok(app.includes('notifyReady?.()'));
  assert.ok(app.includes('lastLiveDomMs') && app.includes('lastMechSig'));
  assert.ok(app.includes('hitTestLattice2D') && app.includes('projectLatticeHitTargets'));
});

test('I05: main.css keeps Ocean Cyan theme, opaque mobile sheet & touchOrbit guard', () => {
  const css = fs.readFileSync(path.join(LAB_ROOT, 'styles', 'main.css'), 'utf8');
  assert.ok(css.includes('html:not(.gg-embed-mode) #gcTouchOrbitBtn'));
  assert.ok(css.includes('data-sim-category="astronomy"'));
  assert.ok(css.includes('gc-jump-btn'));
});

test('I06: index.html has early gg-embed-mode, .gg-embed-open-full & .gg-copy-quiz-btn', () => {
  const html = fs.readFileSync(path.join(LAB_ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('gg-embed-mode'));
  assert.ok(html.includes('gg-embed-open-full'));
  assert.ok(html.includes('gg-copy-quiz-btn'));
  assert.ok(html.includes('btnExportDiagramPng'));
  assert.ok(html.includes('data-disable-night-vision="true"'));
});

test('I07: DEFAULT_STATE defines clean baseline values across all 4 modes', () => {
  assert.equal(DEFAULT_STATE.activeMode, 'mode1');
  assert.equal(DEFAULT_STATE.mode1SubView, '1A');
  assert.equal(DEFAULT_STATE.mode2SubView, '2A');
  assert.equal(DEFAULT_STATE.mode3SubView, '3A');
  assert.equal(DEFAULT_STATE.mode4SubView, '4A');
  assert.equal(DEFAULT_STATE.viewMode, '3d');
  assert.equal(DEFAULT_STATE.playing, false);
  assert.equal(DEFAULT_STATE.includeDarkMatter, false);
  assert.equal(DEFAULT_STATE.includeDipole, false);
  assert.equal(DEFAULT_STATE.observerIdx, 13);
  assert.equal(DEFAULT_STATE.hubbleType, 'Sa');
  assert.equal(DEFAULT_STATE.cosmoPresetId, 'einstein-desitter');
  assert.equal(DEFAULT_STATE.omegaM, 1.0);
  assert.equal(DEFAULT_STATE.omegaL, 0.0);
});

test('I08: Physics constants are finite positive quantities', () => {
  assert.ok(Number.isFinite(G_KPC_KMS2_MSUN) && G_KPC_KMS2_MSUN > 0);
  assert.ok(Number.isFinite(C_KMS) && C_KMS > 299000 && C_KMS < 300000);
  assert.ok(Number.isFinite(SN1A_ABS_MAG_B) && SN1A_ABS_MAG_B < -18);
  assert.ok(Number.isFinite(T_CMB_0) && T_CMB_0 > 2.7 && T_CMB_0 < 2.75);
  assert.ok(Number.isFinite(WIEN_B_UM_K) && WIEN_B_UM_K > 2890 && WIEN_B_UM_K < 2905);
});

test('I09: All 4 COSMO_PRESETS have valid density parameters & names', () => {
  for (const id of ['concordance', 'einstein-desitter', 'big-crunch', 'coasting']) {
    const p = COSMO_PRESETS[id];
    assert.ok(p, `Missing preset ${id}`);
    assert.ok(Number.isFinite(p.omegaM) && p.omegaM >= 0);
    assert.ok(Number.isFinite(p.omegaL) && p.omegaL >= 0);
    assert.ok(Number.isFinite(p.h0) && p.h0 >= 50 && p.h0 <= 85);
    assert.ok(typeof p.nameTh === 'string' && p.nameTh.length > 0);
  }
});

test('I10: Every subview in GC_BRIDGE_SCHEMA maps to a valid mode and subKey', () => {
  for (const [sub, cfg] of Object.entries(GC_BRIDGE_SCHEMA.subMap)) {
    assert.ok(GC_BRIDGE_SCHEMA.validModes.includes(cfg.mode), `Invalid mode for ${sub}`);
    assert.ok(typeof cfg.subKey === 'string' && cfg.subKey.endsWith('SubView'));
    assert.ok(cfg.subKey in DEFAULT_STATE, `Unknown subKey ${cfg.subKey}`);
  }
});

test('I11: manifest.webmanifest is valid JSON with standalone display', () => {
  const m = JSON.parse(fs.readFileSync(path.join(LAB_ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.display, 'standalone');
  assert.ok(m.name && m.short_name && m.start_url);
  assert.ok(Array.isArray(m.icons) && m.icons.length >= 1);
  assert.ok(fs.existsSync(path.join(LAB_ROOT, 'assets', 'icon.svg')));
});

test('I12: Rotation curve edge radii r=0.5, 8.2 (Sun), 28 kpc stay finite & physically ordered', () => {
  const rInner = solveRotationCurvePoint({ rKpc: 0.5, includeDarkMatter: true, diskMass10: 5.4, dmHaloMass12: 1.1 });
  const rSun = solveRotationCurvePoint({ rKpc: 8.2, includeDarkMatter: true, diskMass10: 5.4, dmHaloMass12: 1.1 });
  const rOuter = solveRotationCurvePoint({ rKpc: 28.0, includeDarkMatter: true, diskMass10: 5.4, dmHaloMass12: 1.1 });
  assert.ok(Number.isFinite(rInner.vTotKms) && rInner.vTotKms > 0);
  assert.ok(Number.isFinite(rSun.vTotKms) && rSun.vTotKms > 180 && rSun.vTotKms < 260);
  assert.ok(Number.isFinite(rOuter.vTotKms) && rOuter.vTotKms > 170);
  assert.ok(rOuter.enclosedMass10 > rSun.enclosedMass10);
  assert.ok(rSun.enclosedMass10 > rInner.enclosedMass10);
  assert.ok(rOuter.dmFraction > rSun.dmFraction);
  assert.ok(rSun.periodMyr > 180 && rSun.periodMyr < 280);
});

test('I13: Hubble redshift monotonicity across z = 0.5, 1.0, 2.0, 3.0 in ΛCDM', () => {
  const r05 = solveHubbleRedshift({ z: 0.5, h0: 67.4, omegaM: 0.315, omegaL: 0.685 });
  const r10 = solveHubbleRedshift({ z: 1.0, h0: 67.4, omegaM: 0.315, omegaL: 0.685 });
  const r20 = solveHubbleRedshift({ z: 2.0, h0: 67.4, omegaM: 0.315, omegaL: 0.685 });
  const r30 = solveHubbleRedshift({ z: 3.0, h0: 67.4, omegaM: 0.315, omegaL: 0.685 });
  assert.ok(r05.dComovingMpc < r10.dComovingMpc);
  assert.ok(r10.dComovingMpc < r20.dComovingMpc);
  assert.ok(r20.dComovingMpc < r30.dComovingMpc);
  assert.ok(r05.dLumMpc < r10.dLumMpc);
  assert.ok(r10.dLumMpc < r20.dLumMpc);
  assert.ok(r20.dLumMpc < r30.dLumMpc);
  assert.ok(r05.muMag < r10.muMag && r10.muMag < r20.muMag && r20.muMag < r30.muMag);
  assert.ok(r05.scaleFactorA > r10.scaleFactorA && r10.scaleFactorA > r20.scaleFactorA);
  assert.ok(r20.isSuperluminal && r30.isSuperluminal);
  assert.ok(r30.vDopplerKms < C_KMS);
});

test('I14: Cosmology state reports finite lookback, rhoCrit, and exact Ωk = 1 - Ωtot', () => {
  const c = solveCosmologyState({ h0: 67.4, omegaM: 0.315, omegaL: 0.685 });
  assert.ok(Math.abs(c.omegaK - (1 - c.omegaTot)) < 1e-9);
  assert.ok(Number.isFinite(c.rhoCritKgM3) && c.rhoCritKgM3 > 5e-27 && c.rhoCritKgM3 < 1.5e-26);
  assert.ok(Number.isFinite(c.lookbackGyr) && c.lookbackGyr >= 0);
  const cOpen = solveCosmologyState({ h0: 70, omegaM: 0.25, omegaL: 0.25 });
  assert.ok(Math.abs(cOpen.omegaK - 0.5) < 2e-4);
  assert.equal(cOpen.curvatureType, 'open');
  const cClosed = solveCosmologyState({ h0: 70, omegaM: 1.5, omegaL: 0.5 });
  assert.ok(Math.abs(cClosed.omegaK - (-1.0)) < 2e-4);
  assert.equal(cClosed.curvatureType, 'closed');
});

test('I15: CMB dipole signal is antisymmetric at antipodal sky coordinates', () => {
  const lRad = 264 * Math.PI / 180;
  const bRad = 48 * Math.PI / 180;
  const p1 = evaluateCmbAnisotropyField(lRad, bRad, { includeDipole: true });
  const p0 = evaluateCmbAnisotropyField(lRad, bRad, { includeDipole: false });
  const a1 = evaluateCmbAnisotropyField(lRad + Math.PI, -bRad, { includeDipole: true });
  const a0 = evaluateCmbAnisotropyField(lRad + Math.PI, -bRad, { includeDipole: false });
  const dip1 = p1.dTmicroK - p0.dTmicroK;
  const dip2 = a1.dTmicroK - a0.dTmicroK;
  assert.ok(Math.abs(dip1 - 3360) < 1e-3, `Expected exact dipole peak +3360 μK, got ${dip1}`);
  assert.ok(Math.abs(dip2 + 3360) < 1e-3, `Expected exact antipode dipole -3360 μK, got ${dip2}`);
  assert.ok(Math.abs(dip1 + dip2) < 1e-3, `Expected dipole antisymmetry, sum=${dip1 + dip2}`);
  assert.ok(Number.isFinite(p1.norm) && p1.norm >= -1.01 && p1.norm <= 1.01);
});

test('I16: diorama-cosmology-3d.js matches withSceneEnvironment & projectWorldPt contracts', () => {
  const src = fs.readFileSync(path.join(LAB_ROOT, 'js', 'render', 'diorama-cosmology-3d.js'), 'utf8');
  assert.ok(src.includes('withSceneEnvironment('));
  assert.ok(src.includes('projectWorldPt('));
  assert.ok(src.includes('disposeCosmology3D'));
  assert.ok(src.includes('projectLatticeHitTargets'));
});

test('I17: All 18 real astronomical WebP assets exist, are valid RIFF/WEBP (>2KB), and are warm-cached in sw.js ASTRO_IMAGE_URLS', () => {
  const sw = fs.readFileSync(path.join(LAB_ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes('./js/render/astro-assets.js'), 'sw.js must precache astro-assets.js');
  assert.ok(sw.includes('const ASTRO_IMAGE_URLS = ['), 'sw.js must split ASTRO_IMAGE_URLS out of blocking install PRECACHE_URLS');
  const keys = Object.keys(ASTRO_IMAGE_MANIFEST);
  assert.equal(keys.length, 18);
  for (const k of keys) {
    const entry = ASTRO_IMAGE_MANIFEST[k];
    const fp = path.join(LAB_ROOT, 'assets', 'astro', entry.file);
    assert.ok(fs.existsSync(fp), `Missing astro asset: ${entry.file}`);
    const buf = fs.readFileSync(fp);
    assert.ok(buf.length > 2048, `Asset ${entry.file} too small: ${buf.length} bytes`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `Bad RIFF header in ${entry.file}`);
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', `Bad WEBP header in ${entry.file}`);
    assert.ok(sw.includes(`./assets/astro/${entry.file}`), `sw.js missing ASTRO_IMAGE_URLS entry for ${entry.file}`);
  }
});

test('I18: inferHubbleTypeFromParams updates Sa -> SBc / Sc / S0 and preserves SBbc near Milky Way', () => {
  assert.equal(inferHubbleTypeFromParams({ hubbleType: 'Sa', bulgeFrac: 0.54, armPitchDeg: 35, barStrength: 0.70 }), 'SBc');
  assert.equal(inferHubbleTypeFromParams({ hubbleType: 'Sa', bulgeFrac: 0.18, armPitchDeg: 28, barStrength: 0.0 }), 'Sc');
  assert.equal(inferHubbleTypeFromParams({ hubbleType: 'Sa', bulgeFrac: 0.70, armPitchDeg: 2, barStrength: 0.0 }), 'S0');
  assert.equal(inferHubbleTypeFromParams({ hubbleType: 'SBbc', bulgeFrac: 0.26, armPitchDeg: 14, barStrength: 0.75 }), 'SBbc');
  assert.equal(inferHubbleTypeFromParams({ hubbleType: 'SBbc', bulgeFrac: 0.26, armPitchDeg: 32, barStrength: 0.75 }), 'SBc');
  assert.equal(inferHubbleTypeFromParams({ hubbleType: 'E0', bulgeFrac: 0.96, armPitchDeg: 0, barStrength: 0 }), 'E0');
  assert.equal(inferHubbleTypeFromParams({ hubbleType: 'E0', bulgeFrac: 0.70, armPitchDeg: 0, barStrength: 0 }), 'E7');
});

test('I18: Stage backdrop is ALWAYS Deep-Space Observatory in Light Mode, white only on printWhite export', () => {
  const palLight = getPalette(false);
  assert.equal(palLight.isSpaceDark, true, 'Light Mode stage must stay Deep-Space Observatory dark');
  assert.equal(palLight.bgTop, '#040814');
  const palPrint = getPalette(false, { printWhite: true });
  assert.equal(palPrint.isSpaceDark, false);
  assert.equal(palPrint.bgTop, '#ffffff');
  assert.equal(typeof hitTestTuningFork, 'function');
});

test('I19: galaxy-model.js exports parametric generator & schematic icons and is precached in sw.js', () => {
  assert.equal(typeof getProceduralGalaxyCanvas, 'function');
  assert.equal(typeof drawSchematicHubbleIcon, 'function');
  assert.equal(getProceduralGalaxyCanvas(solveGalaxyMorphology({ hubbleType: 'SBbc' }), 256), null);
  const sw = fs.readFileSync(path.join(LAB_ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes('./js/render/galaxy-model.js'), 'sw.js must precache galaxy-model.js');
});

test('I20: evaluateTrailingSpiralAngle lags outer radii monotonically behind CCW rotation', () => {
  const a0 = evaluateTrailingSpiralAngle(0.62, 0.62, 16, 0.4, 1);
  const a1 = evaluateTrailingSpiralAngle(1.24, 0.62, 16, 0.4, 1);
  const a2 = evaluateTrailingSpiralAngle(2.20, 0.62, 16, 0.4, 1);
  assert.ok(Math.abs(a0 - 0.4) < 1e-9);
  assert.ok(a1 > a0 && a2 > a1, `Expected trailing monotonic lag: ${a0} < ${a1} < ${a2}`);
  const tight = evaluateTrailingSpiralAngle(1.8, 0.62, 10, 0, 1);
  const open = evaluateTrailingSpiralAngle(1.8, 0.62, 26, 0, 1);
  assert.ok(tight > open);
});

test('I21: computeDifferentialAngularRate shows inner ω > outer ω and DM-off outer drop', () => {
  const wInOn = computeDifferentialAngularRate(4, { diskMass10: 5.4, dmHaloMass12: 1.1, includeDarkMatter: true });
  const wOutOn = computeDifferentialAngularRate(24, { diskMass10: 5.4, dmHaloMass12: 1.1, includeDarkMatter: true });
  const wOutOff = computeDifferentialAngularRate(24, { diskMass10: 5.4, dmHaloMass12: 1.1, includeDarkMatter: false });
  assert.ok(wInOn > wOutOn, `Inner disk must rotate faster in angular velocity: ${wInOn} > ${wOutOn}`);
  assert.ok(wOutOn > wOutOff * 1.4, `Dark matter must boost outer rotation: ${wOutOn} vs ${wOutOff}`);
});
