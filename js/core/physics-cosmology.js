/**
 * Galaxies & Cosmology Lab — Modes 3 & 4: Cosmic History, CMB Blackbody, Curvature & Friedmann
 * Pure, deterministic, DOM-free ES Module (zero dead exports).
 */

export const T_CMB_0 = 2.7255;
export const WIEN_B_UM_K = 2897.772;
export const C_LIGHT = 299792458;
export const H_PLANCK = 6.62607015e-34;
export const K_BOLTZ = 1.380649e-23;
export const G_SI = 6.67430e-11;
export const MPC_TO_M = 3.085677581e22;

export const COSMO_PRESETS = Object.freeze({
  concordance: { id: 'concordance', nameTh: 'ΛCDM (เอกภพจริง)', h0: 67.4, omegaM: 0.315, omegaL: 0.685, color: '#38bdf8' },
  'einstein-desitter': { id: 'einstein-desitter', nameTh: 'สสารล้วน (EdS)', h0: 67.4, omegaM: 1.0, omegaL: 0.0, color: '#fbbf24' },
  'big-crunch': { id: 'big-crunch', nameTh: 'ยุบตัว (Big Crunch)', h0: 67.4, omegaM: 2.2, omegaL: 0.0, color: '#fb7185' },
  coasting: { id: 'coasting', nameTh: 'ขยายคงที่ (Coasting)', h0: 67.4, omegaM: 0.05, omegaL: 0.0, color: '#34d399' }
});

export const COSMIC_EPOCHS = Object.freeze([
  { id: 'inflation', nameTh: 'การพองตัว (Inflation)', logStart: -36, logEnd: -32, tLabelTh: '10⁻³⁶–10⁻³² s', zLabel: 'z > 10²⁶', descTh: 'อวกาศขยายตัวอย่างรวดเร็วแบบเอ็กซ์โปเนนเชียล', color: '#a78bfa' },
  { id: 'qgp', nameTh: 'พลาสมาควาร์ก–กลูออน', logStart: -32, logEnd: -4, tLabelTh: '10⁻¹²–10⁻⁴ s', zLabel: 'z ~ 10¹³', descTh: 'อุณหภูมิสูงกว่า 10¹² K ก่อนโปรตอน–นิวตรอนก่อตัว', color: '#f472b6' },
  { id: 'bbn', nameTh: 'สังเคราะห์นิวเคลียส (BBN)', logStart: -4, logEnd: 3.1, tLabelTh: '3–20 นาที', zLabel: 'z ~ 10⁹', descTh: 'เกิดสัดส่วนมวลไฮโดรเจน 75% : ฮีเลียม 25%', color: '#fb7185' },
  { id: 'recombination', nameTh: 'ยุคกำเนิด CMB (Recombination)', logStart: 3.1, logEnd: 13.1, tLabelTh: '380,000 ปี', zLabel: 'z ≈ 1,100', descTh: 'อิเล็กตรอนรวมกับโปรตอน แสง CMB เดินทางอิสระ (T ≈ 3,000 K)', color: '#fbbf24' },
  { id: 'dark-ages', nameTh: 'ยุคมืด (Dark Ages)', logStart: 13.1, logEnd: 15.5, tLabelTh: '0.4–150 ล้านปี', zLabel: 'z ≈ 1,100–20', descTh: 'เอกภพเย็นตัวลงและยังไม่มีดาวฤกษ์ดวงแรก', color: '#64748b' },
  { id: 'cosmic-dawn', nameTh: 'ดาวฤกษ์และกาแล็กซีแรก', logStart: 15.5, logEnd: 16.9, tLabelTh: '0.2–3 พันล้านปี', zLabel: 'z ≈ 20–2', descTh: 'ก่อตัวกาแล็กซีแรกและโครงสร้างใยแมงมุมเอกภพ', color: '#38bdf8' },
  { id: 'present', nameTh: 'ปัจจุบัน (เอกภพเร่งความเร็ว)', logStart: 16.9, logEnd: 17.65, tLabelTh: '13.8 พันล้านปี', zLabel: 'z = 0', descTh: 'พลังงานมืดครองเอกภพ (ΩΛ ≈ 0.685)', color: '#34d399' }
]);

