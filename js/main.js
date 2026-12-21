import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORKS, WINGS, img, source } from './works.js?v=34';
import { Sound } from './audio.js?v=34';
import { damaskTexture, carving, REPEAT } from './ornament.js?v=34';

const $ = s => document.querySelector(s);
const body = document.body;
const TAU = Math.PI * 2;
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = THREE.MathUtils.clamp;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrap = a => a - TAU * Math.floor((a + Math.PI) / TAU);          // to (-π, π]
const nearest = (target, from) => from + wrap(target - from);           // equivalent angle closest to `from`
const P = (th, r, y = 0) => new THREE.Vector3(Math.sin(th) * r, y, -Math.cos(th) * r);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ───────────────────────── Renderer ───────────────────────── */
const canvas = $('#scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  $('#ld-cap').textContent = 'Your browser could not start WebGL, so the gallery cannot open here.';
  throw e;
}
// phones and tablets get a lighter renderer: fewer pixels, less multisampling, a smaller reflection
const MOBILE = /[?&]mobile\b/.test(location.search) || matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
const DPR = Math.min(devicePixelRatio, MOBILE ? 1.7 : 2);
const REFL = MOBILE ? .35 : .5;
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.NeutralToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050507);
const camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, .05, 160);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;

/* ───────────────────────── Layout ───────────────────────── */
// A ring-shaped hallway. Paintings hang on both walls; you walk down the middle.
// phones get a lower, more intimate hall with the art hung a little closer, so paintings fill the frame
const H = MOBILE ? 4.9 : 6.2, EYE = 1.64, GAP = MOBILE ? 1.55 : 2.2, WING_SLOT = 4.8, CW = 7.4;
const ROPE = .95;                                                  // rope distance from each wall
const WALL_AMB = .82;

const PROFILES = {
  gilt: [[0,0,.5],[0,.3,.7],[.03,.36,1.05],[.06,.33,.75],[.085,.37,.95],[.12,.43,.62],[.18,.53,.55],[.24,.65,.62],[.3,.77,.75],
    [.36,.87,.92],[.42,.95,1.05],[.48,.99,1.15],[.54,1,1.2],[.6,.98,1.12],[.66,.92,1],[.72,.84,.82],[.78,.78,.7],[.84,.76,.76],
    [.88,.8,.98],[.92,.82,1.08],[.96,.78,.95],[1,.68,.75],[1,0,.45]],
  light: [[0,0,.6],[0,.3,.8],[.04,.37,1.05],[.08,.34,.8],[.12,.42,.9],[.2,.52,.85],[.3,.57,.95],[.6,.6,1],[.7,.62,.95],
    [.74,.67,1.1],[.78,.62,.8],[.82,.67,1.1],[.86,.62,.8],[.92,.7,1.1],[.97,.65,.9],[1,.55,.7],[1,0,.45]],
  ebony: [[.12,.6,1],[.2,.76,1],[.3,.88,1.1],[.45,.96,1.2],[.6,.96,1.15],[.75,.9,1.05],[.88,.86,1],[.95,.8,.9],[1,.7,.8],[1,0,.6]],
  lip: [[0,0,.7],[0,.5,.9],[.04,.6,1.15],[.09,.56,.9],[.12,.61,1]],
  thin: [[0,0,.6],[0,.75,.85],[.15,1,1.1],[.85,1,1.1],[1,.86,.9],[1,0,.6]],
  liner: [[0,0,1],[0,.25,.9],[.25,.55,1],[1,.62,1],[1,0,.8]],
  mat: [[0,0,.8],[0,.2,.95],[.04,.4,1.05],[1,.4,1],[1,0,.8]],
};
const FRAMES = {
  gilt:     { t: .2, d: .115,   parts: [['gilt', 'gold']] },
  light:    { t: .14, d: .085, parts: [['light', 'paleGold']], liner: .045 },
  dark:     { t: .165, d: .1, parts: [['lip', 'gold'], ['ebony', 'ebony']] },
  thin:     { t: .045, d: .055, parts: [['thin', 'black']] },
  thinGold: { t: .055, d: .06, parts: [['thin', 'gold']] },
};

function dims(w) {
  // the real size sets how large it hangs; the picture itself sets the proportions, so nothing is ever stretched
  const [h, wd] = w.size, [x0, y0, x1, y1] = w.crop || [0, 0, 1, 1];
  const S = clamp(.95 + .0032 * Math.sqrt(h * wd), 1.0, 2.5), a = w.px[0] * (x1 - x0) / (w.px[1] * (y1 - y0));
  return { S, dw: S * Math.sqrt(a), dh: S / Math.sqrt(a) };
}

// build the works for each wing and split them between the two walls
const wingData = WINGS.map(wing => {
  const list = WORKS.filter(w => w.wing === wing.id).map((work, i) => {
    const { S, dw, dh } = dims(work);
    const F = FRAMES[work.frame];
    const t = F.t * (work.frame === 'gilt' ? clamp(.75 + S * .14, .8, 1.1) : 1);
    const inset = (F.liner || 0) + (work.mat || 0);
    const ow = dw + 2 * (inset + t), oh = dh + 2 * (inset + t);
    return { kind: 'work', work, wing, dw, dh, F, t, inset, ow, oh, side: MOBILE ? 0 : (i % 2 ? 1 : 0) };   // side 0 = right (outer), 1 = left (inner); phones hang everything on one wall
  });
  return { wing, out: list.filter(w => !w.side), inn: list.filter(w => w.side) };
});

// solve for the radius so that everything fits exactly once round the ring
let R = 24;
const wingAngle = (d, r) => {
  const so = d.out.reduce((a, w) => a + w.ow + GAP, 0), si = d.inn.reduce((a, w) => a + w.ow + GAP, 0);
  return WING_SLOT / r + Math.max(so / r, si / (r - CW));
};
for (let k = 0; k < 40; k++) R *= wingData.reduce((a, d) => a + wingAngle(d, R), 0) / TAU;
const RI = R - CW, MID = R - CW / 2;

const items = [];
{
  let a = 0;                                                   // walking forward = decreasing angle
  for (const d of wingData) {
    const A = wingAngle(d, R);
    items.push({ kind: 'wing', wing: d.wing, theta: a - WING_SLOT / 2 / R, side: 0 });
    const a0 = a - WING_SLOT / R, span = A - WING_SLOT / R;
    for (const [list, r] of [[d.out, R], [d.inn, RI]]) {
      const free = span * r - list.reduce((s, w) => s + w.ow, 0), gap = free / list.length;
      let s = gap / 2;
      for (const w of list) { w.theta = a0 - (s + w.ow / 2) / r; w.r = r; s += w.ow + gap; items.push(w); }
    }
    a -= A;
  }
}
// walking order: by position along the hall
const works = items.filter(i => i.kind === 'work').sort((a, b) => b.theta - a.theta);
works.forEach((w, i) => { w.index = i; w.y = Math.max(2.05, w.oh / 2 + .75); });
const total = works.length;
const lamps = items.map(it => it.kind === 'work'
  ? { theta: it.theta, y: it.y + .1, hw: it.ow / 2 + .55, hh: it.oh / 2 + .55, side: it.side }
  : { theta: it.theta, y: 2.45, hw: 1.6, hh: 1.25, side: 0 });
const NL = lamps.length;
const lampI = new Float32Array(NL);
const lampS = new Float32Array(lamps.map(l => l.side));
const lampU = lamps.map(l => new THREE.Vector4(l.theta, l.y, l.hw, l.hh));
items.forEach((it, i) => it.lamp = i);

