/**
 * Galaxies & Cosmology Lab — Scoped Bridge Schema, 10 Scenarios, Glossary & Mechanism Summaries
 * Pure DOM-free ES Module (zero forbidden curriculum tier labels, zero emojis, zero raw subscripts).
 */

import { HUBBLE_TYPES, solveGalaxyMorphology, solveRotationCurvePoint } from './physics-galaxies.js?v=1';
import { solveHubbleRedshift, solveComovingLattice } from './physics-hubble.js?v=1';
import { COSMO_PRESETS, solveCosmologyState, solveCosmicEpoch, solveCmbBlackbody } from './physics-cosmology.js?v=1';

export const GC_BRIDGE_SCHEMA = {
  defaultSub: '1A',
  validModes: ['mode1', 'mode2', 'mode3', 'mode4', 'charts'],
  subMap: {
    '1A': { mode: 'mode1', subKey: 'mode1SubView' },
    '1B': { mode: 'mode1', subKey: 'mode1SubView' },
    '2A': { mode: 'mode2', subKey: 'mode2SubView' },
    '2B': { mode: 'mode2', subKey: 'mode2SubView' },
    '3A': { mode: 'mode3', subKey: 'mode3SubView' },
    '3B': { mode: 'mode3', subKey: 'mode3SubView' },
    '4A': { mode: 'mode4', subKey: 'mode4SubView' },
    '4B': { mode: 'mode4', subKey: 'mode4SubView' }
  },
  fields: [
    { key: 'ht', stateKey: 'hubbleType', type: 'enum', allowed: Object.keys(HUBBLE_TYPES), subs: ['1A'] },
    { key: 'bulge', stateKey: 'bulgeFrac', type: 'number', min: 0.05, max: 0.95, subs: ['1A'] },
    { key: 'pitch', stateKey: 'armPitchDeg', type: 'number', min: 0, max: 35, subs: ['1A'] },
    { key: 'bar', stateKey: 'barStrength', type: 'number', min: 0, max: 1, subs: ['1A'] },
    { key: 'dm', stateKey: 'includeDarkMatter', type: 'bool', subs: ['1B'] },
    { key: 'dmM', stateKey: 'dmHaloMass12', type: 'number', min: 0, max: 2.5, subs: ['1B'] },
    { key: 'diskM', stateKey: 'diskMass10', type: 'number', min: 1.5, max: 10, subs: ['1B'] },
    { key: 'rKpc', stateKey: 'probeRKpc', type: 'number', min: 1, max: 28, subs: ['1B'] },
    { key: 'aScale', stateKey: 'latticeScaleA', type: 'number', min: 0.5, max: 2.0, subs: ['2A'] },
    { key: 'obs', stateKey: 'observerIdx', type: 'number', min: 0, max: 26, subs: ['2A'] },
    { key: 'z', stateKey: 'redshiftZ', type: 'number', min: 0, max: 3.0, subs: ['2B'] },
    { key: 'h0', stateKey: 'h0', type: 'number', min: 50, max: 85, subs: ['2A', '2B', '4A', '4B'] },
    { key: 'epoch', stateKey: 'logTimeSec', type: 'number', min: -36, max: 17.64, subs: ['3A'] },
    { key: 'cmbZ', stateKey: 'cmbZ', type: 'number', min: 0, max: 1100, subs: ['3B'] },
    { key: 'dipole', stateKey: 'includeDipole', type: 'bool', subs: ['3B'] },
    { key: 'cosmo', stateKey: 'cosmoPresetId', type: 'enum', allowed: Object.keys(COSMO_PRESETS), subs: ['4A', '4B'] },
    { key: 'om', stateKey: 'omegaM', type: 'number', min: 0.05, max: 2.4, subs: ['4A', '4B'] },
    { key: 'ol', stateKey: 'omegaL', type: 'number', min: 0, max: 1.4, subs: ['4A', '4B'] }
  ]
};