function hOverH0(a, omegaM, omegaL) {
  const omegaR = 9e-5;
  const omegaK = 1 - omegaM - omegaL - omegaR;
  const val = omegaR / (a ** 4) + omegaM / (a ** 3) + omegaK / (a * a) + omegaL;
  return val > 0 ? Math.sqrt(val) : 0;
}

/**
 * Full Friedmann cosmology state via numerical quadrature (age, lookback, curvature, q0, z_acc, fate).
 */
export function solveCosmologyState({
  h0 = 67.4,
  omegaM = 0.315,
  omegaL = 0.685,
  zProbe = 1.0
} = {}) {
  const H0 = Math.max(40, Math.min(100, Number(h0) || 67.4));
  const oM = Math.max(0.01, Math.min(2.8, Number(omegaM) ?? 0.315));
  const oL = Math.max(0, Math.min(2.0, Number(omegaL) ?? 0.685));
  const oR = 9e-5;
  const omegaTot = oM + oL + oR;
  const omegaK = 1 - omegaTot;
  const hubbleTimeGyr = 977.792 / H0;

  // Compute age t0 = (1/H0) ∫_0^1 da / (a E(a)) via midpoint quadrature
  const integrateAgeFrom0 = (aEnd) => {
    const n = 220;
    const da = aEnd / n;
    let sum = 0;
    for (let i = 0; i < n; i += 1) {
      const a = (i + 0.5) * da;
      const e = hOverH0(a, oM, oL);
      if (e > 1e-6) sum += 1 / (a * e);
    }
    return sum * da * hubbleTimeGyr;
  };
  const ageGyr = integrateAgeFrom0(1.0);
  const aProbe = 1 / (1 + Math.max(0, Math.min(1100, Number(zProbe) || 0)));
  const lookbackGyr = Math.max(0, ageGyr - integrateAgeFrom0(aProbe));

  const q0 = 0.5 * oM - oL;
  const h0Si = (H0 * 1000) / MPC_TO_M;
  const rhoCritKgM3 = (3 * h0Si * h0Si) / (8 * Math.PI * G_SI);

  let curvatureType = 'flat';
  let curvatureLabelTh = 'แบน (k = 0, Ωรวม ≈ 1)';
  if (omegaK < -0.025) {
    curvatureType = 'closed';
    curvatureLabelTh = 'ปิดทรงกลม (k = +1, Ωรวม > 1)';
  } else if (omegaK > 0.025) {
    curvatureType = 'open';
    curvatureLabelTh = 'เปิดอานม้า (k = −1, Ωรวม < 1)';
  }
  const triangleSumDeg = 180 - omegaK * 28; // visual geodesic triangle excess/deficit

  // Acceleration redshift where q(z) = 0 -> Ω_m (1+z)^3 = 2 Ω_Λ
  const zAcc = oL > 0.005 && oM > 0 ? Math.max(-0.99, Math.cbrt((2 * oL) / oM) - 1) : null;

  let fate = 'big-freeze';
  let fateLabelTh = 'ขยายตัวตลอดกาล (Big Freeze)';
  if (oL < 0.001 && oM > 1.01) {
    fate = 'big-crunch';
    fateLabelTh = 'หยุดขยายแล้วยุบตัว (Big Crunch)';
  } else if (oL > 0.2 && oL > 0.5 * oM) {
    fate = 'accelerating';
    fateLabelTh = 'ขยายตัวแบบเร่งความเร็ว (ΛCDM)';
  } else if (Math.abs(oM - 1) < 0.05 && oL < 0.05) {
    fate = 'eds';
    fateLabelTh = 'ขยายตัวช้าลงสู่ขีดจำกัด (EdS)';
  }

  return {
    h0: H0,
    omegaM: oM,
    omegaL: oL,
    omegaK,
    omegaTot,
    ageGyr,
    lookbackGyr,
    hubbleTimeGyr,
    q0,
    rhoCritKgM3,
    curvatureType,
    curvatureLabelTh,
    triangleSumDeg,
    zAcc,
    fate,
    fateLabelTh
  };
}