const shared = {
  uL: { value: lampU }, uI: { value: lampI }, uS: { value: lampS },
  uR: { value: R }, uRI: { value: RI }, uH: { value: H }, uAmb: { value: 0 }, uTime: { value: 0 },
};
const LAMP_GLSL = /* glsl */`
  #define NL ${NL}
  #define PI 3.14159265
  uniform vec4 uL[NL]; uniform float uI[NL]; uniform float uS[NL]; uniform float uR, uRI, uH, uAmb, uTime;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= .5; } return v; }
  float arcDx(float ang, float th, float r) { float d = ang - th; d -= 2. * PI * floor((d + PI) / (2. * PI)); return d * r; }
  // a line of half-width w around d == 0 that stays smooth at any distance
  float aaLine(float d, float w) { float f = fwidth(d) + 1e-5; return (1. - smoothstep(w - f, w + f, abs(d))) * clamp(w / f, 0., 1.); }
  // spotlight pool on a wall, as seen at arc offset dx and height offset dy
  float pool(float dx, float dy, vec4 L) {
    float wx = L.z * (1. + clamp(-dy / (L.w * 2.2), -.22, .35));
    vec2 q = vec2(dx / wx, dy / L.w);
    float e = length(q);
    return exp(-pow(e, 5.) * 1.35) + smoothstep(1.02, .78, e) * smoothstep(.15, .85, q.y) * .2 + exp(-e * e * .85) * .28;
  }
`;
// vertex shaders cannot use fwidth, so they get the helpers without aaLine
const LAMP_GLSL_VS = LAMP_GLSL.replace(/^.*float aaLine.*$/m, '');
const WORLD_VS = `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

/* ───────────────────────── Helpers ───────────────────────── */
// bend a plane (facing +z) to lie on a cylinder: concave (outer wall) or convex (inner wall)
function bend(geo, r, convex = false) {
  const p = geo.attributes.position, s = convex ? -1 : 1;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), a = x / r;
    p.setXYZ(i, Math.sin(a) * r, p.getY(i), p.getZ(i) + s * r * (1 - Math.cos(a)));
  }
  p.needsUpdate = true; geo.computeVertexNormals();
  return geo;
}
// stand an object on a wall, facing into the hall
function onWall(obj, theta, r, y, side = 0) {
  obj.position.copy(P(theta, r, y));
  obj.lookAt(side ? P(theta, r + 10, y) : new THREE.Vector3(0, y, 0));
  return obj;
}

/* ───────────────────────── The hall ───────────────────────── */
// The walls carry a damask in low relief, white on ivory, between the skirting and the brass rail. It lives in a
// texture so it stays calm at a distance; the repeat is fitted to go round the ring a whole number of times.
const DAM_H = (3.7 - .18) / 3, DAM_W = DAM_H / 1.5;
const damask = { value: damaskTexture(MOBILE ? 512 : 1024, renderer.capabilities.getMaxAnisotropy()) };
const WALL_VS = `varying vec3 vW; varying vec2 vD; uniform float uRep;
  void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; vD = vec2(uv.x * uRep, (w.y - .18) / ${DAM_H.toFixed(5)}); gl_Position = projectionMatrix * viewMatrix * w; }`;
function wallMaterial(inner) {
  return new THREE.ShaderMaterial({
    side: inner ? THREE.FrontSide : THREE.BackSide,
    uniforms: Object.assign({ uDam: damask, uRep: { value: Math.round(TAU * (inner ? RI : R) / DAM_W) } }, shared), vertexShader: WALL_VS,
    fragmentShader: LAMP_GLSL + /* glsl */`
      varying vec3 vW; varying vec2 vD; uniform sampler2D uDam;
      void main() {
        float ang = atan(vW.x, -vW.z), y = vW.y;
        float rr = ${inner ? 'uRI' : 'uR'};
        float light = 0.;
        for (int i = 0; i < NL; i++) {
          float I = uI[i]; if (I < .001 || uS[i] ${inner ? '<' : '>'} .5) continue;
          vec4 L = uL[i];
          float dx = arcDx(ang, L.x, rr); if (abs(dx) > L.z * 3.5) continue;
          light += I * pool(dx, y - L.y, L);
        }
        vec3 alb = vec3(.905, .898, .884);
        float n = noise(vec2(ang * rr * 4., y * 4.)) * .6 + noise(vec2(ang * rr * 29., y * 29.)) * .4;
        alb *= .988 + n * .024;
        float zone = smoothstep(.2, .23, y) * smoothstep(3.68, 3.65, y);
        float dm = texture2D(uDam, vD).r;
        // the lamps hang above, so the upper edge of the relief catches light and the lower edge falls into shade
        float edge = texture2D(uDam, vD - vec2(0., .0045)).r - texture2D(uDam, vD + vec2(0., .0045)).r;
        alb = mix(alb, alb * vec3(.885, .868, .832), dm * zone);
        alb += edge * zone * vec3(.05, .049, .046);
        float sk = step(y, .17);
        alb = mix(alb, vec3(.93, .925, .91), sk);
        alb *= 1. - .75 * aaLine(y - .177, .006) - .6 * aaLine(y, .014);
        alb += vec3(.08) * aaLine(y - .165, .003);
        float rail = aaLine(y - 3.7, .008);
        vec3 brass = vec3(.62, .46, .24) * (.8 + .4 * step(y, 3.7));
        alb = mix(alb, brass, rail);
        alb *= 1. - .5 * aaLine(y - (uH - .02), .02);
        float grad = (.66 + .34 * smoothstep(0., 1.8, y)) * (1. - .28 * smoothstep(2.8, uH - .9, y));
        float cove = smoothstep(uH - 1.6, uH - .05, y);
        float ao = mix(.6, 1., smoothstep(0., .45, y));
        vec3 col = alb * (vec3(.97, .975, 1.) * uAmb * (grad + cove * .55) + vec3(1., .86, .7) * light * .6) * ao;
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
{
  const outer = new THREE.CylinderGeometry(R, R, H, 480, 1, true); outer.translate(0, H / 2, 0);
  const inner = new THREE.CylinderGeometry(RI, RI, H, 400, 1, true); inner.translate(0, H / 2, 0);
  scene.add(new THREE.Mesh(outer, wallMaterial(false)), new THREE.Mesh(inner, wallMaterial(true)));
}

// ceiling: dark bronze surround with a glowing laylight down the middle of the hall
{
  const geo = new THREE.RingGeometry(RI, R, 480, 8);
  geo.rotateX(Math.PI / 2); geo.translate(0, H, 0);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: shared, vertexShader: WORLD_VS,
    fragmentShader: LAMP_GLSL + /* glsl */`
      varying vec3 vW;
      void main() {
        float r = length(vW.xz), ang = atan(vW.x, -vW.z), arc = ang * r;
        float l0 = uRI + 2.55, l1 = uR - 2.55;
        vec3 col = vec3(.03, .028, .026) * (1. + uAmb * 2.2);
        col += vec3(1., .93, .82) * uAmb * (exp(-pow((uR - r) / .35, 2.)) + exp(-pow((r - uRI) / .35, 2.))) * .45;
        col *= 1. - .6 * (aaLine(r - (l0 - .22), .04) + aaLine(r - (l1 + .22), .04));
        if (r > l0 && r < l1) {
          float u = (r - l0) / (l1 - l0);
          float cell = mod(arc, 1.35) - .675;
          float mull = max(aaLine(abs(cell) - .675, .022), aaLine(r - (l0 + l1) * .5, .02));
          float frame = 1. - smoothstep(.03, .07, min(r - l0, l1 - r));
          float diff = .9 + .1 * fbm(vec2(arc, r) * .6) - .1 * pow(abs(u - .5) * 2., 2.);
          vec3 glass = vec3(1., .975, .93) * uAmb * 1.12 * diff;
          col = mix(glass, vec3(.05, .045, .04) * (1. + uAmb), clamp(mull + frame, 0., 1.));
        }
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  scene.add(new THREE.Mesh(geo, mat));
}

// polished stone floor with a soft reflection
let floor;
{
  const shader = {
    name: 'GalleryFloor',
    uniforms: Object.assign({ color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } }, shared),
    vertexShader: /* glsl */`
      uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() { vUv = textureMatrix * vec4(position, 1.); vW = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: LAMP_GLSL + /* glsl */`
      uniform vec3 color; uniform sampler2D tDiffuse; varying vec4 vUv; varying vec3 vW;
      #include <logdepthbuf_pars_fragment>
      vec3 safe(vec3 c) { return any(isnan(c)) || any(isinf(c)) ? vec3(0.) : clamp(c, 0., 8.); }
      void main() {
        #include <logdepthbuf_fragment>
        vec2 uv = vUv.xy / vUv.w;
        vec3 refl = vec3(0.);
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++)
          refl += safe(texture2D(tDiffuse, uv + vec2(float(x), float(y)) * .0016).rgb);
        refl /= 9.;
        float r = length(vW.xz), ang = atan(vW.x, -vW.z), dw = uR - r, di = r - uRI;
        float spill = 0.;
        for (int i = 0; i < NL; i++) { float I = uI[i]; if (I < .001) continue;
          bool inn = uS[i] > .5;
          float dx = arcDx(ang, uL[i].x, inn ? uRI : uR); if (abs(dx) > uL[i].z * 3.) continue;
          float dd = inn ? di : dw;
          spill += I * exp(-dx * dx / (uL[i].z * uL[i].z * 1.3) - dd * dd / 3.); }
        float band = .5, arc = ang * (uR - 3.7);
        float fa = fwidth(arc) + fwidth(r);
        float detail = clamp(1. - fa * 5., 0., 1.);            // fade fine detail with distance so it never shimmers
        float cloud = fbm(vec2(arc, r) * .32);
        vec3 base;
        if (dw < band || di < band) {
          base = vec3(.011, .010, .010) * (.8 + .4 * cloud);
        } else {
          float S = 1.5;
          vec2 q = vec2(arc + (r - uRI), arc - (r - uRI)) / (S * 1.41421);
          vec2 f = fract(q) - .5, id = floor(q);
          float h = hash(id);
          vec2 e = .5 - abs(f);                                        // distance to the tile edges
          float joint = max(aaLine(e.x, .0035 / S), aaLine(e.y, .0035 / S));
          float cm = max(e.x, e.y), fw = fwidth(cm) + 1e-4;
          float cab = 1. - smoothstep(.042 - fw, .042 + fw, cm);       // a cream diamond where four tiles meet
          float vein = pow(1. - abs(sin(dot(q, vec2(2.1, 1.3)) + fbm(q * 1.7 + h * 7.) * 4.)), 28.) * detail;
          base = vec3(.017, .016, .016) * (.75 + .55 * cloud + h * .18) + vec3(.06, .058, .055) * vein;
          base = mix(base, vec3(.3, .235, .13), joint * .7 * detail);
          base = mix(base, vec3(.11, .102, .09) * (.9 + .2 * cloud), cab * (.3 + .7 * detail));
        }
        float strip = max(aaLine(dw - band, .005), aaLine(di - band, .005));
        vec3 V = normalize(cameraPosition - vW);
        float fr = .05 + .95 * pow(1. - clamp(V.y, 0., 1.), 5.);
        vec3 col = base * (1. + uAmb * 1.4 + spill * 2.4) + refl * mix(.1, .34, fr);
        col = mix(col, vec3(.62, .46, .24) * (.12 + uAmb * .55 + spill * .5) + refl * .25, strip);
        col *= mix(.5, 1., smoothstep(0., .3, dw)) * mix(.5, 1., smoothstep(0., .3, di));
        gl_FragColor = vec4(safe(col), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };
  floor = new Reflector(new THREE.RingGeometry(RI, R, 480, 6), {
    shader, clipBias: .003,
    textureWidth: Math.round(innerWidth * DPR * REFL), textureHeight: Math.round(innerHeight * DPR * REFL),
  });
  floor.rotateX(-Math.PI / 2);
  for (const k of Object.keys(shared)) floor.material.uniforms[k] = shared[k];
  scene.add(floor);
}

// lamp tracks either side of the laylight, one fixture per painting
const fixtures = [];
{
  const trackY = H - .3, trackR = [R - 2.1, RI + 2.1];
  const metal = new THREE.MeshStandardMaterial({ color: 0x0e0e11, metalness: .6, roughness: .4 });
  for (const tr of trackR) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(tr, .025, 8, 480), metal);
    t.rotateX(Math.PI / 2); t.position.y = trackY; scene.add(t);
  }
  const can = new THREE.CylinderGeometry(.075, .06, .24, 20); can.rotateX(Math.PI / 2);
  const lens = new THREE.CircleGeometry(.055, 20); lens.translate(0, 0, .121);
  const canM = new THREE.InstancedMesh(can, new THREE.MeshStandardMaterial({ color: 0x141418, metalness: .6, roughness: .35 }), NL);
  const lensM = new THREE.InstancedMesh(lens, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), NL);
  const o = new THREE.Object3D();
  lamps.forEach((l, i) => {
    const wallR = l.side ? RI : R;
    o.position.copy(P(l.theta, trackR[l.side], trackY - .15));
    o.lookAt(P(l.theta, wallR, l.y));
    o.updateMatrix();
    canM.setMatrixAt(i, o.matrix); lensM.setMatrixAt(i, o.matrix);
    lensM.setColorAt(i, new THREE.Color(0));
    fixtures.push({ from: o.position.clone(), to: P(l.theta, wallR, l.y - .1) });
  });
  scene.add(canM, lensM);
  fixtures.lens = lensM;
}

// faint light beams, mostly visible while the hall is still dark
const beams = [];
{
  const mat0 = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uI: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec2 vUv;
      void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uI; varying vec3 vN; varying vec3 vV; varying vec2 vUv;
      void main(){ float f = pow(abs(dot(vN, vV)), 2.2); float a = uI * .045 * f * smoothstep(0., .45, vUv.y) * mix(.5, 1., vUv.y);
        gl_FragColor = vec4(vec3(1., .86, .66) * a, 1.); }`,
  });
  lamps.forEach((l, i) => {
    const f = fixtures[i], len = f.from.distanceTo(f.to);
    const g = new THREE.CylinderGeometry(.05, Math.max(l.hw, l.hh) * .6, len, 32, 1, true);
    g.translate(0, -len / 2, 0); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, mat0.clone());
    m.position.copy(f.from); m.lookAt(f.to);
    m.renderOrder = 5;
    scene.add(m); beams.push(m);
  });
}

// dust in the light
let dust;
{
  const N = MOBILE ? 500 : 1100, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const th = Math.random() * TAU, r = RI + .3 + Math.random() * (CW - .6);
    const p = P(th, r, .3 + Math.random() * (H - 1));
    pos.set([p.x, p.y, p.z], i * 3); seed[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  dust = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: Object.assign({ uPx: { value: DPR } }, shared),
    vertexShader: LAMP_GLSL_VS + /* glsl */`
      attribute float seed; uniform float uPx; varying float vB;
      void main() {
        vec3 p = position;
        float t = uTime * (.08 + seed * .06);
        p += vec3(sin(t + seed * 40.) * .5, sin(t * .7 + seed * 17.) * .35, cos(t * .9 + seed * 29.) * .5);
        float ang = atan(p.x, -p.z), r = length(p.xz), b = 0.;
        for (int i = 0; i < NL; i++) { float I = uI[i]; if (I < .001) continue;
          bool inn = uS[i] > .5;
          float dw = inn ? r - uRI : uR - r;
          float dx = arcDx(ang, uL[i].x, inn ? uRI : uR);
          float across = dx / (uL[i].z * (.35 + dw * .12));
          b += I * exp(-across * across * 2.) * smoothstep(3.6, .4, dw) * smoothstep(-1.2, 1.2, p.y - uL[i].y + dw * .9); }
        vB = clamp(b, 0., 1.) * (.4 + .3 * sin(uTime * 1.3 + seed * 60.)) * (1. - uAmb * .7);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_PointSize = (2. + seed * 4.) * uPx * (6. / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vB; void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .0, d) * vB * .55; gl_FragColor = vec4(vec3(1., .9, .75) * a, 1.); }`,
  }));
  dust.frustumCulled = false;
  scene.add(dust);
}