export function getActiveParamSubview(state) {
  if (!state) return '1A';
  if (state.activeMode === 'mode1') return state.mode1SubView || '1A';
  if (state.activeMode === 'mode2') return state.mode2SubView || '2A';
  if (state.activeMode === 'mode3') return state.mode3SubView || '3A';
  if (state.activeMode === 'mode4') return state.mode4SubView || '4A';
  return state.chartParamSub || '1A';
}

export const QUICK_SCENARIOS = Object.freeze([
  { id: 'milky-way', titleTh: 'ทางช้างเผือก (SBbc)', descTh: 'ก้นหอยมีคานเอียง 27° แขนหลัก 4 แขน ดวงอาทิตย์อยู่ห่างใจกลาง 8.2 kpc', patch: { activeMode: 'mode1', mode1SubView: '1A', hubbleType: 'SBbc', bulgeFrac: 0.26, armPitchDeg: 14, barStrength: 0.75 } },
  { id: 'elliptical-e7', titleTh: 'กาแล็กซีรี E7', descTh: 'ประชากรดาวฤกษ์สูงอายุ แทบไม่มีก๊าซฝุ่นและแขนก้นหอย', patch: { activeMode: 'mode1', mode1SubView: '1A', hubbleType: 'E7', bulgeFrac: 0.90, armPitchDeg: 0, barStrength: 0 } },
  { id: 'no-dark-matter', titleTh: 'ปิดกลดสสารมืด (Keplerian Decline)', descTh: 'ความเร็ววงโคจรด้านนอกตกตาม √(GM/r) แทนกราฟแบนราบ', patch: { activeMode: 'mode1', mode1SubView: '1B', includeDarkMatter: false, probeRKpc: 22 } },
  { id: 'corner-observer', titleTh: 'ย้ายผู้สังเกตไปมุมโครงข่าย', descTh: 'ยืนยันเอกภพไร้ศูนย์กลาง ทุกกาแล็กซีหนีห่างอย่างสม่ำเสมอ', patch: { activeMode: 'mode2', mode2SubView: '2A', observerIdx: 0, latticeScaleA: 1.55 } },
  { id: 'superluminal-z', titleTh: 'เลื่อนทางแดงสูง (z = 2.0)', descTh: 'เส้น Hα เลื่อนเข้าสู่ช่วงอินฟราเรดและความเร็วถอยห่างเกิน c', patch: { activeMode: 'mode2', mode2SubView: '2B', redshiftZ: 2.0 } },
  { id: 'recombination', titleTh: 'ยุคกำเนิด CMB (380,000 ปี)', descTh: 'เอกภพโปร่งแสงครั้งแรกที่ z ≈ 1,100 และ T ≈ 3,000 K', patch: { activeMode: 'mode3', mode3SubView: '3A', logTimeSec: 13.08 } },
  { id: 'cmb-dipole', titleTh: 'เปิดขั้วคู่ (Dipole) ของ CMB', descTh: 'แสดงการเคลื่อนที่สัมพัทธ์ของกาแล็กซีเรา (±3.36 mK)', patch: { activeMode: 'mode3', mode3SubView: '3B', cmbZ: 0, includeDipole: true } },
  { id: 'closed-sphere', titleTh: 'อวกาศโค้งปิด (k = +1)', descTh: 'Ωรวม > 1 ทำให้ผลรวมมุมในสามเหลี่ยมจีโอเดสิกเกิน 180°', patch: { activeMode: 'mode4', mode4SubView: '4A', cosmoPresetId: 'big-crunch', omegaM: 2.2, omegaL: 0.0 } },
  { id: 'open-saddle', titleTh: 'อวกาศโค้งเปิด (k = −1)', descTh: 'Ωรวม < 1 ทำให้ลำแสงขนานเบี่ยงออกจากกัน', patch: { activeMode: 'mode4', mode4SubView: '4A', cosmoPresetId: 'coasting', omegaM: 0.05, omegaL: 0.0 } },
  { id: 'concordance', titleTh: 'แบบจำลอง ΛCDM มาตรฐาน', descTh: 'Ωm = 0.315, ΩΛ = 0.685, อายุเอกภพ ≈ 13.8 พันล้านปี', patch: { activeMode: 'mode4', mode4SubView: '4B', cosmoPresetId: 'concordance', omegaM: 0.315, omegaL: 0.685, h0: 67.4 } }
]);

