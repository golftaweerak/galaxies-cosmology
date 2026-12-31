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
  solveRotationCurvePoint
} from '../core/physics-galaxies.js?v=1';
import {
  wavelengthToRgb,
  solveHubbleRedshift,
  solveComovingLattice
} from '../core/physics-hubble.js?v=1';
import {
  COSMIC_EPOCHS,
  solveCosmologyState,
  integrateScaleFactorHistory,
  solveCosmicEpoch,
  solveCmbBlackbody,
  evaluateCmbAnisotropyField
} from '../core/physics-cosmology.js?v=1';
import {
  drawCleanLabel,
  labelCollisionGuard,
  measureCleanLabel
} from '../../share/canvas-labels.js?v=13';
import { getActiveParamSubview } from '../core/scenarios.js?v=1';
import {
  ASTRO_IMAGE_MANIFEST,
  getAstroImage,
  getAstroTexture,
  disposeAstroTextures,
  buildCmbCompositeCanvas
} from './astro-assets.js?v=1';
import { getProceduralGalaxyCanvas } from './galaxy-model.js?v=1';
import {
  drawBackdrop,
  drawRotMiniInset,
  drawTuningForkInset,
  drawSpectrumInset,
  drawBlackbodyInset,
  drawCmbColorbar,
  drawOmegaBreakdownInset,
  resetGcOverlayRects,
  recordGcOverlayRect
} from './diagram-2d.js?v=1';

const FONT_FAMILY = "'Sarabun', 'Kanit', 'Noto Sans Thai', sans-serif";
const CMB_DB_NAME = 'ggie_cmb_tex_v1';
const CMB_STORE = 'textures';
const MAX_STARS = 900;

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
  const t = Math.max(0, Math.min(1, 0.5 + 0.5 * norm));
  let r; let g; let b;
  if (t < 0.35) { const u = t / 0.35; r = 12 + u * 26; g = 42 + u * 112; b = 138 + u * 92; }
  else if (t < 0.65) { const u = (t - 0.35) / 0.3; r = 38 + u * 204; g = 154 + u * 84; b = 230 - u * 112; }
  else { const u = (t - 0.65) / 0.35; r = 242 + u * 6; g = 238 - u * 158; b = 118 - u * 96; }
  return [Math.round(r), Math.round(g), Math.round(b)];
}