// brass stanchions and red velvet rope along both walls
{
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a259, metalness: 1, roughness: .24 });
  const velvet = new THREE.MeshStandardMaterial({ color: 0x7a0f1c, roughness: .82, metalness: 0, envMapIntensity: .5 });
  const post = mergeGeometries([
    new THREE.CylinderGeometry(.02, .024, .9, 18).translate(0, .46, 0),
    new THREE.CylinderGeometry(.13, .15, .03, 32).translate(0, .015, 0),
    new THREE.CylinderGeometry(.06, .13, .03, 32).translate(0, .045, 0),
    new THREE.SphereGeometry(.042, 20, 14).translate(0, .93, 0),
    new THREE.TorusGeometry(.03, .008, 8, 20).rotateX(Math.PI / 2).translate(0, .86, 0),
  ]);
  const ropes = [];
  const posts = [];
  for (const rr of [R - ROPE, RI + ROPE]) {
    const n = Math.round(TAU * rr / 3.4);
    for (let i = 0; i < n; i++) posts.push(P(i / n * TAU, rr));
    for (let i = 0; i < n; i++) {
      const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, pts = [];
      for (let k = 0; k <= 20; k++) {
        const t = k / 20, a = a0 + (a1 - a0) * t;
        pts.push(P(a, rr, .86 - .22 * 4 * t * (1 - t)));
      }
      ropes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 36, .019, 8));
    }
  }
  const im = new THREE.InstancedMesh(post, brass, posts.length);
  const o = new THREE.Object3D();
  posts.forEach((p, i) => { o.position.copy(p); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
  scene.add(im, new THREE.Mesh(mergeGeometries(ropes), velvet));
}

// a classical doorway at the entrance to every wing, its name in gilded letters on the lintel
const portalTexts = [];
function drawInscription(pt) {
  const x = pt.c.getContext('2d'), W = pt.c.width, Hc = pt.c.height;
  x.clearRect(0, 0, W, Hc);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  let size = 132;
  const setFont = () => { x.font = `600 ${size}px "Cormorant Garamond", Georgia, serif`; if ('letterSpacing' in x) x.letterSpacing = Math.round(size * .14) + 'px'; };
  setFont();
  while (x.measureText(pt.label).width > W * .94 && size > 60) { size -= 4; setFont(); }
  x.fillStyle = 'rgba(70,52,22,.5)'; x.fillText(pt.label, W / 2, Hc / 2 + 5);       // the cut, in shadow
  const gd = x.createLinearGradient(0, Hc / 2 - size / 2, 0, Hc / 2 + size / 2);
  gd.addColorStop(0, '#d4a952'); gd.addColorStop(.45, '#a57a2c'); gd.addColorStop(1, '#6f4f17');
  x.fillStyle = gd; x.fillText(pt.label, W / 2, Hc / 2);
  pt.tex.needsUpdate = true;
}
{
  const stone = new THREE.MeshStandardMaterial({ color: 0xefebe3, roughness: .82, metalness: 0, envMapIntensity: .9 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xe6e1d6, roughness: .6, metalness: 0, envMapIntensity: 1 });
  const hP = MOBILE ? 3.3 : 3.75, pw = .82, pd = .6;
  const fluteM = new THREE.MeshStandardMaterial({ color: 0xd9d3c7, roughness: .9 });
  const fluteG = new THREE.BoxGeometry(.035, hP - 1.1, .01);
  for (const it of items.filter(i => i.kind === 'wing')) {
    const th = it.theta + (WING_SLOT / 2 - .55) / R;
    const g = new THREE.Group();
    g.position.copy(P(th, MID)); g.rotation.y = Math.PI - th;           // local z points out to the outer wall
    for (const z of [CW / 2 - pd / 2, -(CW / 2 - pd / 2)]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(pw, hP, pd), stone); pier.position.set(0, hP / 2, z); g.add(pier);
      const base = new THREE.Mesh(new THREE.BoxGeometry(pw + .14, .32, pd + .1), trim); base.position.set(0, .16, z); g.add(base);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(pw + .08, .06, pd + .06), trim); plinth.position.set(0, .35, z); g.add(plinth);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(pw + .16, .16, pd + .12), trim); cap.position.set(0, hP - .08, z); g.add(cap);
      // fluting on the face of each pier
      for (let k = -2; k <= 2; k++) {
        const fl = new THREE.Mesh(fluteG, fluteM);
        for (const side of [1, -1]) { const f2 = fl.clone(); f2.position.set(side * (pw / 2 + .004), hP / 2 + .1, z + k * .1); f2.rotation.y = Math.PI / 2; g.add(f2); }
      }
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(pw, 1.0, CW), stone); beam.position.y = hP + .5; g.add(beam);
    const archi = new THREE.Mesh(new THREE.BoxGeometry(pw + .06, .07, CW), trim); archi.position.y = hP + .035; g.add(archi);
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(pw + .22, .14, CW), trim); cornice.position.y = hP + 1.07; g.add(cornice);
    // the inscription, in gilded capitals on both faces of the lintel
    const c = document.createElement('canvas'); c.width = 2048; c.height = 220;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    const pt = { m, c, tex, label: `${it.wing.no}  ·  ${it.wing.name.toUpperCase()}` };
    drawInscription(pt);
    portalTexts.push(pt);
    for (const sgn of [1, -1]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(CW * .9, CW * .9 * 220 / 2048), m);
      pl.position.set(sgn * (pw / 2 + .006), hP + .5, 0); pl.rotation.y = sgn * Math.PI / 2;
      g.add(pl);
    }
    scene.add(g);
  }
}