export const GLOSSARY_TERMS = Object.freeze({
  HubbleFork: { title: 'แผนภาพส้อมเสียงฮับเบิล', formulaLatex: 'E0\\text{–}E7 \\to S0 \\to Sa\\text{–}Sc \\;/\\; SBa\\text{–}SBc', body: 'จำแนกกาแล็กซีตามสัณฐานวิทยา: รี (E), เลนส์ (S0), ก้นหอย (S), ก้นหอยมีคาน (SB) และไร้รูปทรง (Irr)' },
  DarkMatter: { title: 'กลดสสารมืด (NFW Halo)', formulaLatex: 'v(r) = \\sqrt{\\frac{GM(<r)}{r}}', body: 'กราฟความเร็วหมุนของกาแล็กซีที่ยังคงแบนราบที่ระยะไกล (>15 kpc) บ่งชี้มวลสสารมืดที่มองไม่เห็นล้อมรอบดิสก์' },
  ScaleFactor: { title: 'ตัวประกอบสเกล (Scale Factor) และเอกภพไร้ศูนย์กลาง', formulaLatex: 'a(t) = \\frac{1}{1+z},\\; \\vec{v} = H_0\\vec{d}', body: 'การขยายตัวของปริภูมิทำให้ทุกกาแล็กซีถอยห่างจากทุกจุดสังเกตอย่างเท่าเทียมกัน ไม่มีจุดศูนย์กลางเฉพาะ' },
  Redshift: { title: 'การเลื่อนทางแดง (Redshift)', formulaLatex: '1 + z = \\frac{\\lambda_{\\text{obs}}}{\\lambda_{\\text{emit}}}', body: 'ความยาวคลื่นแสงถูกยืดออกตามการขยายตัวของอวกาศขณะเดินทาง ทำให้เส้นสเปกตรัมเลื่อนไปทางแดงและอินฟราเรด' },
  DistanceModulus: { title: 'มอดูลัสระยะทาง (Type Ia SN)', formulaLatex: '\\mu = m - M = 5\\log_{10}(d_L) + 25', body: 'ซูเปอร์โนวาชนิด Ia มีความสว่างสัมบูรณ์ใกล้เคียงกัน (M ≈ −19.3) จึงใช้เป็นเทียนมาตรฐานวัดระยะทางเอกภพ' },
  Recombination: { title: 'ยุคกำเนิด CMB (Recombination)', formulaLatex: 'z \\approx 1100,\\; t \\approx 380{,}000\\text{ yr}', body: 'เมื่อเอกภพเย็นลงเหลือราว 3,000 K โปรตอนจับกับอิเล็กตรอนเป็นอะตอมไฮโดรเจน แสงจึงเดินทางอิสระเป็น CMB' },
  CMB: { title: 'รังสีไมโครเวฟพื้นหลัง (CMB)', formulaLatex: 'T(z) = 2.7255(1+z)\\text{ K}', body: 'สเปกตรัมวัตถุดำที่สมบูรณ์แบบที่สุดในธรรมชาติ ปัจจุบันอุณหภูมิ 2.7255 K และมีความไม่สม่ำเสมอ ±200 μK' },
  Curvature: { title: 'ความหนาแน่นวิกฤต & ความโค้ง', formulaLatex: '\\Omega_k = 1 - \\Omega_m - \\Omega_\\Lambda', body: 'Ωรวม > 1 อวกาศโค้งปิด (Σθ > 180°), Ωรวม = 1 อวกาศแบน (Σθ = 180°), Ωรวม < 1 อวกาศโค้งเปิด (Σθ < 180°)' },
  Friedmann: { title: 'สมการฟรีดแมนน์', formulaLatex: 'H(a) = H_0\\sqrt{\\Omega_m a^{-3} + \\Omega_k a^{-2} + \\Omega_\\Lambda}', body: 'อธิบายอัตราการขยายตัวและชะตากรรมของเอกภพจากการถ่วงดุลระหว่างแรงโน้มถ่วงของสสารกับพลังงานมืด' },
  DarkEnergy: { title: 'พลังงานมืด (ΛCDM)', formulaLatex: 'q_0 = \\frac{1}{2}\\Omega_m - \\Omega_\\Lambda', body: 'เมื่อ ΩΛ > Ωm/2 ความเร่งของการขยายตัวจะเปลี่ยนเป็นบวก (q₀ < 0) โดยเริ่มเร่งขึ้นราว z ≈ 0.63' }
});