function bakeCmbCanvas(w, h, includeDipole) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const img = ctx.createImageData(w, h);
  for (let py = 0; py < h; py += 1) {
    const lat = (0.5 - py / Math.max(1, h - 1)) * Math.PI;
    for (let px = 0; px < w; px += 1) {
      const lon = (px / Math.max(1, w - 1)) * Math.PI * 2 - Math.PI;
      const { norm } = evaluateCmbAnisotropyField(lon, lat, { includeDipole });
      const [r, g, b] = getCmbColorRgb(norm);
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
  const onAssetReady = () => redrawCb?.();

  // ALWAYS pass real WMAP CMB through pole-smoothing composite (ZERO north-pole starburst pinch!)
  const realCmbImg = getAstroImage('cmb', onAssetReady);
  if (realCmbImg) {
    const dKey = includeDipole ? 'real-dipole' : 'real-aniso';
    if (cmbRealDipoleKey !== dKey || !cmbRealDipoleTex) {
      const old = cmbRealDipoleTex;
      const comp = buildCmbCompositeCanvas(realCmbImg, includeDipole, 1024, 512);
      if (comp) {
        cmbRealDipoleTex = new THREE.CanvasTexture(comp);
        cmbRealDipoleTex.colorSpace = THREE.SRGBColorSpace;
        cmbRealDipoleKey = dKey;
        old?.dispose?.();
      }
    }
    if (cmbRealDipoleTex && sceneState.cmbMat.map !== cmbRealDipoleTex) {
      sceneState.cmbMat.map = cmbRealDipoleTex;
      sceneState.cmbMat.needsUpdate = true;
    }
    return;
  }

  // Graceful Two-Stage procedural + IndexedDB fallback while real WebP decodes
  const dKey = includeDipole ? 'dipole' : 'aniso';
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
      if (!sceneState || cmbTexDipoleKey !== dKey || cmbRealDipoleTex) return;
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
      if (!sceneState || cmbTexDipoleKey !== dKey || cmbRealDipoleTex) return;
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
    sp.scale.setScalar(0.13);
    tg.add(core, sp);
    tg.visible = false;
    root.add(tg);
    tracerMeshes.push(tg);
  }

  // Pre-allocated star particle cloud (halo stars / volumetric depth)
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(MAX_STARS * 3);
  const starCol = new Float32Array(MAX_STARS * 3);
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  const starMat = new THREE.PointsMaterial({
    size: 0.14,
    vertexColors: true,
    map: getGlowDotTexture() || null,
    alphaTest: 0.02,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const stars = new THREE.Points(starGeo, starMat);

  // Smooth GLSL volumetric indigo/violet NFW Dark Matter Halo (Mode 1B — unmistakably visible, soft-edged!)
  const dmHalo = new THREE.Mesh(
    new THREE.SphereGeometry(2.68, 36, 24),
    createSoftVolumetricGlowMaterial(THREE, 0x6366f1, 1.45, 0.56)
  );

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

  // 27-node Co-moving lattice pool (Mode 2A)
  const latticeMeshes = [];
  const latGeo = new THREE.SphereGeometry(0.11, 14, 10);
  for (let i = 0; i < 27; i += 1) {
    const m = new THREE.Mesh(latGeo, new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.32 }));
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

  // Pre-allocated Curved Spatial Manifold (Mode 4A — framed comfortably above HUD)
  const maniGeo = new THREE.PlaneGeometry(3.4, 3.4, 28, 28);
  maniGeo.rotateX(-Math.PI * 0.5);
  const maniMesh = new THREE.Mesh(
    maniGeo,
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.78, depthWrite: false })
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
  const lineMain = createLinePool(140, 0x38bdf8);
  const lineAux = createLinePool(96, 0xfbbf24);

  root.add(galaxyDisc, modelDisc, bulgeSphere, dustBand, barGlow, stellarHalo, globularCloud, irrGroup, hubbleBillboard, ellipsoidGroup, stars, dmHalo, sunPin, earthHalo, snBurst, latGrid, bellMesh, cosmicWebPoints, recRing, cursorRing, bigBangBurst, cmbSphere, maniMesh, boxMesh, lineMain, lineAux);

  sceneState = {
    scene, camera, root,
    galaxyDisc, galaxyDiscMat, galaxyDiscMats, modelDisc, modelDiscMat, modelDiscMats, modelTexKey: '',
    bulgeSphere, dustBand, dustBandMat, dustTex, barGlow, stellarHalo, globularCloud, irrGroup,
    hubbleBillboard, hubbleBillboardMat, ellipsoidGroup, tracerMeshes, alphaMap,
    stars, starGeo, starPos, starCol, starMat, starCacheKey: '',
    dmHalo, sunPin, earthHalo, snBurst, latGrid, latGridGeo, latticeMeshes,
    bellMesh, bellGeo, bellCacheKey: '', cosmicWebPoints, recRing, cursorRing, bigBangBurst,
    cmbSphere, cmbMat,
    maniMesh, maniGeo, maniCacheKey: '',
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
  s.dmHalo.visible = false;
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
  s.boxMesh.visible = false;
  s.lineMain.visible = false;
  s.lineAux.visible = false;
  s.latticeMeshes.forEach((m) => { m.visible = false; });
  s.arrows.forEach((a) => { a.visible = false; });
}

function drawProjectedLabels(ctx, labels, w, h, state) {
  if (!state.layers?.showLabels || !labels.length) return;
  const avoid = state._hudAvoidRects || [];
  const measured = labels.map((it) => {
    const m = measureCleanLabel(ctx, it.text, { fontSize: it.fontSize || 11.5, weight: String(it.fontWeight || 600) });
    return {
      ...it,
      sx: it.x, sy: it.y, w: m.w, h: m.h,
      color: it.color || '#f1f5f9',
      opts: { align: 'center' }
    };
  });
  const labelBounds = { minX: 12, maxX: Math.max(132, w - 12), minY: 60, maxY: Math.max(132, h - 66) };
  const safe = labelCollisionGuard(measured, labelBounds, { minGap: 4, avoidRects: avoid, dropSecondaryOnOverlap: true });
  for (const lb of safe) {
    drawCleanLabel(ctx, lb.text, lb.sx, lb.sy, labelBounds, {
      isDark: true, color: lb.color, haloColor: '#040814e0',
      fontSize: lb.fontSize || 11.5, weight: String(lb.fontWeight || 600), family: FONT_FAMILY, align: 'center'
    });
    recordGcOverlayRect({ kind: 'label', text: lb.text, x: lb.sx - lb.w * 0.5, y: lb.sy - lb.h * 0.5, w: lb.w, h: lb.h, priority: lb.priority ?? 1 });
  }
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
    s.stars.visible = false;
    const spin = state.galaxySpinRad || 0;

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
        rawLabels.push({ pos: [-1.58, 1.22, 0], text: 'กลด & กระจุกดาวทรงกลม (Halo)', color: '#bae6fd', fontSize: 10, tier: 'secondary', priority: 1 });
      }

      rawLabels.push({ pos: [0, by * 0.95 + 0.18, 0], text: 'ดุมกลาง (Bulge)', color: '#fef08a', fontSize: 10.2, priority: 2 });
      rawLabels.push({
        pos: [-1.92, -0.24, 0],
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
        updateLinePoints(s.lineAux, ringPts);
        const aSun = 0.95 + spin * 0.45;
        s.sunPin.visible = true;
        s.sunPin.position.set(rSun * Math.cos(aSun), 0.08, -rSun * Math.sin(aSun));
        rawLabels.push({ pos: [rSun * Math.cos(aSun), 0.42, -rSun * Math.sin(aSun)], text: 'ดวงอาทิตย์ (8.2 kpc)', color: '#fde047', fontSize: 10.5, priority: 2 });
      }
    }

    rawLabels.push({ pos: [0, 1.98, 0], text: `${morph.labelTh} (โมเดลจำลอง)`, color: '#7dd3fc', priority: 3 });
    postDrawInset = () => drawTuningForkInset(ctx, w, h, morph, true, 0, state);
  } else if (sub === '1B') {
    const pt = solveRotationCurvePoint({ rKpc: state.probeRKpc, diskMass10: state.diskMass10, dmHaloMass12: state.dmHaloMass12, includeDarkMatter: state.includeDarkMatter });
    const tex = getAstroTexture('SBbc', THREE, () => redrawCb?.());
    const spin = state.galaxySpinRad || 0;
    if (tex) {
      tex.anisotropy = maxAniso;
      if (s.galaxyDiscMat.map !== tex) {
        s.galaxyDiscMats.forEach((m) => { m.map = tex; m.needsUpdate = true; });
      }
      s.galaxyDisc.visible = true;
      s.galaxyDisc.scale.setScalar(1.0);
      s.galaxyDisc.rotation.set(0, spin * (state.includeDarkMatter ? 0.38 : 0.18), 0);
    }
    // Genuine 3D Milky Way nuclear bulge (ZERO white globular dots over Spitzer plate & ZERO flat brown wash!)
    s.bulgeSphere.visible = true;
    s.bulgeSphere.scale.set(0.76, 0.50, 0.76);
    const edge1B = Math.pow(Math.max(0, 1 - Math.abs(cam.pitchDeg ?? 38) / 24), 2.2);
    s.dustBand.visible = edge1B > 0.06;
    s.dustBandMat.opacity = 0.32 * edge1B;
    s.globularCloud.visible = false;
    s.stars.visible = false;

    // 6 refined luminous glowing star sprites orbiting at physical ω(r) = v(r)/r
    for (let idx = 0; idx < 6; idx += 1) {
      const rKpc = 4 + idx * 4;
      const tp = solveRotationCurvePoint({ rKpc, diskMass10: state.diskMass10, dmHaloMass12: state.dmHaloMass12, includeDarkMatter: state.includeDarkMatter });
      const rr = (rKpc / 24) * 2.15;
      const ang = idx * 1.05 + spin * (tp.vTotKms / Math.max(4, rKpc)) * 0.032;
      const tm = s.tracerMeshes[idx];
      tm.visible = true;
      tm.position.set(rr * Math.cos(ang), 0.07, -rr * Math.sin(ang));
    }
    if (state.includeDarkMatter && state.layers?.showHalo !== false) s.dmHalo.visible = true;
    const pR = Math.min(2.3, (state.probeRKpc / 24) * 2.1);
    const prRing = [];
    for (let i = 0; i <= 48; i += 1) {
      const a = (i / 48) * Math.PI * 2;
      prRing.push({ x: pR * Math.cos(a), y: 0.05, z: pR * Math.sin(a) });
    }
    updateLinePoints(s.lineAux, prRing);
    s.sunPin.visible = true;
    s.sunPin.position.set(pR, 0.09, 0);
    if (state.layers?.showVectors) {
      setSlimArrow(s.arrows[0], pR, 0.09, 0, 0, 0, -1, Math.max(0.35, pt.vTotKms / 240), 0x34d399);
    }
    rawLabels.push({ pos: [0, 1.65, 0], text: state.includeDarkMatter ? 'กลดสสารมืด NFW เปิด' : 'เฉพาะมวลที่มองเห็น', color: state.includeDarkMatter ? '#7dd3fc' : '#fbbf24', priority: 3 });
    rawLabels.push({ pos: [pR + 0.18, 0.62, -0.28], text: `${Math.round(pt.vTotKms)} km/s`, color: '#6ee7b7', priority: 2 });
    postDrawInset = () => drawRotMiniInset(ctx, w, h, state, true, 0);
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
      const m = s.latticeMeshes[idx];
      m.visible = true;
      m.position.set(n.px * 0.78, n.py * 0.78 + 0.24, n.pz * 0.78);
      m.scale.setScalar(n.isObserver ? 1.45 : 0.85);
      m.material.color.setHex(n.isObserver ? 0xfbbf24 : 0x38bdf8);
      if (state.layers?.showVectors && !n.isObserver && idx < s.arrows.length) {
        setSlimArrow(s.arrows[idx], m.position.x, m.position.y, m.position.z, n.dirX, n.dirY, n.dirZ, 0.22 + n.distMpc * 0.0045, 0x38bdf8);
      }
      const p = projectWorldPt(m.position.x, m.position.y, m.position.z, s.camera, viewRect, _vProj);
      if (p?.visible) lastLatticeHits3D.push({ idx: n.idx, sx: p.sx, sy: p.sy });
    });
    // Update pre-allocated 54-edge comoving lattice grid in-place
    const gPos = s.latGridGeo.getAttribute('position');
    let gi = 0;
    for (let ix = 0; ix < 3; ix += 1) {
      for (let iy = 0; iy < 3; iy += 1) {
        for (let iz = 0; iz < 3; iz += 1) {
          const i0 = ix * 9 + iy * 3 + iz;
          const p0 = s.latticeMeshes[i0].position;
          if (ix < 2) { const p1 = s.latticeMeshes[(ix + 1) * 9 + iy * 3 + iz].position; gPos.setXYZ(gi++, p0.x, p0.y, p0.z); gPos.setXYZ(gi++, p1.x, p1.y, p1.z); }
          if (iy < 2) { const p1 = s.latticeMeshes[ix * 9 + (iy + 1) * 3 + iz].position; gPos.setXYZ(gi++, p0.x, p0.y, p0.z); gPos.setXYZ(gi++, p1.x, p1.y, p1.z); }
          if (iz < 2) { const p1 = s.latticeMeshes[ix * 9 + iy * 3 + (iz + 1)].position; gPos.setXYZ(gi++, p0.x, p0.y, p0.z); gPos.setXYZ(gi++, p1.x, p1.y, p1.z); }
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
    s.latticeMeshes[0].visible = true; s.latticeMeshes[0].position.set(-1.95, 0.15, 0); s.latticeMeshes[0].scale.setScalar(1.35); s.latticeMeshes[0].material.color.setHex(0x0ea5e9);
    s.earthHalo.visible = true; s.earthHalo.position.copy(s.latticeMeshes[0].position);
    const gx = -0.85 + (hb.z / 3.0) * 2.65;
    s.latticeMeshes[1].visible = true; s.latticeMeshes[1].position.set(gx, 0.15, 0); s.latticeMeshes[1].scale.setScalar(0.85); s.latticeMeshes[1].material.color.setHex(0xfffbeb);
    s.snBurst.visible = true; s.snBurst.position.copy(s.latticeMeshes[1].position);
    const wPts = [];
    const cyc = Math.max(3, Math.round(12 / (1 + hb.z * 0.7)));
    for (let i = 0; i <= 100; i += 1) {
      const t = i / 100;
      wPts.push({ x: -1.95 + t * (gx + 1.95), y: 0.15 + Math.sin(t * Math.PI * 2 * cyc) * 0.14, z: 0 });
    }
    s.lineMain.material.color.set(wavelengthToRgb(Math.min(760, 460 * (1 + hb.z * 0.55))).css);
    updateLinePoints(s.lineMain, wPts);
    rawLabels.push({ pos: [-1.95, -0.45, 0], text: 'โลก', priority: 2 });
    rawLabels.push({ pos: [gx, 0.68, 0], text: `SN Ia (z=${hb.z.toFixed(2)})`, color: '#fb7185', priority: 3 });
    postDrawInset = () => drawSpectrumInset(ctx, w, h, hb.z, true, 0, state);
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
    s.cmbSphere.visible = true;
    s.cmbSphere.rotation.set(0.18, state.galaxySpinRad * 0.25, 0);
    rawLabels.push({ pos: [0, 2.25, 0], text: cmb.includeDipole ? 'แผนที่จริง CMB + ขั้วคู่ (Dipole ±3.36 mK)' : 'แผนที่จริง NASA WMAP CMB (±200 μK)', color: '#7dd3fc', priority: 3 });
    postDrawInset = () => {
      drawCmbColorbar(ctx, w, h, cmb.includeDipole, state);
      drawBlackbodyInset(ctx, w, h, cmb, true, 0, state);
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
    s.maniMesh.visible = true;
    s.maniMesh.material.color.setHex(kSign > 0 ? 0xfb7185 : kSign < 0 ? 0x34d399 : 0x38bdf8);

    // Dense surface-hugging geodesic triangle (24 segments per edge = 73 pts — ZERO floating chords!)
    const verts = [{ x: 0, z: -1.05 }, { x: -1.02, z: 0.78 }, { x: 1.02, z: 0.78 }];
    const triPts = [];
    for (let e = 0; e < 3; e += 1) {
      const a = verts[e]; const b = verts[(e + 1) % 3];
      for (let k = 0; k < 24; k += 1) {
        const t = k / 24;
        const vx = a.x + (b.x - a.x) * t;
        const vz = a.z + (b.z - a.z) * t;
        triPts.push({ x: vx, y: evalY(vx, vz) + 0.045, z: vz });
      }
    }
    triPts.push({ x: verts[0].x, y: evalY(verts[0].x, verts[0].z) + 0.045, z: verts[0].z });
    updateLinePoints(s.lineAux, triPts);
    verts.forEach((vt, idx) => {
      const m = s.latticeMeshes[idx];
      m.visible = true;
      m.position.set(vt.x, evalY(vt.x, vt.z) + 0.055, vt.z);
      m.scale.setScalar(0.55);
      m.material.color.setHex(0xfde047);
    });
    rawLabels.push({ pos: [0, 1.38, 0], text: `${cs.curvatureLabelTh} • Σθ≈${cs.triangleSumDeg.toFixed(1)}°`, color: '#7dd3fc', priority: 3 });
    postDrawInset = () => drawOmegaBreakdownInset(ctx, w, h, cs, true, 0, state);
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
    postDrawInset = () => drawOmegaBreakdownInset(ctx, w, h, cs, true, 0, state);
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
      return p?.visible ? { ...lb, x: p.sx, y: p.sy } : null;
    })
    .filter(Boolean);
  drawProjectedLabels(ctx, projected, w, h, state);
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
