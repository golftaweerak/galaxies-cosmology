/**
 * Galaxies & Cosmology Lab — Museum-Grade 2D Observatory Renderer (v2, 0 WebGL contexts)
 * - ALWAYS renders Deep-Space Observatory Backdrop in Dark & Light Mode (and ?embed=1 / compare)
 *   except when opts.printWhite === true (Diagram PNG export).
 * - Composites real Public-Domain NASA/ESA/Hubble/Spitzer/WMAP-Planck .webp imagery (offline!).
 * - Interactive Tuning Fork Inset with circular real galaxy thumbnails + hitTestTuningFork().
 * - 64-stop True Visible Rainbow Spectral Continuum in Mode 2B.
 * - Volumetric WMAP-style History of the Universe with Cosmic Web filaments in Mode 3A.
 * - Real Mollweide WMAP/Planck CMB projection + live ±3.36 mK dipole blend in Mode 3B.
 * - Inset safe positioning respecting state._insetTopY and state.splitActive (HUD-Overlaps: 0).
 */

import {
  MILKY_WAY_SPEC,
  solveGalaxyMorphology,
  generateGalaxyStarField,
  solveRotationCurvePoint,
  sampleRotationCurve,
  computeDifferentialAngularRate
} from '../core/physics-galaxies.js?v=3';
import {
  wavelengthToRgb,
  solveHubbleRedshift,
  computeShiftedSpectrum,
  solveComovingLattice
} from '../core/physics-hubble.js?v=3';
import {
  COSMO_PRESETS,
  COSMIC_EPOCHS,
  solveCosmologyState,
  integrateScaleFactorHistory,
  solveCosmicEpoch,
  solveCmbBlackbody,
  evaluateCmbAnisotropyField
} from '../core/physics-cosmology.js?v=3';
import {
  drawCleanLabel,
  labelCollisionGuard,
  measureCleanLabel
} from '../../share/canvas-labels.js?v=13';
import { getActiveParamSubview } from '../core/scenarios.js?v=3';
import {
  ASTRO_IMAGE_MANIFEST,
  getAstroImage,
  buildCmbCompositeCanvas
} from './astro-assets.js?v=3';
import {
  getProceduralGalaxyCanvas,
  drawSchematicHubbleIcon
} from './galaxy-model.js?v=3';
import { drawDeepSpaceBackdrop2D } from '../../share/realworld/astro-canvas-2d.js';

const FONT_FAMILY = "'Sarabun', 'Kanit', 'Noto Sans Thai', sans-serif";

let cachedStarField = { key: '', data: null };
let cachedCmb2D = { key: '', canvas: null };
let lastLatticeHits2D = [];
let lastTuningForkHits = [];
let redrawCb2D = null;

export function setDiagram2DRedrawCallback(cb) {
  redrawCb2D = typeof cb === 'function' ? cb : null;
}

const triggerRedraw = () => { redrawCb2D?.(); };

export function hitTestLattice2D(x, y, radiusPx = 18) {
  let best = null;
  let bestD = radiusPx;
  for (const h of lastLatticeHits2D) {
    const d = Math.hypot(x - h.sx, y - h.sy);
    if (d < bestD) { bestD = d; best = h.idx; }
  }
  return best;
}

export function hitTestTuningFork(x, y, radiusPx = 16) {
  let best = null;
  let bestD = radiusPx;
  for (const h of lastTuningForkHits) {
    const d = Math.hypot(x - h.sx, y - h.sy);
    if (d < bestD) { bestD = d; best = h.id; }
  }
  return best;
}

export function resetGcOverlayRects() {
  if (typeof window !== 'undefined') window.__ggCanvasOverlayRects = [];
}

export function recordGcOverlayRect(rect, xOffset = 0) {
  if (typeof window === 'undefined' || !rect || !Number.isFinite(rect.x) || !Number.isFinite(rect.y)) return;
  if (!Array.isArray(window.__ggCanvasOverlayRects)) window.__ggCanvasOverlayRects = [];
  if (window.__ggCanvasOverlayRects.length >= 160) return;
  window.__ggCanvasOverlayRects.push({
    kind: rect.kind || 'label',
    text: String(rect.text || '').slice(0, 40),
    x: Math.round(rect.x + xOffset),
    y: Math.round(rect.y),
    w: Math.round(rect.w || 0),
    h: Math.round(rect.h || 0),
    priority: rect.priority ?? 1
  });
}

function getStarFieldCached(morph, count = 620) {
  const key = `${morph.id}:${morph.bulgeFrac.toFixed(2)}:${morph.armPitchDeg.toFixed(0)}:${morph.barStrength.toFixed(2)}:${count}`;
  if (cachedStarField.key !== key) {
    cachedStarField = { key, data: generateGalaxyStarField(morph, { count, seed: 1337 }) };
  }
  return cachedStarField.data;
}

function getCmbColor(norm) {
  const t = Math.max(0, Math.min(1, 0.5 + 0.5 * norm));
  let r; let g; let b;
  if (t < 0.35) {
    const u = t / 0.35;
    r = 12 + u * 26; g = 42 + u * 112; b = 138 + u * 92;
  } else if (t < 0.65) {
    const u = (t - 0.35) / 0.3;
    r = 38 + u * 204; g = 154 + u * 84; b = 230 - u * 112;
  } else {
    const u = (t - 0.65) / 0.35;
    r = 242 + u * 6; g = 238 - u * 158; b = 118 - u * 96;
  }
  return [Math.round(r), Math.round(g), Math.round(b)];
}

/**
 * Stage palette is ALWAYS deep-space observatory (light-on-dark high contrast),
 * except when opts.printWhite === true (Diagram PNG white-sheet export).
 */
export function getPalette(_isDark = true, opts = {}) {
  const useLightCard = opts?.printWhite || opts?.uiDark === false || _isDark === false;
  if (useLightCard) {
    return {
      isSpaceDark: !opts?.printWhite,
      bgTop: opts?.printWhite ? '#ffffff' : '#040814',
      bgBot: opts?.printWhite ? '#f8fafc' : '#0a1428',
      ink: '#0f172a',
      muted: 'rgba(30,41,59,0.88)',
      accent: '#075985',
      accentStrong: '#0369a1',
      sun: '#d97706',
      green: '#047857',
      amber: '#b45309',
      rose: '#be123c',
      violet: '#6d28d9',
      cardBg: opts?.printWhite ? '#f8fafc' : 'rgba(248,250,252,0.95)',
      cardBorder: 'rgba(7,89,133,0.34)',
      halo: '#040814e0',
      grid: 'rgba(71,85,105,0.28)'
    };
  }
  return {
    isSpaceDark: true,
    bgTop: '#040814', bgBot: '#0a1428', ink: '#f1f5f9', muted: 'rgba(203,213,225,0.88)',
    accent: '#7dd3fc', accentStrong: '#38bdf8', sun: '#fde047', green: '#34d399',
    amber: '#fbbf24', rose: '#fb7185', violet: '#c4b5fd', cardBg: 'rgba(6,13,28,0.92)',
    cardBorder: 'rgba(125,211,252,0.38)', halo: '#040814e0', grid: 'rgba(148,163,184,0.26)'
  };
}

function canShowCornerInset(w, h, bh, state) {
  if (w < 460) return false;
  if (state?.splitActive && w < 660) return false;
  const by = Math.max(68, state?._insetTopY || 68);
  return by + bh <= h - 108;
}

function getInsetTopY(state) {
  return Math.max(68, state?._insetTopY || 68);
}

export function drawBackdrop(ctx, w, h, _isDark = true, opts = {}) {
  drawDeepSpaceBackdrop2D(ctx, w, h, {
    printWhite: Boolean(opts?.printWhite),
    starCount: 105,
    nebula: true
  });
}

/**
 * Compact contextual NASA/ESA/JWST photo reference card (1B Bullet Cluster, 4A SMACS 0723).
 * Safely skips drawing on narrow/split canvases or when it would collide with any HUD/inset.
 */
