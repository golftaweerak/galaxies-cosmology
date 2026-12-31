/**
 * Galaxies & Cosmology Lab — Offline Public-Domain Astronomical Imagery Loader
 * Zero external requests at runtime: loads local ./assets/astro/*.webp precached in sw.js.
 * Safe no-op in Node unit-test environments without document/Image.
 */

const ASSET_BASE = './assets/astro';

export const ASTRO_IMAGE_MANIFEST = Object.freeze({
  E0: { file: 'e0_m87.webp', designation: 'M87', credit: 'NASA / ESA Hubble', featureTh: 'ลำเจ็ตหลุมดำมวลยวดยิ่ง M87*', fx: 0.22, fy: -0.18 },
  E4: { file: 'e4_m49.webp', designation: 'กาแล็กซีทรงรี (E4)', credit: 'NASA / ESA Hubble', featureTh: 'กลุ่มดาวฤกษ์สูงอายุทรงรี', fx: 0.24, fy: -0.22 },
  E7: { file: 'e7_ngc3115.webp', designation: 'M59 (NGC 4621)', credit: 'NOIRLab / SDSS', featureTh: 'ทรงรีแป้นมาก (E5–E7)', fx: 0.34, fy: -0.14 },
  S0: { file: 's0_ngc5866.webp', designation: 'NGC 5866', credit: 'NASA / ESA Hubble', featureTh: 'แถบฝุ่นและจานเลนส์ไร้แขนกังหัน', fx: 0.28, fy: 0.12 },
  Sa: { file: 'sa_m104.webp', designation: 'M104 (Sombrero)', credit: 'NASA / ESA Hubble', featureTh: 'ดุมกลางสว่างและแถบฝุ่นขอบจาน', fx: 0.32, fy: 0.08 },
  Sb: { file: 'sb_m81.webp', designation: "M81 (Bode's)", credit: 'NASA / ESA Hubble', featureTh: 'แขนกังหันปานกลางและดุมกลางชัด', fx: 0.30, fy: -0.24 },
  Sc: { file: 'sc_m101.webp', designation: 'M101 (Pinwheel)', credit: 'NASA / ESA Hubble', featureTh: 'บริเวณก่อกำเนิดดาว H II สีชมพู–ฟ้า', fx: 0.32, fy: -0.20 },
  SBa: { file: 'sba_ngc1291.webp', designation: 'NGC 1398', credit: 'ESO / VLT', featureTh: 'คานกลางและวงแหวนดาวรอบนอก', fx: 0.26, fy: 0.18 },
  SBb: { file: 'sbb_ngc1300.webp', designation: 'NGC 1300', credit: 'NASA / ESA Hubble', featureTh: 'คานตรงกลางและแขนกังหัน 2 แขน', fx: 0.28, fy: -0.18 },
  SBbc: { file: 'milky_way_spitzer.webp', designation: 'ทางช้างเผือก (Milky Way)', credit: 'NASA / JPL-Caltech (R. Hurt)', featureTh: 'คานกลางเอียง 27° และแขนหลัก 4 แขน', fx: 0.08, fy: -0.06 },
  SBc: { file: 'sbc_ngc1365.webp', designation: 'NGC 1365', credit: 'ESO / VLT', featureTh: 'คานยาวเด่นชัดและแขนกังหันเปิดกว้าง', fx: 0.30, fy: 0.18 },
  Irr: { file: 'irr_lmc.webp', designation: 'LMC', credit: 'NASA / ESA / ESO', featureTh: 'โครงสร้างอสมมาตรและเนบิวลาก่อกำเนิดดาว', fx: 0.24, fy: -0.18 },
  deepField: { file: 'deep_field_hudf.webp', designation: 'Hubble Ultra Deep Field', credit: 'NASA / ESA' },
  cmb: { file: 'cmb_planck_wmap.webp', designation: 'NASA WMAP 9-Year CMB', credit: 'NASA / WMAP Science Team' }
});

const imgCache = new Map(); // key -> { img, status: 'loading'|'ok'|'err', cbs: Set<Function> }
const texCache = new Map(); // key -> THREE.Texture
const cmbCompCache = new Map(); // 'wxh:dipole' -> HTMLCanvasElement

export function getAstroAssetPath(key) {
  const entry = ASTRO_IMAGE_MANIFEST[key];
  return entry ? `${ASSET_BASE}/${entry.file}?v=3` : null;
}

export function getAstroThumbPath(key) {
  const entry = ASTRO_IMAGE_MANIFEST[key];
  if (!entry || key === 'SBbc' || key === 'deepField' || key === 'cmb') return null;
  return `${ASSET_BASE}/thumbs/${entry.file}`;
}

export function getAstroThumbImage(key, onReady = null) {
  if (typeof Image === 'undefined' || !getAstroThumbPath(key)) return null;
  const cacheKey = `thumb:${key}`;
  let rec = imgCache.get(cacheKey);
  if (rec) {
    if (rec.status === 'ok') return rec.img;
    if (rec.status === 'loading' && typeof onReady === 'function') rec.cbs.add(onReady);
    return null;
  }
  const img = new Image();
  rec = { img, status: 'loading', cbs: new Set() };
  if (typeof onReady === 'function') rec.cbs.add(onReady);
  imgCache.set(cacheKey, rec);
  img.onload = () => {
    rec.status = img.naturalWidth > 0 ? 'ok' : 'err';
    const callbacks = [...rec.cbs];
    rec.cbs.clear();
    if (rec.status === 'ok') {
      for (const cb of callbacks) {
        try { cb(key, img); } catch { /* ignore */ }
      }
    }
  };
  img.onerror = () => { rec.status = 'err'; rec.cbs.clear(); };
  img.src = getAstroThumbPath(key);
  return null;
}