/* ───────────────────────── Frames ───────────────────────── */
const FINISH = {
  gold:     () => new THREE.MeshStandardMaterial({ color: 0xcfa355, metalness: 1, roughness: .34, vertexColors: true, envMapIntensity: 0 }),
  paleGold: () => new THREE.MeshStandardMaterial({ color: 0xe0c98f, metalness: .95, roughness: .42, vertexColors: true, envMapIntensity: 0 }),
  ebony:    () => new THREE.MeshStandardMaterial({ color: 0x14100d, metalness: .15, roughness: .32, vertexColors: true, envMapIntensity: 0 }),
  black:    () => new THREE.MeshStandardMaterial({ color: 0x111111, metalness: .2, roughness: .35, vertexColors: true, envMapIntensity: 0 }),
  linen:    () => new THREE.MeshStandardMaterial({ color: 0xe9e2d0, metalness: 0, roughness: .95, vertexColors: true, envMapIntensity: 0 }),
};
// carved relief for each kind of moulding, made once and shared
const CARVED = {};
for (const [k, t] of [['gilt', .2], ['light', .14], ['ebony', .165], ['lip', .165]]) CARVED[k] = carving(k, t, renderer.capabilities.getMaxAnisotropy(), MOBILE ? 256 : 512);
function moulding(iw, ih, prof, t, d) {
  const hw = iw / 2, hh = ih / 2;
  const ring = o => { const x = hw + o * t, y = hh + o * t; return [[-x, -y], [x, -y], [x, y], [-x, y]]; };
  const sides = [];
  for (let s = 0; s < 4; s++) {
    const pos = [], col = [], uv = [], idx = [], ax = s % 2;            // ax: the axis this side runs along
    prof.forEach(([o, z, sh]) => {
      const c = ring(o), a = c[s], b = c[(s + 1) % 4];
      pos.push(a[0], a[1], z * d, b[0], b[1], z * d);
      col.push(sh, sh, sh, sh, sh, sh);
      uv.push(a[ax] / REPEAT + .5, o, b[ax] / REPEAT + .5, o);         // centred, so both corners meet the same way
    });
    for (let k = 0; k < prof.length - 1; k++) { const i = k * 2; idx.push(i, i + 3, i + 1, i, i + 2, i + 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    sides.push(g);
  }
  return mergeGeometries(sides);
}

/* ───────────────────────── Paintings ───────────────────────── */
const loader = new THREE.TextureLoader();
loader.setCrossOrigin('anonymous');
const maxAniso = renderer.capabilities.getMaxAnisotropy();
const paintMeshes = [];
const shadowTex = (() => {
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d'), d = x.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = Math.abs(i / (N - 1) * 2 - 1), v = Math.abs(j / (N - 1) * 2 - 1);
    const q = Math.hypot(Math.max(u - .55, 0), Math.max(v - .55, 0)) / .45;
    const a = Math.pow(Math.max(0, 1 - q), 2.2) * 255;
    d.data.set([a, a, a, 255], (j * N + i) * 4);
  }
  x.putImageData(d, 0, 0);
  return new THREE.CanvasTexture(c);
})();
const cropOf = ({ crop: [x0, y0, x1, y1] = [0, 0, 1, 1] }) => new THREE.Vector4(x0, 1 - y1, x1 - x0, y1 - y0);
const paintFS = /* glsl */`
  uniform sampler2D map; uniform float uLamp, uHover, uReady, uAmb, uArch; uniform vec4 uCrop; varying vec2 vUv;
  void main() {
    vec3 c = mix(vec3(.05), texture2D(map, uCrop.xy + vUv * uCrop.zw, -.5).rgb, uReady);
    c = pow(c, vec3(.86)) * .97;                                     // open the shadows, which the final grade would otherwise swallow
    // round-topped paintings: the scan's blank corners become dark gilded spandrels
    vec2 q = vec2((vUv.x - .5) / .5, max(0., vUv.y - .53) / .47);
    c = mix(c, vec3(.17, .115, .045) * (.8 + .3 * vUv.y), uArch * smoothstep(.968, .982, length(q)));
    float g = mix(.84, 1.03, smoothstep(0., 1., vUv.y));
    float e = smoothstep(0., .035, vUv.x) * smoothstep(1., .965, vUv.x) * smoothstep(0., .03, vUv.y) * smoothstep(1., .97, vUv.y);
    float light = .02 + uAmb * .3 + uLamp * g * .78 * mix(.72, 1., e) + uHover * .06;
    gl_FragColor = vec4(c * light, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Loading is two-pass. Every painting first arrives as a light 500px image, which is all the loader
// waits for (and only for the paintings near the entrance). Sharper versions then stream in,
// nearest painting first, while you walk.
const nearSet = new Set(works.filter(w => Math.abs(wrap(w.theta - items[0].theta)) * MID < 32));
let nearLoaded = 0;
function onLoaded(w) { if (nearSet.has(w)) loadProgress(++nearLoaded / nearSet.size); }
// Graphics memory is budgeted: sharp versions exist only for the paintings nearest to you (8 on a phone,
// 22 on a computer); the rest fall back to their light 500px image, so no device runs out of memory.
const HI_MAX = MOBILE ? 8 : 22, HI_W = MOBILE ? 960 : 1280, FOCUS_W = MOBILE ? 1280 : 1920, HI_PAR = MOBILE ? 2 : 3;
let hiBusy = 0;
const finest = [];                                                 // the last few paintings seen up close, at full sharpness
function showTex(w, tex) {
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = maxAniso;
  w.mat.uniforms.map.value = tex; w.mat.uniforms.uReady.value = 1;
}
function pumpHi() {
  const ranked = works.filter(w => w.loTex).sort((a, b) => Math.abs(wrap(a.theta - yaw)) - Math.abs(wrap(b.theta - yaw)));
  const keep = new Set(ranked.slice(0, HI_MAX));
  for (const w of works) if (w.hiTex && !keep.has(w)) { showTex(w, w.loTex); w.hiTex.dispose(); w.hiTex = null; w.finest = false; const i = finest.indexOf(w); if (i >= 0) finest.splice(i, 1); }
  for (const w of keep) {
    if (hiBusy >= HI_PAR) break;
    if (w.hiTex || w.hiLoading || w.hiFailed) continue;
    w.hiLoading = true; hiBusy++;
    loader.load(img(w.work, HI_W),
      tex => { w.hiLoading = false; hiBusy--; w.hiTex = tex; showTex(w, tex); },   // trimmed next pass if you have walked on
      undefined, () => { w.hiLoading = false; w.hiFailed = true; hiBusy--; });
  }
  // the painting you are standing in front of gets the sharpest version of all
  const f = mode === 'focus' ? focusW : null;
  if (f && f.hiTex && !f.finest && f.work.px[0] > HI_W) {
    f.finest = true;
    loader.load(img(f.work, FOCUS_W), tex => {
      if (!f.hiTex) { tex.dispose(); f.finest = false; return; }
      const old = f.hiTex; f.hiTex = tex; showTex(f, tex); old.dispose();
      finest.push(f);
      if (finest.length > 3) { const o = finest.shift(); if (o.hiTex && o !== focusW) { showTex(o, o.loTex); o.hiTex.dispose(); o.hiTex = null; } o.finest = false; }
    }, undefined, () => {});
  }
}

for (const w of works) {
  const { work, dw, dh, F, t: ft, inset, ow, oh, theta, y, side, r } = w;
  const off = (side ? 0 : (ow * ow) / (8 * R)) + .03;
  const g = onWall(new THREE.Group(), theta, side ? r + off : r - off, y, side);
  scene.add(g);
  w.off = off; w.mats = [];

  const iw = dw + 2 * inset, ih = dh + 2 * inset;
  for (const [prof, fin] of F.parts) {
    const m = FINISH[fin]();
    if (CARVED[prof]) Object.assign(m, CARVED[prof]);
    g.add(new THREE.Mesh(moulding(iw, ih, PROFILES[prof], ft, F.d), m));
    w.mats.push({ m, k: fin === 'gold' || fin === 'paleGold' ? 1.9 : 1 });
  }
  if (F.liner) {
    const m = FINISH.linen();
    g.add(new THREE.Mesh(moulding(dw, dh, PROFILES.liner, F.liner, F.d * .4), m));
    w.mats.push({ m, k: .6 });
  }
  if (work.mat) {
    const m = FINISH.linen(); m.color.set(0xf4f0e6);
    g.add(new THREE.Mesh(moulding(dw, dh, PROFILES.mat, work.mat, .03), m));
    w.mats.push({ m, k: .6 });
  }

  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, uLamp: { value: 0 }, uHover: { value: 0 }, uReady: { value: 0 }, uAmb: shared.uAmb, uArch: { value: work.arch ? 1 : 0 }, uCrop: { value: cropOf(work) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: paintFS,
  });
  const canvasMesh = new THREE.Mesh(new THREE.PlaneGeometry(dw, dh), mat);
  canvasMesh.position.z = work.mat ? .008 : F.d * .22;
  canvasMesh.userData.w = w;
  g.add(canvasMesh);
  paintMeshes.push(canvasMesh);
  w.mat = mat;

  const sr = side ? r + .01 : r - .01;
  const sg = bend(new THREE.PlaneGeometry(ow + .7, oh + .7, 24, 1), sr, !!side);
  const sm = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: shadowTex, transparent: true, opacity: 0, depthWrite: false });
  const shadow = onWall(new THREE.Mesh(sg, sm), theta, sr, y - .09, side);
  shadow.renderOrder = 1;
  scene.add(shadow);
  w.shadowMat = sm;

  loader.load(img(work, 500), tex => { w.loTex = tex; showTex(w, tex); onLoaded(w); },
    undefined, () => { w.loTex = placeholder(work); showTex(w, w.loTex); w.hiFailed = true; onLoaded(w); });
}

function placeholder(work) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const x = c.getContext('2d');
  x.fillStyle = '#2a2620'; x.fillRect(0, 0, 512, 512);
  x.fillStyle = '#d8cfbf'; x.textAlign = 'center';
  x.font = 'italic 40px "Cormorant Garamond", Georgia, serif'; x.fillText(work.title.slice(0, 26), 256, 250);
  x.font = '22px Inter, sans-serif'; x.fillText('Image unavailable offline', 256, 290);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* wall text: labels and section titles */
const textMats = [];
async function drawWallText() {
  try {
    await Promise.all(['italic 500 64px', '400 64px', '500 64px', '300 64px', 'italic 400 64px'].map(f => document.fonts.load(`${f} "Cormorant Garamond"`))
      .concat([document.fonts.load('500 32px Inter'), document.fonts.load('400 32px Inter')]));
  } catch (e) { /* system fonts */ }
  for (const pt of portalTexts) drawInscription(pt);           // again, now the serif has loaded
  const wrapText = (x, text, maxW) => {
    const words = text.split(' '), lines = []; let line = '';
    for (const wd of words) { const t = line ? line + ' ' + wd : wd; if (x.measureText(t).width > maxW && line) { lines.push(line); line = wd; } else line = t; }
    if (line) lines.push(line); return lines;
  };
  for (const w of works) {
    const { work } = w;
    // a black plaque with ivory lettering and a hairline of brass, readable on the white wall
    const c = document.createElement('canvas'); c.width = 1024; c.height = 600;
    const x = c.getContext('2d');
    const g2 = x.createLinearGradient(0, 0, 0, 600); g2.addColorStop(0, '#1b1916'); g2.addColorStop(1, '#0d0c0b');
    x.fillStyle = g2; x.fillRect(0, 0, 1024, 600);
    x.strokeStyle = 'rgba(201,164,92,.75)'; x.lineWidth = 4; x.strokeRect(18, 18, 988, 564);
    x.fillStyle = '#f3ede2';
    x.font = 'italic 500 74px "Cormorant Garamond", Georgia, serif';
    let yy = 128;
    for (const l of wrapText(x, work.title, 880).slice(0, 2)) { x.fillText(l, 64, yy); yy += 76; }
    x.fillStyle = '#d8b36a'; x.font = '500 50px "Cormorant Garamond", Georgia, serif';
    x.fillText(work.artist, 64, yy + 12); yy += 78;
    x.font = '400 31px Inter, sans-serif'; x.fillStyle = 'rgba(243,237,226,.78)';
    x.fillText(work.year, 64, yy + 14); yy += 46;
    for (const l of wrapText(x, work.medium, 880).slice(0, 2)) { x.fillText(l, 64, yy + 14); yy += 42; }
    x.fillStyle = 'rgba(243,237,226,.45)'; x.font = '500 26px Inter, sans-serif';
    x.fillText(`${w.wing.no}  ·  ${w.index + 1} / ${total}`, 64, 548);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    const m = new THREE.MeshBasicMaterial({ map: t });
    const lw = .44, lh = lw * 600 / 1024;
    const dir = w.side ? -1 : 1;                                  // always to the viewer's right
    const a = w.theta + dir * (w.ow / 2 + .28 + lw / 2) / w.r;
    const lr = w.side ? w.r + .015 : w.r - .015;
    scene.add(onWall(new THREE.Mesh(new THREE.PlaneGeometry(lw, lh), m), a, lr, Math.min(1.4, w.y), w.side));
    textMats.push({ m, lamp: w.lamp, label: true });
  }
  for (const it of items.filter(i => i.kind === 'wing')) {
    const { wing } = it;
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1000;
    const x = c.getContext('2d');
    x.textAlign = 'center';
    x.fillStyle = '#8a6526'; x.font = 'italic 400 250px "Cormorant Garamond", Georgia, serif';
    x.fillText(wing.no, 800, 290);
    x.fillStyle = '#0f0d0b'; x.font = '500 128px "Cormorant Garamond", Georgia, serif';
    let yy = 470;
    for (const l of wrapText(x, wing.name, 1500)) { x.fillText(l, 800, yy); yy += 130; }
    x.fillStyle = '#4a4036'; x.font = '500 44px Inter, sans-serif';
    x.fillText(wing.span, 800, yy + 6);
    x.font = 'italic 500 58px "Cormorant Garamond", Georgia, serif'; x.fillStyle = '#26211c';
    yy += 100;
    for (const l of wrapText(x, wing.blurb, 980)) { x.fillText(l, 800, yy); yy += 66; }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false });
    const mesh = onWall(new THREE.Mesh(bend(new THREE.PlaneGeometry(3.2, 2, 24, 1), R - .015), m), it.theta, R - .015, 2.45);
    mesh.renderOrder = 2;
    scene.add(mesh);
    textMats.push({ m, lamp: it.lamp, label: false });
  }
}
drawWallText();

const key = new THREE.SpotLight(0xffe6c4, 0, 14, .45, .65, 1.2);
scene.add(key, key.target);
const hemi = new THREE.HemisphereLight(0xf2f2f5, 0x26221e, 0);
scene.add(hemi);

/* ───────────────────────── Post ───────────────────────── */
// render with 4x MSAA so edges and thin lines stay clean while you walk
const rt = new THREE.WebGLRenderTarget(innerWidth * DPR, innerHeight * DPR, { type: THREE.HalfFloatType, samples: MOBILE ? 2 : 4 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(DPR);
composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
// any stray NaN/inf pixel would be smeared into a coloured blotch by the bloom: catch them here
composer.addPass(new ShaderPass({
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      if (any(isnan(c)) || any(isinf(c))) c = vec4(0., 0., 0., 1.);
      gl_FragColor = vec4(clamp(c.rgb, 0., 12.), 1.); }`,
}));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), .16, .5, .95);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const finish = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uAspect: { value: innerWidth / innerHeight }, uFade: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uAspect, uFade; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = (vUv - .5) * vec2(uAspect, 1.) / max(uAspect, 1.);
      float v = smoothstep(1.1, .3, length(d * 1.25)); c.rgb *= mix(.76, 1., v);
      vec3 s = c.rgb * c.rgb * (3. - 2. * c.rgb);
      c.rgb = mix(c.rgb, s, .28) * vec3(1.015, 1., .975);
      gl_FragColor = vec4(clamp(c.rgb, 0., 1.) * (1. - uFade), 1.); }`,
});
composer.addPass(finish);

/* ───────────────────────── State ───────────────────────── */
const sound = new Sound();
let mode = 'intro';
let t = 0;
const ign = new Array(NL).fill(null);
let yaw = items[0].theta, yawTarget = yaw;
let lookSide = 1;
let focusW = null, hoverW = null;
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
const wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
let kPos = 3, offX = 0, offY = 0;
let px = 0, py = 0, pxS = 0, pyS = 0;
let walked = 0, intro = null, paused = false;
let fade = 0, fadeTarget = 0, onDark = null, snapCam = false;
// the camera is eased in polar coordinates round the ring, so it can never cut through the inner wall
const polar = v => [Math.atan2(v.x, -v.z), Math.hypot(v.x, v.z), v.y];
let cp, cl;

const portrait = () => innerWidth < innerHeight;
// the phone camera, in metres: distance from the wall, steps back, aim ahead, eye and aim heights, lens
const MPOSE = { d: 5.5, b: 7.4, a: 1.0, eye: 1.6, ly: 1.9, fov: 62, wb: 2.2, wd: .35, wa: .4 };
let frameW = 1.5;                                   // width of the painting in view, eased, so wide works get more room
if (/[?&]tune\b/.test(location.search)) { window.MPOSE = MPOSE; setTimeout(() => { window.Q = Q; }); }
// the resting lens; in close-up it may widen so a large painting fits a narrow screen
const baseFov = () => portrait() ? MPOSE.fov : innerWidth < 900 ? 66 : 60;
let fovTarget = baseFov();
function setFov() { fovTarget = baseFov(); }
camera.fov = fovTarget;

// stand in the middle of the hall a few steps back, turned a little towards the wall you are looking at
// (side: +1 = paintings on the right, -1 = on the left)
function walkPose(y, pos, look, lift = 0, side = 1) {
  if (portrait()) {
    // A narrow screen cannot hold the hall, so frame it like a film: stand across from the wall of art,
    // a few steps back, and look along it at three-quarters. The current painting sits just right of
    // centre, the next ones recede to the left and the wall curves away like a ribbon.
    const s = side < 0 ? -1 : 1, wall = s > 0 ? R : RI;
    const extra = Math.max(0, frameW - 1.5);
    const d = Math.min(CW - 1.1, MPOSE.d + extra * MPOSE.wd);
    pos.copy(P(y + (MPOSE.b + extra * MPOSE.wb) / wall, wall - s * d, MPOSE.eye + lift));
    look.copy(P(y - (MPOSE.a - extra * MPOSE.wa) / wall, wall - s * .3, MPOSE.ly));
    return;
  }
  const back = 4.6 / MID, ahead = 4.5 / MID;
  pos.copy(P(y + back, MID - side * .55, EYE + lift));
  look.copy(P(y - ahead, MID + side * 1.9, 1.85));
}
// on portrait screens the scene is lifted so the art sits between the header and the controls
function viewShift() {
  if (mode === 'focus') return panelSize();
  if (portrait()) return { x: 0, y: Math.round(clamp(innerHeight * .2, 110, 230)) };
  return { x: 0, y: 0 };
}
walkPose(yaw + .16, camPos, camLook);
cp = polar(camPos); cl = polar(camLook);

function lampLevel(i) {
  if (ign[i] === null) return 0;
  const x = t - ign[i];
  if (x < 0) return 0;
  if (x < .05) return .75; if (x < .1) return .06; if (x < .16) return .9; if (x < .21) return .2;
  return Math.min(1, .6 + (x - .21) * .9);
}
function ignite(i, delay = 0, quiet = false) {
  if (ign[i] !== null) return;
  ign[i] = t + delay;
  if (!quiet) {
    const ahead = -wrap(lamps[i].theta - yaw) * MID;
    sound.clunk(delay, lamps[i].side ? -.5 : .5, clamp(1.2 - Math.abs(ahead) / 40, .15, 1));
  }
}
// the painting you are looking at: nearest, but anything behind you counts as further away
function facing(at = yaw) {
  let best = null, bd = 1e9;
  for (const w of works) {
    const d = wrap(w.theta - at), score = Math.abs(d) + (d > .002 ? 2.5 / MID : 0);
    if (score < bd) { bd = score; best = w; }
  }
  return best;
}
function wingAt(at = yaw) {
  let best = null, bd = 1e9;
  for (const it of items) { const d = Math.abs(wrap(it.theta - at)); if (d < bd) { bd = d; best = it; } }
  return best.wing;
}

/* ───────────────────────── HUD ───────────────────────── */
const wingNav = $('#wingnav'), wingInk = $('#wing-ink');
wingNav.insertAdjacentHTML('beforeend', WINGS.map((w, i) => `<button data-w="${i}" aria-current="false"><i>${w.no}</i><span>${esc(w.short)}</span></button>`).join(''));
wingNav.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const it = items.find(x => x.kind === 'wing' && x.wing === WINGS[+b.dataset.w]);
  closeIndex(); unfocus();
  travel(it.theta);
});
function markWing(wg) {
  const i = WINGS.indexOf(wg);
  wingNav.querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-current', String(k === i)));
  const b = wingNav.querySelector(`button[data-w="${i}"]`);
  if (b) { wingInk.style.left = (b.offsetLeft + 10) + 'px'; wingInk.style.width = (b.offsetWidth - 20) + 'px'; }
  document.querySelectorAll('#menu-wings button').forEach((m, k) => m.setAttribute('aria-current', String(k === i)));
}
addEventListener('resize', () => lastWing && markWing(lastWing));
let lastWing = null, lastFacing = null;
function updateWhere() {
  const wg = wingAt(), f = facing();
  if (wg !== lastWing) {
    lastWing = wg;
    const el = $('.where-wing');
    $('#wing-no').textContent = wg.no; $('#wing-name').textContent = wg.name;
    markWing(wg);
    el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap');
  }
  if (f !== lastFacing) {
    lastFacing = f;
    const el = $('.where-facing');
    $('#facing-title').textContent = f.work.title; $('#facing-artist').textContent = `${f.work.artist}, ${f.work.year}`;
    $('#facing-count').textContent = ` · ${f.index + 1} / ${total}`;
    el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap');
    mapActive(f);
  }
}

// the collection as a fine rule: one tick per painting in walking order, a gold diamond where you stand
const railPos = (() => {
  const GAP = 1.8, span = total - 1 + GAP * (WINGS.length - 1);
  let k = 0, prev = null;
  return works.map(w => { if (prev && w.wing !== prev) k += GAP; prev = w.wing; const p = k / span; k += 1; return p; });
})();
{
  $('#rail-track').insertAdjacentHTML('beforeend', works.map((w, i) =>
    `<button class="tick${w.work.star ? ' star' : ''}" data-i="${i}" style="left:${(railPos[i] * 100).toFixed(3)}%" aria-label="${esc(w.work.title)}, ${esc(w.work.artist)}"><span class="tip">${esc(w.work.title)}<small>${esc(w.work.artist)}, ${esc(w.work.year)}</small></span></button>`).join(''));
  $('#rail-wings').innerHTML = WINGS.map((wg, k) => {
    const ws = works.filter(w => w.wing === wg);
    const mid = (railPos[ws[0].index] + railPos[ws.at(-1).index]) / 2;
    return `<button class="rail-wing" data-w="${k}" style="left:${(mid * 100).toFixed(2)}%" title="${esc(wg.name)}">${wg.no}</button>`;
  }).join('');
  $('#rail-total').textContent = total;
  $('#rail-track').addEventListener('click', e => { const b = e.target.closest('.tick'); if (b) walkTo(works[+b.dataset.i]); });
  $('#rail-wings').addEventListener('click', e => {
    const b = e.target.closest('.rail-wing'); if (!b) return;
    travel(items.find(x => x.kind === 'wing' && x.wing === WINGS[+b.dataset.w]).theta);
  });
}
const ticks = [...document.querySelectorAll('.tick')], railWings = [...document.querySelectorAll('.rail-wing')];
function mapActive(w) {
  $('#rail-now').style.left = (railPos[w.index] * 100).toFixed(3) + '%';
  $('#rail-now-n').textContent = w.index + 1;
  ticks.forEach((t, i) => t.classList.toggle('in', works[i].wing === w.wing));
  railWings.forEach((b, k) => b.classList.toggle('on', WINGS[k] === w.wing));
}
function mapUpdate() {}

/* ───────────────────────── Focus ───────────────────────── */
function panelSize() {
  if (innerWidth <= 820) return { x: 0, y: Math.min(innerHeight * .56, $('#panel .pcard').offsetHeight + 20) };
  return { x: Math.min(390, innerWidth * .36) + 36, y: 0 };
}
// long trips fade to black and back instead of racing down the hall
const FAR = 26;
function isFar(theta) { return Math.abs(wrap(theta - yaw)) * MID > FAR; }
function teleport(fn) { fadeTarget = 1; onDark = fn; }
function travel(theta) {
  if (isFar(theta)) teleport(() => { yaw = yawTarget = nearest(theta, yaw); });
  else yawTarget = nearest(theta, yaw);
}
function focus(w) {
  if (!w) return;
  closeIndex();
  if (isFar(w.theta)) { teleport(() => { yaw = yawTarget = nearest(w.theta, yaw); focus(w); }); return; }
  const was = mode;
  mode = 'focus'; focusW = w;
  kPos = was === 'focus' ? 2.4 : 2.1;
  yaw = nearest(w.theta, yaw); yawTarget = yaw;
  body.classList.add('focus');
  $('#panel').setAttribute('aria-hidden', 'false');
  fillPanel(w);
  sound.whoosh();
  try { history.replaceState(null, '', '#' + w.work.id); } catch (e) { /* sandboxed */ }
}
function unfocus() {
  if (mode !== 'focus') return;
  mode = 'walk'; kPos = 1.6;
  yaw = yawTarget = nearest(focusW.theta, yaw);
  focusW = null;
  body.classList.remove('focus');
  $('#panel').setAttribute('aria-hidden', 'true');
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* sandboxed */ }
}
function step(dir) {
  if (mode === 'focus') { focus(works[(focusW.index + dir + total) % total]); return; }
  const f = facing(yawTarget);
  const ahead = -wrap(f.theta - yawTarget);
  let target = f;
  if (dir > 0 && ahead <= .002) target = works[(f.index + 1) % total];
  if (dir < 0 && ahead >= -.002) target = works[(f.index - 1 + total) % total];
  walkTo(target);
}
function walkTo(w) {
  if (mode === 'focus') { focus(w); return; }
  travel(w.theta);
}
function fillPanel(w) {
  const { work } = w;
  $('#p-wing').textContent = `${w.wing.no} · ${w.wing.name}`;
  $('#p-count').textContent = `${w.index + 1} of ${total}`;
  $('#p-title').textContent = work.title;
  $('#p-artist').textContent = work.artist;
  $('#p-life').textContent = work.life;
  $('#p-year').textContent = work.year;
  $('#p-medium').textContent = work.medium;
  $('#p-size').textContent = work.sizeText || `${work.size[0]} × ${work.size[1]} cm`;
  $('#p-where').textContent = work.where;
  $('#p-story').textContent = work.story;
  $('#p-look').textContent = work.look;
  $('#p-source').href = source(work);
  $('#panel .pcard').scrollTop = 0;
  showTab('story');
  for (const el of [$('#p-title'), $('.p-artist'), $('.p-facts'), $('.p-body')]) {
    el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap');
  }
}

function showTab(which) {
  $('#t-story').setAttribute('aria-selected', String(which === 'story'));
  $('#t-look').setAttribute('aria-selected', String(which === 'look'));
  $('#p-story').hidden = which !== 'story';
  $('#p-look').hidden = which !== 'look';
}
$('#t-story').addEventListener('click', () => showTab('story'));
$('#t-look').addEventListener('click', () => showTab('look'));

/* ───────────────────────── Index ───────────────────────── */
{
  $('#index-list').innerHTML = WINGS.map(wing => `
    <section class="wing-block" data-wing="${wing.id}">
      <h3><i>${wing.no}</i> ${esc(wing.name)} <span>${esc(wing.span)}</span></h3>
      <p>${esc(wing.blurb)}</p>
      <div class="grid">${works.filter(w => w.wing === wing).map(w => `
        <button class="card" data-i="${w.index}" data-q="${esc((w.work.title + ' ' + w.work.artist + ' ' + w.work.year).toLowerCase())}">
          <span class="thumb"><img loading="lazy" src="${img(w.work, 500)}" alt="${esc(w.work.title)} by ${esc(w.work.artist)}"></span>
          <span><strong>${esc(w.work.title)}</strong><small>${esc(w.work.artist)}, ${esc(w.work.year)}</small></span>
        </button>`).join('')}</div>
    </section>`).join('');
  $('#index-list').addEventListener('click', e => {
    const c = e.target.closest('.card'); if (!c) return;
    closeIndex();
    focus(works[+c.dataset.i]);
  });
  $('#search').addEventListener('input', e => {
    const q = e.target.value.trim().toLowerCase();
    let any = false;
    for (const b of document.querySelectorAll('.wing-block')) {
      let n = 0;
      for (const c of b.querySelectorAll('.card')) { const on = !q || c.dataset.q.includes(q); c.hidden = !on; n += on; }
      b.hidden = !n; any ||= n > 0;
    }
    $('#index-empty').hidden = any;
  });
}
function openIndex() {
  if (mode === 'intro') return;
  closeMenu();
  body.classList.add('indexing');
  $('#btn-index').setAttribute('aria-pressed', 'true');
  $('#index').setAttribute('aria-hidden', 'false');
  $('#tab-index').setAttribute('aria-selected', 'true'); $('#tab-room').setAttribute('aria-selected', 'false');
  setTimeout(() => { if (matchMedia('(hover: hover)').matches) $('#search').focus({ preventScroll: true }); }, 300);
}
function closeIndex() {
  body.classList.remove('indexing');
  $('#btn-index').setAttribute('aria-pressed', 'false');
  $('#index').setAttribute('aria-hidden', 'true');
  $('#tab-index').setAttribute('aria-selected', 'false'); $('#tab-room').setAttribute('aria-selected', 'true');
}
$('#tab-index').addEventListener('click', openIndex);
$('#tab-room').addEventListener('click', closeIndex);
$('#brand').addEventListener('click', () => { closeZoom(); closeIndex(); unfocus(); });
$('#tab-room').textContent = 'Hall';
$('#btn-index').addEventListener('click', () => body.classList.contains('indexing') ? closeIndex() : openIndex());

/* ───────────────────────── Phone menu ───────────────────────── */
const menu = $('#menu');
$('#menu-wings').innerHTML = WINGS.map((wg, k) => {
  const n = works.filter(w => w.wing === wg).length;
  return `<li><button data-w="${k}" aria-current="false"><i>${wg.no}</i><span><b>${esc(wg.name)}</b><small>${esc(wg.span)} · ${n} works</small></span></button></li>`;
}).join('');
$('#menu-count').textContent = `${total} works`;
function openMenu() {
  if (mode === 'intro') return;
  closeIndex();
  body.classList.add('menu-open');
  menu.setAttribute('aria-hidden', 'false');
  $('#btn-menu').setAttribute('aria-expanded', 'true'); $('#btn-menu').setAttribute('aria-label', 'Close menu');
}
function closeMenu() {
  if (!body.classList.contains('menu-open')) return;
  body.classList.remove('menu-open');
  menu.setAttribute('aria-hidden', 'true');
  $('#btn-menu').setAttribute('aria-expanded', 'false'); $('#btn-menu').setAttribute('aria-label', 'Menu');
}
$('#btn-menu').addEventListener('click', () => body.classList.contains('menu-open') ? closeMenu() : openMenu());
$('#menu-wings').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  closeMenu(); unfocus();
  travel(items.find(x => x.kind === 'wing' && x.wing === WINGS[+b.dataset.w]).theta);
});
$('#menu-index').addEventListener('click', () => { closeMenu(); openIndex(); });
$('#menu-sound').addEventListener('click', () => $('#btn-sound').click());
$('#brand').addEventListener('click', closeMenu);

/* ───────────────────────── Zoom viewer ───────────────────────── */
const Z = { s: 1, x: 0, y: 0, fit: 1, w: 1, h: 1, open: false };
const zImg = $('#zoom-img'), zStage = $('#zoom-stage');
function openZoom(w) {
  const { work } = w;
  Z.open = true;
  body.classList.add('zooming');
  $('#zoom').setAttribute('aria-hidden', 'false');
  $('#zoom-title').textContent = work.title; $('#zoom-artist').textContent = `${work.artist}, ${work.year}`;
  Z.w = Math.min(1920, work.px[0]); Z.h = Z.w * work.px[1] / work.px[0];
  zImg.style.width = Z.w + 'px'; zImg.style.height = Z.h + 'px';
  zImg.alt = `${work.title} by ${work.artist}`;
  zImg.src = img(work, (work.star || w.dw > 2.3) ? 1280 : 960);
  $('#zoom-mini-img').src = img(work, 500);
  $('#zoom-loading').classList.remove('done');
  Z.fit = Math.min(innerWidth * .9 / Z.w, (innerHeight - 110) * .9 / Z.h);
  Z.s = Z.fit; Z.x = (innerWidth - Z.w * Z.s) / 2; Z.y = (innerHeight - 70 - Z.h * Z.s) / 2;
  zApply();
  const hi = new Image();
  hi.onload = () => { if (Z.open) { zImg.src = hi.src; $('#zoom-loading').classList.add('done'); } };
  hi.onerror = () => $('#zoom-loading').classList.add('done');
  hi.src = img(work, 1920);
  setTimeout(() => { if (Z.open) paused = true; }, 650);
}
function closeZoom() {
  if (!Z.open) return;
  Z.open = false; paused = false;
  body.classList.remove('zooming');
  $('#zoom').setAttribute('aria-hidden', 'true');
}
function zClamp() {
  const W = innerWidth, Hh = innerHeight, sw = Z.w * Z.s, sh = Z.h * Z.s;
  Z.x = sw < W ? (W - sw) / 2 : clamp(Z.x, W - sw, 0);
  Z.y = sh < Hh ? (Hh - 70 - sh) / 2 : clamp(Z.y, Hh - sh - 70, 0);
}
function zApply() {
  zClamp();
  zImg.style.transform = `translate(${Z.x}px, ${Z.y}px) scale(${Z.s})`;
  $('#z-level').textContent = Math.round(Z.s / Z.fit * 100) + '%';
  const bx = $('#zoom-mini-box'), sw = Z.w * Z.s, sh = Z.h * Z.s;
  const l = clamp(-Z.x / sw, 0, 1), tp = clamp(-Z.y / sh, 0, 1);
  const wd = clamp(innerWidth / sw, 0, 1 - l), ht = clamp(innerHeight / sh, 0, 1 - tp);
  Object.assign(bx.style, { left: l * 100 + '%', top: tp * 100 + '%', width: wd * 100 + '%', height: ht * 100 + '%' });
}
function zoomAt(cx, cy, f) {
  const ns = clamp(Z.s * f, Z.fit, Math.max(Z.fit * 12, 2.5));
  const k = ns / Z.s;
  Z.x = cx - (cx - Z.x) * k; Z.y = cy - (cy - Z.y) * k; Z.s = ns;
  zApply();
}
{
  const ptrs = new Map(); let pinch = 0, lastTap = 0;
  zStage.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * .0016)); }, { passive: false });
  zStage.addEventListener('pointerdown', e => {
    try { zStage.setPointerCapture(e.pointerId); } catch (err) { /* the pointer already ended */ }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    zStage.classList.add('drag');
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
    const now = performance.now();
    if (now - lastTap < 300 && ptrs.size === 1) zoomAt(e.clientX, e.clientY, Z.s < Z.fit * 2.2 ? 3 : Z.fit / Z.s);
    lastTap = now;
  });
  zStage.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    const p = ptrs.get(e.pointerId), dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch);
      pinch = d;
    } else { Z.x += dx; Z.y += dy; zApply(); }
  });
  const up = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = 0; if (!ptrs.size) zStage.classList.remove('drag'); };
  zStage.addEventListener('pointerup', up); zStage.addEventListener('pointercancel', up);
  $('#z-in').addEventListener('click', () => zoomAt(innerWidth / 2, innerHeight / 2, 1.6));
  $('#z-out').addEventListener('click', () => zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.6));
  $('#z-close').addEventListener('click', closeZoom);
}

/* ───────────────────────── Buttons ───────────────────────── */
$('#p-inspect').addEventListener('click', () => focusW && openZoom(focusW));
$('#p-prev').addEventListener('click', () => paced(-1));
$('#p-next').addEventListener('click', () => paced(1));
$('#p-back').addEventListener('click', unfocus);
$('#prev').addEventListener('click', () => paced(-1));
$('#next').addEventListener('click', () => paced(1));
$('#btn-sound').addEventListener('click', () => {
  const on = !sound.on; sound.start(); sound.setOn(on);
  $('#btn-sound').setAttribute('aria-pressed', String(on));
  $('#menu-sound-state').textContent = on ? 'On' : 'Off';
});
$('#cta').addEventListener('click', () => { if (mode === 'walk') focus(facing()); });
$('#btn-full').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
});

{
  const card = $('#panel .pcard');
  let sy = null, dragY = 0;
  card.addEventListener('pointerdown', e => {
    if (innerWidth > 820 || e.target.closest('button, a')) return;
    if (e.clientY - card.getBoundingClientRect().top > 96 || card.scrollTop > 0) return;
    sy = e.clientY; dragY = 0;
    try { card.setPointerCapture(e.pointerId); } catch (err) { /* the pointer already ended */ }
  });
  card.addEventListener('pointermove', e => {
    if (sy === null) return;
    dragY = Math.max(0, e.clientY - sy);
    card.style.transition = 'none';
    card.style.transform = `translateY(${dragY}px)`;
  });
  const release = () => {
    if (sy === null) return;
    card.style.transition = ''; card.style.transform = '';
    if (dragY > 80) unfocus();
    sy = null; dragY = 0;
  };
  card.addEventListener('pointerup', release);
  card.addEventListener('pointercancel', release);
}

/* ───────────────────────── Input ───────────────────────── */
// Walking is paced. One scroll notch, one swipe or one key press moves exactly one painting,
// and nothing new is taken until you have arrived. Trackpad momentum cannot run you down the hall.
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let down = null, dragging = false, ptrX = 0, ptrY = 0, needsPick = false;
const tip = $('#hover-tip');
const PACE = 720;
let lastStep = -1e9, lastWheel = 0, wheelAcc = 0, wheelArmed = true;
function canStep() {
  return mode !== 'intro' && fadeTarget === 0 && performance.now() - lastStep > PACE && Math.abs(wrap(yawTarget - yaw)) * MID < 1.4;
}
function paced(dir) {
  if (!canStep()) return false;
  lastStep = performance.now();
  step(dir);
  body.classList.add('walked');
  return true;
}
function pick() {
  ndc.set(ptrX / innerWidth * 2 - 1, -(ptrY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(paintMeshes, false)[0];
  return hit ? hit.object.userData.w : null;
}
canvas.addEventListener('pointerdown', e => {
  if (mode === 'intro') { skipIntro(); return; }
  down = { x: e.clientX, y: e.clientY };
  dragging = false;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* the pointer already ended */ }
});
canvas.addEventListener('pointermove', e => {
  ptrX = e.clientX; ptrY = e.clientY;
  if (e.pointerType === 'mouse') {                        // the gentle look-around follows a mouse, never a finger
    px = (e.clientX / innerWidth) * 2 - 1; py = (e.clientY / innerHeight) * 2 - 1;
    needsPick = true;
  }
  if (!down) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y;
  const horiz = Math.abs(dx) >= Math.abs(dy), mag = horiz ? dx : dy;
  if (!dragging && Math.hypot(dx, dy) > 8) { dragging = true; canvas.classList.add('grabbing'); }
  const need = horiz ? Math.min(110, innerWidth * .12) : Math.min(120, innerHeight * .07);
  if (dragging && Math.abs(mag) > need) {
    paced(mag < 0 ? 1 : -1);                              // swipe left or up to walk on
    down.x = e.clientX; down.y = e.clientY;               // a long drag walks on, one painting at a time
  }
});
canvas.addEventListener('pointerup', e => {
  if (!down) return;
  const wasDrag = dragging;
  canvas.classList.remove('grabbing');
  down = null; dragging = false;
  if (wasDrag) return;
  ptrX = e.clientX; ptrY = e.clientY;
  const w = pick();
  if (!w) { if (mode === 'focus') unfocus(); return; }
  if (mode === 'focus' && w === focusW) openZoom(w);
  else focus(w);
});
canvas.addEventListener('pointercancel', () => { down = null; dragging = false; canvas.classList.remove('grabbing'); });
canvas.addEventListener('pointerleave', () => { tip.classList.remove('on'); hoverW = null; px = py = 0; });

addEventListener('wheel', e => {
  if (mode === 'intro' || Z.open || body.classList.contains('indexing') || body.classList.contains('menu-open')) return;
  if (e.target.closest('#panel')) return;
  const now = performance.now(), gap = now - lastWheel;
  lastWheel = now;
  // a fresh gesture (after a pause) re-arms the wheel; a stream of momentum events does not
  if (!wheelArmed && (gap > 180 || now - lastStep > 1500)) wheelArmed = true;
  if (!wheelArmed) return;
  wheelAcc += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 30 : 1);
  if (Math.abs(wheelAcc) < 40) return;
  const dir = Math.sign(wheelAcc);
  wheelAcc = 0; wheelArmed = false;
  if (mode === 'focus') { unfocus(); lastStep = now; return; }
  paced(dir);
}, { passive: true });

addEventListener('keydown', e => {
  if (e.target.matches('input')) { if (e.key === 'Escape') closeIndex(); return; }
  if (mode === 'intro') { if (intro && (e.key === 'Escape' || e.key === ' ')) skipIntro(); return; }
  if (e.key === 'Escape' && body.classList.contains('menu-open')) { closeMenu(); return; }
  if (e.key === 'Escape') {
    if (Z.open) closeZoom(); else if (body.classList.contains('indexing')) closeIndex(); else unfocus();
    return;
  }
  if (Z.open) {
    if (e.key === '+' || e.key === '=') zoomAt(innerWidth / 2, innerHeight / 2, 1.5);
    if (e.key === '-') zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.5);
    return;
  }
  if (body.classList.contains('indexing')) return;
  if (['ArrowRight', 'ArrowUp', 'd', 'D', 'w', 'W'].includes(e.key)) { paced(1); e.preventDefault(); }
  if (['ArrowLeft', 'ArrowDown', 'a', 'A', 's', 'S'].includes(e.key)) { paced(-1); e.preventDefault(); }
  if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('button')) {
    e.preventDefault();
    if (mode === 'walk') focus(facing()); else if (focusW) openZoom(focusW);
  }
  if (e.key === 'i' || e.key === 'I') openIndex();
});
// browsers only allow sound after a gesture: switch it on at the first one
const wake = () => { if (sound.on) { sound.start(); sound.setOn(true); } };
addEventListener('pointerdown', wake, { once: true });
addEventListener('keydown', wake, { once: true });

addEventListener('resize', () => {
  setFov();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  bloom.resolution.set(innerWidth / 2, innerHeight / 2);
  floor.getRenderTarget().setSize(Math.round(innerWidth * DPR * REFL), Math.round(innerHeight * DPR * REFL));
  finish.uniforms.uAspect.value = innerWidth / innerHeight;
  if (Z.open) { Z.fit = Math.min(innerWidth * .9 / Z.w, (innerHeight - 110) * .9 / Z.h); Z.s = Math.max(Z.s, Z.fit); zApply(); }
});

addEventListener('hashchange', () => {
  if (mode === 'intro') return;
  const w = works.find(x => x.work.id === location.hash.slice(1));
  if (w && w !== focusW) focus(w);
});

/* ───────────────────────── Loader ───────────────────────── */
// "Noct | urne": a carved gilt frame opens between the two halves of the name and the collection
// flickers through it while the hall loads. Then it closes, the name joins and glides into the header.
function frameSVG() {
  const W = 300, H = 380, B = 36, sh = [];
  const ring = (a, b, o) => sh.push(`<path fill-rule="evenodd" fill-opacity="${o}" d="M${a} ${a}H${W - a}V${H - a}H${a}Z M${b} ${b}V${H - b}H${W - b}V${b}Z"/>`);
  const dot = (x, y, r, o) => sh.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill-opacity="${o}"/>`);
  const ell = (x, y, rx, ry, rot, o) => sh.push(`<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${rx}" ry="${ry}" transform="rotate(${rot.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})" fill-opacity="${o}"/>`);
  // heights are painted as opacity; the lighting filter turns them into carved, burnished gold
  ring(0, B, .34);
  ring(1.5, 6, .62);
  ring(29, 32, .58);
  ring(32.5, B, .8);
  // a row of pearls just inside the outer lip
  const along = (inset, step, fn) => {
    for (let x = inset + 14; x <= W - inset - 14; x += step) { fn(x, inset, 0); fn(x, H - inset, 180); }
    for (let y = inset + 14; y <= H - inset - 14; y += step) { fn(inset, y, 90); fn(W - inset, y, 270); }
  };
  along(9.5, 7.6, (x, y) => dot(x, y, 2.5, .88));
  // acanthus leaves running round the frame
  let k = 0;
  along(20.5, 15, (x, y, rot) => { k++; ell(x, y, 7.2, 3.6, rot + (k % 2 ? 22 : -22), 1); dot(x, y, 1.6, .7); });
  // rosettes in the corners
  for (const [cx, cy] of [[18, 18], [W - 18, 18], [18, H - 18], [W - 18, H - 18]]) {
    dot(cx, cy, 14, .5);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ell(cx + Math.cos(a) * 8, cy + Math.sin(a) * 8, 5.5, 2.8, a * 180 / Math.PI, .95); }
    dot(cx, cy, 4.5, 1);
  }
  // a shell cartouche crowning the top, a smaller one at the foot, scrolls on the sides
  for (let i = 0; i < 11; i++) { const a = -80 + i * 16; ell(150 + Math.sin(a * Math.PI / 180) * 11, 2 - Math.cos(a * Math.PI / 180) * 11, 3.4, 11, a, 1); }
  dot(150, 4, 7, 1); dot(132, 8, 5, .9); dot(168, 8, 5, .9);
  for (let i = 0; i < 7; i++) { const a = 100 + i * 26.7; ell(150 + Math.sin(a * Math.PI / 180) * 8, H - 1 - Math.cos(a * Math.PI / 180) * 8, 2.8, 8, a, 1); }
  for (const x of [1, W - 1]) { ell(x, H / 2, 6, 15, 0, 1); dot(x, H / 2 - 17, 4, .9); dot(x, H / 2 + 17, 4, .9); }
  return `<defs><filter id="gild" x="-8%" y="-10%" width="116%" height="124%" color-interpolation-filters="sRGB">
      <feComponentTransfer in="SourceAlpha" result="solid"><feFuncA type="discrete" tableValues="0 1 1 1 1 1 1 1 1 1"/></feComponentTransfer>
      <feGaussianBlur in="SourceAlpha" stdDeviation="1.25" result="h"/>
      <feDiffuseLighting in="h" surfaceScale="7" diffuseConstant="1.25" lighting-color="#dcab4e" result="d"><feDistantLight azimuth="235" elevation="40"/></feDiffuseLighting>
      <feSpecularLighting in="h" surfaceScale="7" specularConstant="1.25" specularExponent="26" lighting-color="#fff2cc" result="s"><feDistantLight azimuth="235" elevation="40"/></feSpecularLighting>
      <feComposite in="s" in2="d" operator="arithmetic" k2="1" k3="1" result="lit"/>
      <feComposite in="lit" in2="solid" operator="in" result="gold"/>
      <feDropShadow in="gold" dx="0" dy="10" stdDeviation="11" flood-color="#2a1d08" flood-opacity=".45"/>
    </filter></defs><g filter="url(#gild)">${sh.join('')}</g>`;
}
const ld = $('#loader'), ldImg = $('#ld-img'), ldTitle = $('#ld-title'), ldPct = $('#ld-pct');
$('#ld-frame').innerHTML = frameSVG();
const ldStart = performance.now();
let loadTarget = 0, loadShown = 0, loadDone = false;
function loadProgress(p) { loadTarget = Math.max(loadTarget, p); }
const CYCLE = ['mona', 'satan', 'stanczyk', 'adam', 'jester', 'angel', 'nightmare', 'ambassadors', 'supper', 'scream']
  .map(id => works.find(w => w.work.id === id)).filter(Boolean)
  .map(w => ({ w, ok: false, src: img(w.work, 500) }));