export function drawContextPhotoCard(ctx, w, h, assetKey, opts = {}) {
  const state = opts.state || null;
  if (state?._suppressRightInsets) return;
  const xOffset = opts.xOffset || 0;
  const topOffset = opts.topOffset || 0;
  const bw = 232;
  const bh = 90;
  const by = getInsetTopY(state) + topOffset;
  if (w < 680 || (state?.splitActive && w < 720) || by + bh > h - 108) return;
  const bx = w - bw - 14;
  const meta = ASTRO_IMAGE_MANIFEST[assetKey];
  if (!meta) return;
  const pal = getPalette(opts.uiDark ?? true, opts);
  const img = getAstroImage(assetKey, triggerRedraw);

  ctx.save();
  ctx.fillStyle = pal.cardBg;
  ctx.strokeStyle = pal.cardBorder;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 12);
  ctx.fill();
  ctx.stroke();

  const imgS = 68;
  const ix = bx + 10;
  const iy = by + 11;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(ix, iy, imgS, imgS, 8);
  ctx.clip();
  ctx.fillStyle = '#040814';
  ctx.fillRect(ix, iy, imgS, imgS);
  if (img) ctx.drawImage(img, ix, iy, imgS, imgS);
  ctx.restore();
  ctx.strokeStyle = 'rgba(125,211,252,0.38)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.roundRect(ix, iy, imgS, imgS, 8);
  ctx.stroke();

  const tx = ix + imgS + 9;
  const maxTw = bx + bw - 10 - tx;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `700 9px ${FONT_FAMILY}`;
  ctx.fillStyle = pal.accent;
  ctx.fillText('ภาพถ่ายจริงเทียบ', tx, iy);
  ctx.font = `700 9.6px ${FONT_FAMILY}`;
  ctx.fillStyle = pal.ink;
  ctx.fillText(meta.designation, tx, iy + 14, maxTw);
  ctx.font = `500 8.2px ${FONT_FAMILY}`;
  ctx.fillStyle = pal.muted;
  ctx.fillText(meta.credit, tx, iy + 30, maxTw);
  if (meta.featureTh) {
    ctx.font = `500 8.4px ${FONT_FAMILY}`;
    ctx.fillStyle = pal.accentStrong;
    const words = meta.featureTh.split(' ');
    let line = '';
    let yy = iy + 46;
    for (const wd of words) {
      const cand = line ? `${line} ${wd}` : wd;
      if (ctx.measureText(cand).width > maxTw && line) {
        ctx.fillText(line, tx, yy, maxTw);
        yy += 11;
        line = wd;
      } else line = cand;
    }
    if (line && yy < by + bh - 8) ctx.fillText(line, tx, yy, maxTw);
  }
  ctx.restore();
  recordGcOverlayRect({ kind: 'hud', text: `PhotoRef:${assetKey}`, x: bx, y: by, w: bw, h: bh, priority: 9 }, xOffset);
}

function drawArrow2D(ctx, x1, y1, x2, y2, color, lineWidth = 2.0, headLen = 8) {
  const dx = x2 - x1; const dy = y2 - y1;
  if (Math.hypot(dx, dy) < 4) return;
  const ang = Math.atan2(dy, dx);
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = lineWidth; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLen * Math.cos(ang - 0.36), y2 - headLen * Math.sin(ang - 0.36));
  ctx.lineTo(x2 - headLen * Math.cos(ang + 0.36), y2 - headLen * Math.sin(ang + 0.36));
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawLabeledList(ctx, items, w, h, state, _isDark = true, xOffset = 0, opts = {}) {
  if (!state.layers?.showLabels || !items.length) return;
  const pal = getPalette(true, opts);
  const avoid = state._hudAvoidRects || [];
  const measured = items.map((it) => {
    const m = measureCleanLabel(ctx, it.text, { fontSize: it.fontSize || 11.5, weight: String(it.fontWeight || 600) });
    return {
      ...it,
      sx: it.sx ?? it.x ?? 0,
      sy: it.sy ?? it.y ?? 0,
      w: m.w,
      h: m.h,
      color: it.color || (it.tier === 'secondary' ? pal.muted : pal.ink),
      opts: { align: it.align || 'center' }
    };
  });
  const labelBounds = { minX: 12, maxX: Math.max(132, w - 12), minY: 60, maxY: Math.max(132, h - 66) };
  const safe = labelCollisionGuard(measured, labelBounds, { minGap: 4, avoidRects: avoid, dropSecondaryOnOverlap: true });
  for (const lb of safe) {
    drawCleanLabel(ctx, lb.text, lb.sx, lb.sy, labelBounds, {
      isDark: pal.isSpaceDark,
      color: lb.color,
      haloColor: pal.halo,
      fontSize: lb.fontSize || 11.5,
      weight: String(lb.fontWeight || 600),
      family: FONT_FAMILY,
      align: 'center'
    });
    recordGcOverlayRect({ kind: 'label', text: lb.text, x: lb.sx - lb.w * 0.5, y: lb.sy - lb.h * 0.5, w: lb.w, h: lb.h, priority: lb.priority ?? 1 }, xOffset);
  }
}

/**
 * Draw a real astronomical galaxy image clipped & feathered smoothly into Deep Space.
 */
function drawFeatheredAstroDisc(ctx, img, cx, cy, radius, spinRad = 0, alpha = 0.96) {
  ctx.save();
  ctx.translate(cx, cy);
  if (spinRad) ctx.rotate(spinRad);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, -radius, -radius, radius * 2, radius * 2);
  ctx.restore();

  // Soft outer radial feather so circular crop melts cleanly into deep space
  ctx.save();
  const vig = ctx.createRadialGradient(cx, cy, radius * 0.76, cx, cy, radius * 1.03);
  vig.addColorStop(0, 'rgba(4,8,20,0)');
  vig.addColorStop(0.70, 'rgba(4,8,20,0.48)');
  vig.addColorStop(1, 'rgba(4,8,20,0.98)');
  ctx.fillStyle = vig;
  ctx.beginPath(); ctx.arc(cx, cy, radius * 1.03, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/**
 * Unified Observatory Comparison Card (Mode 1A):
 *  - Top: Clean, verified REAL NASA/ESA/ESO telescope photograph (loaded ONLY for active galaxy!)
 *  - Bottom: Crisp schematic Interactive Hubble Tuning Fork (0 KB network wait, clickable!)
 */
export function drawTuningForkInset(ctx, w, h, morph, isDark = true, xOffset = 0, state = null, opts = {}) {
  if (state?._suppressRightInsets) return;
  const isWide = w >= 760 && !state?.splitActive;
  const bw = isWide ? 290 : 214;
  const by = getInsetTopY(state);
  const fullBh = 304;
  const compactBh = 186;
  const showFork = isWide && (by + fullBh <= h - 108);
  const bh = showFork ? fullBh : compactBh;

  if (w < 500 || (state?.splitActive && w < 660) || by + bh > h - 104) {
    if (xOffset === 0) lastTuningForkHits = [];
    return;
  }
  const pal = getPalette(true, opts);
  const bx = w - bw - 14;
  const meta = ASTRO_IMAGE_MANIFEST[morph.id] || ASTRO_IMAGE_MANIFEST.SBbc;

  ctx.save();
  ctx.fillStyle = pal.cardBg; ctx.strokeStyle = pal.cardBorder; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 12); ctx.fill(); ctx.stroke();

  // Top section: Verified Real Telescope Photo Comparison (honest label for NASA/JPL Milky Way illustration)
  ctx.font = `700 10.5px ${FONT_FAMILY}`; ctx.fillStyle = pal.accent; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(morph.id === 'SBbc' ? 'ภาพจำลองโครงสร้าง (NASA/JPL)' : 'ภาพถ่ายกล้องโทรทรรศน์จริงเทียบ', bx + 11, by + 8);

  const imgSize = showFork ? 114 : 108;
  const ix = bx + 11;
  const iy = by + 28;
  const img = getAstroImage(morph.id, triggerRedraw);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(ix, iy, imgSize, imgSize, 8); ctx.clip();
  ctx.fillStyle = '#040814';
  ctx.fillRect(ix, iy, imgSize, imgSize);
  if (img) ctx.drawImage(img, ix, iy, imgSize, imgSize);
  ctx.restore();
  ctx.strokeStyle = 'rgba(125,211,252,0.42)'; ctx.lineWidth = 1.0;
  ctx.beginPath(); ctx.roundRect(ix, iy, imgSize, imgSize, 8); ctx.stroke();

  // Photo metadata beside the image
  const tx = ix + imgSize + 10;
  const maxTw = bx + bw - 10 - tx;
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.font = `700 11.5px ${FONT_FAMILY}`; ctx.fillStyle = '#fde047';
  ctx.fillText(morph.id, tx, iy + 2, maxTw);
  ctx.font = `700 10.5px ${FONT_FAMILY}`; ctx.fillStyle = pal.ink;
  ctx.fillText(meta.designation, tx, iy + 20, maxTw);
  ctx.font = `500 9px ${FONT_FAMILY}`; ctx.fillStyle = pal.muted;
  ctx.fillText(meta.credit, tx, iy + 36, maxTw);
  if (meta.featureTh) {
    ctx.font = `500 9.2px ${FONT_FAMILY}`; ctx.fillStyle = '#bae6fd';
    const words = meta.featureTh.split(' ');
    let line = ''; let yy = iy + 58;
    for (const wd of words) {
      const cand = line ? `${line} ${wd}` : wd;
      if (ctx.measureText(cand).width > maxTw && line) {
        ctx.fillText(line, tx, yy, maxTw); yy += 13; line = wd;
      } else line = cand;
    }
    if (line) ctx.fillText(line, tx, yy, maxTw);
  }

  // Bottom section: Interactive Schematic Hubble Tuning Fork
  if (showFork) {
    const sepY = by + 154;
    ctx.strokeStyle = 'rgba(125,211,252,0.22)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(bx + 11, sepY); ctx.lineTo(bx + bw - 11, sepY); ctx.stroke();

    ctx.font = `700 10px ${FONT_FAMILY}`; ctx.fillStyle = pal.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText('ส้อมเสียงฮับเบิล (คลิกเลือกชนิดกาแล็กซี)', bx + 11, sepY + 8);

    const yMid = sepY + 78;
    const yOff = 33;
    const fx = (f) => bx + 14 + f * (bw - 28);
    ctx.strokeStyle = 'rgba(125,211,252,0.38)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(fx(0.04), yMid); ctx.lineTo(fx(0.40), yMid);
    ctx.lineTo(fx(0.80), yMid - yOff);
    ctx.moveTo(fx(0.40), yMid); ctx.lineTo(fx(0.80), yMid + yOff);
    ctx.stroke();

    const nodes = [
      ['E0', fx(0.04), yMid],
      ['E4', fx(0.16), yMid],
      ['E7', fx(0.28), yMid],
      ['S0', fx(0.40), yMid],
      ['Sa', fx(0.54), yMid - yOff * 0.42],
      ['Sb', fx(0.67), yMid - yOff * 0.72],
      ['Sc', fx(0.80), yMid - yOff],
      ['SBa', fx(0.54), yMid + yOff * 0.42],
      ['SBb', fx(0.67), yMid + yOff * 0.72],
      ['SBc', fx(0.80), yMid + yOff],
      ['Irr', fx(0.95), yMid]
    ];
    const rIcon = 12;
    const hits = [];
    for (const [id, nx, ny] of nodes) {
      const active = morph.id === id || (morph.id === 'SBbc' && id === 'SBb');
      hits.push({ id, sx: nx + xOffset, sy: ny });
      drawSchematicHubbleIcon(ctx, id, nx, ny, rIcon, active);
      ctx.font = `700 8.5px ${FONT_FAMILY}`;
      ctx.fillStyle = active ? '#7dd3fc' : 'rgba(226,232,240,0.92)';
      ctx.textAlign = 'center';
      const above = id === 'Sa' || id === 'Sb' || id === 'Sc';
      ctx.textBaseline = above ? 'bottom' : 'top';
      ctx.fillText(id, nx, above ? ny - rIcon - 2 : ny + rIcon + 2);
    }
    lastTuningForkHits = hits;
    ctx.font = `600 8.5px ${FONT_FAMILY}`; ctx.fillStyle = pal.muted; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText('โมเดลหลักปรับตามตัวแปร • ภาพจริงด้านบนเทียบเคียง', bx + bw * 0.5, by + bh - 6);
  } else {
    lastTuningForkHits = [];
    ctx.font = `600 8.5px ${FONT_FAMILY}`; ctx.fillStyle = pal.muted; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText('ภาพจริงเทียบเคียงโมเดลจำลอง', bx + bw * 0.5, by + bh - 6);
  }

  ctx.restore();
  recordGcOverlayRect({ kind: 'hud', text: 'TuningFork', x: bx, y: by, w: bw, h: bh, priority: 10 }, xOffset);
}