export function computeDynamicMechanismSummary(state) {
  const sub = getActiveParamSubview(state);
  if (sub === '1A') {
    const m = solveGalaxyMorphology({ hubbleType: state.hubbleType, bulgeFrac: state.bulgeFrac, armPitchDeg: state.armPitchDeg, barStrength: state.barStrength });
    const isSpiral = m.family === 'spiral' || m.family === 'barred';
    return {
      title: `สัณฐานกาแล็กซี — ${m.labelTh}`,
      formulaLatex: m.isMilkyWay
        ? 'R_0 = 8.2\\text{ kpc},\\; v_\\odot \\approx 220\\text{ km/s}'
        : m.family === 'elliptical'
          ? '\\varepsilon = 1 - \\frac{b}{a}'
          : isSpiral
            ? 'r(\\theta) = r_0 e^{\\theta\\tan\\psi}'
            : 'E0\\text{–}E7 \\to S0 \\to S/SB \\to Irr',
      body: m.isMilkyWay
        ? 'คานกลางเอียง 27° • แขนก้นหอยหลัก 4 แขน • คาบโคจรดวงอาทิตย์ ≈ 230 ล้านปี'
        : m.family === 'elliptical'
          ? `ความแป้น ε ≈ ${(m.ellipticity || 0).toFixed(2)} • ประชากรดาวฤกษ์สูงอายุ • แทบไม่มีก๊าซฝุ่น`
          : m.armCount === 0
            ? `สัดส่วนกระเปาะกลาง (Bulge) ${(m.bulgeFrac * 100).toFixed(0)}% • ไม่มีแขนกังหัน`
            : `สัดส่วนกระเปาะกลาง (Bulge) ${(m.bulgeFrac * 100).toFixed(0)}% • มุมเกลียว ${m.armPitchDeg.toFixed(0)}° • ความชัดคาน ${(m.barStrength * 100).toFixed(0)}%`
    };
  }
  if (sub === '1B') {
    const pt = solveRotationCurvePoint({ rKpc: state.probeRKpc, diskMass10: state.diskMass10, dmHaloMass12: state.dmHaloMass12, includeDarkMatter: state.includeDarkMatter });
    return {
      title: state.includeDarkMatter ? 'กราฟการหมุน (รวมกลดสสารมืด NFW Halo)' : 'กราฟการหมุน (เฉพาะมวลที่มองเห็น)',
      formulaLatex: 'v(r) = \\sqrt{v_b^2 + v_d^2 + v_g^2 + v_{\\text{DM}}^2}',
      body: `r = ${pt.rKpc.toFixed(1)} kpc • v = ${pt.vTotKms.toFixed(0)} km/s • มวลภายใน = ${pt.enclosedMass10.toFixed(1)} × 10¹⁰ M⊙ • สสารมืด ${(pt.dmFraction * 100).toFixed(0)}%`
    };
  }
  if (sub === '2A') {
    const lat = solveComovingLattice({ scaleFactorA: state.latticeScaleA, h0: state.h0, observerIdx: state.observerIdx });
    return {
      title: `โครงข่ายขยายตัว (ผู้สังเกต: ${lat.observerLabel})`,
      formulaLatex: '\\vec{v}_i = H_0(\\vec{r}_i - \\vec{r}_{\\text{obs}})',
      body: `ตัวประกอบสเกล a = ${lat.scaleFactorA.toFixed(2)} • ความยาวคลื่นโฟตอน ≈ ${Math.round(lat.photon.lambdaNowNm)} nm • ไม่มีศูนย์กลางเอกภพ`
    };
  }
  if (sub === '2B') {
    const hb = solveHubbleRedshift({ z: state.redshiftZ, h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL });
    return {
      title: `การเลื่อนทางแดง & กฎฮับเบิล${hb.isSuperluminal ? ' (vถอยห่าง > c)' : ''}`,
      formulaLatex: '1 + z = \\frac{\\lambda_{\\text{obs}}}{\\lambda_{\\text{emit}}},\\; \\mu = 5\\log_{10}(d_L) + 25',
      body: `z = ${hb.z.toFixed(2)} • dL = ${Math.round(hb.dLumMpc).toLocaleString()} Mpc • vถอยห่าง = ${Math.round(hb.vRecKms).toLocaleString()} km/s • μ = ${hb.muMag.toFixed(1)} mag`
    };
  }
  if (sub === '3A') {
    const ep = solveCosmicEpoch(state.logTimeSec);
    return {
      title: `เส้นเวลาเอกภพ — ${ep.epoch.nameTh}`,
      formulaLatex: 'T(z) = 2.7255(1 + z)\\text{ K}',
      body: `${ep.epoch.tLabelTh} • ${ep.epoch.zLabel} • ${ep.epoch.descTh}`
    };
  }
  if (sub === '3B') {
    const cmb = solveCmbBlackbody({ z: state.cmbZ, includeDipole: state.includeDipole });
    return {
      title: cmb.includeDipole ? 'ทรงกลมฟ้า CMB (รวมขั้วคู่ Dipole)' : 'ทรงกลมฟ้า CMB (ความไม่สม่ำเสมอ)',
      formulaLatex: '\\lambda_{\\text{peak}} = \\frac{b}{T},\\; T(z) = 2.7255(1+z)',
      body: `z = ${Math.round(cmb.z)} • T = ${cmb.tempK.toFixed(cmb.z > 1 ? 0 : 3)} K • νpeak = ${Math.round(cmb.freqPeakGHz)} GHz • ${cmb.includeDipole ? 'ไดโพล ±3.36 mK' : '±200 μK'}`
    };
  }
  if (sub === '4A') {
    const cs = solveCosmologyState({ h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL });
    return {
      title: `ความโค้งอวกาศ — ${cs.curvatureLabelTh}`,
      formulaLatex: '\\Omega_k = 1 - (\\Omega_m + \\Omega_\\Lambda)',
      body: `Ωรวม = ${cs.omegaTot.toFixed(2)} • ผลรวมมุมสามเหลี่ยม Σθ ≈ ${cs.triangleSumDeg.toFixed(1)}°`
    };
  }
  const cs = solveCosmologyState({ h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL });
  return {
    title: `สมการฟรีดแมนน์ — ${cs.fateLabelTh}`,
    formulaLatex: 'q_0 = \\frac{1}{2}\\Omega_m - \\Omega_\\Lambda',
    body: `อายุเอกภพ ≈ ${cs.ageGyr.toFixed(1)} พันล้านปี • q₀ = ${cs.q0.toFixed(2)}${cs.zAcc !== null && cs.zAcc > 0 ? ` • เริ่มเร่งที่ z ≈ ${cs.zAcc.toFixed(2)}` : ''}`
  };
}
