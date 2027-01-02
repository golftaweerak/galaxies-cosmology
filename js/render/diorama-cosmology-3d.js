/**
 * Galaxies & Cosmology Lab — Museum-Grade WebGL2 3D Observatory Renderer (v2)
 * - ZERO per-frame GPU allocation (pre-allocated Float32Array buffers, cache keys, scratch Vector3).
 * - ALWAYS renders Deep-Space Observatory Backdrop in Dark & Light UI modes.
 * - Real NASA/ESA/Hubble/Spitzer galaxy discs via feathered alpha PlaneGeometry (Modes 1A & 1B).
 * - Real NASA Hubble Ultra Deep Field background behind Mode 2B sightline.
 * - Volumetric WMAP-style Expansion Bell + Cosmic Web filaments in Mode 3A.
 * - Real NASA WMAP 9-Year / ESA Planck Equirectangular CMB sphere + live ±3.36 mK dipole blend (Mode 3B).
 * - IndexedDB fallback cache + full 3D=2D inset parity passing state for safe inset positioning.
 */

import * as THREE from '../../share/vendor/three.module.min.js';
import {
  getSharedWebGLRenderer,
  setSharedRendererSize,
  withSceneEnvironment,
  DIORAMA_TONE_MAPPING,
  DIORAMA_TONE_EXPOSURE,
  getGlowDotTexture,
  projectWorldPt
} from '../../share/realworld/diorama-core.js?v=13';
import {
  MILKY_WAY_SPEC,
  DEG2RAD,
  solveGalaxyMorphology,
  generateGalaxyStarField,
  solveRotationCurvePoint,
  evaluateTrailingSpiralAngle,
  computeDifferentialAngularRate
} from '../core/physics-galaxies.js?v=6';
import {
  wavelengthToRgb,
  solveHubbleRedshift,
  solveComovingLattice
} from '../core/physics-hubble.js?v=6';
import {
  COSMIC_EPOCHS,
  solveCosmologyState,
  integrateScaleFactorHistory,
  solveCosmicEpoch,
  solveCmbBlackbody,
  evaluateCmbAnisotropyField
} from '../core/physics-cosmology.js?v=6';
import {
  drawCleanLabel,
  labelCollisionGuard,
  measureCleanLabel
} from '../../share/canvas-labels.js?v=13';
import { getActiveParamSubview } from '../core/scenarios.js?v=6';
import {
  ASTRO_IMAGE_MANIFEST,
  getAstroImage,
  getAstroTexture,
  disposeAstroTextures,
  buildCmbCompositeCanvas
} from './astro-assets.js?v=6';
import { getProceduralGalaxyCanvas } from './galaxy-model.js?v=6';
import {
  drawBackdrop,
  drawRotMiniInset,
  drawTuningForkInset,
  drawContextPhotoCard,
  drawSpectrumInset,
  drawBlackbodyInset,
  drawCmbColorbar,
  drawOmegaBreakdownInset,
  resetGcOverlayRects,
  recordGcOverlayRect
} from './diagram-2d.js?v=6';
import {
  mulberry32,
  createStarSpriteTexture,
  createSoftGlowTexture,
  createDustTexture,
  createCoronaBillboard
} from '../../share/realworld/luminous-corona-kit.js';
import {
  createOrbitRibbon3D,
  updateOrbitRibbon3D
} from '../../share/realworld/trajectory-ribbons-3d.js';
import {
  createEarthDayNightMaterial
} from '../../share/realworld/solar-system-atlas.js';

const FONT_FAMILY = "'Sarabun', 'Kanit', 'Noto Sans Thai', sans-serif";
const CMB_DB_NAME = 'ggie_cmb_tex_v1';
const CMB_STORE = 'textures';
const MAX_STARS = 5600;
const MAX_DUST = 200;

const _vDir = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _vProj = new THREE.Vector3();

let sceneState = null;
let redrawCb = null;
let cmbTexStage = 0;
let cmbTexLoading = false;
let cmbTexDipoleKey = '';
let cmbRealDipoleTex = null;
let cmbRealDipoleKey = '';
let lastLatticeHits3D = [];
let calloutPool = [];
let calloutLayerEl = null;

export function hideCosmologyCallouts() {
  for (let i = 0; i < calloutPool.length; i += 1) {
    calloutPool[i].style.display = 'none';
  }
}

function getCalloutPool() {
  if (typeof document === 'undefined') return [];
  if (!calloutLayerEl) calloutLayerEl = document.getElementById('gcCalloutLayer');
  if (!calloutLayerEl) return [];
  if (calloutPool.length === 0) {
    for (let i = 0; i < 8; i += 1) {
      const sp = document.createElement('span');
      sp.className = 'gc-callout-badge';
      sp.style.display = 'none';
      calloutLayerEl.appendChild(sp);
      calloutPool.push(sp);
    }
  }
  return calloutPool;
}

function createMiniGalaxySpriteTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.16, 'rgba(224,242,254,0.88)');
  g.addColorStop(0.38, 'rgba(125,211,252,0.34)');
  g.addColorStop(1.0, 'rgba(56,189,248,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  // Subtle 2-arm logarithmic spiral strokes
  ctx.save();
  ctx.translate(64, 64);
  for (let arm = 0; arm < 2; arm += 1) {
    ctx.beginPath();
    for (let t = 0; t <= 42; t += 1) {
      const u = t / 42;
      const ang = arm * Math.PI + u * 2.55;
      const r = 6 + u * 44;
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r * 0.68;
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.52)';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function setCosmology3DRedrawCallback(cb) {
  redrawCb = typeof cb === 'function' ? cb : null;
}

export function projectLatticeHitTargets() {
  return lastLatticeHits3D;
}

function createSoftVolumetricGlowMaterial(THREE_LIB, colorHex, power = 2.8, intensity = 1.0) {
  return new THREE_LIB.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE_LIB.Color(colorHex) },
      uPower: { value: power },
      uIntensity: { value: intensity }
    },
    vertexShader: `
      varying vec3 vNormView;
      varying vec3 vViewPos;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uPower;
      uniform float uIntensity;
      varying vec3 vNormView;
      varying vec3 vViewPos;
      void main() {
        vec3 n = normalize(vNormView);
        vec3 v = normalize(vViewPos);
        float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
        float alpha = pow(ndv, uPower) * uIntensity;
        vec3 col = mix(uColor, vec3(1.0, 0.99, 0.94), pow(ndv, uPower * 1.4) * 0.72);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE_LIB.AdditiveBlending
  });
}

function createDustLaneTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(128, 128, 28, 128, 128, 120);
  g.addColorStop(0.0, 'rgba(20, 12, 8, 0.0)');
  g.addColorStop(0.32, 'rgba(24, 14, 9, 0.16)');
  g.addColorStop(0.55, 'rgba(26, 14, 9, 0.72)');
  g.addColorStop(0.72, 'rgba(22, 12, 8, 0.44)');
  g.addColorStop(0.86, 'rgba(18, 10, 7, 0.0)');
  g.addColorStop(1.0, 'rgba(18, 10, 7, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function createRadialAlphaMaskTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(128, 128, 62, 128, 128, 126);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.68, '#d4d4d4');
  g.addColorStop(0.90, '#444444');
  g.addColorStop(1, '#000000');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function getCmbColorRgb(norm) {
  // Exact match to drawCmbColorbar ramp: deep blue -> cyan -> green -> yellow -> red
  const t = Math.max(0, Math.min(1, 0.5 + 0.5 * norm));
  const stops = [
    [0.00, 30, 58, 138],
    [0.28, 6, 182, 212],
    [0.50, 132, 204, 22],
    [0.75, 250, 204, 21],
    [1.00, 220, 38, 38]
  ];
  for (let i = 0; i < stops.length - 1; i += 1) {
    const a = stops[i]; const b = stops[i + 1];
    if (t >= a[0] && t <= b[0]) {
      const u = (t - a[0]) / (b[0] - a[0]);
      return [Math.round(a[1] + (b[1] - a[1]) * u), Math.round(a[2] + (b[2] - a[2]) * u), Math.round(a[3] + (b[3] - a[3]) * u)];
    }
  }
  return [220, 38, 38];
}

function bakeCmbCanvas(w, h, includeDipole) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const img = ctx.createImageData(w, h);
  for (let py = 0; py < h; py += 1) {
    const lat = (0.5 - py / Math.max(1, h - 1)) * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);
    for (let px = 0; px < w; px += 1) {
      const lon = (px / Math.max(1, w - 1)) * Math.PI * 2 - Math.PI;
      const sx = cosLat * Math.cos(lon);
      const sy = cosLat * Math.sin(lon);
      const sz = sinLat;
      const { norm } = evaluateCmbAnisotropyField(lon, lat, { includeDipole });
      // Add isotropic ~1° acoustic peak granularity on S^2 (zero polar seam!)
      const fine =
        0.34 * Math.sin(sx * 19.3 + sy * 14.7 + sz * 11.1) +
        0.28 * Math.cos(sx * 28.1 - sy * 23.4 + sz * 17.9) +
        0.22 * Math.sin(sx * 39.7 + sy * 31.2 - sz * 29.5) +
        0.16 * Math.cos(sx * 53.0 - sy * 41.3 + sz * 47.2);
      const effNorm = includeDipole ? norm : Math.max(-1, Math.min(1, norm * 0.72 + fine * 0.62));
      const [r, g, b] = getCmbColorRgb(effNorm);
      const i = (py * w + px) * 4;
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function openCmbDb() {
  try {
    if (typeof indexedDB === 'undefined' || !indexedDB?.open) return Promise.resolve(null);
    return new Promise((resolve) => {
      const req = indexedDB.open(CMB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        try { req.result.createObjectStore(CMB_STORE); } catch { /* ignore */ }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  } catch { return Promise.resolve(null); }
}

function ensureCmbTextureAsync(includeDipole) {
  if (typeof document === 'undefined' || !sceneState) return;
  const dKey = includeDipole ? 'dipole' : 'aniso';

  // Primary path: razor-sharp 2048x1024 analytical inverse-Mollweide ESA Planck / WMAP equirectangular map!
  const eqImg = getAstroImage('cmbEq', () => {
    cmbRealDipoleKey = '';
    redrawCb?.();
  });
  if (eqImg && eqImg.naturalWidth > 0) {
    if (cmbRealDipoleKey !== dKey) {
      if (!includeDipole) {
        const realTex = getAstroTexture('cmbEq', THREE, () => redrawCb?.());
        if (realTex) {
          realTex.anisotropy = 4;
          sceneState.cmbMat.map = realTex;
          sceneState.cmbMat.needsUpdate = true;
          cmbRealDipoleKey = dKey;
          cmbTexStage = 2;
          return;
        }
      } else {
        const compCanvas = buildCmbCompositeCanvas(eqImg, true, 1024, 512);
        if (compCanvas) {
          cmbRealDipoleTex?.dispose?.();
          cmbRealDipoleTex = new THREE.CanvasTexture(compCanvas);
          cmbRealDipoleTex.colorSpace = THREE.SRGBColorSpace;
          cmbRealDipoleTex.anisotropy = 4;
          cmbRealDipoleTex.needsUpdate = true;
          sceneState.cmbMat.map = cmbRealDipoleTex;
          sceneState.cmbMat.needsUpdate = true;
          cmbRealDipoleKey = dKey;
          cmbTexStage = 2;
          return;
        }
      }
    } else if (cmbRealDipoleKey === dKey && sceneState.cmbMat.map) {
      return;
    }
  }

  // Fallback Stage-1 procedural while cmb_planck_eq.webp warms up
  if (cmbTexDipoleKey !== dKey) { cmbTexDipoleKey = dKey; cmbTexStage = 0; }
  if (cmbTexStage >= 2 || cmbTexLoading) return;
  if (cmbTexStage < 1) {
    const fast = bakeCmbCanvas(256, 128, includeDipole);
    const oldTex = sceneState.cmbMat.map;
    const tex = new THREE.CanvasTexture(fast);
    tex.colorSpace = THREE.SRGBColorSpace;
    sceneState.cmbMat.map = tex;
    sceneState.cmbMat.needsUpdate = true;
    oldTex?.dispose?.();
    cmbTexStage = 1;
  }
  cmbTexLoading = true;
  const cacheKey = `cmb_v1_${dKey}_512x256`;
  openCmbDb()
    .then(async (db) => {
      let cached = null;
      if (db) {
        cached = await new Promise((res) => {
          try {
            const tx = db.transaction(CMB_STORE, 'readonly');
            const rq = tx.objectStore(CMB_STORE).get(cacheKey);
            rq.onsuccess = () => res(rq.result || null);
            rq.onerror = () => res(null);
          } catch { res(null); }
        });
      }
      if (!sceneState || cmbTexDipoleKey !== dKey || cmbRealDipoleKey === dKey) return;
      let hiCanvas;
      if (cached && cached instanceof Blob && typeof createImageBitmap === 'function') {
        hiCanvas = await createImageBitmap(cached);
      } else {
        hiCanvas = bakeCmbCanvas(512, 256, includeDipole);
        if (db && typeof hiCanvas.toBlob === 'function') {
          hiCanvas.toBlob((blob) => {
            if (!blob) return;
            try {
              const tx = db.transaction(CMB_STORE, 'readwrite');
              tx.objectStore(CMB_STORE).put(blob, cacheKey);
            } catch { /* ignore */ }
          }, 'image/png');
        }
      }
      if (!sceneState || cmbTexDipoleKey !== dKey || cmbRealDipoleKey === dKey) return;
      const oldTex = sceneState.cmbMat.map;
      const hiTex = new THREE.CanvasTexture(hiCanvas);
      hiTex.colorSpace = THREE.SRGBColorSpace;
      sceneState.cmbMat.map = hiTex;
      sceneState.cmbMat.needsUpdate = true;
      oldTex?.dispose?.();
      cmbTexStage = 2;
      redrawCb?.();
    })
    .catch(() => { /* ignore */ })
    .finally(() => { cmbTexLoading = false; });
}

function createSlimArrow(colorHex) {
  const grp = new THREE.Group();
  const shaftGeo = new THREE.CylinderGeometry(0.016, 0.016, 1, 8);
  shaftGeo.translate(0, 0.5, 0);
  const headGeo = new THREE.ConeGeometry(0.036, 0.12, 10);
  headGeo.translate(0, 0.06, 0);
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.4, metalness: 0.15 });
  const shaft = new THREE.Mesh(shaftGeo, mat);
  const head = new THREE.Mesh(headGeo, mat);
  grp.add(shaft, head);
  grp.userData = { shaft, head, mat };
  return grp;
}

function setSlimArrow(grp, ox, oy, oz, dx, dy, dz, length, colorHex) {
  if (!grp || length < 0.08) { if (grp) grp.visible = false; return; }
  _vDir.set(dx, dy, dz);
  if (_vDir.lengthSq() < 1e-8) { grp.visible = false; return; }
  _vDir.normalize();
  grp.visible = true;
  grp.position.set(ox, oy, oz);
  grp.quaternion.setFromUnitVectors(_vUp, _vDir);
  const sl = Math.max(0.02, length - 0.12);
  grp.userData.shaft.scale.set(1, sl, 1);
  grp.userData.head.position.set(0, sl, 0);
  grp.userData.mat.color.setHex(colorHex);
}

function createLinePool(maxPts, colorHex) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxPts * 3), 3));
  geo.setDrawRange(0, 0);
  return new THREE.Line(geo, new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.92 }));
}

function updateLinePoints(line, pts) {
  if (!line || !pts || pts.length < 2) { if (line) line.visible = false; return; }
  line.visible = true;
  const pos = line.geometry.getAttribute('position');
  const n = Math.min(pos.count, pts.length);
  for (let i = 0; i < n; i += 1) pos.setXYZ(i, pts[i].x, pts[i].y, pts[i].z);
  pos.needsUpdate = true;
  line.geometry.setDrawRange(0, n);
}

function ensureScene() {
  if (sceneState) return sceneState;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1.6, 0.1, 140);
  const root = new THREE.Group();
  scene.add(root);

  scene.add(new THREE.AmbientLight(0xdbeafe, 0.92));
  const key = new THREE.DirectionalLight(0xfff7ed, 1.65);
  key.position.set(5, 7, 6);
  scene.add(key);

  // Feathered real-astronomy Galaxy Disc Stack (5 volumetric slices for Mode 1B Milky Way)
  const alphaMap = createRadialAlphaMaskTexture();
  const SLICE_OFFSETS = [-0.11, -0.055, 0, 0.055, 0.11];
  const SLICE_SCALES = [0.82, 0.94, 1.0, 0.94, 0.82];
  const SLICE_OPACITIES = [0.22, 0.44, 0.96, 0.44, 0.22];
  const discSliceGeo = new THREE.PlaneGeometry(4.6, 4.6).rotateX(-Math.PI * 0.5);
  const galaxyDiscGroup = new THREE.Group();
  const galaxyDiscMats = [];
  for (let i = 0; i < SLICE_OFFSETS.length; i += 1) {
    const m = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      alphaMap,
      transparent: true,
      opacity: SLICE_OPACITIES[i],
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(discSliceGeo, m);
    mesh.position.y = SLICE_OFFSETS[i];
    mesh.scale.setScalar(SLICE_SCALES[i]);
    galaxyDiscGroup.add(mesh);
    galaxyDiscMats.push(m);
  }
  const galaxyDisc = galaxyDiscGroup;
  const galaxyDiscMat = galaxyDiscMats[2];

  // Exact 1:1 Camera-Facing Hubble Photograph Billboard (ZERO tilt squashing!)
  const hubbleBillboardMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    alphaMap,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const hubbleBillboard = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), hubbleBillboardMat);

  // 3D Ellipsoidal Volumetric Glow for E0–E7 (smooth GLSL center-weighted falloff — ZERO hard clipped edge!)
  const ellipsoidGroup = new THREE.Group();
  const eGeo = new THREE.SphereGeometry(1.0, 42, 28);
  ellipsoidGroup.add(
    new THREE.Mesh(eGeo, createSoftVolumetricGlowMaterial(THREE, 0xfff8dc, 3.6, 0.96)),
    new THREE.Mesh(eGeo, createSoftVolumetricGlowMaterial(THREE, 0xf59e0b, 2.0, 0.48))
  );

  // 3D Volumetric Central Nuclear Bulge (2 nested warm golden GLSL spheroids — NO clipped icy-white blowout!)
  const bulgeGroup = new THREE.Group();
  const bulgeGeo = new THREE.SphereGeometry(1.0, 32, 22);
  bulgeGroup.add(
    new THREE.Mesh(bulgeGeo, createSoftVolumetricGlowMaterial(THREE, 0xfde68a, 3.8, 0.58)),
    new THREE.Mesh(bulgeGeo, createSoftVolumetricGlowMaterial(THREE, 0xd97706, 2.2, 0.36))
  );
  const bulgeSphere = bulgeGroup;

  // 3D Equatorial Dark Dust Lane (strictly inner-disk & pitch-attenuated so ZERO pancake wash!)
  const dustTex = createDustLaneTexture();
  const dustBandMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: dustTex,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const dustBandGroup = new THREE.Group();
  const dustGeo = new THREE.PlaneGeometry(2.75, 2.75).rotateX(-Math.PI * 0.5);
  for (const dy of [-0.018, 0, 0.018]) {
    const dm = new THREE.Mesh(dustGeo, dustBandMat);
    dm.position.y = dy;
    dm.renderOrder = 2;
    dustBandGroup.add(dm);
  }
  const dustBand = dustBandGroup;

  // 3D Volumetric Central Bar (SBa, SBb, SBbc, SBc)
  const barGlow = new THREE.Mesh(
    new THREE.SphereGeometry(1.0, 28, 18),
    createSoftVolumetricGlowMaterial(THREE, 0xfde68a, 2.3, 0.56)
  );

  // Subtle 3D Spherical Stellar Halo enveloping the galaxy (kept gentle so dark backdrop stays crisp!)
  const stellarHalo = new THREE.Mesh(
    new THREE.SphereGeometry(2.45, 32, 20),
    createSoftVolumetricGlowMaterial(THREE, 0x60a5fa, 2.6, 0.055)
  );

  // 90 deterministic 3D Halo Globular Clusters (strictly above/below disk plane so ZERO foreground snow!)
  const globCount = 90;
  const globGeo = new THREE.BufferGeometry();
  const globPos = new Float32Array(globCount * 3);
  const globCol = new Float32Array(globCount * 3);
  let gs = 42421;
  const gRng = () => { gs = (gs * 1664525 + 1013904223) >>> 0; return gs / 4294967296; };
  for (let i = 0; i < globCount; i += 1) {
    const r = 0.72 + Math.pow(gRng(), 0.7) * 1.72;
    const th = gRng() * Math.PI * 2;
    let sinPhi = (gRng() * 2 - 1);
    // Bias out of equatorial plane so clusters form a true 3D spherical halo around the bulge
    if (Math.abs(sinPhi) < 0.24) sinPhi = sinPhi < 0 ? -0.26 - gRng() * 0.25 : 0.26 + gRng() * 0.25;
    const cosPhi = Math.sqrt(Math.max(0, 1 - sinPhi * sinPhi));
    globPos[i * 3] = r * cosPhi * Math.cos(th);
    globPos[i * 3 + 1] = r * sinPhi * 0.85;
    globPos[i * 3 + 2] = r * cosPhi * Math.sin(th);
    const warm = gRng();
    globCol[i * 3] = 1.0;
    globCol[i * 3 + 1] = 0.88 + warm * 0.10;
    globCol[i * 3 + 2] = 0.62 + warm * 0.28;
  }
  globGeo.setAttribute('position', new THREE.BufferAttribute(globPos, 3));
  globGeo.setAttribute('color', new THREE.BufferAttribute(globCol, 3));
  const globularCloud = new THREE.Points(globGeo, new THREE.PointsMaterial({
    size: 0.058,
    vertexColors: true,
    map: getGlowDotTexture() || null,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  }));

  // True 3D Volumetric Irregular Galaxy clouds (5 asymmetric glowing clouds with real 3D Y height!)
  const irrGroup = new THREE.Group();
  const irrSpecs = [
    { pos: [-0.95, 0.18, -0.22], sx: 1.15, sy: 0.78, sz: 0.92, col: 0x60a5fa, pwr: 2.2, int: 0.72 },
    { pos: [0.85, -0.22, 0.42], sx: 1.05, sy: 0.68, sz: 0.85, col: 0x818cf8, pwr: 2.3, int: 0.68 },
    { pos: [0.12, 0.42, -0.58], sx: 0.92, sy: 0.72, sz: 0.82, col: 0x38bdf8, pwr: 2.4, int: 0.64 },
    { pos: [-0.32, -0.36, 0.65], sx: 0.68, sy: 0.56, sz: 0.62, col: 0xf472b6, pwr: 2.6, int: 0.62 },
    { pos: [0.98, 0.28, -0.35], sx: 0.62, sy: 0.52, sz: 0.58, col: 0xf472b6, pwr: 2.6, int: 0.58 }
  ];
  const irrGeo = new THREE.SphereGeometry(1.0, 26, 18);
  for (const sp of irrSpecs) {
    const cm = new THREE.Mesh(irrGeo, createSoftVolumetricGlowMaterial(THREE, sp.col, sp.pwr, sp.int));
    cm.position.set(sp.pos[0], sp.pos[1], sp.pos[2]);
    cm.scale.set(sp.sx, sp.sy, sp.sz);
    irrGroup.add(cm);
  }

  // Parametric procedural galaxy disc stack (5 volumetric slices, cached by morphKey — ZERO per-frame alloc!)
  const modelDiscGeo = new THREE.PlaneGeometry(4.8, 4.8).rotateX(-Math.PI * 0.5);
  const modelDiscGroup = new THREE.Group();
  const modelDiscMats = [];
  for (let i = 0; i < SLICE_OFFSETS.length; i += 1) {
    const m = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: SLICE_OPACITIES[i],
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(modelDiscGeo, m);
    mesh.position.y = SLICE_OFFSETS[i];
    mesh.scale.setScalar(SLICE_SCALES[i]);
    modelDiscGroup.add(mesh);
    modelDiscMats.push(m);
  }
  const modelDisc = modelDiscGroup;
  const modelDiscMat = modelDiscMats[2];

  // 6 refined glowing star sprites for Mode 1B differential rotation (NO giant ping-pong balls!)
  const glowTex = getGlowDotTexture();
  const tracerMeshes = [];
  const tracerCoreGeo = new THREE.SphereGeometry(0.018, 10, 8);
  const tracerCoreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const tracerSpriteMat = new THREE.SpriteMaterial({
    map: glowTex || null,
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  for (let i = 0; i < 6; i += 1) {
    const tg = new THREE.Group();
    const core = new THREE.Mesh(tracerCoreGeo, tracerCoreMat);
    const sp = new THREE.Sprite(tracerSpriteMat);
    sp.scale.setScalar(0.075);
    tg.add(core, sp);
    tg.visible = false;
    root.add(tg);
    tracerMeshes.push(tg);
  }

  // Pre-allocated star particle cloud (AI Studio 5,600-star parametric galaxy — ZERO per-frame alloc!)
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(MAX_STARS * 3);
  const starCol = new Float32Array(MAX_STARS * 3);
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  const aiStarTex = createStarSpriteTexture(THREE, { size: 128 });
  const starMat = new THREE.PointsMaterial({
    size: 0.048,
    vertexColors: true,
    map: aiStarTex || getGlowDotTexture() || null,
    alphaTest: 0.02,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const stars = new THREE.Points(starGeo, starMat);
  const earth2BMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 32, 22),
    createEarthDayNightMaterial(THREE, { onReady: () => redrawCb?.(), sunDir: new THREE.Vector3(0.8, 0.25, 0.5).normalize(), isDark: true })
  );
  earth2BMesh.visible = false;

  // Pre-allocated dust lane particle pool (AI Studio dust puff texture)
  const dustPtGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(MAX_DUST * 3);
  dustPtGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustPtGeo.setDrawRange(0, 0);
  const aiDustTex = createDustTexture(THREE, { size: 128 });
  const dustPoints = new THREE.Points(dustPtGeo, new THREE.PointsMaterial({
    size: 0.42,
    map: aiDustTex || null,
    transparent: true,
    opacity: 0.36,
    depthWrite: false
  }));

  // Soft luminous AI Studio disk glow & orbit ribbon
  const softGlowTex = createSoftGlowTexture(THREE, { size: 256, warm: true });
  const orbitRibbon = createOrbitRibbon3D(THREE, {
    maxPoints: 64,
    width: 0.036,
    color: 0x38bdf8,
    tailColor: 0x7dd3fc,
    opacity: 0.72,
    closed: true,
    renderOrder: 3
  });
  const snCorona = createCoronaBillboard(THREE, { color: 0xfef08a, outerColor: 0xf59e0b, scale: 1.05, opacity: 0.92, warm: true });

  // 3D Geodesic Wireframe NFW Dark Matter Halo Dome + Vertex Nodes (Mode 1B — AI Studio style!)
  const dmHalo = new THREE.Group();
  const dmGlowMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.68, 36, 24),
    createSoftVolumetricGlowMaterial(THREE, 0x38bdf8, 1.9, 0.24)
  );
  const dmIcoGeo = new THREE.IcosahedronGeometry(2.62, 2);
  const dmWireMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.42,
    depthWrite: false
  });
  const dmWireMesh = new THREE.LineSegments(new THREE.WireframeGeometry(dmIcoGeo), dmWireMat);
  // Deduplicated geodesic vertex nodes for luminous node cloud
  const dmNodeSeen = new Set();
  const dmNodeArr = [];
  const icoPos = dmIcoGeo.getAttribute('position');
  for (let i = 0; i < icoPos.count; i += 1) {
    const x = icoPos.getX(i); const y = icoPos.getY(i); const z = icoPos.getZ(i);
    const k = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
    if (!dmNodeSeen.has(k)) { dmNodeSeen.add(k); dmNodeArr.push(x, y, z); }
  }
  dmIcoGeo.dispose();
  const dmNodeGeo = new THREE.BufferGeometry();
  dmNodeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(dmNodeArr), 3));
  const dmHaloNodes = new THREE.Points(dmNodeGeo, new THREE.PointsMaterial({
    color: 0x7dd3fc,
    size: 0.14,
    map: glowTex || null,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  }));
  const dmEqRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.62, 0.016, 8, 72).rotateX(Math.PI * 0.5),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.48, depthWrite: false })
  );
  dmHalo.add(dmGlowMesh, dmWireMesh, dmHaloNodes, dmEqRing);
  dmHalo.userData = { glow: dmGlowMesh, wireMat: dmWireMat, nodes: dmHaloNodes, eqRing: dmEqRing };

  // Dedicated 4,200-star 3D luminous Milky Way particle cloud for Mode 1B (pre-allocated ONCE — zero blurry plate!)
  const DM_STAR_COUNT = 4200;
  const dmStarGeo = new THREE.BufferGeometry();
  const dmStarPos = new Float32Array(DM_STAR_COUNT * 3);
  const dmStarCol = new Float32Array(DM_STAR_COUNT * 3);
  const dmStarR = new Float32Array(DM_STAR_COUNT);
  const dmStarTheta0 = new Float32Array(DM_STAR_COUNT);
  const dmStarY = new Float32Array(DM_STAR_COUNT);
  const dmStarIsBar = new Uint8Array(DM_STAR_COUNT);
  const dmRng = mulberry32(202705);
  const dmC1 = new THREE.Color('#fff8dc');
  const dmC2 = new THREE.Color('#fde047');
  const dmC3 = new THREE.Color('#38bdf8');
  const dmC4 = new THREE.Color('#f472b6');
  const dmTmp = new THREE.Color();
  const dmBarAng = (MILKY_WAY_SPEC.barAngleDeg || 27) * DEG2RAD;
  const dmCosB = Math.cos(dmBarAng); const dmSinB = Math.sin(dmBarAng);
  for (let i = 0; i < DM_STAR_COUNT; i += 1) {
    const u = dmRng();
    let x = 0; let y = 0; let z = 0;
    let isBarStar = 0;
    if (u < 0.16) {
      const r = Math.pow(dmRng(), 1.8) * 0.56;
      const th = Math.acos(2 * dmRng() - 1); const ph = dmRng() * Math.PI * 2;
      x = r * Math.sin(th) * Math.cos(ph); y = r * Math.cos(th) * 0.42; z = r * Math.sin(th) * Math.sin(ph);
      dmTmp.copy(dmC1).lerp(dmC2, Math.min(1, r / 0.56));
      isBarStar = 1;
    } else if (u < 0.30) {
      const sv = dmRng() * 2 - 1;
      const bx = sv * 0.80; const bz = (dmRng() + dmRng() - 1) * 0.16;
      x = bx * dmCosB - bz * dmSinB; z = bx * dmSinB + bz * dmCosB;
      y = (dmRng() - 0.5) * 0.11;
      dmTmp.copy(dmC2).lerp(dmC1, Math.max(0, 1 - Math.abs(sv)) * 0.55);
      isBarStar = 1;
    } else {
      const t = Math.pow(dmRng(), 0.85);
      const r = 0.62 + t * 1.62;
      const armIdx = Math.floor(dmRng() * 4);
      const baseA = dmBarAng + (armIdx * Math.PI * 2) / 4;
      const spiralA = evaluateTrailingSpiralAngle(r, 0.62, 16, baseA, 1);
      const scatter = (dmRng() + dmRng() + dmRng() - 1.5) * (0.18 + t * 0.32);
      const ang = spiralA + scatter;
      x = Math.cos(ang) * r; z = Math.sin(ang) * r;
      y = (dmRng() - 0.5) * (0.09 + (1 - t) * 0.05);
      const cp = dmRng();
      if (cp < 0.08 && t > 0.15) dmTmp.copy(dmC4);
      else if (Math.abs(scatter) < 0.12) dmTmp.copy(dmC3).lerp(dmC1, 0.38);
      else dmTmp.copy(dmC3).lerp(dmC2, Math.max(0, 0.5 - t * 0.45));
    }
    const i3 = i * 3;
    dmStarPos[i3] = x; dmStarPos[i3 + 1] = y; dmStarPos[i3 + 2] = z;
    dmStarCol[i3] = dmTmp.r; dmStarCol[i3 + 1] = dmTmp.g; dmStarCol[i3 + 2] = dmTmp.b;
    dmStarR[i] = Math.hypot(x, z);
    dmStarTheta0[i] = Math.atan2(z, x);
    dmStarY[i] = y;
    dmStarIsBar[i] = isBarStar;
  }
  dmStarGeo.setAttribute('position', new THREE.BufferAttribute(dmStarPos, 3));
  dmStarGeo.setAttribute('color', new THREE.BufferAttribute(dmStarCol, 3));
  const dmGalaxyStars = new THREE.Points(dmStarGeo, new THREE.PointsMaterial({
    size: 0.072,
    vertexColors: true,
    map: aiStarTex || glowTex || null,
    alphaTest: 0.02,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  }));

  // 5 concentric translucent orbit rings for Mode 1B tracer stars (rKpc = [4, 9, 14, 19, 24])
  const dmOrbitRings = new THREE.Group();
  [4, 9, 14, 19, 24].forEach((rk, idx) => {
    const rr = (rk / 24) * 2.15;
    const rg = new THREE.RingGeometry(rr - 0.012, rr + 0.012, 64).rotateX(-Math.PI * 0.5);
    const rm = new THREE.MeshBasicMaterial({
      color: idx >= 2 ? 0x38bdf8 : 0xfbbf24,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    dmOrbitRings.add(new THREE.Mesh(rg, rm));
  });

  // Refined golden glowing star pin (1A Milky Way Sun / 1B probe star — crisp warm pinpoint!)
  const sunPin = new THREE.Group();
  const sunCore = new THREE.Mesh(new THREE.SphereGeometry(0.032, 14, 10), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex || null,
    color: 0xfde047,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  }));
  sunGlow.scale.setScalar(0.24);
  sunPin.add(sunCore, sunGlow);

  // Pre-allocated subtle halo sprites for 2B Earth / SN Ia & 4B comoving galaxies
  const earthHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex || null,
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  }));
  earthHalo.scale.setScalar(0.58);
  const snBurst = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex || null,
    color: 0xfde68a,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  }));
  snBurst.scale.setScalar(0.92);

  // Pre-allocated 54-edge comoving lattice grid (Mode 2A — 108 vertices, zero per-frame alloc!)
  const latGridGeo = new THREE.BufferGeometry();
  latGridGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(54 * 2 * 3), 3));
  const latGrid = new THREE.LineSegments(
    latGridGeo,
    new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.24, depthWrite: false })
  );

  // 27-node Co-moving luminous Mini-Galaxy Sprite pool (Mode 2A & 2B — replaces solid blue spheres!)
  const miniGalTex = createMiniGalaxySpriteTexture();
  const latticeSprites = [];
  for (let i = 0; i < 27; i += 1) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: miniGalTex || glowTex || null,
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    sp.visible = false;
    root.add(sp);
    latticeSprites.push(sp);
  }

  // 3 Luminous Star/Quasar Beacons (Mode 4A geodesic triangle vertices — replaces matte yellow balls!)
  const beaconSprites = [];
  for (let i = 0; i < 3; i += 1) {
    const bg = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex || null,
      color: 0xfde047,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    halo.scale.setScalar(0.42);
    bg.add(core, halo);
    bg.visible = false;
    root.add(bg);
    beaconSprites.push(bg);
  }

  // 8-node corner pool (Mode 4B comoving box)
  const latticeMeshes = [];
  const latGeo = new THREE.SphereGeometry(0.075, 14, 10);
  for (let i = 0; i < 27; i += 1) {
    const m = new THREE.Mesh(latGeo, new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.32 }));
    m.visible = false;
    root.add(m);
    latticeMeshes.push(m);
  }

  // Translucent Volumetric Cosmic Expansion Bell (Mode 3A — baked epoch vertex colors!)
  const bellGeo = new THREE.CylinderGeometry(1.0, 1.0, 3.9, 44, 28, true);
  bellGeo.rotateZ(Math.PI * 0.5);
  const bellColAttr = new Float32Array(bellGeo.getAttribute('position').count * 3);
  bellGeo.setAttribute('color', new THREE.BufferAttribute(bellColAttr, 3));
  const bellMesh = new THREE.Mesh(
    bellGeo,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.44, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  // Subtle cosmic web points inside present-day opening (Mode 3A)
  const webGeo = new THREE.BufferGeometry();
  const webPos = new Float32Array(120 * 3);
  let ws = 91827;
  const wRng = () => { ws = (ws * 1664525 + 1013904223) >>> 0; return ws / 4294967296; };
  for (let i = 0; i < 120; i += 1) {
    const f = 0.62 + wRng() * 0.36;
    const x = -2.15 + f * 3.9;
    const rr = solveCosmicEpoch(-36 + f * (17.65 + 36)).scaleBellR * 0.98 * Math.sqrt(wRng());
    const th = wRng() * Math.PI * 2;
    webPos[i * 3] = x;
    webPos[i * 3 + 1] = rr * Math.cos(th);
    webPos[i * 3 + 2] = rr * Math.sin(th);
  }
  webGeo.setAttribute('position', new THREE.BufferAttribute(webPos, 3));
  const cosmicWebPoints = new THREE.Points(webGeo, new THREE.PointsMaterial({
    size: 0.085, color: 0xbae6fd, map: glowTex || null, transparent: true, opacity: 0.78, depthWrite: false, blending: THREE.AdditiveBlending
  }));

  const recRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.0, 0.032, 10, 48).rotateY(Math.PI * 0.5),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
  );
  const cursorRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.12, 0.036, 10, 48).rotateY(Math.PI * 0.5),
    new THREE.MeshBasicMaterial({ color: 0x34d399 })
  );
  // Soft volumetric GLSL Big Bang glow burst (ZERO hard opaque grey disc!)
  const bigBangBurst = new THREE.Mesh(
    new THREE.SphereGeometry(0.56, 22, 16),
    createSoftVolumetricGlowMaterial(THREE, 0xe0e7ff, 2.4, 0.95)
  );

  // CMB Anisotropy Sphere (Mode 3B) — genuine NASA WMAP equirectangular map
  const cmbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const cmbSphere = new THREE.Mesh(new THREE.SphereGeometry(1.88, 48, 32), cmbMat);

  // Pre-allocated Curved Spatial Manifold (Mode 4A — wireframe + translucent surface fill!)
  const maniGeo = new THREE.PlaneGeometry(3.4, 3.4, 28, 28);
  maniGeo.rotateX(-Math.PI * 0.5);
  const maniMesh = new THREE.Mesh(
    maniGeo,
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.72, depthWrite: false })
  );
  const maniFillMesh = new THREE.Mesh(
    maniGeo,
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false, roughness: 0.6 })
  );

  // Co-moving Cosmic Volume wireframe box (Mode 4B)
  const boxMesh = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(2.0, 2.0, 2.0)),
    new THREE.LineBasicMaterial({ color: 0x38bdf8 })
  );

  const arrows = [];
  for (let i = 0; i < 27; i += 1) {
    const a = createSlimArrow(0x38bdf8);
    a.visible = false;
    root.add(a);
    arrows.push(a);
  }
  const lineMain = createLinePool(240, 0x38bdf8);
  const lineAux = createLinePool(96, 0xfbbf24);

  root.add(galaxyDisc, modelDisc, bulgeSphere, dustBand, barGlow, stellarHalo, globularCloud, irrGroup, hubbleBillboard, ellipsoidGroup, stars, dustPoints, orbitRibbon, snCorona, earth2BMesh, dmHalo, dmGalaxyStars, dmOrbitRings, sunPin, earthHalo, snBurst, latGrid, bellMesh, cosmicWebPoints, recRing, cursorRing, bigBangBurst, cmbSphere, maniFillMesh, maniMesh, boxMesh, lineMain, lineAux);

  sceneState = {
    scene, camera, root,
    galaxyDisc, galaxyDiscMat, galaxyDiscMats, modelDisc, modelDiscMat, modelDiscMats, modelTexKey: '',
    bulgeSphere, dustBand, dustBandMat, dustTex, barGlow, stellarHalo, globularCloud, irrGroup,
    hubbleBillboard, hubbleBillboardMat, ellipsoidGroup, tracerMeshes, alphaMap,
    stars, starGeo, starPos, starCol, starMat, starCacheKey: '',
    dustPoints, dustGeo: dustPtGeo, dustPos, aiStarTex, aiDustTex, softGlowTex, miniGalTex, orbitRibbon, snCorona, earth2BMesh,
    dmHalo, dmGalaxyStars, dmStarPos, dmStarR, dmStarTheta0, dmStarY, dmStarIsBar, dmStarKey: '', dmOrbitRings, sunPin, earthHalo, snBurst, latGrid, latGridGeo, latticeMeshes, latticeSprites, beaconSprites,
    bellMesh, bellGeo, bellCacheKey: '', cosmicWebPoints, recRing, cursorRing, bigBangBurst,
    cmbSphere, cmbMat,
    maniMesh, maniFillMesh, maniGeo, maniCacheKey: '',
    boxMesh, arrows, lineMain, lineAux
  };
  return sceneState;
}

function hideAll(s) {
  s.galaxyDisc.visible = false;
  s.modelDisc.visible = false;
  s.bulgeSphere.visible = false;
  s.dustBand.visible = false;
  s.barGlow.visible = false;
  s.stellarHalo.visible = false;
  s.globularCloud.visible = false;
  s.irrGroup.visible = false;
  s.hubbleBillboard.visible = false;
  s.ellipsoidGroup.visible = false;
  s.tracerMeshes.forEach((m) => { m.visible = false; });
  s.stars.visible = false;
  s.dustPoints.visible = false;
  s.orbitRibbon.visible = false;
  s.snCorona.visible = false;
  if (s.earth2BMesh) s.earth2BMesh.visible = false;
  s.dmHalo.visible = false;
  s.dmGalaxyStars.visible = false;
  s.dmOrbitRings.visible = false;
  s.sunPin.visible = false;
  s.earthHalo.visible = false;
  s.snBurst.visible = false;
  s.latGrid.visible = false;
  s.bellMesh.visible = false;
  s.cosmicWebPoints.visible = false;
  s.recRing.visible = false;
  s.cursorRing.visible = false;
  s.bigBangBurst.visible = false;
  s.cmbSphere.visible = false;
  s.maniMesh.visible = false;
  s.maniFillMesh.visible = false;
  s.boxMesh.visible = false;
  s.lineMain.visible = false;
  s.lineAux.visible = false;
  s.latticeMeshes.forEach((m) => { m.visible = false; });
  s.latticeSprites.forEach((sp) => { sp.visible = false; });
  s.beaconSprites.forEach((b) => { b.visible = false; });
  s.arrows.forEach((a) => { a.visible = false; });
}

function drawProjectedLabels(ctx, labels, w, h, state, useCapsules = false) {
  if (!state.layers?.showLabels || !labels.length) {
    hideCosmologyCallouts();
    return;
  }
  const avoid = state._hudAvoidRects || [];
  const measured = labels.map((it) => {
    const m = measureCleanLabel(ctx, it.text, { fontSize: it.fontSize || 11.0, weight: String(it.fontWeight || 600) });
    return {
      ...it,
      sx: it.x, sy: it.y, w: m.w + (useCapsules ? 18 : 0), h: m.h + (useCapsules ? 6 : 0),
      color: it.color || '#f1f5f9',
      opts: { align: 'center' }
    };
  });
  const labelBounds = { minX: 16, maxX: Math.max(132, w - 16), minY: 62, maxY: Math.max(132, h - 66) };
  const safe = labelCollisionGuard(measured, labelBounds, { minGap: 6, avoidRects: avoid, dropSecondaryOnOverlap: true });

  if (useCapsules) {
    const pool = getCalloutPool();
    hideCosmologyCallouts();
    if (pool.length > 0) {
      let used = 0;
      for (const lb of safe) {
        if (used >= pool.length) break;
        // Draw crisp thin leader line & dot on canvas when anchor differs from capsule center
        if (lb.anchorX !== undefined && lb.anchorY !== undefined) {
          const dist = Math.hypot(lb.sx - lb.anchorX, lb.sy - lb.anchorY);
          if (dist > 14) {
            ctx.save();
            ctx.strokeStyle = 'rgba(125, 211, 252, 0.48)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(lb.anchorX, lb.anchorY);
            ctx.lineTo(lb.sx, lb.sy);
            ctx.stroke();
            ctx.fillStyle = lb.color || '#7dd3fc';
            ctx.beginPath();
            ctx.arc(lb.anchorX, lb.anchorY, 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
        const el = pool[used];
        el.textContent = lb.text;
        el.style.display = 'block';
        el.style.left = `${lb.sx.toFixed(1)}px`;
        el.style.top = `${lb.sy.toFixed(1)}px`;
        el.style.color = lb.color || '#f1f5f9';
        used += 1;
        recordGcOverlayRect({ kind: 'label', text: lb.text, x: lb.sx - lb.w * 0.5, y: lb.sy - lb.h * 0.5, w: lb.w, h: lb.h, priority: lb.priority ?? 1 });
      }
      return;
    }
  }

  hideCosmologyCallouts();
  for (const lb of safe) {
    drawCleanLabel(ctx, lb.text, lb.sx, lb.sy, labelBounds, {
      isDark: true, color: lb.color, haloColor: '#040814e0',
      fontSize: lb.fontSize || 11.5, weight: String(lb.fontWeight || 600), family: FONT_FAMILY, align: 'center'
    });
    recordGcOverlayRect({ kind: 'label', text: lb.text, x: lb.sx - lb.w * 0.5, y: lb.sy - lb.h * 0.5, w: lb.w, h: lb.h, priority: lb.priority ?? 1 });
  }
}

const _tmpColA = new THREE.Color();
const _tmpColB = new THREE.Color();
const _tmpColC = new THREE.Color();
const _tmpColD = new THREE.Color();
const _tmpColH = new THREE.Color();

function updateAiGalaxyParticleField(s, morph) {
  const key = `ai:${morph.id}:${morph.bulgeFrac.toFixed(2)}:${Math.round(morph.armPitchDeg)}:${(morph.barStrength || 0).toFixed(2)}`;
  if (s.starCacheKey === key) return;
  s.starCacheKey = key;

  const rng = mulberry32(1300 + morph.id.charCodeAt(0) * 31 + (morph.id.charCodeAt(1) || 7));
  const bulgeFrac = Math.max(0.05, Math.min(1, morph.bulgeFrac ?? 0.35));
  const barFrac = Math.max(0, Math.min(1, morph.barStrength ?? 0));
  const isBarred = morph.family === 'barred' || barFrac > 0.25;
  const isEllip = morph.family === 'elliptical';
  const isIrr = morph.family === 'irregular';
  const armCount = morph.id === 'S0' ? 0 : (morph.isMilkyWay ? 4 : (morph.id === 'Sc' ? 4 : 2));
  const tightness = Math.max(1.8, Math.min(5.6, (28 - (morph.armPitchDeg || 14)) * 0.22 + 2.2));
  const ellip = morph.ellipticity ?? 0.05;
  const diskRadius = 2.25;
  const barLen = isBarred ? 0.56 + barFrac * 0.56 : 0;
  const armStartR = isBarred ? barLen * 0.92 : 0.22;

  const cCoreHot = _tmpColA.set('#fff7dc');
  const cBulge = _tmpColB.set(isIrr ? '#93c5fd' : '#fbbf24');
  const cArm = _tmpColC.set(morph.id === 'S0' ? '#e2e8f0' : (morph.id === 'Sc' || morph.id === 'SBc' ? '#38bdf8' : '#7dd3fc'));
  const cHII = _tmpColH.set('#f472b6');
  const pos = s.starPos;
  const col = s.starCol;

  for (let i = 0; i < MAX_STARS; i += 1) {
    const u = rng();
    let x = 0; let y = 0; let z = 0;
    if (isEllip) {
      const r = Math.pow(rng(), 2.05) * 1.92;
      const th = Math.acos(2 * rng() - 1);
      const ph = rng() * Math.PI * 2;
      const bScale = 1 - ellip * 0.72;
      x = r * Math.sin(th) * Math.cos(ph) * (1 + ellip * 0.42);
      y = r * Math.cos(th) * bScale;
      z = r * Math.sin(th) * Math.sin(ph) * (0.88 - ellip * 0.18);
      _tmpColD.copy(cCoreHot).lerp(cBulge, Math.min(1, r / 1.35));
    } else if (isIrr) {
      const cIdx = Math.floor(rng() * 5);
      const c0 = cIdx === 0 ? [0, 0, 0] : cIdx === 1 ? [0.85, 0.12, 0.38] : cIdx === 2 ? [-0.82, -0.09, 0.55] : cIdx === 3 ? [-0.34, 0.18, -0.78] : [0.58, -0.14, -0.60];
      const sp = 0.36 + rng() * 0.58;
      x = c0[0] + (rng() - 0.5) * sp * 2.1;
      y = c0[1] + (rng() - 0.5) * sp * 0.72;
      z = c0[2] + (rng() - 0.5) * sp * 1.8;
      if (rng() < 0.22) _tmpColD.copy(cHII);
      else _tmpColD.copy(cArm).lerp(cCoreHot, rng() * 0.45);
    } else if (u < bulgeFrac * 0.38) {
      const r = Math.pow(rng(), 1.9) * (0.45 + bulgeFrac * 0.58);
      const th = Math.acos(2 * rng() - 1);
      const ph = rng() * Math.PI * 2;
      x = r * Math.sin(th) * Math.cos(ph) * (1 + (isBarred ? barFrac * 0.35 : 0));
      y = r * Math.cos(th) * 0.52;
      z = r * Math.sin(th) * Math.sin(ph) * (1 - (isBarred ? 0.15 : 0));
      _tmpColD.copy(cCoreHot).lerp(cBulge, Math.min(1, r / 0.85));
    } else if (isBarred && barFrac > 0.15 && u < bulgeFrac * 0.38 + barFrac * 0.24) {
      const sv = rng() * 2 - 1;
      x = sv * barLen;
      const halfW = 0.19 - Math.abs(sv) * 0.05;
      z = (rng() + rng() - 1) * halfW * 1.3;
      y = (rng() - 0.5) * 0.11;
      _tmpColD.copy(cBulge).lerp(cCoreHot, Math.max(0, 1 - Math.abs(sv)) * 0.62).lerp(cArm, sv * sv * 0.30);
    } else {
      const armT = Math.pow(rng(), 0.86);
      const r = armStartR + armT * (diskRadius - armStartR);
      if (armCount > 0) {
        const aIdx = Math.floor(rng() * armCount);
        const baseA = (aIdx * Math.PI * 2) / armCount;
        const twist = Math.pow(armT, 0.92) * tightness * 0.85;
        const gauss = (rng() + rng() + rng() - 1.5) * 0.95;
        const widthF = isBarred ? 0.15 + armT * 0.58 : 0.32 + armT * 0.54;
        const angle = baseA + twist + gauss * widthF * 0.78;
        x = Math.cos(angle) * r;
        z = Math.sin(angle) * r;
        y = (rng() - 0.5) * (0.08 + (1 - armT) * 0.08);
        const cp = rng();
        if (cp < 0.09 && armT > 0.08) _tmpColD.copy(cHII);
        else if (isBarred && armT < 0.14) _tmpColD.copy(cBulge).lerp(cArm, armT / 0.14);
        else if (Math.abs(gauss) < 0.25) _tmpColD.copy(cArm).lerp(cCoreHot, rng() * 0.35);
        else _tmpColD.copy(cBulge).lerp(cArm, Math.min(1, 0.35 + armT * 0.85));
      } else {
        const angle = rng() * Math.PI * 2;
        x = Math.cos(angle) * r;
        z = Math.sin(angle) * r;
        y = (rng() - 0.5) * 0.09 * (1 - armT * 0.5);
        _tmpColD.copy(cBulge).lerp(cArm, armT * 0.78);
      }
    }
    const i3 = i * 3;
    pos[i3] = x; pos[i3 + 1] = y; pos[i3 + 2] = z;
    col[i3] = _tmpColD.r; col[i3 + 1] = _tmpColD.g; col[i3 + 2] = _tmpColD.b;
  }
  s.starGeo.getAttribute('position').needsUpdate = true;
  s.starGeo.getAttribute('color').needsUpdate = true;

  const dustCount = isEllip || isIrr ? 0 : Math.min(MAX_DUST, 140);
  if (dustCount > 0) {
    for (let i = 0; i < dustCount; i += 1) {
      const armT = 0.06 + rng() * 0.86;
      const r = armStartR + armT * (diskRadius - armStartR) * 0.94;
      const aIdx = armCount > 0 ? Math.floor(rng() * armCount) : 0;
      const angle = armCount > 0
        ? (aIdx * Math.PI * 2) / armCount + Math.pow(armT, 0.92) * tightness * 0.85 - 0.08 + (rng() - 0.5) * 0.14
        : rng() * Math.PI * 2;
      const i3 = i * 3;
      s.dustPos[i3] = Math.cos(angle) * r;
      s.dustPos[i3 + 1] = (rng() - 0.5) * 0.05;
      s.dustPos[i3 + 2] = Math.sin(angle) * r;
    }
    s.dustGeo.getAttribute('position').needsUpdate = true;
  }
  s.dustGeo.setDrawRange(0, dustCount);
}

export function renderCosmology3D(ctx, w, h, state, cam, isDark = true) {
  const renderer = getSharedWebGLRenderer();
  if (!renderer) return { fellBack: true };
  const s = ensureScene();
  hideAll(s);
  resetGcOverlayRects();
  lastLatticeHits3D = [];

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  setSharedRendererSize(w, h, dpr);
  const aspect = w / Math.max(1, h);
  s.camera.aspect = aspect;
  s.camera.updateProjectionMatrix();

  const yaw = (cam.yawDeg ?? 28) * DEG2RAD;
  const pitch = (cam.pitchDeg ?? 38) * DEG2RAD;
  const zoom = Math.max(0.55, Math.min(3.5, cam.zoom ?? 1.0));
  const aspectFactor = aspect < 0.85 ? 1.32 : aspect < 1.15 ? 1.12 : 1.0;
  const dist = (7.2 / zoom) * aspectFactor;
  const sub = getActiveParamSubview(state);
  const lookOffX = sub === '1A' && w >= 760 && !state?.splitActive ? 0.65 : 0;
  s.camera.position.set(
    lookOffX + dist * Math.cos(pitch) * Math.sin(yaw),
    dist * Math.sin(pitch),
    dist * Math.cos(pitch) * Math.cos(yaw)
  );
  s.camera.lookAt(lookOffX, 0, 0);

  const maxAniso = renderer.capabilities?.getMaxAnisotropy?.() || 1;
  const rawLabels = [];
  let postDrawInset = null;
  let drawDeepFieldBg = false;
  const viewRect = { x: 0, y: 0, w, h };

  if (sub === '1A') {
    const morph = solveGalaxyMorphology({ hubbleType: state.hubbleType, bulgeFrac: state.bulgeFrac, armPitchDeg: state.armPitchDeg, barStrength: state.barStrength });
    updateAiGalaxyParticleField(s, morph);
    const spin = state.galaxySpinRad || 0;
    s.stars.visible = morph.family === 'elliptical' || morph.family === 'irregular';
    s.stars.rotation.set(0, spin * (morph.family === 'elliptical' ? 0.18 : 0.45), 0);
    if (morph.family !== 'elliptical' && morph.family !== 'irregular') {
      s.dustPoints.visible = false;
    }

    if (morph.family === 'elliptical') {
      // Smooth GLSL 3D Ellipsoidal Volumetric Glow (zero hard edge; E7 is genuinely thin!)
      s.ellipsoidGroup.visible = true;
      const bScale = 1.95 + morph.bulgeFrac * 0.22;
      const qy = Math.max(0.28, 1 - morph.ellipticity * 0.78);
      const qz = Math.max(0.32, 1 - morph.ellipticity * 0.58);
      s.ellipsoidGroup.scale.set(bScale, bScale * qy, bScale * qz);
      s.ellipsoidGroup.rotation.set(0, spin * 0.25, -0.28 * morph.ellipticity);
      if (state.layers?.showHalo !== false) {
        s.globularCloud.visible = true;
        s.globularCloud.rotation.set(0, spin * 0.10, 0);
        rawLabels.push({ pos: [-1.55, 1.25, 0], text: 'กลด & กระจุกดาวทรงกลม (Halo)', color: '#fde68a', fontSize: 10, tier: 'secondary', priority: 1 });
      }
    } else if (morph.family === 'irregular') {
      // True 3D asymmetric volumetric star clouds & H II nebulae (NOT a flat plane!)
      s.irrGroup.visible = true;
      s.irrGroup.rotation.set(0, spin * 0.18, 0);
      rawLabels.push({ pos: [-0.95, 0.95, 0], text: 'เมฆดาวฤกษ์อสมมาตร & H II', color: '#f9a8d4', fontSize: 10.2, tier: 'secondary', priority: 1 });
    } else {
      // 5-slice Volumetric Galactic Disk (keeps genuine thickness even edge-on!)
      const mKey = `${morph.id}:${morph.bulgeFrac.toFixed(2)}:${Math.round(morph.armPitchDeg)}:${morph.barStrength.toFixed(2)}`;
      if (s.modelTexKey !== mKey) {
        const mc = getProceduralGalaxyCanvas(morph, 512);
        if (mc) {
          const old = s.modelDiscMat.map;
          const nt = new THREE.CanvasTexture(mc);
          nt.colorSpace = THREE.SRGBColorSpace;
          nt.anisotropy = maxAniso;
          s.modelDiscMats.forEach((m) => { m.map = nt; m.needsUpdate = true; });
          old?.dispose?.();
          s.modelTexKey = mKey;
        }
      }
      s.modelDisc.visible = Boolean(s.modelDiscMat.map);
      s.modelDisc.rotation.set(0, spin * 0.45, 0);

      // Prominent 3D Volumetric Nuclear Bulge rising warmly above & below disk!
      s.bulgeSphere.visible = true;
      const bx = 0.44 + morph.bulgeFrac * 0.72;
      const by = 0.30 + morph.bulgeFrac * 0.56;
      s.bulgeSphere.scale.set(bx, by, bx);

      // Equatorial Dark Dust Lane strictly pitch-attenuated (0 wash at 38° oblique; hugs midplane edge-on!)
      const edgeFactor = Math.pow(Math.max(0, 1 - Math.abs(cam.pitchDeg ?? 38) / 26), 2.2);
      s.dustBand.visible = edgeFactor > 0.04;
      s.dustBandMat.opacity = ((morph.id === 'Sa' || morph.id === 'S0') ? 0.62 : 0.36) * edgeFactor;

      // 3D Volumetric Central Bar (SBa, SBb, SBbc, SBc)
      const hasBar = (morph.barStrength || 0) > 0.15;
      if (hasBar) {
        s.barGlow.visible = true;
        const bLen = 0.65 + morph.barStrength * 0.88;
        s.barGlow.scale.set(bLen, 0.18 + morph.barStrength * 0.12, 0.24 + morph.barStrength * 0.14);
        s.barGlow.rotation.set(0, -(morph.barAngleDeg || 18) * DEG2RAD + spin * 0.45, 0);
        rawLabels.push({ pos: [0.65, -0.35, 0.45], text: 'คานกลาง (Bar)', color: '#fde68a', fontSize: 10, tier: 'secondary', priority: 1 });
      }

      // Spherical Stellar Halo & 90 3D Globular Clusters
      if (state.layers?.showHalo !== false) {
        s.stellarHalo.visible = true;
        s.globularCloud.visible = true;
        s.globularCloud.rotation.set(0, spin * 0.10, 0);
        rawLabels.push({ pos: [-1.18, 0.88, 0], text: 'กลด & กระจุกดาวทรงกลม (Halo)', color: '#bae6fd', fontSize: 10, tier: 'secondary', priority: 1 });
      }

      rawLabels.push({ pos: [0, by * 0.95 + 0.18, 0], text: 'ดุมกลาง (Bulge)', color: '#fef08a', fontSize: 10.2, priority: 2 });
      rawLabels.push({
        pos: [-1.35, -0.18, 0.25],
        text: morph.id === 'S0' ? 'จานเลนส์ (Disk)' : 'จาน & แขนกังหัน (Disk)',
        color: '#7dd3fc', fontSize: 10, tier: 'secondary', priority: 1
      });
      if ((morph.id === 'Sa' || morph.id === 'S0') && edgeFactor > 0.15) {
        rawLabels.push({ pos: [1.25, -0.04, 0.2], text: 'แถบฝุ่นขอบจาน (Dust Lane)', color: '#fdba74', fontSize: 9.6, tier: 'secondary', priority: 1 });
      }

      if (morph.isMilkyWay) {
        const rSun = (MILKY_WAY_SPEC.sunRadiusKpc / MILKY_WAY_SPEC.diskRadiusKpc) * 2.25;
        const ringPts = [];
        for (let i = 0; i <= 48; i += 1) {
          const a = (i / 48) * Math.PI * 2;
          ringPts.push({ x: rSun * Math.cos(a), y: 0.04, z: rSun * Math.sin(a) });
        }
        updateOrbitRibbon3D(s.orbitRibbon, ringPts, {
          width: 0.042, color: 0xfde047, tailColor: 0x38bdf8, opacity: 0.78, closed: true, cameraPos: s.camera.position
        });
        const aSun = 0.95 + spin * 0.45;
        s.sunPin.visible = true;
        s.sunPin.position.set(rSun * Math.cos(aSun), 0.08, -rSun * Math.sin(aSun));
        rawLabels.push({ pos: [rSun * Math.cos(aSun), 0.42, -rSun * Math.sin(aSun)], text: 'ดวงอาทิตย์ (8.2 kpc)', color: '#fde047', fontSize: 10.5, priority: 2 });
      }
    }

    rawLabels.push({ pos: [0, 1.98, 0], text: `${morph.labelTh} (โมเดลจำลอง)`, color: '#7dd3fc', priority: 3 });
    postDrawInset = () => drawTuningForkInset(ctx, w, h, morph, isDark, 0, state);
  } else if (sub === '1B') {
    const rotParams = { diskMass10: state.diskMass10, dmHaloMass12: state.dmHaloMass12, includeDarkMatter: state.includeDarkMatter };
    const pt = solveRotationCurvePoint({ rKpc: state.probeRKpc, ...rotParams });
    const spin = state.galaxySpinRad || 0;

    // True Differential Rotation on 4,200-star Milky Way cloud (ZERO per-frame alloc!)
    // Angle decreases in (cos, sin) -> CCW from +Y above, so trailing arms lag behind velocity vectors!
    s.galaxyDisc.visible = false;
    s.dmGalaxyStars.visible = true;
    s.dmGalaxyStars.rotation.set(0, 0, 0);
    const dmKey = `${spin.toFixed(3)}:${state.includeDarkMatter ? 1 : 0}:${(state.dmHaloMass12 || 0).toFixed(2)}:${(state.diskMass10 || 0).toFixed(1)}`;
    if (s.dmStarKey !== dmKey) {
      const posAttr = s.dmGalaxyStars.geometry.getAttribute('position');
      const posArr = s.dmStarPos;
      const nStars = s.dmStarR.length;
      const barSpeed = spin * 0.28;
      // Quantize omega across 24 radial bins for blazing speed
      const omegaBins = new Float32Array(25);
      for (let b = 0; b <= 24; b += 1) {
        omegaBins[b] = computeDifferentialAngularRate(Math.max(2, b), rotParams) * 0.032;
      }
      for (let i = 0; i < nStars; i += 1) {
        const rr = s.dmStarR[i];
        let ang;
        if (s.dmStarIsBar[i]) {
          ang = s.dmStarTheta0[i] - barSpeed;
        } else {
          const rBin = Math.min(24, Math.max(0, Math.round((rr / 2.15) * 24)));
          ang = s.dmStarTheta0[i] - spin * omegaBins[rBin];
        }
        const i3 = i * 3;
        posArr[i3] = Math.cos(ang) * rr;
        posArr[i3 + 2] = Math.sin(ang) * rr;
      }
      posAttr.needsUpdate = true;
      s.dmStarKey = dmKey;
    }
    s.dmOrbitRings.visible = true;

    s.bulgeSphere.visible = true;
    s.bulgeSphere.scale.set(0.54, 0.32, 0.54);
    s.barGlow.visible = true;
    s.barGlow.scale.set(0.88, 0.14, 0.20);
    s.barGlow.rotation.set(0, -(MILKY_WAY_SPEC.barAngleDeg || 27) * DEG2RAD + spin * 0.28, 0);

    // 5 orbiting luminous test stars with physical ω(r) = v(r)/r & cleanly tangent velocity arrows
    const testRadii = [4, 9, 14, 19, 24];
    for (let idx = 0; idx < testRadii.length; idx += 1) {
      const rKpc = testRadii[idx];
      const tp = solveRotationCurvePoint({ rKpc, ...rotParams });
      const rr = (rKpc / 24) * 2.15;
      const ang = idx * 1.24 + spin * computeDifferentialAngularRate(rKpc, rotParams) * 0.032;
      const sx = rr * Math.cos(ang);
      const sz = -rr * Math.sin(ang);
      const tm = s.tracerMeshes[idx];
      tm.visible = true;
      tm.position.set(sx, 0.08, sz);
      if (state.layers?.showVectors && idx < s.arrows.length) {
        const tx = -Math.sin(ang);
        const tz = -Math.cos(ang);
        const arrowLen = Math.min(rr * 0.72, Math.max(0.18, (tp.vTotKms / 250) * 0.44));
        setSlimArrow(s.arrows[idx], sx, 0.08, sz, tx, 0, tz, arrowLen, idx >= 2 ? 0x38bdf8 : 0xfbbf24);
      }
    }

    // Hide DM Halo completely when DM is OFF or mass = 0
    const showDmHalo = Boolean(state.layers?.showHalo !== false && state.includeDarkMatter && (state.dmHaloMass12 || 0) > 0.01);
    s.dmHalo.visible = showDmHalo;
    if (showDmHalo) {
      const haloScale = 0.88 + Math.min(0.26, (state.dmHaloMass12 || 1.2) * 0.11);
      s.dmHalo.scale.setScalar(haloScale);
      s.dmHalo.rotation.set(0, spin * 0.05, 0);
      const { glow, wireMat, nodes, eqRing } = s.dmHalo.userData;
      glow.visible = true;
      wireMat.color.setHex(0x38bdf8);
      wireMat.opacity = 0.34 + Math.min(0.18, (state.dmHaloMass12 || 1.2) * 0.07);
      if (nodes) nodes.visible = true;
      eqRing.visible = true;
    }

    const pR = Math.min(2.3, (state.probeRKpc / 24) * 2.15);
    const prRing = [];
    for (let i = 0; i <= 48; i += 1) {
      const a = (i / 48) * Math.PI * 2;
      prRing.push({ x: pR * Math.cos(a), y: 0.05, z: pR * Math.sin(a) });
    }
    updateOrbitRibbon3D(s.orbitRibbon, prRing, {
      width: 0.046, color: showDmHalo ? 0x34d399 : 0xfbbf24, tailColor: 0x38bdf8, opacity: 0.86, closed: true, cameraPos: s.camera.position
    });
    const probeAng = 0.55 + spin * computeDifferentialAngularRate(state.probeRKpc, rotParams) * 0.032;
    const pSx = pR * Math.cos(probeAng);
    const pSz = -pR * Math.sin(probeAng);
    s.sunPin.visible = true;
    s.sunPin.position.set(pSx, 0.09, pSz);
    if (state.layers?.showVectors) {
      const pLen = Math.min(pR * 0.78, Math.max(0.24, (pt.vTotKms / 250) * 0.48));
      setSlimArrow(s.arrows[5], pSx, 0.09, pSz, -Math.sin(probeAng), 0, -Math.cos(probeAng), pLen, 0x34d399);
    }
    rawLabels.push({ pos: [0, 1.92, 0], text: showDmHalo ? 'กลดสสารมืด NFW เปิด' : 'เฉพาะมวลที่มองเห็น', color: showDmHalo ? '#7dd3fc' : '#fbbf24', priority: 3 });
    rawLabels.push({ pos: [pSx + 0.14, 0.44, pSz - 0.14], text: `${Math.round(pt.vTotKms)} km/s`, color: '#6ee7b7', priority: 2 });
    postDrawInset = () => {
      drawRotMiniInset(ctx, w, h, state, isDark, 0);
      drawContextPhotoCard(ctx, w, h, 'darkMatter', { state, topOffset: 158, uiDark: isDark });
    };
  } else if (sub === '2A') {
    // Dynamic camera pullback so ALL 27 lattice nodes + vectors fit cleanly inside viewport
    const dist2A = dist * Math.max(1.06, state.latticeScaleA * 0.96);
    s.camera.position.set(
      dist2A * Math.cos(pitch) * Math.sin(yaw),
      dist2A * Math.sin(pitch),
      dist2A * Math.cos(pitch) * Math.cos(yaw)
    );
    s.camera.lookAt(0, 0.1, 0);

    const lat = solveComovingLattice({ scaleFactorA: state.latticeScaleA, h0: state.h0, observerIdx: state.observerIdx });
    lat.nodes.forEach((n, idx) => {
      const sp = s.latticeSprites[idx];
      sp.visible = true;
      sp.position.set(n.px * 0.78, n.py * 0.78 + 0.24, n.pz * 0.78);
      if (n.isObserver) {
        sp.scale.setScalar(0.58);
        sp.material.color.setHex(0xfde047);
      } else {
        const dt = Math.min(1, n.distMpc / 260);
        sp.scale.setScalar(0.36 + (1 - dt) * 0.08);
        sp.material.color.setHex(dt < 0.35 ? 0x7dd3fc : dt < 0.70 ? 0xfbbf24 : 0xfb7185);
      }
      if (state.layers?.showVectors && !n.isObserver && idx < s.arrows.length) {
        setSlimArrow(s.arrows[idx], sp.position.x, sp.position.y, sp.position.z, n.dirX, n.dirY, n.dirZ, 0.22 + n.distMpc * 0.0045, 0x38bdf8);
      }
      const p = projectWorldPt(sp.position.x, sp.position.y, sp.position.z, s.camera, viewRect, _vProj);
      if (p?.visible) lastLatticeHits3D.push({ idx: n.idx, sx: p.sx, sy: p.sy });
    });
    // Update pre-allocated 54-edge comoving lattice grid in-place
    const gPos = s.latGridGeo.getAttribute('position');
    let gi = 0;
    for (let ix = 0; ix < 3; ix += 1) {
      for (let iy = 0; iy < 3; iy += 1) {
        for (let iz = 0; iz < 3; iz += 1) {
          const i0 = ix * 9 + iy * 3 + iz;
          const p0 = s.latticeSprites[i0].position;
          if (ix < 2) { const p1 = s.latticeSprites[(ix + 1) * 9 + iy * 3 + iz].position; gPos.setXYZ(gi++, p0.x, p0.y, p0.z); gPos.setXYZ(gi++, p1.x, p1.y, p1.z); }
          if (iy < 2) { const p1 = s.latticeSprites[ix * 9 + (iy + 1) * 3 + iz].position; gPos.setXYZ(gi++, p0.x, p0.y, p0.z); gPos.setXYZ(gi++, p1.x, p1.y, p1.z); }
          if (iz < 2) { const p1 = s.latticeSprites[ix * 9 + iy * 3 + (iz + 1)].position; gPos.setXYZ(gi++, p0.x, p0.y, p0.z); gPos.setXYZ(gi++, p1.x, p1.y, p1.z); }
        }
      }
    }
    gPos.needsUpdate = true;
    s.latGrid.visible = true;

    const wPts = [];
    for (let i = 0; i <= 60; i += 1) {
      const t = i / 60;
      wPts.push({ x: -1.4 + t * 2.8, y: -1.18 + Math.sin(t * Math.PI * 8) * 0.12, z: 0 });
    }
    s.lineMain.material.color.set(lat.photon.rgbNow.css);
    updateLinePoints(s.lineMain, wPts);
    rawLabels.push({ pos: [0, 1.95, 0], text: `ผู้สังเกต: ${lat.observerLabel} • คลิกกาแล็กซีใดก็ได้`, color: '#fbbf24', priority: 3 });
  } else if (sub === '2B') {
    drawDeepFieldBg = true;
    const hb = solveHubbleRedshift({ z: state.redshiftZ, h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL });
    s.earth2BMesh.visible = true;
    s.earth2BMesh.scale.setScalar(0.78);
    s.earth2BMesh.position.set(-2.05, 0.14, 0);
    s.earth2BMesh.rotation.set(0, (state.galaxySpinRad || 0) * 0.25, 0);
    s.earthHalo.visible = true;
    s.earthHalo.scale.setScalar(0.46);
    s.earthHalo.position.copy(s.earth2BMesh.position);
    const gx = -0.82 + (hb.z / 3.0) * 2.55;
    s.latticeSprites[0].visible = true;
    s.latticeSprites[0].position.set(gx, 0.14, 0);
    s.latticeSprites[0].scale.setScalar(0.72);
    s.latticeSprites[0].material.color.setHex(0xfde68a);
    s.snBurst.visible = false;
    s.snCorona.visible = true;
    s.snCorona.scale.setScalar(0.78);
    s.snCorona.position.set(gx, 0.14, 0);
    // Faint telescope sightline connecting Earth & host galaxy
    s.lineAux.material.color.setHex(0x7dd3fc);
    s.lineAux.material.opacity = 0.36;
    updateLinePoints(s.lineAux, [{ x: -1.86, y: 0.14, z: 0 }, { x: gx, y: 0.14, z: 0 }]);
    const wPts = [];
    const cyc = Math.max(2.5, Math.round(5.0 / (1 + hb.z * 0.6)));
    for (let i = 0; i <= 220; i += 1) {
      const t = i / 220;
      wPts.push({ x: -1.80 + t * (gx + 1.80), y: 0.14 + Math.sin(t * Math.PI * 2 * cyc) * 0.10, z: 0 });
    }
    s.lineMain.material.color.set(wavelengthToRgb(Math.min(760, 460 * (1 + hb.z * 0.55))).css);
    updateLinePoints(s.lineMain, wPts);
    rawLabels.push({ pos: [-2.05, -0.44, 0], text: 'โลก', priority: 2 });
    rawLabels.push({ pos: [gx, 0.88, 0], text: `SN Ia (z=${hb.z.toFixed(2)})`, color: '#fb7185', priority: 3 });
    postDrawInset = () => drawSpectrumInset(ctx, w, h, hb.z, isDark, 0, state);
  } else if (sub === '3A') {
    const ep = solveCosmicEpoch(state.logTimeSec);
    if (s.bellCacheKey !== 'bell-v2') {
      const pos = s.bellGeo.getAttribute('position');
      const col = s.bellGeo.getAttribute('color');
      for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const f = Math.max(0, Math.min(1, (x + 1.95) / 3.9));
        const rTarget = solveCosmicEpoch(-36 + f * (17.65 + 36)).scaleBellR * 1.12;
        const y = pos.getY(i); const z = pos.getZ(i);
        const rn = Math.hypot(y, z) || 1;
        pos.setY(i, (y / rn) * rTarget);
        pos.setZ(i, (z / rn) * rTarget);
        // Epoch color ramp: Inflation violet-white -> Recombination amber -> Dark Ages indigo -> Present cyan-emerald
        let cr; let cg; let cb;
        if (f < 0.18) { const u = f / 0.18; cr = 0.85 - 0.18 * u; cg = 0.80 - 0.22 * u; cb = 1.0; }
        else if (f < 0.42) { const u = (f - 0.18) / 0.24; cr = 0.67 + 0.31 * u; cg = 0.58 + 0.16 * u; cb = 1.0 - 0.72 * u; }
        else if (f < 0.65) { const u = (f - 0.42) / 0.23; cr = 0.98 - 0.82 * u; cg = 0.74 - 0.42 * u; cb = 0.28 + 0.44 * u; }
        else { const u = (f - 0.65) / 0.35; cr = 0.16 + 0.14 * u; cg = 0.32 + 0.48 * u; cb = 0.72 + 0.22 * u; }
        col.setXYZ(i, cr, cg, cb);
      }
      pos.needsUpdate = true;
      col.needsUpdate = true;
      s.bellGeo.computeVertexNormals();
      s.bellCacheKey = 'bell-v2';
    }
    const bellX0 = -2.25;
    const bellLen = 3.65;
    s.bellMesh.visible = true;
    s.bellMesh.position.set(bellX0 + bellLen * 0.5, 0.38, 0);
    s.cosmicWebPoints.visible = true;
    s.cosmicWebPoints.position.set(-0.10, 0.38, 0);
    s.bigBangBurst.visible = true;
    s.bigBangBurst.position.set(bellX0, 0.38, 0);
    const recF = (COSMIC_EPOCHS[3].logEnd + 36) / (17.65 + 36);
    s.recRing.visible = true; s.recRing.position.set(bellX0 + recF * bellLen, 0.38, 0);
    s.recRing.scale.setScalar(solveCosmicEpoch(COSMIC_EPOCHS[3].logEnd).scaleBellR * 1.02);
    s.cursorRing.visible = true; s.cursorRing.position.set(bellX0 + ep.frac * bellLen, 0.38, 0);
    s.cursorRing.scale.setScalar(ep.scaleBellR * 1.02);
    rawLabels.push({ pos: [bellX0, -0.35, 0], text: 'บิกแบง', color: '#e0e7ff', fontSize: 10, priority: 2 });
    rawLabels.push({ pos: [bellX0 + bellLen, 1.65, 0], text: '13.8 พันล้านปี', color: '#6ee7b7', fontSize: 10, priority: 2 });
    rawLabels.push({ pos: [s.cursorRing.position.x, 1.72, 0], text: ep.epoch.nameTh, color: ep.epoch.color, priority: 3 });
  } else if (sub === '3B') {
    const cmb = solveCmbBlackbody({ z: state.cmbZ, includeDipole: state.includeDipole });
    ensureCmbTextureAsync(cmb.includeDipole);
    const dist3B = dist * 1.24;
    s.camera.position.set(
      dist3B * Math.cos(pitch) * Math.sin(yaw),
      dist3B * Math.sin(pitch) - 0.22,
      dist3B * Math.cos(pitch) * Math.cos(yaw)
    );
    s.camera.lookAt(0, -0.22, 0);
    s.cmbSphere.visible = true;
    s.cmbSphere.scale.setScalar(0.84);
    s.cmbSphere.position.set(0, 0.14, 0);
    s.cmbSphere.rotation.set(0.18, state.galaxySpinRad * 0.25, 0);
    rawLabels.push({ pos: [0, 2.08, 0], text: cmb.includeDipole ? 'ทรงกลม CMB + ไดโพล (±3.36 mK)' : 'ทรงกลม CMB (แบบจำลองตามข้อมูล Planck/WMAP)', color: '#7dd3fc', priority: 3 });
    postDrawInset = () => {
      drawCmbColorbar(ctx, w, h, cmb.includeDipole, state);
      drawBlackbodyInset(ctx, w, h, cmb, isDark, 0, state);
    };
  } else if (sub === '4A') {
    const cs = solveCosmologyState({ h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL });
    const kSign = cs.curvatureType === 'closed' ? 1 : cs.curvatureType === 'open' ? -1 : 0;
    const evalY = (vx, vz) => (kSign === 1 ? 0.78 - (vx * vx + vz * vz) * 0.22 : kSign === -1 ? (vx * vx - vz * vz) * 0.16 + 0.24 : 0.20);
    const key = `mani-v3:${kSign}`;
    if (s.maniCacheKey !== key) {
      const pos = s.maniGeo.getAttribute('position');
      for (let i = 0; i < pos.count; i += 1) {
        pos.setY(i, evalY(pos.getX(i), pos.getZ(i)));
      }
      pos.needsUpdate = true;
      s.maniGeo.computeVertexNormals();
      s.maniCacheKey = key;
    }
    const maniColor = kSign > 0 ? 0xfb7185 : kSign < 0 ? 0x34d399 : 0x38bdf8;
    s.maniMesh.visible = true;
    s.maniMesh.material.color.setHex(maniColor);
    s.maniFillMesh.visible = true;
    s.maniFillMesh.material.color.setHex(maniColor);

    // Dense surface-hugging geodesic laser triangle via luminous Engine v4.0 ribbon!
    const verts = [{ x: 0, z: -1.05 }, { x: -1.02, z: 0.78 }, { x: 1.02, z: 0.78 }];
    const triPts = [];
    for (let e = 0; e < 3; e += 1) {
      const a = verts[e]; const b = verts[(e + 1) % 3];
      for (let k = 0; k < 20; k += 1) {
        const t = k / 20;
        const vx = a.x + (b.x - a.x) * t;
        const vz = a.z + (b.z - a.z) * t;
        triPts.push({ x: vx, y: evalY(vx, vz) + 0.052, z: vz });
      }
    }
    updateOrbitRibbon3D(s.orbitRibbon, triPts, {
      width: 0.044, color: 0xfde047, tailColor: 0x38bdf8, opacity: 0.94, closed: true, cameraPos: s.camera.position
    });
    verts.forEach((vt, idx) => {
      const b = s.beaconSprites[idx];
      b.visible = true;
      b.position.set(vt.x, evalY(vt.x, vt.z) + 0.06, vt.z);
    });
    rawLabels.push({ pos: [0, 1.94, 0], text: `${cs.curvatureLabelTh} • Σθ ≈ ${cs.triangleSumDeg.toFixed(1)}°`, color: '#7dd3fc', priority: 3 });
    postDrawInset = () => {
      drawOmegaBreakdownInset(ctx, w, h, cs, isDark, 0, state);
      drawContextPhotoCard(ctx, w, h, 'friedmann', { state, topOffset: 128, uiDark: isDark });
    };
  } else {
    const cs = solveCosmologyState({ h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL });
    const hist = integrateScaleFactorHistory({ h0: state.h0, omegaM: state.omegaM, omegaL: state.omegaL, tSpanFutureGyr: 22, steps: 96 });
    const idx = Math.min(hist.points.length - 1, Math.max(0, Math.floor((state.cosmicTimeFrac || 0.35) * (hist.points.length - 1))));
    const curPt = hist.points[idx] || { tGyr: hist.t0Gyr, a: 1.0 };
    const sc = Math.max(0.38, Math.min(1.50, curPt.a));
    s.boxMesh.visible = true;
    s.boxMesh.scale.setScalar(sc);
    s.boxMesh.material.color.setHex(cs.fate === 'big-crunch' ? 0xfb7185 : 0x38bdf8);
    let gi = 0;
    const isContracting = idx > 0 && curPt.a < hist.points[idx - 1].a;
    for (const dx of [-0.62, 0.62]) for (const dy of [-0.62, 0.62]) for (const dz of [-0.62, 0.62]) {
      const m = s.latticeMeshes[gi];
      m.visible = true; m.position.set(dx * sc, dy * sc, dz * sc); m.scale.setScalar(0.68); m.material.color.setHex(0xfde68a);
      if (state.layers?.showVectors && gi < s.arrows.length) {
        const sgn = isContracting ? -1 : 1;
        setSlimArrow(s.arrows[gi], m.position.x, m.position.y, m.position.z, dx * sgn, dy * sgn, dz * sgn, 0.34, isContracting ? 0xfb7185 : 0x34d399);
      }
      gi += 1;
    }
    rawLabels.push({ pos: [0, sc + 0.62, 0], text: `${cs.fateLabelTh} (a=${curPt.a.toFixed(2)})`, color: '#7dd3fc', priority: 3 });
    postDrawInset = () => drawOmegaBreakdownInset(ctx, w, h, cs, isDark, 0, state);
  }

  withSceneEnvironment(s.scene, renderer, () => {
    renderer.clear();
    renderer.render(s.scene, s.camera);
  }, { isDark: true, preset: 'studio', toneMapping: DIORAMA_TONE_MAPPING, toneExposure: DIORAMA_TONE_EXPOSURE });

  // ALWAYS render Deep-Space Observatory Backdrop (in BOTH Dark & Light UI modes!)
  drawBackdrop(ctx, w, h, true);
  if (drawDeepFieldBg) {
    const dfImg = getAstroImage('deepField', () => redrawCb?.());
    if (dfImg) {
      ctx.save();
      ctx.globalAlpha = 0.48;
      ctx.drawImage(dfImg, 0, 0, w, h);
      ctx.restore();
      const vig = ctx.createRadialGradient(w * 0.45, h * 0.52, Math.min(w, h) * 0.12, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.65);
      vig.addColorStop(0, 'rgba(4,8,20,0.16)');
      vig.addColorStop(1, 'rgba(4,8,20,0.82)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }
  }
  ctx.drawImage(renderer.domElement, 0, 0, w, h);

  const projected = rawLabels
    .map((lb) => {
      const p = projectWorldPt(lb.pos[0], lb.pos[1], lb.pos[2], s.camera, viewRect, _vProj);
      if (!p?.visible) return null;
      if (sub === '1A') {
        const dx = p.sx - w * 0.45;
        const dy = p.sy - h * 0.50;
        const norm = Math.hypot(dx, dy) || 1;
        // Offset structural callout badges slightly outward with thin leader line to exact 3D anchor
        const isTitle = (lb.priority ?? 1) >= 3;
        return {
          ...lb,
          anchorX: p.sx,
          anchorY: p.sy,
          x: isTitle ? p.sx : p.sx + (dx / norm) * 18,
          y: isTitle ? p.sy : p.sy + (dy / norm) * 14
        };
      }
      return { ...lb, x: p.sx, y: p.sy };
    })
    .filter(Boolean);
  drawProjectedLabels(ctx, projected, w, h, state, sub === '1A');
  postDrawInset?.();
  return { fellBack: false };
}

export function disposeCosmology3D() {
  if (!sceneState) return;
  try {
    disposeAstroTextures();
    cmbRealDipoleTex?.dispose?.();
    cmbRealDipoleTex = null;
    cmbRealDipoleKey = '';
    sceneState.alphaMap?.dispose?.();
    sceneState.dustTex?.dispose?.();
    sceneState.cmbMat?.map?.dispose?.();
    sceneState.scene.traverse((obj) => {
      obj.geometry?.dispose?.();
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m?.dispose?.());
      else obj.material?.dispose?.();
    });
  } catch { /* ignore */ }
  sceneState = null;
  cmbTexStage = 0;
}