export function drawSpectrumInset(ctx, w, h, z, isDark = true, xOffset = 0, state = null, opts = {}) {
  if (state?._suppressRightInsets) return;
  const bw = Math.min(284, Math.max(212, w * 0.31));
  const bh = 152;
  if (!canShowCornerInset(w, h, bh, state)) return;
  const pal = getPalette(true, opts);
  const bx = w - bw - 14;
  const by = getInsetTopY(state);
  const lines = computeShiftedSpectrum(z);
  const lamMin = 350; const lamMax = 900;
  const barX = bx + 14; const barW = bw - 28;
  const toX = (nm) => barX + Math.max(0, Math.min(1, (nm - lamMin) / (lamMax - lamMin))) * barW;

  ctx.save();
  ctx.fillStyle = pal.cardBg; ctx.strokeStyle = pal.cardBorder; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 12); ctx.fill(); ctx.stroke();

  ctx.font = `700 10.5px ${FONT_FAMILY}`; ctx.fillStyle = pal.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(`สเปกตรัมดูดกลืน (z = ${z.toFixed(2)})`, bx + 11, by + 7);

  // 64-stop True Visible Rainbow Spectral Continuum (380-750 nm) with smooth UV / IR fade
  const drawBar = (yTop, isShifted) => {
    const barH = 21;
    const g = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    const irBase = wavelengthToRgb(750);
    for (let i = 0; i <= 64; i += 1) {
      const f = i / 64;
      const nm = lamMin + f * (lamMax - lamMin);
      if (nm < 380) {
        const u = (nm - 350) / 30;
        g.addColorStop(f, `rgba(92,38,168,${(0.28 + 0.72 * u).toFixed(2)})`);
      } else if (nm > 750) {
        const u = Math.min(1, (nm - 750) / 150);
        g.addColorStop(f, `rgba(${irBase.r},${irBase.g},${irBase.b},${(1.0 - 0.72 * u).toFixed(2)})`);
      } else {
        g.addColorStop(f, wavelengthToRgb(nm).css);
      }
    }
    ctx.fillStyle = g;
    ctx.fillRect(barX, yTop, barW, barH);
    ctx.strokeStyle = 'rgba(226,232,240,0.22)'; ctx.lineWidth = 0.8;
    ctx.strokeRect(barX, yTop, barW, barH);

    // Crisp dark Fraunhofer / Balmer absorption lines
    ctx.strokeStyle = 'rgba(2,6,23,0.92)';
    ctx.lineWidth = 1.9;
    for (const ln of lines) {
      const lam = isShifted ? ln.obsNm : ln.restNm;
      if (lam < lamMin || lam > lamMax) continue;
      const lx = toX(lam);
      ctx.beginPath(); ctx.moveTo(lx, yTop); ctx.lineTo(lx, yTop + barH); ctx.stroke();
    }
  };

  ctx.font = `600 9px ${FONT_FAMILY}`; ctx.fillStyle = pal.muted;
  ctx.fillText('อ้างอิงห้องปฏิบัติการ (z = 0)', barX, by + 23);
  drawBar(by + 35, false);

  // Dedicated Hα redshift arrow lane (ZERO collision with Thai labels!)
  const hA = lines[lines.length - 1];
  const rx = toX(hA.restNm);
  const ox = toX(Math.min(lamMax, hA.obsNm));
  if (ox > rx + 6) {
    drawArrow2D(ctx, rx, by + 63, ox, by + 63, '#fb7185', 1.7, 6);
    ctx.font = `700 8px ${FONT_FAMILY}`; ctx.fillStyle = '#fda4af'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText('Hα', rx - 4, by + 63);
  }

  ctx.font = `600 9px ${FONT_FAMILY}`; ctx.fillStyle = pal.muted; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText('กาแล็กซีที่สังเกต (เลื่อนทางแดง)', barX, by + 74);
  drawBar(by + 86, true);

  // Numeric wavelength ticks (nm)
  ctx.font = `600 8px ${FONT_FAMILY}`; ctx.fillStyle = 'rgba(203,213,225,0.82)'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (const tNm of [400, 500, 656, 750]) {
    const tx = toX(tNm);
    ctx.strokeStyle = 'rgba(203,213,225,0.35)'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(tx, by + 107); ctx.lineTo(tx, by + 111); ctx.stroke();
    ctx.fillText(String(tNm), tx, by + 112);
  }

  ctx.font = `600 8.5px ${FONT_FAMILY}`; ctx.fillStyle = '#c4b5fd';
  ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
  ctx.fillText('UV', barX, by + bh - 6);
  ctx.fillStyle = pal.muted; ctx.textAlign = 'center';
  ctx.fillText('แสงที่มองเห็นได้ (380–750 nm)', bx + bw * 0.5, by + bh - 6);
  ctx.fillStyle = '#fda4af'; ctx.textAlign = 'right';
  ctx.fillText('IR', barX + barW, by + bh - 6);
  ctx.restore();
  recordGcOverlayRect({ kind: 'hud', text: 'SpectrumInset', x: bx, y: by, w: bw, h: bh, priority: 10 }, xOffset);
}

