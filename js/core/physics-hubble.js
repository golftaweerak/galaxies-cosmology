/**
 * Galaxies & Cosmology Lab — Mode 2: Expanding Universe, Redshift, Hubble Law & Type Ia SN
 * Pure, deterministic, DOM-free ES Module (zero dead exports).
 */

export const C_KMS = 299792.458;
export const SN1A_ABS_MAG_B = -19.3;

export const SPECTRAL_LINES = Object.freeze([
  { id: 'caK', label: 'Ca II K', restNm: 393.4 },
  { id: 'caH', label: 'Ca II H', restNm: 396.8 },
  { id: 'hBeta', label: 'Hβ', restNm: 486.1 },
  { id: 'mgB', label: 'Mg b', restNm: 517.5 },
  { id: 'naD', label: 'Na D', restNm: 589.3 },
  { id: 'hAlpha', label: 'Hα', restNm: 656.3 }
]);

// Deterministic 3×3×3 co-moving galaxy lattice (index 13 is central node)
export const LATTICE_GALAXIES = Object.freeze((() => {
  const out = [];
  let idx = 0;
  for (let iz = -1; iz <= 1; iz += 1) {
    for (let iy = -1; iy <= 1; iy += 1) {
      for (let ix = -1; ix <= 1; ix += 1) {
        out.push({
          idx,
          label: idx === 13 ? 'G0 (ศูนย์กลาง)' : `G${idx + 1}`,
          x0: ix,
          y0: iy,
          z0: iz
        });
        idx += 1;
      }
    }
  }
  return out;
})());

/**
 * Smooth visible spectrum wavelength (nm) to RGB hex string + UV/IR tinting.
 */
export function wavelengthToRgb(nmInput) {
  const nm = Number(nmInput) || 550;
  let r = 0; let g = 0; let b = 0;
  if (nm < 380) { r = 0.52; g = 0.30; b = 0.92; } // UV indicator
  else if (nm < 440) { r = -(nm - 440) / 60; g = 0; b = 1; }
  else if (nm < 490) { r = 0; g = (nm - 440) / 50; b = 1; }
  else if (nm < 510) { r = 0; g = 1; b = -(nm - 510) / 20; }
  else if (nm < 580) { r = (nm - 510) / 70; g = 1; b = 0; }
  else if (nm < 645) { r = 1; g = -(nm - 645) / 65; b = 0; }
  else if (nm <= 700) { r = 1; g = 0; b = 0; }
  else { r = 0.58; g = 0.14; b = 0.18; } // IR indicator

  const ri = Math.round(Math.max(0, Math.min(1, r)) * 255);
  const gi = Math.round(Math.max(0, Math.min(1, g)) * 255);
  const bi = Math.round(Math.max(0, Math.min(1, b)) * 255);
  return { r: ri, g: gi, b: bi, css: `rgb(${ri}, ${gi}, ${bi})` };
}

function eFunc(z, omegaM, omegaL) {
  const omegaR = 9e-5;
  const omegaK = 1 - omegaM - omegaL - omegaR;
  const zp = 1 + z;
  return Math.sqrt(Math.max(1e-8, omegaR * zp ** 4 + omegaM * zp ** 3 + omegaK * zp * zp + omegaL));
}

/**
 * Exact cosmological redshift, comoving/luminosity distance, Hubble time & Type Ia SN modulus.
 */
export function solveHubbleRedshift({
  z = 0.15,
  h0 = 67.4,
  omegaM = 0.315,
  omegaL = 0.685
} = {}) {
  const zVal = Math.max(0, Math.min(3.5, Number(z) || 0));
  const H0 = Math.max(40, Math.min(100, Number(h0) || 67.4));
  const oM = Math.max(0.01, Math.min(2.5, Number(omegaM) ?? 0.315));
  const oL = Math.max(0, Math.min(2.0, Number(omegaL) ?? 0.685));
  const oK = 1 - oM - oL - 9e-5;

  const scaleFactorA = 1 / (1 + zVal);
  const vLinearKms = C_KMS * zVal;
  const betaSR = ((1 + zVal) ** 2 - 1) / ((1 + zVal) ** 2 + 1);
  const vDopplerKms = C_KMS * betaSR;

  // Simpson numerical integration for comoving distance d_C = (c/H0) ∫ dz'/E(z')
  const nSteps = 64;
  const dz = zVal / nSteps;
  let integral = 0;
  if (zVal > 0) {
    for (let i = 0; i <= nSteps; i += 1) {
      const zi = i * dz;
      const w = (i === 0 || i === nSteps) ? 1 : (i % 2 === 1 ? 4 : 2);
      integral += w / eFunc(zi, oM, oL);
    }
    integral *= dz / 3;
  }
  const hubbleRadiusMpc = C_KMS / H0;
  const dComovingMpc = hubbleRadiusMpc * integral;

  // Transverse comoving distance d_M
  let dTransMpc = dComovingMpc;
  if (Math.abs(oK) > 1e-4) {
    const sk = Math.sqrt(Math.abs(oK));
    const chi = sk * integral;
    dTransMpc = oK > 0
      ? (hubbleRadiusMpc / sk) * Math.sinh(chi)
      : (hubbleRadiusMpc / sk) * Math.sin(chi);
  }

  const dLumMpc = Math.max(1e-3, (1 + zVal) * dTransMpc);
  const dAngMpc = dTransMpc / (1 + zVal);
  const vRecKms = H0 * dComovingMpc;
  const isSuperluminal = vRecKms > C_KMS;
  const hubbleTimeGyr = 977.792 / H0;

  const muMag = zVal > 1e-5 ? 5 * Math.log10(dLumMpc) + 25 : 0;
  const mB = zVal > 1e-5 ? SN1A_ABS_MAG_B + muMag : SN1A_ABS_MAG_B;

  return {
    z: zVal,
    h0: H0,
    scaleFactorA,
    vLinearKms,
    betaSR,
    vDopplerKms,
    vRecKms,
    isSuperluminal,
    hubbleRadiusMpc,
    hubbleTimeGyr,
    dComovingMpc,
    dLumMpc,
    dAngMpc,
    muMag,
    mB
  };
}

