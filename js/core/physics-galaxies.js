/**
 * Galaxies & Cosmology Lab — Mode 1: Hubble Tuning Fork, Milky Way & Dark Matter Rotation Curve
 * Pure, deterministic, DOM-free ES Module (zero dead exports).
 */

export const DEG2RAD = Math.PI / 180;
export const G_KPC_KMS2_MSUN = 4.30091e-6; // (kpc (km/s)^2) / M⊙

export const MILKY_WAY_SPEC = Object.freeze({
  type: 'SBbc',
  nameTh: 'ทางช้างเผือก (SBbc)',
  diskRadiusKpc: 16.0,
  barLengthKpc: 4.1,
  barAngleDeg: 27,
  sunRadiusKpc: 8.2,
  sunSpeedKms: 220,
  sunPeriodMyr: 230,
  arms: [
    { id: 'perseus', nameTh: 'แขนเพอร์ซีอุส', phaseDeg: 25, weight: 1.0 },
    { id: 'scutum', nameTh: 'แขนสคูตัม–เซนทอรัส', phaseDeg: 205, weight: 1.0 },
    { id: 'sagittarius', nameTh: 'แขนคนยิงธนู–คารีนา', phaseDeg: 115, weight: 0.72 },
    { id: 'norma', nameTh: 'แขนนอร์มา–รอบนอก', phaseDeg: 295, weight: 0.68 }
  ]
});