let cycI = 0, cycTimer = 0, opened = false;
function showCyc(c) { ldImg.src = c.src; ldTitle.textContent = c.w.work.title; }
function cycle() {
  for (let k = 0; k < CYCLE.length; k++) { cycI = (cycI + 1) % CYCLE.length; if (CYCLE[cycI].ok) { showCyc(CYCLE[cycI]); return; } }
}
function openLoader() {
  if (opened) return; opened = true;
  setTimeout(() => { ld.classList.add('open'); showCyc(CYCLE[0]); cycTimer = setInterval(cycle, 300); }, Math.max(0, 600 - (performance.now() - ldStart)));
}
CYCLE.forEach((c, i) => {
  const im = new Image();
  if (i === 0) im.fetchPriority = 'high';
  im.onload = () => { c.ok = true; if (i === 0) openLoader(); };
  im.onerror = () => { if (i === 0) openLoader(); };
  im.src = c.src;
});
setTimeout(openLoader, 1800);
function tickLoader(dt) {
  if (loadDone) return;
  loadShown = Math.min(loadTarget, loadShown + Math.max(.003, (loadTarget - loadShown) * (1 - Math.exp(-4 * dt))));
  ldPct.textContent = String(Math.round(loadShown * 100)).padStart(3, '0');
  if (loadShown >= .999 && opened && performance.now() - ldStart > 3000) finishLoader();
}
function finishLoader() {
  loadDone = true;
  setTimeout(() => { clearInterval(cycTimer); const mona = works.find(w => w.work.id === 'mona'); ldImg.src = img(mona.work, 500); ldTitle.textContent = 'Welcome'; }, 150);
  setTimeout(() => ld.classList.add('closing'), 520);
  setTimeout(() => {
    // glide the joined name into the wordmark in the header
    const word = $('#ld-word'), from = word.getBoundingClientRect(), to = $('#brand-word').getBoundingClientRect();
    const s = to.width / from.width;
    const dx = (to.left + to.width / 2) - (from.left + from.width / 2), dy = (to.top + to.height / 2) - (from.top + from.height / 2);
    word.style.transform = `translate(${dx}px, ${dy}px) scale(${s})`;
    ld.classList.add('leaving');
    startIntro();
    setTimeout(() => body.classList.add('landed'), 1150);
  }, 1350);
  setTimeout(() => ld.remove(), 3600);
}
setTimeout(() => loadProgress(1), 12000);           // never keep anyone waiting on a slow image

