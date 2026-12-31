/**
 * Galaxies & Cosmology Lab — Museum-Grade Parametric Galaxy Model Engine
 * Renders crisp, unmistakable Hubble Tuning Fork morphologies driven live by
 * (hubbleType, bulgeFrac, armPitchDeg, barStrength):
 *  - E0, E4, E7: Smooth layered warm white-gold elliptical halos (scaleY = 1 - 0.72*e)
 *  - S0: Large golden bulge + smooth featureless lens disk + subtle dust ring
 *  - Sa, Sb, Sc: Exponential blue-white disk + logarithmic spiral arms + dark inner dust lanes
 *                + delicate rose-pink H II star-forming knots + scaled golden bulge
 *  - SBa, SBb, SBbc, SBc: Prominent golden central bar + S-shaped spiral arms launching from bar ends
 *  - Irr: Asymmetric blue-violet star clouds + H II knots + wispy dust trails
 * Cached by morphology key -> ZERO per-frame allocation! Safe no-op in Node environments.
 */

const DEG2RAD = Math.PI / 180;
const canvasCache = new Map();

function seededRng(seed = 2026) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getMorphKey(morph, size) {
  return `${size}:${morph.id}:${morph.family}:${(morph.ellipticity || 0).toFixed(2)}:${(morph.bulgeFrac || 0).toFixed(2)}:${Math.round(morph.armPitchDeg || 0)}:${(morph.barStrength || 0).toFixed(2)}:${morph.armCount || 0}`;
}