export const HUBBLE_TYPES = Object.freeze({
  E0: { id: 'E0', family: 'elliptical', labelTh: 'กาแล็กซีรี E0', ellipticity: 0.0, bulgeFrac: 0.96, armCount: 0, armPitchDeg: 0, barStrength: 0.0, diskFlatness: 0.92, dustFrac: 0.02, tintHex: '#fde68a' },
  E4: { id: 'E4', family: 'elliptical', labelTh: 'กาแล็กซีรี E4', ellipticity: 0.4, bulgeFrac: 0.94, armCount: 0, armPitchDeg: 0, barStrength: 0.0, diskFlatness: 0.58, dustFrac: 0.03, tintHex: '#fcd34d' },
  E7: { id: 'E7', family: 'elliptical', labelTh: 'กาแล็กซีรี E7', ellipticity: 0.7, bulgeFrac: 0.90, armCount: 0, armPitchDeg: 0, barStrength: 0.0, diskFlatness: 0.34, dustFrac: 0.05, tintHex: '#fbbf24' },
  S0: { id: 'S0', family: 'lenticular', labelTh: 'กาแล็กซีเลนส์ S0', ellipticity: 0.3, bulgeFrac: 0.68, armCount: 0, armPitchDeg: 0, barStrength: 0.05, diskFlatness: 0.18, dustFrac: 0.08, tintHex: '#fef08a' },
  Sa: { id: 'Sa', family: 'spiral', labelTh: 'กาแล็กซีก้นหอย Sa', ellipticity: 0.0, bulgeFrac: 0.54, armCount: 2, armPitchDeg: 10, barStrength: 0.0, diskFlatness: 0.12, dustFrac: 0.18, tintHex: '#bae6fd' },
  Sb: { id: 'Sb', family: 'spiral', labelTh: 'กาแล็กซีก้นหอย Sb', ellipticity: 0.0, bulgeFrac: 0.34, armCount: 2, armPitchDeg: 16, barStrength: 0.0, diskFlatness: 0.10, dustFrac: 0.25, tintHex: '#7dd3fc' },
  Sc: { id: 'Sc', family: 'spiral', labelTh: 'กาแล็กซีก้นหอย Sc', ellipticity: 0.0, bulgeFrac: 0.16, armCount: 4, armPitchDeg: 24, barStrength: 0.0, diskFlatness: 0.08, dustFrac: 0.34, tintHex: '#38bdf8' },
  SBa: { id: 'SBa', family: 'barred', labelTh: 'ก้นหอยมีคาน SBa', ellipticity: 0.0, bulgeFrac: 0.48, armCount: 2, armPitchDeg: 11, barStrength: 0.72, diskFlatness: 0.12, dustFrac: 0.18, tintHex: '#93c5fd' },
  SBb: { id: 'SBb', family: 'barred', labelTh: 'ก้นหอยมีคาน SBb', ellipticity: 0.0, bulgeFrac: 0.32, armCount: 2, armPitchDeg: 16, barStrength: 0.78, diskFlatness: 0.10, dustFrac: 0.26, tintHex: '#60a5fa' },
  SBbc: { id: 'SBbc', family: 'barred', labelTh: 'ทางช้างเผือก (SBbc)', ellipticity: 0.0, bulgeFrac: 0.26, armCount: 4, armPitchDeg: 14, barStrength: 0.75, diskFlatness: 0.09, dustFrac: 0.30, tintHex: '#7dd3fc', isMilkyWay: true },
  SBc: { id: 'SBc', family: 'barred', labelTh: 'ก้นหอยมีคาน SBc', ellipticity: 0.0, bulgeFrac: 0.15, armCount: 4, armPitchDeg: 24, barStrength: 0.85, diskFlatness: 0.08, dustFrac: 0.36, tintHex: '#38bdf8' },
  Irr: { id: 'Irr', family: 'irregular', labelTh: 'กาแล็กซีไร้รูปทรง Irr', ellipticity: 0.25, bulgeFrac: 0.10, armCount: 0, armPitchDeg: 0, barStrength: 0.15, diskFlatness: 0.42, dustFrac: 0.40, tintHex: '#93c5fd' }
});

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function seededRandom(seed = 1337) {
  let s = (Math.floor(seed) >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Natural 1:1 turntable pointer drag (dx > 0 rotates front right, pitch clamped [-45, 82]).
 */
export function applyTurntableDrag(cam, dx, dy) {
  const nextYaw = (((cam.yawDeg ?? 0) - dx * 0.35) % 360 + 360) % 360;
  const nextPitch = clamp((cam.pitchDeg ?? 32) + dy * 0.28, -45, 82);
  return { yawDeg: nextYaw, pitchDeg: nextPitch };
}

/**
 * Infer the closest textbook Hubble Tuning Fork class from live morphology sliders.
 * Pure, deterministic, DOM-free helper synced with slider drag in Mode 1A.
 */
export function inferHubbleTypeFromParams({
  hubbleType = 'Sa',
  bulgeFrac = 0.34,
  armPitchDeg = 14,
  barStrength = 0
} = {}) {
  const b = clamp(Number(bulgeFrac) || 0, 0.05, 0.98);
  const p = clamp(Number(armPitchDeg) || 0, 0, 38);
  const bar = clamp(Number(barStrength) || 0, 0, 1);
  const cur = String(hubbleType || 'Sa');

  // Elliptical branch: transition out if user opens spiral arms or builds a bar
  if (cur === 'E0' || cur === 'E4' || cur === 'E7') {
    if (p < 6 && bar < 0.35) {
      if (b >= 0.93) return 'E0';
      if (b >= 0.78) return 'E4';
      return 'E7';
    }
  }

  // Irregular branch: stay Irr only while arms/bar/bulge stay low
  if (cur === 'Irr' && p < 6 && bar < 0.35 && b < 0.45) {
    return 'Irr';
  }

  // Lenticular S0: tight/absent arms, no strong bar, prominent bulge
  if (p < 4 && bar < 0.35 && b >= 0.55) {
    return 'S0';
  }

  const isBarred = bar >= 0.35;

  // Preserve Milky Way SBbc inside its neighborhood
  if (cur === 'SBbc' && isBarred && p >= 11 && p <= 19 && b >= 0.18 && b <= 0.36) {
    return 'SBbc';
  }

  // Tightly wound arms + large bulge -> a
  if ((p < 14 && b >= 0.42) || p < 11) {
    return isBarred ? 'SBa' : 'Sa';
  }

  // Widely open arms + smaller bulge -> c
  if (p > 24 || (p >= 20 && b <= 0.24)) {
    return isBarred ? 'SBc' : 'Sc';
  }

  return isBarred ? 'SBb' : 'Sb';
}

/**
 * Resolve Hubble Tuning Fork morphology parameters with live user overrides.
 */
export function solveGalaxyMorphology({
  hubbleType = 'SBbc',
  bulgeFrac = null,
  armPitchDeg = null,
  barStrength = null
} = {}) {
  const base = HUBBLE_TYPES[hubbleType] || HUBBLE_TYPES.SBbc;
  const bFrac = bulgeFrac === null || bulgeFrac === undefined ? base.bulgeFrac : clamp(Number(bulgeFrac), 0.05, 0.98);
  const pitch = armPitchDeg === null || armPitchDeg === undefined ? base.armPitchDeg : clamp(Number(armPitchDeg), 0, 38);
  const bar = barStrength === null || barStrength === undefined ? base.barStrength : clamp(Number(barStrength), 0, 1);
  return {
    ...base,
    bulgeFrac: bFrac,
    armPitchDeg: pitch,
    barStrength: bar,
    isMilkyWay: Boolean(base.isMilkyWay),
    barAngleDeg: base.isMilkyWay ? MILKY_WAY_SPEC.barAngleDeg : 18
  };
}

/**
 * Deterministic 3D star/dust/halo cloud generator morphing smoothly across all Hubble types.
 * Returns normalized coordinates in units where Milky Way R_disk ≈ 1.0 (16 kpc).
 */
export function generateGalaxyStarField(morph, { count = 720, seed = 1337 } = {}) {
  const rng = seededRandom(seed);
  const n = Math.max(120, Math.min(1200, Math.round(count)));
  const positions = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const radii = new Float32Array(n);
  const isSpiral = morph.family === 'spiral' || morph.family === 'barred';
  const isEllip = morph.family === 'elliptical';
  const isIrr = morph.family === 'irregular';
  const armCount = Math.max(isSpiral ? (morph.armCount || 2) : 0, morph.barStrength > 0.25 && isSpiral ? 2 : 0);
  const pitchRad = Math.max(0.14, (morph.armPitchDeg || 14) * DEG2RAD);
  const barRad = (morph.barAngleDeg || 27) * DEG2RAD;
  const tanPitch = Math.tan(pitchRad);

  for (let i = 0; i < n; i += 1) {
    const u = rng();
    const v = rng();
    const w = rng();
    let x = 0; let y = 0; let z = 0;
    let r = 0.5;
    let cr = 0.78; let cg = 0.88; let cb = 1.0;

    if (isEllip) {
      const rr = Math.pow(u, 0.58) * 0.92;
      const th = v * Math.PI * 2;
      const ph = Math.acos(2 * w - 1);
      const q = 1 - morph.ellipticity * 0.72;
      x = rr * Math.sin(ph) * Math.cos(th);
      z = rr * Math.sin(ph) * Math.sin(th) * q;
      y = rr * Math.cos(ph) * (0.45 + 0.5 * q);
      r = Math.hypot(x, z);
      cr = 1.0; cg = 0.84 - rr * 0.14; cb = 0.58 - rr * 0.18;
    } else if (isIrr) {
      const clump = i % 3;
      const ox = clump === 0 ? -0.35 : clump === 1 ? 0.34 : 0.0;
      const oz = clump === 0 ? -0.14 : clump === 1 ? 0.22 : -0.32;
      const rr = Math.pow(u, 0.72) * 0.48;
      const th = v * Math.PI * 2;
      x = ox + rr * Math.cos(th);
      z = oz + rr * Math.sin(th) * 0.78;
      y = (w - 0.5) * 0.34 * (1 - rr);
      r = Math.hypot(x, z);
      cr = clump === 2 ? 0.98 : 0.52;
      cg = clump === 2 ? 0.62 : 0.82;
      cb = clump === 2 ? 0.84 : 1.0;
    } else if (u < morph.bulgeFrac * 0.62) {
      // Nuclear bulge (older golden-yellow Population II stars)
      const rr = Math.pow(v, 0.65) * 0.28 * (0.65 + morph.bulgeFrac * 0.6);
      const th = rng() * Math.PI * 2;
      const ph = Math.acos(2 * w - 1);
      x = rr * Math.sin(ph) * Math.cos(th);
      z = rr * Math.sin(ph) * Math.sin(th);
      y = rr * Math.cos(ph) * 0.52;
      r = Math.hypot(x, z);
      cr = 1.0; cg = 0.88; cb = 0.62;
    } else if (morph.barStrength > 0.15 && u < morph.bulgeFrac * 0.62 + morph.barStrength * 0.20) {
      // Central bar rotated by Milky Way 27° angle
      const s = (v - 0.5) * 0.58 * morph.barStrength;
      const t = (w - 0.5) * 0.14;
      x = s * Math.cos(barRad) - t * Math.sin(barRad);
      z = s * Math.sin(barRad) + t * Math.cos(barRad);
      y = (rng() - 0.5) * 0.08;
      r = Math.hypot(x, z);
      cr = 1.0; cg = 0.82; cb = 0.54;
    } else {
      // Exponential disk + logarithmic spiral arms + halo globulars
      const isHalo = rng() < 0.08;
      if (isHalo) {
        const rr = 0.35 + rng() * 0.72;
        const th = v * Math.PI * 2;
        const ph = Math.acos(2 * w - 1);
        x = rr * Math.sin(ph) * Math.cos(th);
        z = rr * Math.sin(ph) * Math.sin(th);
        y = rr * Math.cos(ph) * 0.68;
        r = rr;
        cr = 0.96; cg = 0.86; cb = 0.68;
      } else {
        r = 0.14 + Math.pow(v, 0.72) * 0.92;
        if (armCount > 0) {
          const armIdx = i % armCount;
          const baseAng = barRad + (armIdx / armCount) * Math.PI * 2;
          const twist = Math.log(Math.max(1.0, r / 0.16)) / Math.max(0.22, tanPitch);
          const spread = (w - 0.5) * (0.28 + r * 0.18);
          const ang = baseAng + twist + spread;
          x = r * Math.cos(ang);
          z = r * Math.sin(ang);
          // Blue-white OB associations along arm ridges, pink H II knots occasionally
          if (rng() < 0.10) { cr = 0.98; cg = 0.48; cb = 0.72; }
          else { cr = 0.46 + 0.36 * (1 - r); cg = 0.78 + 0.14 * (1 - r); cb = 1.0; }
        } else {
          const ang = v * Math.PI * 2;
          x = r * Math.cos(ang);
          z = r * Math.sin(ang);
          cr = 0.92; cg = 0.85; cb = 0.66;
        }
        y = (rng() - 0.5) * morph.diskFlatness * (0.45 + 0.6 * Math.exp(-r * 2.2));
      }
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    colors[i * 3] = cr;
    colors[i * 3 + 1] = cg;
    colors[i * 3 + 2] = cb;
    radii[i] = Math.max(0.05, r);
  }

  return { count: n, positions, colors, radii };
}

/**
 * Multi-component galaxy rotation curve solver:
 *  - Hernquist bulge: v_b²(r) = G M_b r / (r + a_b)²
 *  - Freeman/effective exponential disk approximation: smooth peak near 2.15 R_d
 *  - Cold gas extended disk
 *  - NFW Dark Matter halo: M(<r) = M_0 [ln(1+x) - x/(1+x)]
 */
export function solveRotationCurvePoint({
  rKpc = 8.2,
  bulgeMass10 = 1.6,
  diskMass10 = 5.4,
  gasMass10 = 1.2,
  dmHaloMass12 = 1.1,
  dmScaleKpc = 14.0,
  includeDarkMatter = true
} = {}) {
  const r = Math.max(0.25, Math.min(45, Number(rKpc) || 8.2));
  const mBulge = Math.max(0.05, Number(bulgeMass10) || 1.6) * 1e10;
  const mDisk = Math.max(0.1, Number(diskMass10) || 5.4) * 1e10;
  const mGas = Math.max(0, Number(gasMass10) || 1.2) * 1e10;
  const mHalo = Math.max(0.0, Number(dmHaloMass12) || 1.1) * 1e12;
  const rs = Math.max(4.0, Number(dmScaleKpc) || 14.0);

  // Hernquist bulge scale radius a_b = 0.8 kpc
  const aBulge = 0.8;
  const mBulgeEnc = mBulge * (r * r) / ((r + aBulge) * (r + aBulge));
  const vBulge2 = (G_KPC_KMS2_MSUN * mBulgeEnc) / r;

  // Exponential disk (R_d = 2.8 kpc) enclosed mass fraction 1 - (1 + r/R_d) e^(-r/R_d)
  const rd = 2.8;
  const xd = r / rd;
  const mDiskEnc = mDisk * (1 - (1 + xd) * Math.exp(-xd));
  const vDisk2 = (G_KPC_KMS2_MSUN * mDiskEnc) / r;

  // Extended gas disk (R_g = 7.5 kpc)
  const rg = 7.5;
  const xg = r / rg;
  const mGasEnc = mGas * (1 - (1 + xg) * Math.exp(-xg));
  const vGas2 = (G_KPC_KMS2_MSUN * mGasEnc) / r;

  // NFW dark matter halo profile (normalized so M(<12 rs) ≈ mHalo)
  let mDmEnc = 0;
  if (includeDarkMatter && mHalo > 0) {
    const x = r / rs;
    const norm = Math.log(1 + 12) - 12 / 13;
    const fx = Math.log(1 + x) - x / (1 + x);
    mDmEnc = mHalo * (fx / norm);
  }
  const vDm2 = (G_KPC_KMS2_MSUN * mDmEnc) / r;

  const vLum2 = vBulge2 + vDisk2 + vGas2;
  const vTot2 = vLum2 + vDm2;
  const vBulgeKms = Math.sqrt(Math.max(0, vBulge2));
  const vDiskKms = Math.sqrt(Math.max(0, vDisk2));
  const vGasKms = Math.sqrt(Math.max(0, vGas2));
  const vDmKms = Math.sqrt(Math.max(0, vDm2));
  const vLumKms = Math.sqrt(Math.max(0, vLum2));
  const vTotKms = Math.sqrt(Math.max(0, vTot2));

  const enclosedMass10 = (mBulgeEnc + mDiskEnc + mGasEnc + mDmEnc) / 1e10;
  const dmFraction = mBulgeEnc + mDiskEnc + mGasEnc + mDmEnc > 0
    ? mDmEnc / (mBulgeEnc + mDiskEnc + mGasEnc + mDmEnc)
    : 0;
  // Angular speed: 1 km/s/kpc ≈ 0.0010227 rad/Myr
  const omegaRadPerMyr = (vTotKms / r) * 0.0010227;
  const periodMyr = omegaRadPerMyr > 1e-6 ? (2 * Math.PI) / omegaRadPerMyr : Infinity;

  return {
    rKpc: r,
    vBulgeKms,
    vDiskKms,
    vGasKms,
    vDmKms,
    vLumKms,
    vTotKms,
    enclosedMass10,
    dmFraction,
    omegaRadPerMyr,
    periodMyr
  };
}

/**
 * Sample radial rotation curve & enclosed mass profile for Chart 1 and Mini-Chart.
 */
export function sampleRotationCurve(params = {}, { rMinKpc = 0.5, rMaxKpc = 30.0, steps = 60 } = {}) {
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const rKpc = rMinKpc + (i / steps) * (rMaxKpc - rMinKpc);
    pts.push(solveRotationCurvePoint({ ...params, rKpc }));
  }
  return pts;
}

/**
 * Exact logarithmic spiral angle for strictly TRAILING arms.
 * When a galaxy rotates CCW (angle decreasing in Three.js XZ or 2D Canvas),
 * outer radii lag behind inner radii by ln(r / rStart) / tan(pitch).
 */
export function evaluateTrailingSpiralAngle(r, rStart, pitchDeg = 14, baseAngle = 0, ccwSign = 1) {
  const rr = Math.max(1e-4, Number(r) || 1);
  const r0 = Math.max(1e-4, Number(rStart) || 1);
  const pitchRad = clamp((Number(pitchDeg) || 14) * DEG2RAD, 0.10, 0.72);
  const ratio = Math.max(1.0, rr / r0);
  return baseAngle + (ccwSign >= 0 ? 1 : -1) * (Math.log(ratio) / Math.tan(pitchRad));
}

/**
 * Relative differential angular velocity ω(r) = v(r) / max(2, r) used to drive
 * physically consistent shear rotation across both 3D & 2D galaxy views.
 */
export function computeDifferentialAngularRate(rKpc, params = {}) {
  const pt = solveRotationCurvePoint({ ...params, rKpc });
  return pt.vTotKms / Math.max(2.0, pt.rKpc);
}