export function getAstroImage(key, onReady = null) {
  if (typeof Image === 'undefined' || !ASTRO_IMAGE_MANIFEST[key]) return null;
  let rec = imgCache.get(key);
  if (rec) {
    if (rec.status === 'ok') return rec.img;
    if (rec.status === 'loading' && typeof onReady === 'function') rec.cbs.add(onReady);
    return null;
  }
  const img = new Image();
  rec = { img, status: 'loading', cbs: new Set() };
  if (typeof onReady === 'function') rec.cbs.add(onReady);
  imgCache.set(key, rec);
  img.onload = () => {
    rec.status = img.naturalWidth > 0 ? 'ok' : 'err';
    const callbacks = [...rec.cbs];
    rec.cbs.clear();
    if (rec.status === 'ok') {
      for (const cb of callbacks) {
        try { cb(key, img); } catch { /* ignore */ }
      }
    }
  };
  img.onerror = () => {
    rec.status = 'err';
    rec.cbs.clear();
  };
  img.src = getAstroAssetPath(key);
  return null;
}

export function getAstroTexture(key, THREE, onReady = null) {
  if (!THREE || !ASTRO_IMAGE_MANIFEST[key]) return null;
  if (texCache.has(key)) return texCache.get(key);
  const img = getAstroImage(key, () => {
    if (typeof onReady === 'function') onReady(key);
  });
  if (!img) return null;
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  texCache.set(key, tex);
  return tex;
}

export function disposeAstroTextures() {
  for (const tex of texCache.values()) {
    try { tex?.dispose?.(); } catch { /* ignore */ }
  }
  texCache.clear();
  cmbCompCache.clear();
}

/**
 * Build a cached equirectangular canvas from the real WMAP/Planck CMB image.
 * When includeDipole === true, blends the physically aligned ±3.36 mK cosine dipole
 * toward Galactic (l=264°, b=+48°) smoothly over the real anisotropy map.
 */
export function buildCmbCompositeCanvas(baseImg, includeDipole, w = 512, h = 256) {
  if (typeof document === 'undefined' || !baseImg) return null;
  const key = `${w}x${h}:${includeDipole ? 1 : 0}`;
  if (cmbCompCache.has(key)) return cmbCompCache.get(key);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(baseImg, 0, 0, w, h);

  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;

  // Smooth North & South pole rows so 3D SphereGeometry has ZERO starburst pinch seam
  const poleRows = Math.min(12, Math.floor(h * 0.04));
  for (let side = 0; side < 2; side += 1) {
    const startRow = side === 0 ? 0 : h - 1;
    const step = side === 0 ? 1 : -1;
    const refRow = side === 0 ? poleRows : h - 1 - poleRows;
    let avgR = 0; let avgG = 0; let avgB = 0;
    for (let px = 0; px < w; px += 1) {
      const idx = (refRow * w + px) * 4;
      avgR += d[idx]; avgG += d[idx + 1]; avgB += d[idx + 2];
    }
    avgR /= w; avgG /= w; avgB /= w;
    for (let k = 0; k < poleRows; k += 1) {
      const py = startRow + k * step;
      const blend = Math.pow(1 - k / poleRows, 1.5);
      for (let px = 0; px < w; px += 1) {
        const idx = (py * w + px) * 4;
        d[idx] = Math.round(d[idx] * (1 - blend) + avgR * blend);
        d[idx + 1] = Math.round(d[idx + 1] * (1 - blend) + avgG * blend);
        d[idx + 2] = Math.round(d[idx + 2] * (1 - blend) + avgB * blend);
      }
    }
  }

  if (includeDipole) {
    const lDip = (264 * Math.PI) / 180;
    const bDip = (48 * Math.PI) / 180;
    const dx = Math.cos(bDip) * Math.cos(lDip);
    const dy = Math.cos(bDip) * Math.sin(lDip);
    const dz = Math.sin(bDip);
    for (let py = 0; py < h; py += 1) {
      const lat = (0.5 - (py + 0.5) / h) * Math.PI;
      const cosB = Math.cos(lat);
      const sinB = Math.sin(lat);
      for (let px = 0; px < w; px += 1) {
        const lon = ((px + 0.5) / w) * Math.PI * 2 - Math.PI;
        const dot = cosB * Math.cos(lon) * dx + cosB * Math.sin(lon) * dy + sinB * dz;
        const i = (py * w + px) * 4;
        const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
        const alpha = Math.min(0.56, Math.abs(dot) * 0.56);
        const mod = 0.72 + 0.28 * lum;
        if (dot >= 0) {
          d[i] = Math.round(d[i] * (1 - alpha) + 245 * mod * alpha);
          d[i + 1] = Math.round(d[i + 1] * (1 - alpha) + 108 * mod * alpha);
          d[i + 2] = Math.round(d[i + 2] * (1 - alpha) + 46 * mod * alpha);
        } else {
          d[i] = Math.round(d[i] * (1 - alpha) + 37 * mod * alpha);
          d[i + 1] = Math.round(d[i + 1] * (1 - alpha) + 108 * mod * alpha);
          d[i + 2] = Math.round(d[i + 2] * (1 - alpha) + 235 * mod * alpha);
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  cmbCompCache.set(key, canvas);
  return canvas;
}