export function getProceduralGalaxyCanvas(morph, size = 512) {
  if (typeof document === 'undefined' || !morph) return null;
  const key = getMorphKey(morph, size);
  if (canvasCache.has(key)) return canvasCache.get(key);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size * 0.5;
  const cy = size * 0.5;
  const R = size * 0.44;
  const rng = seededRng(morph.id === 'SBbc' ? 1337 : morph.id.charCodeAt(0) * 97 + (morph.id.charCodeAt(1) || 0) * 31);

  ctx.clearRect(0, 0, size, size);

  if (morph.family === 'elliptical') {
    const q = Math.max(0.28, 1 - (morph.ellipticity || 0) * 0.72);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(morph.ellipticity > 0 ? -0.36 : 0);
    ctx.scale(1, q);

    // Wide smooth golden-amber elliptical stellar halo
    const outer = ctx.createRadialGradient(0, 0, R * 0.04, 0, 0, R * 0.98);
    outer.addColorStop(0, 'rgba(255,252,235,1.0)');
    outer.addColorStop(0.18, 'rgba(254,240,185,0.92)');
    outer.addColorStop(0.42, 'rgba(251,191,92,0.46)');
    outer.addColorStop(0.72, 'rgba(217,119,6,0.16)');
    outer.addColorStop(1, 'rgba(217,119,6,0)');
    ctx.fillStyle = outer;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.98, 0, Math.PI * 2); ctx.fill();

    // Fine Pop-II golden star shimmer (strictly inside halo, zero coarse white snow)
    for (let i = 0; i < 420; i += 1) {
      const rr = Math.pow(rng(), 1.45) * R * 0.85;
      const th = rng() * Math.PI * 2;
      const px = Math.cos(th) * rr;
      const py = Math.sin(th) * rr;
      const a = (1 - rr / R) * (0.28 + rng() * 0.35);
      ctx.fillStyle = `rgba(255,248,220,${a.toFixed(2)})`;
      ctx.beginPath(); ctx.arc(px, py, 0.7 + rng() * 0.9, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  } else if (morph.family === 'irregular') {
    const clumps = [
      { ox: -0.26, oy: -0.06, rad: 0.34, col: '96,165,250' },
      { ox: 0.22, oy: 0.14, rad: 0.30, col: '129,140,248' },
      { ox: 0.04, oy: -0.22, rad: 0.26, col: '56,189,248' },
      { ox: -0.08, oy: 0.26, rad: 0.22, col: '147,197,253' },
      { ox: 0.30, oy: -0.14, rad: 0.20, col: '167,139,250' }
    ];
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalCompositeOperation = 'screen';
    for (const c of clumps) {
      const g = ctx.createRadialGradient(c.ox * R, c.oy * R, 2, c.ox * R, c.oy * R, c.rad * R);
      g.addColorStop(0, `rgba(224,242,254,0.82)`);
      g.addColorStop(0.38, `rgba(${c.col},0.48)`);
      g.addColorStop(1, `rgba(${c.col},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(c.ox * R, c.oy * R, c.rad * R, 0, Math.PI * 2); ctx.fill();
    }
    // Pink H II star-forming nebular knots
    for (let i = 0; i < 26; i += 1) {
      const c = clumps[i % clumps.length];
      const px = (c.ox + (rng() - 0.5) * c.rad * 1.1) * R;
      const py = (c.oy + (rng() - 0.5) * c.rad * 1.1) * R;
      const kr = 4 + rng() * 10;
      const kg = ctx.createRadialGradient(px, py, 0.5, px, py, kr);
      kg.addColorStop(0, 'rgba(255,228,238,0.92)');
      kg.addColorStop(0.45, 'rgba(244,114,182,0.55)');
      kg.addColorStop(1, 'rgba(244,114,182,0)');
      ctx.fillStyle = kg;
      ctx.beginPath(); ctx.arc(px, py, kr, 0, Math.PI * 2); ctx.fill();
    }
    // Fine asymmetric star dusting
    for (let i = 0; i < 520; i += 1) {
      const c = clumps[i % clumps.length];
      const rr = Math.pow(rng(), 0.78) * c.rad * R * 1.3;
      const th = rng() * Math.PI * 2;
      ctx.fillStyle = i % 7 === 0 ? 'rgba(244,114,182,0.65)' : 'rgba(186,230,253,0.72)';
      ctx.beginPath(); ctx.arc(c.ox * R + Math.cos(th) * rr, c.oy * R + Math.sin(th) * rr, 0.7 + rng() * 1.1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  } else if (morph.family === 'lenticular') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.32);
    ctx.scale(1, 0.44);
    const disk = ctx.createRadialGradient(0, 0, R * 0.08, 0, 0, R * 0.96);
    disk.addColorStop(0, 'rgba(255,250,232,1.0)');
    disk.addColorStop(0.28, 'rgba(245,222,179,0.76)');
    disk.addColorStop(0.58, 'rgba(186,204,230,0.34)');
    disk.addColorStop(1, 'rgba(148,163,184,0)');
    ctx.fillStyle = disk;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.96, 0, Math.PI * 2); ctx.fill();

    // Subtle featureless dust ring
    ctx.strokeStyle = 'rgba(30,20,16,0.52)';
    ctx.lineWidth = R * 0.045;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.56, 0, Math.PI * 2); ctx.stroke();

    // Large golden bulge
    const bulge = ctx.createRadialGradient(0, 0, 2, 0, 0, R * 0.42);
    bulge.addColorStop(0, 'rgba(255,255,244,1.0)');
    bulge.addColorStop(0.45, 'rgba(253,230,138,0.82)');
    bulge.addColorStop(1, 'rgba(253,230,138,0)');
    ctx.fillStyle = bulge;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else {
    // Normal Spirals (Sa, Sb, Sc) & Barred Spirals (SBa, SBb, SBbc, SBc)
    const isBarred = morph.family === 'barred' || (morph.barStrength || 0) > 0.12;
    const barStrength = isBarred ? Math.max(0.18, morph.barStrength || 0.72) : 0;
    const barRad = (morph.id === 'SBbc' ? 27 : 18) * DEG2RAD;
    const armCount = Math.max(2, morph.armCount || 2);
    const pitchRad = Math.max(0.13, Math.min(0.58, (morph.armPitchDeg || 15) * DEG2RAD));
    const tanPitch = Math.tan(pitchRad);
    const bulgeR = R * (0.14 + (morph.bulgeFrac || 0.3) * 0.34);
    const startR = isBarred ? R * (0.20 + barStrength * 0.16) : R * 0.11;

    ctx.save();
    ctx.translate(cx, cy);

    // 1. Soft exponential blue-white disk glow (subtle inter-arm haze so arms dissolve organically)
    const disk = ctx.createRadialGradient(0, 0, R * 0.05, 0, 0, R * 0.96);
    disk.addColorStop(0, 'rgba(219,234,254,0.40)');
    disk.addColorStop(0.38, 'rgba(96,165,250,0.28)');
    disk.addColorStop(0.72, 'rgba(30,58,138,0.14)');
    disk.addColorStop(1, 'rgba(15,23,42,0)');
    ctx.fillStyle = disk;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.96, 0, Math.PI * 2); ctx.fill();

    // 2. Multi-pass logarithmic spiral arms (nebula + OB ridge + inner dark dust lane + H II knots)
    // Exact r(θ) = rStart * exp(θ * tan(ψ)): for CCW rotation (-spin in 2D, +rotY in 3D),
    // increasing θ with r winds strictly in the TRAILING direction (tips lag behind rotation).
    const maxTurns = Math.max(0.85, Math.min(1.65, 1.35 / Math.max(0.32, tanPitch * 2.1)));
    const maxTheta = maxTurns * Math.PI * 2;
    for (let aIdx = 0; aIdx < armCount; aIdx += 1) {
      const baseAngle = barRad + (aIdx / armCount) * Math.PI * 2;
      const isMinor = armCount === 4 && (aIdx === 1 || aIdx === 3);
      const armAlpha = isMinor ? 0.62 : 0.92;
      const pts = [];
      const steps = 140;
      for (let s = 0; s <= steps; s += 1) {
        const f = s / steps;
        const theta = f * maxTheta;
        const rr = startR * Math.exp(theta * tanPitch * 0.85);
        if (rr > R * 0.94) break;
        const ang = baseAngle + theta;
        pts.push({ x: Math.cos(ang) * rr, y: Math.sin(ang) * rr, r: rr, f: rr / (R * 0.94), ang });
      }
      if (pts.length < 3) continue;

      // Continuous velvety Gaussian arm clouds (zero periodic beading!)
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const nPts = pts.length;
      for (let i = 0; i < nPts; i += 2) {
        const p = pts[i];
        const u = i / Math.max(1, nPts - 1);
        const rFade = Math.max(0, Math.min(1, (R * 0.94 - p.r) / (R * 0.28)));
        const taper = Math.sin(Math.min(1, u) * Math.PI * 0.90 + 0.10) * Math.pow(rFade, 0.85);
        const nebulaR = R * (isMinor ? 0.088 : 0.128) * (0.48 + 0.62 * taper);
        const ng = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, nebulaR);
        ng.addColorStop(0, `rgba(186,225,255,${(0.068 * armAlpha * taper).toFixed(3)})`);
        ng.addColorStop(0.45, `rgba(96,165,250,${(0.048 * armAlpha * taper).toFixed(3)})`);
        ng.addColorStop(1, 'rgba(30,58,138,0)');
        ctx.fillStyle = ng;
        ctx.beginPath(); ctx.arc(p.x, p.y, nebulaR, 0, Math.PI * 2); ctx.fill();
      }
      // Smooth tapered OB-star spine ridge
      for (let i = 1; i < nPts; i += 1) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const rFade = Math.max(0, Math.min(1, (R * 0.91 - p1.r) / (R * 0.30)));
        if (rFade <= 0.02) continue;
        ctx.strokeStyle = `rgba(218,240,255,${(0.115 * armAlpha * rFade).toFixed(3)})`;
        ctx.lineWidth = R * (isMinor ? 0.018 : 0.026) * (0.25 + 0.75 * rFade);
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
      }
      ctx.restore();

      // Thin tapered inner dust lane hugging concave trailing edge
      ctx.save();
      for (let i = 1; i < nPts; i += 1) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const rFade = Math.max(0, Math.min(1, (R * 0.87 - p1.r) / (R * 0.28)));
        if (rFade <= 0.05) continue;
        ctx.strokeStyle = `rgba(22,12,10,${(0.38 * armAlpha * rFade).toFixed(3)})`;
        ctx.lineWidth = R * 0.015 * rFade;
        ctx.beginPath();
        ctx.moveTo(Math.cos(p0.ang) * p0.r * 0.93, Math.sin(p0.ang) * p0.r * 0.93);
        ctx.lineTo(Math.cos(p1.ang) * p1.r * 0.93, Math.sin(p1.ang) * p1.r * 0.93);
        ctx.stroke();
      }
      ctx.restore();

      // Delicate rose-magenta H II star-forming knots (denser in Sc / SBc!)
      const knotStep = morph.id.includes('c') ? 6 : morph.id.includes('b') ? 10 : 15;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let k = 8; k < pts.length; k += knotStep) {
        const p = pts[k];
        const jx = p.x + (rng() - 0.5) * R * 0.055;
        const jy = p.y + (rng() - 0.5) * R * 0.055;
        const kr = R * (0.015 + rng() * 0.020);
        const kg = ctx.createRadialGradient(jx, jy, 0.5, jx, jy, kr);
        kg.addColorStop(0, 'rgba(255,228,238,0.88)');
        kg.addColorStop(0.42, 'rgba(244,114,182,0.52)');
        kg.addColorStop(1, 'rgba(244,114,182,0)');
        ctx.fillStyle = kg;
        ctx.beginPath(); ctx.arc(jx, jy, kr, 0, Math.PI * 2); ctx.fill();
      }
      // Fine OB starlight along arm curve
      for (let k = 0; k < pts.length; k += 2) {
        const p = pts[k];
        for (let m = 0; m < 4; m += 1) {
          const spread = (rng() - 0.5) * R * (0.06 + p.f * 0.09);
          const nx = -Math.sin(p.ang) * spread;
          const ny = Math.cos(p.ang) * spread;
          const a = (0.30 + rng() * 0.45) * (1 - p.f * 0.35);
          ctx.fillStyle = rng() < 0.2 ? `rgba(254,243,199,${a.toFixed(2)})` : `rgba(186,230,253,${a.toFixed(2)})`;
          ctx.beginPath(); ctx.arc(p.x + nx, p.y + ny, 0.65 + rng() * 0.95, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    }

    // 3. Prominent golden-white Central Bar (SBa, SBb, SBbc, SBc)
    if (barStrength > 0.08) {
      ctx.save();
      ctx.rotate(barRad);
      ctx.scale(1, 0.26);
      const barR = R * (0.24 + barStrength * 0.20);
      const bg = ctx.createRadialGradient(0, 0, 2, 0, 0, barR);
      bg.addColorStop(0, 'rgba(255,252,235,1.0)');
      bg.addColorStop(0.45, 'rgba(253,224,132,0.88)');
      bg.addColorStop(0.82, 'rgba(245,178,78,0.34)');
      bg.addColorStop(1, 'rgba(245,158,11,0)');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(0, 0, barR, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // 4. Warm golden-white Central Bulge (scaled live by morph.bulgeFrac!)
    const bulge = ctx.createRadialGradient(0, 0, 1.5, 0, 0, bulgeR);
    bulge.addColorStop(0, 'rgba(255,255,246,1.0)');
    bulge.addColorStop(0.28, 'rgba(254,240,180,0.92)');
    bulge.addColorStop(0.62, 'rgba(245,180,82,0.42)');
    bulge.addColorStop(1, 'rgba(245,158,11,0)');
    ctx.fillStyle = bulge;
    ctx.beginPath(); ctx.arc(0, 0, bulgeR, 0, Math.PI * 2); ctx.fill();

    ctx.restore();
  }

  canvasCache.set(key, canvas);
  if (canvasCache.size > 24) {
    const firstKey = canvasCache.keys().next().value;
    canvasCache.delete(firstKey);
  }
  return canvas;
}

/**
 * Draw a crisp, instantly recognizable miniature Hubble morphology icon for the
 * interactive Tuning Fork diagram (0 KB network wait, razor sharp at any DPR).
 */
export function drawSchematicHubbleIcon(ctx, id, x, y, r = 11.5, isActive = false) {
  ctx.save();
  ctx.translate(x, y);

  if (isActive) {
    const glow = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, r + 7);
    glow.addColorStop(0, 'rgba(56,189,248,0.88)');
    glow.addColorStop(1, 'rgba(56,189,248,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, r + 7, 0, Math.PI * 2); ctx.fill();
  }

  // Dark disc badge backing
  ctx.fillStyle = isActive ? '#0c2444' : '#081529';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();

  const coreCol = isActive ? '#fef08a' : '#fde68a';
  const armCol = isActive ? '#e0f2fe' : '#7dd3fc';

  if (id === 'E0' || id === 'E4' || id === 'E7') {
    const q = id === 'E0' ? 0.94 : id === 'E4' ? 0.62 : 0.36;
    ctx.save();
    ctx.scale(1, q);
    const g = ctx.createRadialGradient(0, 0, 0.5, 0, 0, r * 0.78);
    g.addColorStop(0, '#fffbeb');
    g.addColorStop(0.55, coreCol);
    g.addColorStop(1, 'rgba(245,158,11,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else if (id === 'S0') {
    ctx.fillStyle = 'rgba(186,230,253,0.45)';
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.78, r * 0.30, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = coreCol;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'Irr') {
    const blobs = [[-0.28, -0.05, 0.28], [0.22, 0.16, 0.25], [0.06, -0.26, 0.22], [-0.08, 0.28, 0.18]];
    for (const [bx, by, br] of blobs) {
      ctx.fillStyle = br > 0.23 ? armCol : '#f472b6';
      ctx.beginPath(); ctx.arc(bx * r, by * r, br * r, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    const barred = id.startsWith('SB');
    const tightness = id.endsWith('a') ? 0.30 : id.endsWith('b') || id === 'SBbc' ? 0.44 : 0.62;
    const armR = r * 0.78;
    const startR = barred ? r * 0.34 : r * 0.18;
    ctx.strokeStyle = armCol;
    ctx.lineWidth = id.endsWith('c') ? 1.35 : 1.7;
    ctx.lineCap = 'round';
    for (let a = 0; a < 2; a += 1) {
      const base = a * Math.PI + (barred ? 0.1 : 0);
      ctx.beginPath();
      for (let s = 0; s <= 18; s += 1) {
        const f = s / 18;
        const th = f * Math.PI * 1.45;
        const rr = Math.min(armR, startR + f * (armR - startR) * (0.65 + tightness));
        const px = Math.cos(base + th) * rr;
        const py = Math.sin(base + th) * rr;
        if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    if (barred) {
      ctx.strokeStyle = coreCol;
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-r * 0.40, -r * 0.06); ctx.lineTo(r * 0.40, r * 0.06); ctx.stroke();
    }
    ctx.fillStyle = coreCol;
    ctx.beginPath(); ctx.arc(0, 0, id.endsWith('a') ? r * 0.24 : id.endsWith('c') ? r * 0.14 : r * 0.19, 0, Math.PI * 2); ctx.fill();
  }

  ctx.strokeStyle = isActive ? '#e0f2fe' : 'rgba(125,211,252,0.48)';
  ctx.lineWidth = isActive ? 2.1 : 1.0;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}