/**
 * Integrate full a(t) and H(t) trajectory including past turnaround a_max back to a -> 0 for Big Crunch.
 */
export function integrateScaleFactorHistory({
  h0 = 67.4,
  omegaM = 0.315,
  omegaL = 0.685,
  tSpanFutureGyr = 22,
  steps = 120
} = {}) {
  const st = solveCosmologyState({ h0, omegaM, omegaL });
  const t0 = st.ageGyr;
  const hFactor = 1 / st.hubbleTimeGyr; // H0 in Gyr^-1

  // Past points from t ~ 0 to t0
  const points = [];
  const half = Math.floor(steps * 0.45);
  let a = 0.02;
  let t = 0.02;
  const dtPast = Math.max(0.01, (t0 - t) / half);
  for (let i = 0; i <= half; i += 1) {
    const ti = (i / half) * t0;
    const hNow = a > 0.01 ? st.h0 * hOverH0(a, st.omegaM, st.omegaL) : st.h0 * 10;
    points.push({ tGyr: ti, tRelGyr: ti - t0, a: Math.min(1.0, Math.max(0.01, a)), hKmsMpc: hNow });
    // RK2 midpoint step
    const k1 = a * hOverH0(a, st.omegaM, st.omegaL) * hFactor;
    const aMid = Math.max(0.01, a + 0.5 * dtPast * k1);
    const k2 = aMid * hOverH0(aMid, st.omegaM, st.omegaL) * hFactor;
    a = Math.min(1.0, a + dtPast * k2);
  }
  points[points.length - 1] = { tGyr: t0, tRelGyr: 0, a: 1.0, hKmsMpc: st.h0 };

  // Future points using second-order acceleration equation da²/dt² = H0² [Ω_Λ a - Ω_m/(2a²)]
  let aF = 1.0;
  let vF = 1.0 * hFactor; // da/dt at today
  const futSteps = steps - half;
  const dtF = tSpanFutureGyr / futSteps;
  const accel = (aVal) => (hFactor * hFactor) * (st.omegaL * aVal - st.omegaM / (2 * Math.max(0.0025, aVal * aVal)));

  for (let i = 1; i <= futSteps; i += 1) {
    // Sub-step 4× for crisp Big Crunch turnaround accuracy
    for (let s = 0; s < 4; s += 1) {
      const ds = dtF * 0.25;
      const acc1 = accel(aF);
      vF += acc1 * ds * 0.5;
      aF += vF * ds;
      if (aF <= 0.02) {
        aF = 0.0;
        vF = 0.0;
        break;
      }
      const acc2 = accel(aF);
      vF += acc2 * ds * 0.5;
    }
    const ti = t0 + i * dtF;
    const hNow = aF > 0.02 ? (vF / aF) / hFactor * st.h0 : 0;
    points.push({ tGyr: ti, tRelGyr: i * dtF, a: Math.max(0, Math.min(4.2, aF)), hKmsMpc: hNow });
    if (aF <= 0) break;
  }

  return { state: st, points, t0Gyr: t0 };
}

/**
 * Map log10(t/sec) ∈ [-36, 17.65] to active cosmic epoch, temperature, redshift & expansion bell radius.
 */
export function solveCosmicEpoch(logTimeSec = 13.0) {
  const lt = Math.max(-36, Math.min(17.65, Number(logTimeSec) || 13.0));
  const frac = (lt + 36) / (17.65 + 36);
  const epoch = COSMIC_EPOCHS.find((e) => lt >= e.logStart && lt <= e.logEnd) || COSMIC_EPOCHS[COSMIC_EPOCHS.length - 1];
  // Smooth physical scaling approximations for T(t) and z(t)
  const tempK = lt < 13.1
    ? Math.min(1e27, 3000 * Math.pow(10, (13.1 - lt) * 0.5))
    : Math.max(T_CMB_0, T_CMB_0 * Math.pow(10, (17.64 - lt) * 0.67));
  const z = Math.max(0, tempK / T_CMB_0 - 1);
  const scaleBellR = Math.min(1.0, 0.08 + 0.30 * Math.pow(frac, 0.65) + 0.62 * Math.pow(Math.max(0, frac - 0.55) / 0.45, 1.8));
  return {
    logTimeSec: lt,
    frac,
    epoch,
    tempK,
    z,
    scaleBellR
  };
}