/**
 * Shift all 6 Fraunhofer/Balmer absorption lines by (1 + z).
 */
export function computeShiftedSpectrum(z = 0.15) {
  const zVal = Math.max(0, Math.min(3.5, Number(z) || 0));
  return SPECTRAL_LINES.map((ln) => {
    const obsNm = ln.restNm * (1 + zVal);
    const band = obsNm < 380 ? 'UV' : obsNm <= 700 ? 'Visible' : 'IR';
    return {
      ...ln,
      obsNm,
      shiftNm: obsNm - ln.restNm,
      band,
      restRgb: wavelengthToRgb(ln.restNm),
      obsRgb: wavelengthToRgb(obsNm)
    };
  });
}

/**
 * Co-moving lattice solver shifting observer origin to ANY clicked galaxy.
 * Strictly obeys v_i = H_0 * (r_i - r_obs) (no special center of the Universe!).
 */
export function solveComovingLattice({ scaleFactorA = 1.0, h0 = 67.4, observerIdx = 13 } = {}) {
  const a = Math.max(0.35, Math.min(2.2, Number(scaleFactorA) || 1.0));
  const H0 = Math.max(40, Math.min(100, Number(h0) || 67.4));
  const obsIdx = Math.max(0, Math.min(LATTICE_GALAXIES.length - 1, Math.round(observerIdx)));
  const obs = LATTICE_GALAXIES[obsIdx];
  const cellMpc = 18.0; // physical spacing at a = 1

  const nodes = LATTICE_GALAXIES.map((g) => {
    const dx0 = g.x0 - obs.x0;
    const dy0 = g.y0 - obs.y0;
    const dz0 = g.z0 - obs.z0;
    const px = dx0 * a;
    const py = dy0 * a;
    const pz = dz0 * a;
    const distMpc = Math.hypot(px, py, pz) * cellMpc;
    const vRecKms = H0 * distMpc;
    const norm = Math.hypot(dx0, dy0, dz0) || 1;
    return {
      ...g,
      isObserver: g.idx === obsIdx,
      px,
      py,
      pz,
      distMpc,
      vRecKms,
      dirX: g.idx === obsIdx ? 0 : dx0 / norm,
      dirY: g.idx === obsIdx ? 0 : dy0 / norm,
      dirZ: g.idx === obsIdx ? 0 : dz0 / norm
    };
  });

  // Stretching photon wavepacket from blue (440 nm at a=0.6) toward red/IR as a grows
  const lambdaRestNm = 440;
  const lambdaNowNm = Math.min(780, lambdaRestNm * (a / 0.7));
  return {
    scaleFactorA: a,
    h0: H0,
    observerIdx: obsIdx,
    observerLabel: obs.label,
    nodes,
    photon: {
      lambdaRestNm,
      lambdaNowNm,
      rgbNow: wavelengthToRgb(lambdaNowNm)
    }
  };
}

/**
 * Sample Hubble Diagram series for Chart 2 (v_rec & distance modulus μ vs d_L).
 */
export function sampleHubbleDiagram({ h0 = 67.4, omegaM = 0.315, omegaL = 0.685, zMax = 1.6, steps = 48 } = {}) {
  const pts = [];
  for (let i = 1; i <= steps; i += 1) {
    const z = (i / steps) * zMax;
    pts.push(solveHubbleRedshift({ z, h0, omegaM, omegaL }));
  }
  return pts;
}
