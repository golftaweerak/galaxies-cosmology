/**
 * Galaxies & Cosmology Lab — 8 Interactive Missions (strict 0/8 initial completion!)
 * Pure DOM-free ES Module (zero forbidden curriculum tier labels, zero emojis).
 */

import { solveRotationCurvePoint } from './physics-galaxies.js?v=3';
import { solveHubbleRedshift } from './physics-hubble.js?v=3';
import { solveCosmologyState, solveCosmicEpoch } from './physics-cosmology.js?v=3';

export const DEFAULT_STATE = Object.freeze({
  activeMode: 'mode1',
  mode1SubView: '1A',
  mode2SubView: '2A',
  mode3SubView: '3A',
  mode4SubView: '4A',
  chartParamSub: '1B',
  // Mode 1: Galaxies & Dark Matter
  hubbleType: 'Sa',
  bulgeFrac: 0.54,
  armPitchDeg: 10,
  barStrength: 0.0,
  includeDarkMatter: false,
  dmHaloMass12: 1.1,
  diskMass10: 5.4,
  probeRKpc: 10.0,
  galaxySpinRad: 0.0,
  // Mode 2: Expanding Universe & Redshift
  latticeScaleA: 0.9,
  observerIdx: 13,
  redshiftZ: 0.12,
  h0: 67.4,
  // Mode 3: Cosmic History & CMB
  logTimeSec: 17.64,
  cmbZ: 0,
  includeDipole: false,
  // Mode 4: Curvature & Friedmann
  cosmoPresetId: 'einstein-desitter',
  omegaM: 1.0,
  omegaL: 0.0,
  cosmicTimeFrac: 0.35,
  // Controls & Display
  playing: false,
  speedIdx: 2,
  splitActive: false,
  viewMode: '3d',
  layers: {
    showLabels: true,
    showVectors: true,
    showHalo: true,
    showMechBar: true
  }
});

export function createInitialState() {
  return {
    ...DEFAULT_STATE,
    layers: { ...DEFAULT_STATE.layers }
  };
}

export function canUnlockMissionSolve({ attempts = 0, hintViewed = false } = {}) {
  return Boolean(hintViewed || (Number(attempts) || 0) >= 1);
}