/**
 * Planck CMB blackbody spectrum B_ν(T) at T(z) = 2.7255(1 + z) K and Wien peak.
 */
export function solveCmbBlackbody({ z = 0, includeDipole = false } = {}) {
  const zVal = Math.max(0, Math.min(1100, Number(z) || 0));
  const tempK = T_CMB_0 * (1 + zVal);
  const lambdaPeakUm = WIEN_B_UM_K / tempK;
  const lambdaPeakMm = lambdaPeakUm / 1000;
  // Peak of B_nu occurs at h*nu / (k*T) ≈ 2.82144
  const freqPeakGHz = (2.82144 * K_BOLTZ * tempK) / (H_PLANCK * 1e9);

  const curve = [];
  const fMin = freqPeakGHz * 0.08;
  const fMax = freqPeakGHz * 3.6;
  let maxB = 1e-30;
  const raw = [];
  for (let i = 0; i <= 72; i += 1) {
    const freqGHz = fMin + (i / 72) * (fMax - fMin);
    const nu = freqGHz * 1e9;
    const x = Math.min(50, (H_PLANCK * nu) / (K_BOLTZ * tempK));
    const bVal = (2 * H_PLANCK * nu * nu * nu) / (C_LIGHT * C_LIGHT * Math.max(1e-12, Math.expm1(x)));
    if (bVal > maxB) maxB = bVal;
    raw.push({ freqGHz, bVal });
  }
  for (const r of raw) {
    curve.push({ freqGHz: r.freqGHz, intensityNorm: r.bVal / maxB });
  }

  return {
    z: zVal,
    tempK,
    lambdaPeakMm,
    freqPeakGHz,
    includeDipole: Boolean(includeDipole),
    dipoleAmpMk: includeDipole ? 3.36 : 0,
    anisotropyAmpUk: 200,
    curve
  };
}

/**
 * Deterministic spherical-harmonic-inspired CMB anisotropy temperature perturbation field.
 * Acoustic peaks ≈ ±200 μK; optional Galactic dipole ≈ ±3.36 mK along (264°, +48°).
 */
export function evaluateCmbAnisotropyField(lonRad, latRad, { includeDipole = false } = {}) {
  const cLat = Math.cos(latRad);
  const x = cLat * Math.cos(lonRad);
  const y = cLat * Math.sin(lonRad);
  const z = Math.sin(latRad);

  const a1 = Math.sin(x * 7.2 + y * 3.1) * Math.cos(z * 6.4 - 0.5);
  const a2 = Math.cos(y * 11.4 - z * 5.2 + 0.8) * Math.sin(x * 9.8 + 1.2);
  const a3 = Math.sin((x + y) * 14.0 - z * 11.0) * 0.48;
  const a4 = Math.cos((x - z) * 19.0 + y * 17.0) * 0.28;
  const dTmicroK = (a1 * 0.42 + a2 * 0.34 + a3 * 0.16 + a4 * 0.08) * 210;

  if (!includeDipole) {
    return { dTmicroK, norm: Math.max(-1, Math.min(1, dTmicroK / 220)) };
  }
  // Galactic dipole unit vector at (l = 264°, b = +48°)
  const l0 = (264 * Math.PI) / 180;
  const b0 = (48 * Math.PI) / 180;
  const dx = Math.cos(b0) * Math.cos(l0);
  const dy = Math.cos(b0) * Math.sin(l0);
  const dz = Math.sin(b0);
  const dot = x * dx + y * dy + z * dz;
  const totalMicroK = dTmicroK + dot * 3360;
  return { dTmicroK: totalMicroK, norm: Math.max(-1, Math.min(1, totalMicroK / 3400)) };
}