export function drawCmbColorbar(ctx, w, h, includeDipole, state = null, opts = {}) {
  const cw = Math.min(248, Math.max(168, w * 0.26));
  const ch = 9;
  const isEmbed = Boolean(opts?.isEmbed || (w < 640));
  const by = Math.max(96, h - (state?.splitActive ? 104 : isEmbed ? 108 : 112));
  let bx = w * 0.50 - cw * 0.5;
  // Clear bottom-left MechBar & bottom-right mini-chart dynamically
  const avoid = state?._hudAvoidRects || [];
  let minLeft = 18;
  let maxRight = w - cw - 18;
  for (const r of avoid) {
    if (r.y < by + 26 && r.y + r.h > by - 18) {
      if (r.x + r.w * 0.5 < w * 0.5) minLeft = Math.max(minLeft, r.x + r.w + 16);
      else maxRight = Math.min(maxRight, r.x - cw - 16);
    }
  }
  if (minLeft <= maxRight) bx = Math.max(minLeft, Math.min(maxRight, bx));
  else bx = Math.max(18, Math.min(w - cw - 18, minLeft));
  ctx.save();
  ctx.fillStyle = 'rgba(6, 12, 26, 0.78)';
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.28)';
  ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.roundRect(bx - 12, by - 15, cw + 24, 38, 9); ctx.fill(); ctx.stroke();

  const g = ctx.createLinearGradient(bx, 0, bx + cw, 0);
  if (includeDipole) {
    g.addColorStop(0, '#2563eb');
    g.addColorStop(0.5, '#cbd5e1');
    g.addColorStop(1, '#f97316');
  } else {
    g.addColorStop(0, '#1e3a8a');
    g.addColorStop(0.28, '#06b6d4');
    g.addColorStop(0.5, '#84cc16');
    g.addColorStop(0.75, '#facc15');
    g.addColorStop(1, '#dc2626');
  }
  ctx.fillStyle = g;
  ctx.fillRect(bx, by, cw, ch);
  ctx.strokeStyle = 'rgba(226,232,240,0.35)'; ctx.lineWidth = 0.8;
  ctx.strokeRect(bx, by, cw, ch);

  ctx.font = `600 8px ${FONT_FAMILY}`;
  ctx.fillStyle = '#cbd5e1';
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'center';
  ctx.fillText(includeDipole ? 'ความต่างอุณหภูมิไดโพล (mK)' : 'ความแปรปรวนอุณหภูมิ ΔT (μK)', bx + cw * 0.5, by - 3);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(includeDipole ? '−3.36 mK' : '−200 μK', bx, by + ch + 3);
  ctx.textAlign = 'center';
  ctx.fillText('0', bx + cw * 0.5, by + ch + 3);
  ctx.textAlign = 'right';
  ctx.fillText(includeDipole ? '+3.36 mK' : '+200 μK', bx + cw, by + ch + 3);
  ctx.restore();
  recordGcOverlayRect({ kind: 'hud', text: 'CmbColorbar', x: bx - 12, y: by - 15, w: cw + 24, h: 38, priority: 9 });
}