/* ───────────────────────── Intro ───────────────────────── */
// straight into the hall: the lamps switch on one by one down the corridor, then the house lights rise.
// The header and the rest of the interface arrive with the first lamps.
const INTRO_T = 7.4;
function startIntro() {
  const end = items[0].theta;
  intro = { t: REDUCE ? INTRO_T : -.2, end, start: end + .14 };
  yaw = intro.start;
  intro.when = lamps.map(l => {
    const ahead = -wrap(l.theta - end) * MID;
    if (ahead < -3) return 4.2 + Math.random() * 1.2;
    return .25 + Math.max(0, ahead + 3) * .075 + (l.side ? .1 : 0);
  });
  setTimeout(() => body.classList.add('live'), REDUCE ? 0 : 700);
  if (REDUCE) skipIntro();
}
function skipIntro() {
  if (!intro || mode !== 'intro') return;
  if (intro.t >= INTRO_T - .4) return;
  intro.t = INTRO_T - .4;
  lamps.forEach((l, i) => ignite(i, Math.random() * .3, true));
}
function updateIntro(dt) {
  intro.t += dt;
  const k = clamp(intro.t / (INTRO_T - .6), 0, 1);
  const e = 1 - Math.pow(1 - k, 3);
  yaw = intro.start + (intro.end - intro.start) * e;
  frameW = damp(frameW, facing(intro.end).ow, 2.4, dt);
  walkPose(yaw, wantPos, wantLook, (1 - e) * .1, 1);
  kPos = 4;
  lamps.forEach((l, i) => {
    if (ign[i] === null && intro.t >= intro.when[i]) ignite(i, 0, intro.when[i] > 4 || i % 2 === 1);
  });
  const h = clamp((intro.t - 1.6) / 4, 0, 1);
  shared.uAmb.value = WALL_AMB * h * h * (3 - 2 * h);
  if (intro.t >= INTRO_T) {
    lamps.forEach((l, i) => ignite(i, 0, true));
    mode = 'walk'; yawTarget = yaw = intro.end; kPos = 3;
    body.classList.add('live');
    const id = location.hash.slice(1), w = works.find(x => x.work.id === id);
    if (w) setTimeout(() => focus(w), 300);
  }
}