export const LAB_MISSIONS = Object.freeze([
  {
    id: 'm1_milky_way_sbbc',
    titleTh: '1. จำลองโครงสร้างทางช้างเผือก (SBbc)',
    goalTh: 'เลือกชนิดกาแล็กซีทางช้างเผือก (SBbc) เพื่อสังเกตคานกลางเอียง 27° และแขนก้นหอย 4 แขน',
    hintTh: 'กดปุ่มลัด "ทางช้างเผือก (SBbc)" หรือเลือกชนิด SBbc ในโหมด 1A',
    explainTh: 'กาแล็กซีทางช้างเผือกเป็นก้นหอยมีคานชนิด SBbc มีคานกลางยาวและดวงอาทิตย์อยู่ที่ระยะ 8.2 kpc จากใจกลาง',
    solvePatch: { activeMode: 'mode1', mode1SubView: '1A', hubbleType: 'SBbc', bulgeFrac: 0.26, armPitchDeg: 14, barStrength: 0.75 },
    checks: [
      { label: 'อยู่ในโหมดสัณฐานกาแล็กซี (1A)', test: (s) => s.mode1SubView === '1A' },
      { label: 'เลือกชนิดกาแล็กซีทางช้างเผือก (SBbc)', test: (s) => s.hubbleType === 'SBbc' }
    ]
  },
  {
    id: 'm2_flat_rotation_dm',
    titleTh: '2. ยืนยันหลักฐานกลดสสารมืด',
    goalTh: 'เปิดโหมด 1B เปิดกลดสสารมืด (DM) และวัดความเร็วที่ขอบนอก r ≥ 18 kpc',
    hintTh: 'เปิดสวิตช์ "กลดสสารมืด" ในโหมด 1B แล้วเลื่อนระยะวัด r ไป ≥ 18 kpc',
    explainTh: 'เมื่อมีกลดสสารมืด NFW กราฟความเร็วหมุนยังคงแบนราบ (> 200 km/s) แทนการลดลงแบบเคปเลอร์',
    solvePatch: { activeMode: 'mode1', mode1SubView: '1B', includeDarkMatter: true, dmHaloMass12: 1.1, probeRKpc: 22 },
    checks: [
      { label: 'เปิดกลดสสารมืด (DM)', test: (s) => Boolean(s.includeDarkMatter && s.dmHaloMass12 >= 0.4) },
      { label: 'วัดที่ r ≥ 18 kpc และสัดส่วนสสารมืด > 50%', test: (s) => s.probeRKpc >= 18 && solveRotationCurvePoint(s).dmFraction > 0.5 }
    ]
  },
  {
    id: 'm3_no_center_observer',
    titleTh: '3. พิสูจน์เอกภพไร้ศูนย์กลาง',
    goalTh: 'ในโหมด 2A คลิกหรือเลือกกาแล็กซีอื่นที่ไม่ใช่จุดกลาง (index ≠ 13) แล้วขยาย a ≥ 1.35',
    hintTh: 'คลิกกาแล็กซีมุมใดก็ได้บนโครงข่าย 2A แล้วเลื่อนตัวประกอบสเกล a ≥ 1.35',
    explainTh: 'ทุกกาแล็กซีต่างเห็นเพื่อนบ้านถอยห่างออกไปทุกทิศอย่างสม่ำเสมอตามกฎ v = H₀(r − r₀)',
    solvePatch: { activeMode: 'mode2', mode2SubView: '2A', observerIdx: 0, latticeScaleA: 1.55 },
    checks: [
      { label: 'เปลี่ยนผู้สังเกตออกจากจุดกลาง', test: (s) => s.observerIdx !== 13 },
      { label: 'ขยายตัวประกอบสเกล a ≥ 1.35', test: (s) => s.latticeScaleA >= 1.35 }
    ]
  },
  {
    id: 'm4_superluminal_redshift',
    titleTh: '4. สำรวจการเลื่อนทางแดงสูงกว่า v > c',
    goalTh: 'ในโหมด 2B เพิ่มค่า z จนความเร็วถอยห่างเชิงอวกาศเกินอัตราเร็วแสง (v > c)',
    hintTh: 'ในแบบจำลอง ΛCDM เลื่อนค่าเลื่อนทางแดง z ไปที่ 1.5 ขึ้นไปในโหมด 2B (หรือกดเฉลยตั้งค่า)',
    explainTh: 'ความเร็วถอยห่างเกินแสง (v = H₀dC > c) เกิดจากการขยายตัวของปริภูมิเอง ไม่ได้ละเมิดสัมพัทธภาพพิเศษเฉพาะที่',
    solvePatch: { activeMode: 'mode2', mode2SubView: '2B', redshiftZ: 2.0, cosmoPresetId: 'concordance', omegaM: 0.315, omegaL: 0.685 },
    checks: [
      { label: 'อยู่ในโหมดสเปกตรัมเลื่อนทางแดง (2B)', test: (s) => s.mode2SubView === '2B' },
      { label: 'ความเร็วถอยห่างเชิงอวกาศเกิน c', test: (s) => solveHubbleRedshift({ z: s.redshiftZ, h0: s.h0, omegaM: s.omegaM, omegaL: s.omegaL }).isSuperluminal }
    ]
  },
  {
    id: 'm5_recombination_epoch',
    titleTh: '5. ย้อนเวลาสู่ยุคกำเนิด CMB',
    goalTh: 'ในโหมดเส้นเวลาเอกภพ (3A) เลื่อนเวลาย้อนกลับไปยังยุคกำเนิด CMB (380,000 ปี)',
    hintTh: 'เลื่อนสไลเดอร์เวลาในโหมด 3A ไปราว log₁₀(t) ≈ 13.0 (หรือกดกรณีศึกษาด่วน)',
    explainTh: 'ที่อายุ ~380,000 ปี (z ≈ 1,100, T ≈ 3,000 K) อิเล็กตรอนรวมกับโปรตอน เอกภพจึงโปร่งแสงครั้งแรก',
    solvePatch: { activeMode: 'mode3', mode3SubView: '3A', logTimeSec: 13.05 },
    checks: [
      { label: 'อยู่ในโหมดเส้นเวลาเอกภพ (3A)', test: (s) => s.mode3SubView === '3A' },
      { label: 'อยู่ในยุคกำเนิด CMB (z ≈ 1,100)', test: (s) => s.logTimeSec >= 12.6 && s.logTimeSec <= 13.3 && solveCosmicEpoch(s.logTimeSec).epoch.id === 'recombination' }
    ]
  },
  {
    id: 'm6_cmb_dipole',
    titleTh: '6. สังเกตขั้วคู่ (Dipole) ของ CMB',
    goalTh: 'ในโหมด 3B เปิดตัวเลือกขั้วคู่ (Dipole) (±3.36 mK) เพื่อเห็นทิศทางการเคลื่อนที่ของเรา',
    hintTh: 'เปิดสวิตช์ "แสดงขั้วคู่ (Dipole)" ในโหมด 3B',
    explainTh: 'การเคลื่อนที่ของกลุ่มกาแล็กซีท้องถิ่นเทียบกับ CMB ก่อให้เกิดความต่างอุณหภูมิแบบขั้วคู่ ±3.36 mK',
    solvePatch: { activeMode: 'mode3', mode3SubView: '3B', cmbZ: 0, includeDipole: true },
    checks: [
      { label: 'อยู่ในโหมดทรงกลมฟ้า CMB (3B)', test: (s) => s.mode3SubView === '3B' },
      { label: 'เปิดการแสดงผลขั้วคู่ (Dipole)', test: (s) => Boolean(s.includeDipole) }
    ]
  },
  {
    id: 'm7_closed_curvature',
    titleTh: '7. สร้างอวกาศโค้งปิด (k = +1)',
    goalTh: 'ในโหมด 4A ปรับ Ωm และ ΩΛ ให้ได้อวกาศโค้งปิด (Ωรวม > 1, Σθ > 180°)',
    hintTh: 'เลือกแบบจำลอง "ยุบตัว (Big Crunch)" หรือเพิ่ม Ωm ให้เกิน 1.1 ในโหมด 4A',
    explainTh: 'เมื่อความหนาแน่นรวมเกินความหนาแน่นวิกฤต (Ωรวม > 1) ปริภูมิจะโค้งปิดและผลรวมมุมสามเหลี่ยมเกิน 180°',
    solvePatch: { activeMode: 'mode4', mode4SubView: '4A', cosmoPresetId: 'big-crunch', omegaM: 2.2, omegaL: 0.0 },
    checks: [
      { label: 'อยู่ในโหมดความโค้งอวกาศ (4A)', test: (s) => s.mode4SubView === '4A' },
      { label: 'อวกาศโค้งปิด (k = +1, Ωรวม > 1)', test: (s) => solveCosmologyState({ h0: s.h0, omegaM: s.omegaM, omegaL: s.omegaL }).curvatureType === 'closed' }
    ]
  },
  {
    id: 'm8_lambda_cdm_acceleration',
    titleTh: '8. สำรวจเอกภพเร่งความเร็ว (ΛCDM)',
    goalTh: 'ในโหมด 4B เลือกแบบจำลอง ΛCDM (ΩΛ > 0.5) ให้ได้ q₀ < 0 และอายุ ≈ 13.8 พันล้านปี',
    hintTh: 'กดปุ่มลัด "ΛCDM" หรือตั้ง Ωm ≈ 0.315 และ ΩΛ ≈ 0.685 ในโหมด 4B',
    explainTh: 'พลังงานมืด ΩΛ ≈ 0.685 เอาชนะแรงโน้มถ่วงของสสารตั้งแต่ z ≈ 0.63 ทำให้เอกภพขยายตัวแบบเร่งความเร็ว',
    solvePatch: { activeMode: 'mode4', mode4SubView: '4B', cosmoPresetId: 'concordance', omegaM: 0.315, omegaL: 0.685, h0: 67.4 },
    checks: [
      { label: 'อยู่ในโหมดสมการฟรีดแมนน์ (4B)', test: (s) => s.mode4SubView === '4B' },
      { label: 'ขยายตัวแบบเร่งความเร็ว (q₀ < 0)', test: (s) => {
        const c = solveCosmologyState({ h0: s.h0, omegaM: s.omegaM, omegaL: s.omegaL });
        return c.q0 < 0 && c.omegaL >= 0.5;
      } }
    ]
  }
]);

export function evaluateMission(missionId, state) {
  const mission = LAB_MISSIONS.find((m) => m.id === missionId);
  if (!mission || !state) return { completed: false, results: [] };
  const results = mission.checks.map((c) => ({
    label: c.label,
    pass: Boolean(c.test(state))
  }));
  return {
    completed: results.every((r) => r.pass),
    results
  };
}