export function drawBlackbodyInset(ctx, w, h, cmb, isDark = true, xOffset = 0, state = null, opts = {}) {
  if (state?._suppressRightInsets) return;
  const bw = 232; const bh = 142;
  if (!canShowCornerInset(w, h, bh, state)) return;
  const pal = getPalette(isDark, opts);
  const bx = w - bw - 14;
  const by = getInsetTopY(state);
  ctx.save();
  ctx.fillStyle = pal.cardBg; ctx.strokeStyle = pal.cardBorder; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 12); ctx.fill(); ctx.stroke();

  ctx.font = `700 10.5px ${FONT_FAMILY}`; ctx.fillStyle = pal.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(`วัตถุดำพลังค์ T = ${cmb.tempK.toFixed(cmb.z > 1 ? 0 : 2)} K`, bx + 11, by + 7);

  const px0 = bx + 28; const px1 = bx + bw - 14;
  const py0 = by + 29; const py1 = by + bh - 37;
  ctx.strokeStyle = pal.grid; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(px0, py0); ctx.lineTo(px0, py1); ctx.lineTo(px1, py1); ctx.stroke();

  const fMax = cmb.curve[cmb.curve.length - 1]?.freqGHz || 600;
  ctx.font = `600 7.5px ${FONT_FAMILY}`; ctx.fillStyle = pal.muted;
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  ctx.fillText('1.0', px0 - 3, py0 + 2);
  ctx.fillText('0', px0 - 3, py1);
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillText('0', px0, py1 + 2);
  ctx.fillText(`${Math.round(fMax * 0.5)}`, (px0 + px1) * 0.5, py1 + 2);
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(fMax)} GHz`, px1, py1 + 2);

  ctx.strokeStyle = pal.amber; ctx.lineWidth = 2.1;
  ctx.beginPath();
  cmb.curve.forEach((p, idx) => {
    const x = px0 + (p.freqGHz / fMax) * (px1 - px0);
    const y = py1 - p.intensityNorm * (py1 - py0);
    if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();

  const peakX = px0 + (cmb.freqPeakGHz / fMax) * (px1 - px0);
  ctx.fillStyle = pal.rose;
  ctx.beginPath(); ctx.arc(peakX, py0 + 2, 3.8, 0, Math.PI * 2); ctx.fill();
  ctx.font = `600 8.8px ${FONT_FAMILY}`; ctx.fillStyle = pal.muted; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  ctx.fillText(`νpeak ≈ ${Math.round(cmb.freqPeakGHz)} GHz • λpeak ≈ ${cmb.lambdaPeakMm >= 0.05 ? `${cmb.lambdaPeakMm.toFixed(2)} mm` : `${(cmb.lambdaPeakMm * 1000).toFixed(0)} μm`}`, bx + bw * 0.5, by + bh - 6);
  ctx.restore();
  recordGcOverlayRect({ kind: 'hud', text: 'BlackbodyInset', x: bx, y: by, w: bw, h: bh, priority: 10 }, xOffset);
}

export function drawOmegaBreakdownInset(ctx, w, h, cs, isDark = true, xOffset = 0, state = null, opts = {}) {
  if (state?._suppressRightInsets) return;
  const bw = 232; const bh = 116;
  if (!canShowCornerInset(w, h, bh, state)) return;
  const pal = getPalette(isDark, opts);
  const bx = w - bw - 14;
  const by = getInsetTopY(state);
  ctx.save();
  ctx.fillStyle = pal.cardBg; ctx.strokeStyle = pal.cardBorder; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 12); ctx.fill(); ctx.stroke();

  ctx.font = `700 10.5px ${FONT_FAMILY}`; ctx.fillStyle = pal.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText('องค์ประกอบความหนาแน่น (Ω)', bx + 11, by + 7);

  const fmtO = (v) => {
    const clean = Math.abs(v) < 0.002 ? 0 : v;
    if (Math.abs(clean * 100 - Math.round(clean * 100)) > 0.05) return clean.toFixed(3);
    return clean.toFixed(2);
  };
  const items = [
    ['สสาร Ω', 'm', cs.omegaM, pal.amber, false],
    ['พลังงานมืด Ω', 'Λ', cs.omegaL, pal.accentStrong, false],
    ['ความโค้ง Ω', 'k', cs.omegaK, cs.omegaK < -0.02 ? pal.rose : pal.green, true]
  ];
  const zeroX = bx + 124;
  const maxPosW = bx + bw - 52 - zeroX;
  const maxNegW = 36;
  items.forEach(([lbl, subCh, val, col, isSigned], idx) => {
    const yy = by + 36 + idx * 25;
    const cleanVal = Math.abs(val) < 0.002 ? 0 : val;
    ctx.font = `600 9.6px ${FONT_FAMILY}`; ctx.fillStyle = pal.muted; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(lbl, bx + 10, yy);
    const lblW = ctx.measureText(lbl).width;
    ctx.font = `600 7.4px ${FONT_FAMILY}`;
    ctx.fillText(subCh, bx + 10 + lblW + 0.5, yy + 3);
    ctx.font = `600 9.2px ${FONT_FAMILY}`;
    if (isSigned) {
      ctx.strokeStyle = 'rgba(203,213,225,0.45)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(zeroX, yy - 8); ctx.lineTo(zeroX, yy + 8); ctx.stroke();
      const mag = Math.min(1, Math.abs(cleanVal) / 1.5);
      ctx.fillStyle = col;
      if (cleanVal < 0) ctx.fillRect(zeroX - Math.max(3, mag * maxNegW), yy - 5.5, Math.max(3, mag * maxNegW), 11);
      else ctx.fillRect(zeroX, yy - 5.5, Math.max(2, mag * maxPosW), 11);
    } else {
      const barW = Math.min(maxPosW, Math.abs(cleanVal / 2.2) * maxPosW);
      ctx.fillStyle = col;
      ctx.fillRect(zeroX, yy - 5.5, Math.max(3, barW), 11);
    }
    ctx.fillStyle = pal.ink; ctx.textAlign = 'right';
    ctx.fillText(fmtO(cleanVal), bx + bw - 8, yy);
  });
  ctx.restore();
  recordGcOverlayRect({ kind: 'hud', text: 'OmegaInset', x: bx, y: by, w: bw, h: bh, priority: 10 }, xOffset);
}

export function drawRotMiniInset(ctx, w, h, state, isDark = true, xOffset = 0, opts = {}) {
  if (state?._suppressRightInsets) return;
  // Avoid duplicating the exact same rotation curve when the DOM mini-chart is already expanded
  if (state?._miniChartExpanded) return;
  const bw = 224; const bh = 128;
  if (!canShowCornerInset(w, h, bh, state)) return;
  const pal = getPalette(isDark, opts);
  const pt = solveRotationCurvePoint({ rKpc: state.probeRKpc, diskMass10: state.diskMass10, dmHaloMass12: state.dmHaloMass12, includeDarkMatter: state.includeDarkMatter });
  const bx = w - bw - 14;
  const by = getInsetTopY(state);
  const pts = sampleRotationCurve({ diskMass10: state.diskMass10, dmHaloMass12: state.dmHaloMass12, includeDarkMatter: state.includeDarkMatter }, { steps: 36 });
  const maxV = Math.max(260, ...pts.map((p) => p.vTotKms)) * 1.1;
  ctx.save();
  ctx.fillStyle = pal.cardBg; ctx.strokeStyle = pal.cardBorder; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 12); ctx.fill(); ctx.stroke();
  ctx.font = `700 10px ${FONT_FAMILY}`; ctx.fillStyle = pal.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText('กราฟความเร็วหมุน (km/s)', bx + 11, by + 7);
  const gx0 = bx + 30; const gx1 = bx + bw - 12; const gy0 = by + 27; const gy1 = by + bh - 34;
  ctx.strokeStyle = pal.grid; ctx.beginPath(); ctx.moveTo(gx0, gy0); ctx.lineTo(gx0, gy1); ctx.lineTo(gx1, gy1); ctx.stroke();
  ctx.font = `600 7.5px ${FONT_FAMILY}`; ctx.fillStyle = pal.muted;
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.round(maxV)), gx0 - 3, gy0 + 2);
  ctx.fillText('0', gx0 - 3, gy1);
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillText('0', gx0, gy1 + 2);
  ctx.fillText('15', (gx0 + gx1) * 0.5, gy1 + 2);
  ctx.textAlign = 'right';
  ctx.fillText('30 kpc', gx1, gy1 + 2);
  const plot = (key, col, dash) => {
    ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 1.9; if (dash) ctx.setLineDash([4, 3]);
    ctx.beginPath();
    pts.forEach((p, idx) => {
      const x = gx0 + (p.rKpc / 30) * (gx1 - gx0);
      const y = gy1 - (p[key] / maxV) * (gy1 - gy0);
      if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke(); ctx.restore();
  };
  plot('vLumKms', pal.amber, true);
  plot('vTotKms', pal.accentStrong, false);
  const mx = gx0 + (pt.rKpc / 30) * (gx1 - gx0);
  const my = gy1 - (pt.vTotKms / maxV) * (gy1 - gy0);
  ctx.fillStyle = pal.green; ctx.beginPath(); ctx.arc(mx, my, 3.8, 0, Math.PI * 2); ctx.fill();
  ctx.font = `600 9px ${FONT_FAMILY}`; ctx.fillStyle = pal.muted; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  ctx.fillText(`v = ${Math.round(pt.vTotKms)} km/s • DM ${Math.round(pt.dmFraction * 100)}%`, bx + bw * 0.5, by + bh - 6);
  ctx.restore();
  recordGcOverlayRect({ kind: 'hud', text: 'RotMini', x: bx, y: by, w: bw, h: bh, priority: 10 }, xOffset);
}

function renderMode1A(ctx, w, h, state, isDark, xOffset, opts) {
  const pal = getPalette(true, opts);
  const morph = solveGalaxyMorphology({ hubbleType: state.hubbleType, bulgeFrac: state.bulgeFrac, armPitchDeg: state.armPitchDeg, barStrength: state.barStrength });
  const cx = w >= 760 && !state?.splitActive ? w * 0.35 : w * 0.44;
  const cy = h * 0.54;
  const rScale = Math.min(w * 0.27, h * 0.37);
  const spin = state.galaxySpinRad || 0;

  // Razor-sharp Parametric Observatory Galaxy Model driven live by (hubbleType, bulgeFrac, armPitchDeg, barStrength)!
  const modelCanvas = getProceduralGalaxyCanvas(morph, 512);
  // CCW rotation (-spin) guarantees trailing logarithmic spiral arms matching 3D!
  if (modelCanvas) {
    ctx.save();
    ctx.translate(cx, cy);
    if (morph.family === 'spiral' || morph.family === 'barred') ctx.rotate(-spin * 0.45);
    ctx.drawImage(modelCanvas, -rScale * 1.15, -rScale * 1.15, rScale * 2.30, rScale * 2.30);
    ctx.restore();
  } else {
    const gg = ctx.createRadialGradient(cx, cy, rScale * 0.06, cx, cy, rScale * 0.95);
    gg.addColorStop(0, 'rgba(255,248,220,0.92)');
    gg.addColorStop(0.35, 'rgba(125,211,252,0.42)');
    gg.addColorStop(1, 'rgba(4,8,20,0)');
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.arc(cx, cy, rScale * 0.95, 0, Math.PI * 2); ctx.fill();
  }

  const labels = [
    { text: `${morph.labelTh} (โมเดลจำลอง)`, x: cx, y: Math.max(78, cy - rScale * 1.08), color: pal.accent, fontWeight: 700, priority: 3 }
  ];

  // Subtle golden halo globular clusters in 2D for anatomical parity with 3D
  if (state.layers?.showHalo !== false && morph.family !== 'irregular') {
    ctx.save();
    for (let i = 0; i < 18; i += 1) {
      const ang = i * 2.39996 + spin * 0.08;
      const rr = rScale * (0.78 + (i % 5) * 0.09);
      const gx = cx + Math.cos(ang) * rr;
      const gy = cy + Math.sin(ang) * rr * 0.88;
      const gg = ctx.createRadialGradient(gx, gy, 0.3, gx, gy, 4.5);
      gg.addColorStop(0, 'rgba(254,243,199,0.85)');
      gg.addColorStop(1, 'rgba(254,243,199,0)');
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(gx, gy, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    labels.push({ text: 'กระจุกดาวทรงกลม (Halo)', x: cx - rScale * 0.78, y: cy - rScale * 0.65, color: '#bae6fd', fontSize: 9.8, tier: 'secondary', priority: 1 });
  }
  if (morph.family !== 'irregular' && morph.family !== 'elliptical') {
    labels.push({ text: 'ดุมกลาง (Bulge)', x: cx, y: cy - rScale * 0.24, color: '#fef08a', fontSize: 10, tier: 'secondary', priority: 2 });
    if ((morph.barStrength || 0) > 0.35) {
      labels.push({ text: 'คานกลาง (Bar)', x: cx + rScale * 0.36, y: cy + rScale * 0.22, color: '#fde68a', fontSize: 9.8, tier: 'secondary', priority: 1 });
    }
  }

  if (morph.isMilkyWay) {
    const sunR = (MILKY_WAY_SPEC.sunRadiusKpc / MILKY_WAY_SPEC.diskRadiusKpc) * rScale * 1.02;
    ctx.save();
    ctx.strokeStyle = 'rgba(253,224,71,0.45)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1.25;
    ctx.beginPath(); ctx.arc(cx, cy, sunR, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    const sunAng = 0.95 + spin * 0.45;
    const sunX = cx + sunR * Math.cos(sunAng);
    const sunY = cy - sunR * Math.sin(sunAng);
    ctx.fillStyle = pal.sun;
    ctx.beginPath(); ctx.arc(sunX, sunY, 5.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#040814'; ctx.lineWidth = 1.4; ctx.stroke();
    labels.push({ text: 'ดวงอาทิตย์ (8.2 kpc)', x: sunX + 12, y: sunY - 16, color: pal.amber, fontSize: 10.5 });
  }
  drawLabeledList(ctx, labels, w, h, state, isDark, xOffset, opts);
  drawTuningForkInset(ctx, w, h, morph, isDark, xOffset, state, opts);
}

function renderMode1B(ctx, w, h, state, isDark, xOffset, opts) {
  const pal = getPalette(true, opts);
  const rotParams = { diskMass10: state.diskMass10, dmHaloMass12: state.dmHaloMass12, includeDarkMatter: state.includeDarkMatter };
  const pt = solveRotationCurvePoint({ rKpc: state.probeRKpc, ...rotParams });
  const cx = w * 0.39; const cy = h * 0.54;
  const rScale = Math.min(w * 0.28, h * 0.34);
  const spin = state.galaxySpinRad || 0;
  const showDmHalo = Boolean(state.layers?.showHalo !== false && state.includeDarkMatter && (state.dmHaloMass12 || 0) > 0.01);

  if (showDmHalo) {
    const hg = ctx.createRadialGradient(cx, cy, rScale * 0.14, cx, cy, rScale * 1.32);
    hg.addColorStop(0, 'rgba(99,102,241,0.34)');
    hg.addColorStop(0.58, 'rgba(56,189,248,0.22)');
    hg.addColorStop(1, 'rgba(56,189,248,0)');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(cx, cy, rScale * 1.32, 0, Math.PI * 2); ctx.fill();
  }

  const mwImg = getAstroImage('SBbc', triggerRedraw);
  if (mwImg) {
    // Rotate CCW (-spin) so trailing spiral arms match velocity vectors
    drawFeatheredAstroDisc(ctx, mwImg, cx, cy, rScale, -spin * (showDmHalo ? 0.32 : 0.18), 0.96);
  }

  // 5 luminous tracer stars orbiting CCW at physical ω(r) = v(r)/r + tangent velocity arrows
  const testRadii = [4, 9, 14, 19, 24];
  for (let idx = 0; idx < testRadii.length; idx += 1) {
    const rKpc = testRadii[idx];
    const tp = solveRotationCurvePoint({ rKpc, ...rotParams });
    const rr = (rKpc / 24) * rScale;
    const ang = idx * 1.24 + spin * computeDifferentialAngularRate(rKpc, rotParams) * 0.032;
    const tx = cx + rr * Math.cos(ang);
    const ty = cy - rr * Math.sin(ang);
    if (state.layers?.showVectors) {
      const len = Math.min(rr * 0.72, Math.max(14, (tp.vTotKms / 250) * 32));
      drawArrow2D(ctx, tx, ty, tx - Math.sin(ang) * len, ty - Math.cos(ang) * len, idx >= 2 ? pal.accentStrong : pal.amber, 1.8, 6);
    }
    const aura = ctx.createRadialGradient(tx, ty, 0.5, tx, ty, 8);
    aura.addColorStop(0, 'rgba(224,242,254,0.95)');
    aura.addColorStop(0.45, 'rgba(56,189,248,0.45)');
    aura.addColorStop(1, 'rgba(56,189,248,0)');
    ctx.fillStyle = aura;
    ctx.beginPath(); ctx.arc(tx, ty, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(tx, ty, 2.2, 0, Math.PI * 2); ctx.fill();
  }

  // Orbiting probe ring & slim emerald CCW tangent velocity vector
  const pFrac = Math.min(1.18, state.probeRKpc / 24);
  const pR = pFrac * rScale;
  const pAng = 0.55 + spin * computeDifferentialAngularRate(state.probeRKpc, rotParams) * 0.032;
  const prX = cx + pR * Math.cos(pAng);
  const prY = cy - pR * Math.sin(pAng);
  ctx.save(); ctx.strokeStyle = showDmHalo ? pal.green : pal.amber; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(cx, cy, pR, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = pal.sun; ctx.beginPath(); ctx.arc(prX, prY, 4.6, 0, Math.PI * 2); ctx.fill();
  if (state.layers?.showVectors) {
    const pLen = Math.min(pR * 0.78, Math.max(18, (pt.vTotKms / 250) * 38));
    drawArrow2D(ctx, prX, prY, prX - Math.sin(pAng) * pLen, prY - Math.cos(pAng) * pLen, pal.green, 2.2, 8);
  }

  drawRotMiniInset(ctx, w, h, state, isDark, xOffset, opts);
  drawContextPhotoCard(ctx, w, h, 'darkMatter', { state, xOffset, topOffset: 158, uiDark: isDark, printWhite: opts?.printWhite });
  drawLabeledList(ctx, [
    { text: showDmHalo ? 'กลดสสารมืด NFW เปิด' : 'เฉพาะมวลที่มองเห็น (Keplerian)', x: cx, y: Math.max(78, cy - rScale * 1.15), color: showDmHalo ? pal.accent : pal.amber, fontWeight: 700, priority: 3 },
    { text: `v(${pt.rKpc.toFixed(0)} kpc) = ${Math.round(pt.vTotKms)} km/s`, x: prX, y: prY - 18, color: pal.green, fontSize: 10.5 }
  ], w, h, state, isDark, xOffset, opts);
}

function renderMode2A(ctx, w, h, state, isDark, xOffset, opts) {
  const pal = getPalette(true, opts);
  const lat = solveComovingLattice({ scaleFactorA: state.latticeScaleA, h0: state.h0, observerIdx: state.observerIdx });
  const cx = w * 0.5; const cy = h * 0.54;
  const sc = Math.min(w, h) * 0.145;
  lastLatticeHits2D = [];

  for (const n of lat.nodes) {
    const sx = cx + (n.px - n.pz * 0.34) * sc;
    const sy = cy + (n.py + n.pz * 0.26) * sc;
    lastLatticeHits2D.push({ idx: n.idx, sx, sy });
    if (state.layers?.showVectors && !n.isObserver) {
      const len = Math.min(34, 8 + n.distMpc * 0.55);
      drawArrow2D(ctx, sx, sy, sx + (n.dirX - n.dirZ * 0.34) * len, sy + (n.dirY + n.dirZ * 0.26) * len, pal.accentStrong, 1.4, 5);
    }
    if (n.isObserver) {
      const og = ctx.createRadialGradient(sx, sy, 2, sx, sy, 16);
      og.addColorStop(0, 'rgba(253,224,71,0.9)'); og.addColorStop(1, 'rgba(253,224,71,0)');
      ctx.fillStyle = og; ctx.beginPath(); ctx.arc(sx, sy, 16, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = n.isObserver ? pal.sun : pal.accentStrong;
    ctx.beginPath(); ctx.arc(sx, sy, n.isObserver ? 7.8 : 4.6, 0, Math.PI * 2); ctx.fill();
    if (n.isObserver) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.stroke(); }
  }

  const waveY = h - Math.max(122, h * 0.22);
  const waveW = 140 * Math.min(1.6, lat.scaleFactorA);
  const wx0 = cx - waveW * 0.5;
  ctx.save();
  ctx.strokeStyle = lat.photon.rgbNow.css;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  for (let i = 0; i <= 60; i += 1) {
    const t = i / 60;
    const x = wx0 + t * waveW;
    const y = waveY + Math.sin(t * Math.PI * 8) * 11;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  drawLabeledList(ctx, [
    { text: `ผู้สังเกต: ${lat.observerLabel} (คลิกกาแล็กซีใดก็ได้)`, x: cx, y: 78, color: pal.amber, fontWeight: 700, priority: 3 },
    { text: `คลื่นแสงยืดตาม a = ${lat.scaleFactorA.toFixed(2)} (${Math.round(lat.photon.lambdaNowNm)} nm)`, x: cx, y: waveY - 22, color: lat.photon.rgbNow.css, fontSize: 10.5 }
  ], w, h, state, isDark, xOffset, opts);
}

function renderMode2B(ctx, w, h, state, isDark, xOffset, opts) {
  const pal = getPalette(true, opts);
  const hb = solveHubbleRedshift({ z: state.redshiftZ, h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL });

  // Composite real Hubble Ultra Deep Field backdrop softly behind sightline
  if (pal.isSpaceDark) {
    const dfImg = getAstroImage('deepField', triggerRedraw);
    if (dfImg) {
      ctx.save();
      ctx.globalAlpha = 0.52;
      ctx.drawImage(dfImg, 0, 0, w, h);
      ctx.restore();
      const vig = ctx.createRadialGradient(w * 0.45, h * 0.55, Math.min(w, h) * 0.1, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.65);
      vig.addColorStop(0, 'rgba(4,8,20,0.18)');
      vig.addColorStop(1, 'rgba(4,8,20,0.82)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }
  }

  const obsX = w * 0.16; const cy = h * 0.55;
  const galX = obsX + Math.min(w * 0.44, 110 + (hb.z / 3.0) * w * 0.32);

  const waveCol = wavelengthToRgb(Math.min(760, 460 * (1 + hb.z * 0.55))).css;
  ctx.save();
  ctx.strokeStyle = waveCol; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  const cycles = Math.max(3, Math.round(12 / (1 + hb.z * 0.7)));
  for (let i = 0; i <= 120; i += 1) {
    const t = i / 120;
    const x = obsX + t * (galX - obsX);
    const y = cy + Math.sin(t * Math.PI * 2 * cycles) * 10;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  // Soft atmospheric Earth glow + starburst SN Ia
  const earthG = ctx.createRadialGradient(obsX, cy, 4, obsX, cy, 22);
  earthG.addColorStop(0, '#bae6fd'); earthG.addColorStop(0.45, '#0284c7'); earthG.addColorStop(1, 'rgba(56,189,248,0)');
  ctx.fillStyle = earthG; ctx.beginPath(); ctx.arc(obsX, cy, 22, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0ea5e9'; ctx.beginPath(); ctx.arc(obsX, cy, 9.5, 0, Math.PI * 2); ctx.fill();

  const snG = ctx.createRadialGradient(galX, cy, 1.5, galX, cy, 34);
  snG.addColorStop(0, '#fff7ed'); snG.addColorStop(0.28, '#fde68a'); snG.addColorStop(0.58, 'rgba(251,113,133,0.45)'); snG.addColorStop(1, 'rgba(251,113,133,0)');
  ctx.fillStyle = snG; ctx.beginPath(); ctx.arc(galX, cy, 34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fffbeb'; ctx.beginPath(); ctx.arc(galX, cy, 4.5, 0, Math.PI * 2); ctx.fill();

  drawLabeledList(ctx, [
    { text: 'ผู้สังเกต (โลก)', x: obsX, y: cy + 30, priority: 2 },
    { text: `กาแล็กซี & SN Ia (z = ${hb.z.toFixed(2)})`, x: galX, y: cy + 36, color: pal.rose, priority: 3 },
    { text: `dL = ${Math.round(hb.dLumMpc).toLocaleString()} Mpc • μ = ${hb.muMag.toFixed(1)} mag`, x: (obsX + galX) * 0.5, y: cy - 32, color: pal.accent, fontSize: 10.5 }
  ], w, h, state, isDark, xOffset, opts);
  drawSpectrumInset(ctx, w, h, hb.z, isDark, xOffset, state, opts);
}

function renderMode3A(ctx, w, h, state, isDark, xOffset, opts) {
  const pal = getPalette(true, opts);
  const ep = solveCosmicEpoch(state.logTimeSec);
  const x0 = w * 0.14; const x1 = w * 0.88; const cy = h * 0.54;
  const maxR = Math.min(h * 0.28, 128);

  // Volumetric NASA WMAP-style Cosmic Expansion Bell
  const grad = ctx.createLinearGradient(x0, 0, x1, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0.88)');
  grad.addColorStop(0.08, 'rgba(167,139,250,0.46)');
  grad.addColorStop(0.32, 'rgba(251,191,36,0.40)');
  grad.addColorStop(0.56, 'rgba(30,58,138,0.28)');
  grad.addColorStop(0.84, 'rgba(56,189,248,0.26)');
  grad.addColorStop(1, 'rgba(52,211,153,0.32)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  for (let i = 0; i <= 60; i += 1) {
    const f = i / 60;
    const lt = -36 + f * (17.65 + 36);
    const r = solveCosmicEpoch(lt).scaleBellR * maxR;
    const x = x0 + f * (x1 - x0);
    if (i === 0) ctx.moveTo(x, cy - r); else ctx.lineTo(x, cy - r);
  }
  for (let i = 60; i >= 0; i -= 1) {
    const f = i / 60;
    const lt = -36 + f * (17.65 + 36);
    const r = solveCosmicEpoch(lt).scaleBellR * maxR;
    ctx.lineTo(x0 + f * (x1 - x0), cy + r);
  }
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(125,211,252,0.72)'; ctx.lineWidth = 1.6; ctx.stroke();

  // Brilliant Inflation burst at Big Bang apex
  const burst = ctx.createRadialGradient(x0, cy, 2, x0, cy, 38);
  burst.addColorStop(0, 'rgba(255,255,255,0.95)');
  burst.addColorStop(0.35, 'rgba(196,181,253,0.55)');
  burst.addColorStop(1, 'rgba(196,181,253,0)');
  ctx.fillStyle = burst;
  ctx.beginPath(); ctx.arc(x0, cy, 38, 0, Math.PI * 2); ctx.fill();

  // Luminous Cosmic Web filaments inside present-day opening (13.8 Gyr)
  ctx.save();
  ctx.strokeStyle = 'rgba(125,211,252,0.34)';
  ctx.lineWidth = 0.9;
  const webNodes = [];
  for (let i = 0; i < 22; i += 1) {
    const f = 0.68 + ((i * 7) % 19) / 60;
    const r = solveCosmicEpoch(-36 + f * (17.65 + 36)).scaleBellR * maxR * 0.82;
    const yy = cy + ((((i * 53) % 100) / 50) - 1) * r;
    webNodes.push({ x: x0 + f * (x1 - x0), y: yy });
  }
  for (let i = 0; i < webNodes.length; i += 1) {
    for (let j = i + 1; j < webNodes.length; j += 1) {
      if (Math.hypot(webNodes[i].x - webNodes[j].x, webNodes[i].y - webNodes[j].y) < 58) {
        ctx.beginPath(); ctx.moveTo(webNodes[i].x, webNodes[i].y); ctx.lineTo(webNodes[j].x, webNodes[j].y); ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(226,232,240,0.85)';
    ctx.beginPath(); ctx.arc(webNodes[i].x, webNodes[i].y, 1.8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // Glowing amber Recombination plasma slice (z ≈ 1100)
  const recF = (COSMIC_EPOCHS[3].logEnd + 36) / (17.65 + 36);
  const recX = x0 + recF * (x1 - x0);
  const recR = solveCosmicEpoch(COSMIC_EPOCHS[3].logEnd).scaleBellR * maxR;
  ctx.fillStyle = 'rgba(251,191,36,0.28)';
  ctx.strokeStyle = pal.amber; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(recX, cy, 9, recR, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  // Active time slice cursor
  const curX = x0 + ep.frac * (x1 - x0);
  const curR = ep.scaleBellR * maxR;
  ctx.strokeStyle = ep.epoch.color; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(curX, cy - curR - 14); ctx.lineTo(curX, cy + curR + 14); ctx.stroke();

  drawLabeledList(ctx, [
    { text: 'Big Bang', x: x0, y: cy + maxR * 0.35 + 22, fontSize: 10.5 },
    { text: 'CMB (380,000 ปี)', x: recX, y: cy - recR - 20, color: pal.amber, fontSize: 10.5 },
    { text: ep.epoch.nameTh, x: curX, y: Math.max(78, cy - curR - 30), color: ep.epoch.color, fontWeight: 700, priority: 3 },
    { text: 'ปัจจุบัน 13.8 Gyr', x: x1, y: cy + maxR + 18, color: pal.green, fontSize: 10.5 }
  ], w, h, state, isDark, xOffset, opts);
}

function getCmbMollweideCanvas(cw, ch, includeDipole) {
  const realImg = getAstroImage('cmb', triggerRedraw);
  const srcKey = realImg ? 'real' : 'proc';
  const key = `${srcKey}:${cw}x${ch}:${includeDipole ? 1 : 0}`;
  if (cachedCmb2D.key === key && cachedCmb2D.canvas) return cachedCmb2D.canvas;
  if (typeof document === 'undefined') return null;

  const off = document.createElement('canvas');
  off.width = cw; off.height = ch;
  const octx = off.getContext('2d');
  if (!octx) return null;

  if (realImg) {
    const eqCanvas = buildCmbCompositeCanvas(realImg, includeDipole, 512, 256);
    if (eqCanvas) {
      const sctx = eqCanvas.getContext('2d');
      const sw = eqCanvas.width; const sh = eqCanvas.height;
      const srcData = sctx.getImageData(0, 0, sw, sh).data;
      const dst = octx.createImageData(cw, ch);
      for (let py = 0; py < ch; py += 1) {
        const ny = 1 - (py / Math.max(1, ch - 1)) * 2;
        const th = Math.asin(Math.max(-1, Math.min(1, ny)));
        const sinLat = Math.max(-1, Math.min(1, (2 * th + Math.sin(2 * th)) / Math.PI));
        const lat = Math.asin(sinLat);
        const sy = Math.min(sh - 1, Math.max(0, Math.round((0.5 - lat / Math.PI) * (sh - 1))));
        const cosTh = Math.max(0.06, Math.cos(th));
        for (let px = 0; px < cw; px += 1) {
          const nx = (px / Math.max(1, cw - 1)) * 2 - 1;
          if (nx * nx + ny * ny > 1) continue;
          const lonNorm = nx / cosTh;
          if (Math.abs(lonNorm) > 1) continue;
          const sx = Math.min(sw - 1, Math.max(0, Math.round((lonNorm * 0.5 + 0.5) * (sw - 1))));
          const si = (sy * sw + sx) * 4;
          const di = (py * cw + px) * 4;
          dst.data[di] = srcData[si]; dst.data[di + 1] = srcData[si + 1]; dst.data[di + 2] = srcData[si + 2]; dst.data[di + 3] = 255;
        }
      }
      octx.putImageData(dst, 0, 0);
      cachedCmb2D = { key, canvas: off };
      return off;
    }
  }

  // Fallback while real WMAP/Planck image decodes
  const img = octx.createImageData(cw, ch);
  for (let py = 0; py < ch; py += 1) {
    const ny = 1 - (py / Math.max(1, ch - 1)) * 2;
    for (let px = 0; px < cw; px += 1) {
      const nx = (px / Math.max(1, cw - 1)) * 2 - 1;
      if (nx * nx + ny * ny > 1) continue;
      const lat = Math.asin(Math.max(-1, Math.min(1, ny)));
      const cosL = Math.max(0.08, Math.cos(lat));
      const lon = (nx / cosL) * Math.PI;
      const { norm } = evaluateCmbAnisotropyField(lon, lat, { includeDipole });
      const [r, g, b] = getCmbColor(norm);
      const idx = (py * cw + px) * 4;
      img.data[idx] = r; img.data[idx + 1] = g; img.data[idx + 2] = b; img.data[idx + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  cachedCmb2D = { key, canvas: off };
  return off;
}

function renderMode3B(ctx, w, h, state, isDark, xOffset, opts) {
  const pal = getPalette(true, opts);
  const cmb = solveCmbBlackbody({ z: state.cmbZ, includeDipole: state.includeDipole });
  const mw = Math.min(w * 0.52, 360);
  const mh = mw * 0.50;
  const cx = w * 0.36; const cy = Math.max(138 + mh * 0.5, h * 0.45);

  const mapC = getCmbMollweideCanvas(Math.round(mw), Math.round(mh), cmb.includeDipole);
  if (mapC) {
    ctx.drawImage(mapC, cx - mw * 0.5, cy - mh * 0.5, mw, mh);
  } else {
    ctx.fillStyle = '#1e3a8a';
    ctx.beginPath(); ctx.ellipse(cx, cy, mw * 0.5, mh * 0.5, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(125,211,252,0.55)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.ellipse(cx, cy, mw * 0.5, mh * 0.5, 0, 0, Math.PI * 2); ctx.stroke();

  drawLabeledList(ctx, [
    { text: cmb.includeDipole ? 'แผนที่จริง CMB + ขั้วคู่ (Dipole ±3.36 mK)' : 'แผนที่จริง NASA WMAP CMB (±200 μK)', x: cx, y: cy - mh * 0.5 - 18, color: pal.accent, fontWeight: 700, priority: 3 },
    { text: `T(z=${Math.round(cmb.z)}) = ${cmb.tempK.toFixed(cmb.z > 1 ? 0 : 3)} K`, x: cx, y: cy + mh * 0.5 + 18, color: pal.amber, fontSize: 11 }
  ], w, h, state, isDark, xOffset, opts);
  drawCmbColorbar(ctx, w, h, cmb.includeDipole, state, opts);
  drawBlackbodyInset(ctx, w, h, cmb, isDark, xOffset, state, opts);
}

function renderMode4A(ctx, w, h, state, isDark, xOffset, opts) {
  const pal = getPalette(true, opts);
  const cs = solveCosmologyState({ h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL });
  const cx = w * 0.42; const cy = h * 0.54;
  const r = Math.min(w * 0.28, h * 0.30);
  const kSign = cs.curvatureType === 'closed' ? 1 : cs.curvatureType === 'open' ? -1 : 0;

  ctx.save();
  ctx.strokeStyle = kSign > 0 ? pal.rose : kSign < 0 ? pal.green : pal.accentStrong;
  ctx.lineWidth = 1.35;
  for (let i = -3; i <= 3; i += 1) {
    const f = i / 3;
    ctx.beginPath();
    for (let s = -20; s <= 20; s += 1) {
      const u = s / 20;
      const zWarp = kSign * (u * u + f * f) * 0.28;
      const sx = cx + u * r * 1.15;
      const sy = cy + (f * 0.72 + zWarp) * r;
      if (s === -20) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(251,191,36,0.20)';
  ctx.strokeStyle = pal.amber; ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.48);
  ctx.quadraticCurveTo(cx - kSign * 30 - r * 0.35, cy, cx - r * 0.65, cy + r * 0.32);
  ctx.quadraticCurveTo(cx, cy + r * 0.32 + kSign * 26, cx + r * 0.65, cy + r * 0.32);
  ctx.quadraticCurveTo(cx + kSign * 30 + r * 0.35, cy, cx, cy - r * 0.48);
  ctx.fill(); ctx.stroke();
  ctx.restore();

  drawLabeledList(ctx, [
    { text: cs.curvatureLabelTh, x: cx, y: Math.max(78, cy - r * 0.72), color: pal.accent, fontWeight: 700, priority: 3 },
    { text: `ผลรวมมุมสามเหลี่ยม Σθ ≈ ${cs.triangleSumDeg.toFixed(1)}°`, x: cx, y: cy + r * 0.72, color: pal.amber, fontSize: 11 }
  ], w, h, state, isDark, xOffset, opts);
  drawOmegaBreakdownInset(ctx, w, h, cs, isDark, xOffset, state, opts);
  drawContextPhotoCard(ctx, w, h, 'friedmann', { state, xOffset, topOffset: 128, uiDark: isDark, printWhite: opts?.printWhite });
}

function renderMode4B(ctx, w, h, state, isDark, xOffset, opts) {
  const pal = getPalette(true, opts);
  const cs = solveCosmologyState({ h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL });
  const hist = integrateScaleFactorHistory({ h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL, tSpanFutureGyr: 22, steps: 96 });
  const idx = Math.min(hist.points.length - 1, Math.max(0, Math.floor((state.cosmicTimeFrac || 0.35) * (hist.points.length - 1))));
  const curPt = hist.points[idx] || { tGyr: hist.t0Gyr, a: 1.0 };
  const cx = w * 0.40; const cy = h * 0.54;
  const box = Math.max(24, Math.min(w * 0.24, h * 0.28) * Math.min(1.6, Math.max(0.28, curPt.a)));

  ctx.save();
  ctx.strokeStyle = cs.fate === 'big-crunch' ? pal.rose : pal.accentStrong;
  ctx.lineWidth = 2.0;
  ctx.strokeRect(cx - box * 0.5, cy - box * 0.5, box, box);
  for (let gx = -1; gx <= 1; gx += 1) {
    for (let gy = -1; gy <= 1; gy += 1) {
      ctx.fillStyle = (gx === 0 && gy === 0) ? pal.sun : pal.accentStrong;
      ctx.beginPath(); ctx.arc(cx + gx * box * 0.32, cy + gy * box * 0.32, 3.8, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();

  drawLabeledList(ctx, [
    { text: cs.fateLabelTh, x: cx, y: Math.max(78, cy - box * 0.5 - 24), color: cs.fate === 'big-crunch' ? pal.rose : pal.accent, fontWeight: 700, priority: 3 },
    { text: `t = ${curPt.tGyr.toFixed(1)} Gyr • a = ${curPt.a.toFixed(2)}`, x: cx, y: cy + box * 0.5 + 18, color: pal.amber, fontSize: 11 }
  ], w, h, state, isDark, xOffset, opts);
  drawOmegaBreakdownInset(ctx, w, h, cs, isDark, xOffset, state, opts);
  drawContextPhotoCard(ctx, w, h, 'friedmann', { state, xOffset, topOffset: 128, uiDark: isDark, printWhite: opts?.printWhite });
}

export function renderDiagram2D(ctx, w, h, state, isDark = true, opts = {}) {
  const resetOverlays = opts?.resetOverlays !== false;
  const xOffset = opts?.xOffset || 0;
  if (resetOverlays) resetGcOverlayRects();
  drawBackdrop(ctx, w, h, isDark, opts);
  const sub = getActiveParamSubview(state);
  if (sub === '1A') renderMode1A(ctx, w, h, state, isDark, xOffset, opts);
  else if (sub === '1B') renderMode1B(ctx, w, h, state, isDark, xOffset, opts);
  else if (sub === '2A') renderMode2A(ctx, w, h, state, isDark, xOffset, opts);
  else if (sub === '2B') renderMode2B(ctx, w, h, state, isDark, xOffset, opts);
  else if (sub === '3A') renderMode3A(ctx, w, h, state, isDark, xOffset, opts);
  else if (sub === '3B') renderMode3B(ctx, w, h, state, isDark, xOffset, opts);
  else if (sub === '4A') renderMode4A(ctx, w, h, state, isDark, xOffset, opts);
  else renderMode4B(ctx, w, h, state, isDark, xOffset, opts);
}