/* ───────────────────────── Loop ───────────────────────── */
let last = performance.now(), whereTimer = 0, hiTick = 0, idleFrame = false;
const lastCam = new THREE.Vector3(), lastLook = new THREE.Vector3();

// Quality adapts to the device. Frame times are watched in two-second windows; if a device cannot hold
// a smooth rate it steps down, one notch at a time: fewer pixels, then no floor reflection, then no glow
// or dust, then fewer pixels again and less multisampling. It never steps back up, so it never flickers.
const Q = { level: 0, t0: 0, last: 0, gaps: [], bad: 0 };
const blackTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blackTex.needsUpdate = true;
function setPixels(p) { renderer.setPixelRatio(p); composer.setPixelRatio(p); composer.setSize(innerWidth, innerHeight); }
// [what it does, the frame rate below which it is taken]
const QSTEPS = [
  [() => setPixels(Math.max(1, renderer.getPixelRatio() * .82)), 45],
  [() => { floor.onBeforeRender = () => {}; floor.material.uniforms.tDiffuse.value = blackTex; }, 45],
  [() => { bloom.enabled = false; dust.visible = false; }, 40],
  [() => setPixels(Math.max(.85, renderer.getPixelRatio() * .85)), 30],
  [() => { for (const t of [composer.renderTarget1, composer.renderTarget2]) { t.samples = MOBILE ? 0 : 2; t.dispose(); } }, 26],
];
function governQuality(now, still) {
  if (!loadDone || document.hidden || Q.level >= QSTEPS.length) return;
  if (still || fade > .01 || !Q.t0 || now - Q.last > 250) { Q.t0 = still ? 0 : now; Q.last = now; Q.gaps.length = 0; return; }
  Q.gaps.push(now - Q.last); Q.last = now;
  if (now - Q.t0 < 2000) return;
  const g = Q.gaps, mean = g.reduce((a, b) => a + b, 0) / g.length;
  const jitter = Math.sqrt(g.reduce((a, b) => a + (b - mean) ** 2, 0) / g.length);
  const fps = 1000 / mean;
  Q.t0 = now; g.length = 0;
  // a steady 30 is a battery-saver cap (iOS Low Power Mode), not a struggling device: leave it alone
  const capped = fps > 26 && fps < 34 && jitter < 3;
  const [step, below] = QSTEPS[Q.level];
  Q.bad = !capped && fps < below ? Q.bad + 1 : 0;
  if (Q.bad >= 2) { step(); Q.level++; Q.bad = 0; }                  // two poor windows in a row, one notch at a time
}
const tmp = new THREE.Vector3(), lc = new THREE.Color();
function approach(st, v, k, dt) {
  const [a, r, y] = polar(v), f = 1 - Math.exp(-k * dt);
  st[0] += wrap(a - st[0]) * f; st[1] += (r - st[1]) * f; st[2] += (y - st[2]) * f;
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  tickLoader(dt);
  if (paused) return;
  if (loadDone && (hiTick += dt) > .35) { hiTick = 0; pumpHi(); }
  t += dt;
  shared.uTime.value = t;
  for (let i = 0; i < NL; i++) lampI[i] = lampLevel(i);
  pxS = damp(pxS, px, 2.5, dt); pyS = damp(pyS, py, 2.5, dt);

  // fade to black for long trips, swap places in the dark, fade back
  fade = damp(fade, fadeTarget, 7, dt);
  if (fadeTarget === 1 && fade > .97 && onDark) { const f = onDark; onDark = null; f(); snapCam = true; fadeTarget = 0; }
  finish.uniforms.uFade.value = fade;

  if (mode === 'intro') {
    if (intro) updateIntro(dt);
    else walkPose(yaw + .14, wantPos, wantLook);
  } else if (mode === 'walk') {
    const prev = yaw;
    // eased, with a walking speed limit so the hall never rushes past
    const maxStep = 6 / MID * dt;
    yaw += clamp(wrap(yawTarget - yaw) * (1 - Math.exp(-3.3 * dt)), -maxStep, maxStep);
    const stepM = Math.abs(wrap(yaw - prev)) * MID;
    walked += stepM;
    lookSide = damp(lookSide, facing().side ? -1 : 1, 1.6, dt);
    frameW = damp(frameW, facing(yawTarget).ow, 2.4, dt);
    const bob = Math.sin(walked * 2.2) * .025 * clamp(stepM / dt / 3, 0, 1);
    walkPose(yaw, wantPos, wantLook, bob + Math.sin(t * .6) * .01, lookSide);
    wantLook.addScaledVector(tmp.set(Math.cos(yaw), 0, Math.sin(yaw)), -pxS * .5); wantLook.y -= pyS * .45;
    shared.uAmb.value = damp(shared.uAmb.value, WALL_AMB, 2, dt);
    kPos = damp(kPos, 8, .9, dt);
  } else if (mode === 'focus') {
    const w = focusW, ps = panelSize();
    const W = innerWidth, Hh = innerHeight;
    const fullH = Hh + ps.y, availW = W - ps.x, availH = Hh - ps.y - (innerWidth > 820 ? 70 : 60);
    const dMax = CW - w.off - .6;
    // the widest lens this painting needs if we stand as far back as the hall allows
    const tanNeed = Math.max(w.oh * 1.35 * fullH / (2 * dMax * availH), w.ow * 1.22 * fullH / (2 * dMax * availW));
    fovTarget = clamp(Math.max(baseFov(), 2 * Math.atan(tanNeed) * 180 / Math.PI), 30, 100);
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = clamp(Math.max(
      w.oh * 1.35 * fullH / (2 * tan * availH),
      w.ow * 1.22 * fullH / (2 * tan * availW), 1.7), 1.7, dMax);
    const s = w.side ? 1 : -1;
    wantPos.copy(P(w.theta, w.r + s * (w.off + dist), w.y));
    wantLook.copy(P(w.theta, w.r, w.y - (innerWidth > 820 ? .06 : 0)));
    wantLook.addScaledVector(tmp.set(Math.cos(w.theta), 0, Math.sin(w.theta)), pxS * .1 * -s).y -= pyS * .07;
    shared.uAmb.value = damp(shared.uAmb.value, WALL_AMB * .72, 2, dt);
    kPos = damp(kPos, 4, .6, dt);
  }

  if (snapCam) { cp = polar(wantPos); cl = polar(wantLook); snapCam = false; }
  else { approach(cp, wantPos, kPos, dt); approach(cl, wantLook, kPos * 1.15, dt); }
  camPos.copy(P(cp[0], cp[1], cp[2]));
  camLook.copy(P(cl[0], cl[1], cl[2]));
  camera.position.copy(camPos);
  camera.lookAt(camLook);

  if (mode !== 'focus') fovTarget = baseFov();
  camera.fov = damp(camera.fov, fovTarget, 3, dt);
  const ps = viewShift();
  offX = damp(offX, ps.x, 3.2, dt); offY = damp(offY, ps.y, 3.2, dt);
  camera.aspect = (innerWidth + offX) / (innerHeight + offY);
  camera.setViewOffset(innerWidth + offX, innerHeight + offY, offX, offY, innerWidth, innerHeight);
  camera.updateProjectionMatrix();

  if (needsPick && mode !== 'intro' && !dragging && !Z.open) {
    needsPick = false;
    const w = pick();
    if (w !== hoverW) {
      hoverW = w;
      canvas.classList.toggle('point', !!w);
      if (w) tip.innerHTML = `<em>${esc(w.work.title)}</em>${esc(w.work.artist)}, ${esc(w.work.year)}${mode === 'focus' && w === focusW ? ' · click to inspect' : ''}`;
      tip.classList.toggle('on', !!w && matchMedia('(hover: hover)').matches);
    }
    if (hoverW) tip.style.left = ptrX + 'px', tip.style.top = ptrY + 'px';
  }

  const amb = shared.uAmb.value / WALL_AMB;
  hemi.intensity = amb * 1.1;
  const focusLamp = focusW ? focusW.lamp : -1;
  for (const w of works) {
    const I = lampI[w.lamp];
    const dim = mode === 'focus' && w.lamp !== focusLamp ? .6 : 1;
    w.mat.uniforms.uLamp.value = damp(w.mat.uniforms.uLamp.value, I * dim, 6, dt);
    w.mat.uniforms.uHover.value = damp(w.mat.uniforms.uHover.value, w === hoverW ? 1 : 0, 8, dt);
    for (const fm of w.mats) fm.m.envMapIntensity = (.05 + I * .9 + amb * .5) * fm.k;
    w.shadowMat.opacity = .16 * I + .2 * amb;
  }
  for (const pt of portalTexts) pt.m.color.setScalar(.08 + amb * .92);
  for (const tm of textMats) tm.m.color.setScalar(tm.label ? Math.min(1, .05 + amb * .75 + lampI[tm.lamp] * .3) : .03 + lampI[tm.lamp] * .5 + amb * .5);
  for (let i = 0; i < NL; i++) {
    fixtures.lens.setColorAt(i, lc.setRGB(1, .82, .6).multiplyScalar(.04 + lampI[i] * 6));
    beams[i].material.uniforms.uI.value = lampI[i] * (1 - amb * .75) * (mode === 'focus' && i !== focusLamp ? .4 : 1);
  }
  fixtures.lens.instanceColor.needsUpdate = true;

  const target = mode === 'focus' ? focusW : (mode === 'walk' ? facing() : null);
  if (target) {
    const s = target.side ? 1 : -1;
    key.position.lerp(P(target.theta, target.r + s * 3.2, H - .5), 1 - Math.exp(-4 * dt));
    key.target.position.lerp(P(target.theta, target.r, target.y), 1 - Math.exp(-4 * dt));
    key.intensity = damp(key.intensity, 24 * lampI[target.lamp], 3, dt);
  }

  if (mode !== 'intro') {
    whereTimer += dt;
    if (whereTimer > .12) { whereTimer = 0; updateWhere(); }
    mapUpdate();
  }
  // phones rest at half rate when nothing is moving; everything renders at full rate while you walk
  const moved = camPos.distanceToSquared(lastCam) + camLook.distanceToSquared(lastLook);
  lastCam.copy(camPos); lastLook.copy(camLook);
  const still = MOBILE && mode !== 'intro' && fade < .01 && moved < 1e-7;
  governQuality(now, still);
  if (still && (idleFrame = !idleFrame)) return;
  composer.render();
}
requestAnimationFrame(frame);
renderer.compile(scene, camera);
