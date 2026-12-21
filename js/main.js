import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORKS, WINGS, img, source } from './works.js?v=71';
import { layoutBays, BAY_GLSL, buildWindows } from './windows.js?v=71';
import { buildNight, MOONS } from './night.js?v=64';
import { furnish } from './furniture.js?v=71';
import { Sound } from './audio.js?v=50';
import { damaskTexture, friezeTexture, cofferTexture, carving, REPEAT } from './ornament.js?v=60';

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
const MOBILE = /[?&]mobile\b/.test(location.search) || matchMedia('(pointer: coarse)').matches || innerWidth < 760;
const DPR = Math.min(devicePixelRatio, MOBILE ? 1.8 : 1.75);
const REFL = MOBILE ? .35 : .5;
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.NeutralToneMapping;

const scene = new THREE.Scene();
let resting = false;                                               // standing still, drawing the fine picture
function lightRoom() { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose(); }
// If the graphics card resets (sleep, driver update, memory pressure), three.js uploads the scene again,
// but light that was rendered on the card is gone: render it once more.
canvas.addEventListener('webglcontextrestored', () => setTimeout(() => { lightRoom(); night.paint(); restart(); }));
scene.background = new THREE.Color(0x050507);
const camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, .05, 160);
camera.layers.enable(1);                                            // layer 1: things left out of the floor's reflection
lightRoom();

/* ───────────────────────── Layout ───────────────────────── */
// A ring-shaped hallway. Paintings hang on both walls; you walk down the middle.
// phones get a lower, more intimate hall with the art hung a little closer, so paintings fill the frame
const H = MOBILE ? 4.9 : 6.2, EYE = 1.64, GAP = MOBILE ? .86 : 1.9, WING_SLOT = 4.8, CW = 7.4;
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
  gilt:     { t: .2, d: .15,   parts: [['gilt', 'gold']] },
  light:    { t: .14, d: .115, parts: [['light', 'paleGold']], liner: .045 },
  dark:     { t: .165, d: .135, parts: [['lip', 'gold'], ['ebony', 'ebony']] },
  thin:     { t: .045, d: .055, parts: [['thin', 'black']] },
  thinGold: { t: .13, d: .115, parts: [['light', 'gold']] },
};

function dims(w) {
  // the real size sets how large it hangs; the picture itself sets the proportions, so nothing is ever stretched
  const [h, wd] = w.size, [x0, y0, x1, y1] = w.crop || [0, 0, 1, 1];
  const S = clamp(.95 + .0032 * Math.sqrt(h * wd), 1.0, 2.5), a = w.px[0] * (x1 - x0) / (w.px[1] * (y1 - y0));
  if (MOBILE) {                                                    // phones: a larger, more even hang, so every work has presence
    let p = clamp(1.24 + .0026 * Math.sqrt(h * wd), 1.34, 1.95);
    p = Math.min(p, 2.3 / Math.sqrt(a), 2.2 * Math.sqrt(a));
    return { S: p, dw: p * Math.sqrt(a), dh: p / Math.sqrt(a) };
  }
  return { S, dw: S * Math.sqrt(a), dh: S / Math.sqrt(a) };
}

// Every painting hangs on the outer wall, on your left as you walk, so the next one is always to the right.
// The inner wall is all windows onto the night.
const wingData = WINGS.map(wing => ({ wing, list: WORKS.filter(w => w.wing === wing.id).map(work => {
  const { S, dw, dh } = dims(work);
  const F = FRAMES[work.frame];
  const t = F.t * (work.frame === 'gilt' ? clamp(.75 + S * .14, .8, 1.1) : 1);
  const inset = (F.liner || 0) + (work.mat || 0);
  return { kind: 'work', work, wing, dw, dh, F, t, inset, ow: dw + 2 * (inset + t), oh: dh + 2 * (inset + t), side: 0 };
}) }));
const CLEAR = 1.1;                                                 // clear wall beside a doorway

// the ring is exactly as long as the paintings need
const wingLen = d => WING_SLOT + CLEAR + d.list.reduce((a, w) => a + w.ow + GAP, 0);
const R = wingData.reduce((a, d) => a + wingLen(d), 0) / TAU;
const RI = R - CW, MID = R - CW / 2;

const items = [], portals = [];
{
  let x = 0;                                                       // metres along the wall; angles grow as you walk
  for (const d of wingData) {
    portals.push({ theta: x / R, wing: d.wing });
    items.push({ kind: 'wing', wing: d.wing, theta: (x + WING_SLOT / 2 + .3) / R, side: 0, r: R });
    let q = x + WING_SLOT + GAP / 2;
    for (const w of d.list) { w.theta = (q + w.ow / 2) / R; w.r = R; q += w.ow + GAP; items.push(w); }
    x += wingLen(d);
  }
}
// walking order: wing by wing, each in the order it is listed
const works = wingData.flatMap(d => d.list);
works.forEach((w, i) => { w.index = i; w.y = Math.max(2.05, w.oh / 2 + .75); });
const bays = layoutBays(portals.map(p => p.theta), RI, !MOBILE);
const total = works.length;
const lamps = items.map(it => it.kind === 'work'
  ? { theta: it.theta, y: it.y + .1, hw: it.ow / 2 + .55, hh: it.oh / 2 + .55, side: it.side }
  : { theta: it.theta, y: 2.45, hw: 1.6, hh: 1.25, side: it.side });
const NL = lamps.length;
const lampI = new Float32Array(NL);
const lampS = new Float32Array(lamps.map(l => l.side));
const lampU = lamps.map(l => new THREE.Vector4(l.theta, l.y, l.hw, l.hh));
items.forEach((it, i) => it.lamp = i);

// for every direction round the ring, the four nearest lamps on each wall: a pixel then checks 4 lamps, not all of them
const nearTex = (() => {
  const N = 1024, d = new Float32Array(N * 2 * 4);
  for (let sd = 0; sd < 2; sd++) for (let i = 0; i < N; i++) {
    const a = (i + .5) / N * TAU - Math.PI;
    const near = lamps.map((l, k) => [k, Math.abs(wrap(l.theta - a))]).filter(([k]) => lamps[k].side === sd).sort((p, q) => p[1] - q[1]);
    for (let k = 0; k < 4; k++) d[(sd * N + i) * 4 + k] = near[k] ? near[k][0] : -1;
  }
  const x = new THREE.DataTexture(d, N, 2, THREE.RGBAFormat, THREE.FloatType); x.needsUpdate = true; return x;
})();
const shared = {
  uNear: { value: nearTex },
  uL: { value: lampU }, uI: { value: lampI }, uS: { value: lampS },
  uR: { value: R }, uRI: { value: RI }, uH: { value: H }, uAmb: { value: 0 }, uTime: { value: 0 },
};
const LAMP_GLSL = /* glsl */`
  #define NL ${NL}
  #define PI 3.14159265
  uniform sampler2D uNear; uniform vec4 uL[NL]; uniform float uI[NL]; uniform float uS[NL]; uniform float uR, uRI, uH, uAmb, uTime;
  vec4 nearest(float ang, int wall) { return texelFetch(uNear, ivec2(int(fract((ang + PI) / (2. * PI)) * 1024.), wall), 0); }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= .5; } return v; }
  float fbm3(vec2 p) { return noise(p) * .54 + noise(p * 2.03 + 17.1) * .28 + noise(p * 4.1 + 5.7) * .15; }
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
// Above the brass rail: a frieze of laurel swags, a projecting cornice with dentils, then a softly lit cove.
const Y_RAIL = H - (MOBILE ? 1.32 : 1.72), FR_H = MOBILE ? .44 : .56, Y_FR = Y_RAIL + .09, Y_COR = Y_FR + FR_H + .05;
const DAM_H = (Y_RAIL - .18) / (MOBILE ? 3 : 4), DAM_W = DAM_H / 1.5;
const damask = { value: damaskTexture(MOBILE ? 512 : 1024, 6) };
const frieze = { value: friezeTexture(MOBILE ? 1024 : 2048, 6) };
const WALL_VS = `varying vec3 vW; varying vec2 vD; varying float vF; uniform float uRep, uRepF;
  void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; vF = uv.x * uRepF; vD = vec2(uv.x * uRep, (w.y - .18) / ${DAM_H.toFixed(5)}); gl_Position = projectionMatrix * viewMatrix * w; }`;
const uBay = { value: bays.tex };
function wallMaterial(inner) {
  return new THREE.ShaderMaterial({
    side: inner ? THREE.FrontSide : THREE.BackSide,
    uniforms: Object.assign({ uDam: damask, uRep: { value: Math.round(TAU * (inner ? RI : R) / DAM_W) }, uBay, uFri: frieze, uRepF: { value: Math.round(TAU * (inner ? RI : R) / (FR_H * 4)) } }, shared), vertexShader: WALL_VS,
    fragmentShader: LAMP_GLSL + /* glsl */`
      varying vec3 vW; varying vec2 vD; varying float vF; uniform sampler2D uDam, uFri;
      ${BAY_GLSL(bays.win)}
      void main() {
        float ang = atan(vW.x, -vW.z), y = vW.y;
        ${inner ? 'if (opening(bayX(ang, uRI), y)) discard;' : ''}
        float rr = ${inner ? 'uRI' : 'uR'};
        float light = 0.;
        vec4 near = nearest(ang, ${inner ? 1 : 0});
        for (int k = 0; k < 4; k++) {
          int i = int(near[k]); if (i < 0) continue;
          float I = uI[i]; if (I < .001) continue;
          vec4 L = uL[i];
          float dx = arcDx(ang, L.x, rr); if (abs(dx) > L.z * 3.5) continue;
          light += I * pool(dx, y - L.y, L);
        }
        vec3 alb = vec3(.905, .898, .884);
        float n = noise(vec2(ang * rr * 4., y * 4.)) * .6 + noise(vec2(ang * rr * 29., y * 29.)) * .4;
        alb *= .988 + n * .024;
        float zone = smoothstep(.2, .23, y) * smoothstep(${(Y_RAIL - .02).toFixed(3)}, ${(Y_RAIL - .05).toFixed(3)}, y);
        float dm = texture2D(uDam, vD).r;
        // the lamps hang above, so the upper edge of the relief catches light and the lower edge falls into shade
        float edge = texture2D(uDam, vD - vec2(0., .0045)).r - texture2D(uDam, vD + vec2(0., .0045)).r;
        alb = mix(alb, alb * vec3(.892, .866, .834), dm * zone);
        alb += edge * zone * vec3(.05, .049, .046);
        float sk = step(y, .17);
        alb = mix(alb, vec3(.93, .925, .91), sk);
        alb *= 1. - .75 * aaLine(y - .177, .006) - .6 * aaLine(y, .014);
        alb += vec3(.08) * aaLine(y - .165, .003);
        // the frieze, its ground a shade warmer than the wall so the white swags stand out
        float inF = smoothstep(${Y_FR.toFixed(3)}, ${(Y_FR + .008).toFixed(3)}, y) * smoothstep(${(Y_FR + FR_H).toFixed(3)}, ${(Y_FR + FR_H - .008).toFixed(3)}, y);
        vec2 uf = vec2(${inner ? '-' : ''}vF, (y - ${Y_FR.toFixed(3)}) / ${FR_H.toFixed(3)});
        vec2 fz = texture2D(uFri, uf).rg;
        float lift = texture2D(uFri, uf - vec2(0., .014)).r - texture2D(uFri, uf + vec2(0., .014)).r;
        vec3 ground = vec3(.74, .705, .635), gold = vec3(.74, .575, .315);
        alb = mix(alb, mix(ground, vec3(.95, .94, .915), smoothstep(.1, .5, fz.r)) + lift * .13, inF);
        alb = mix(alb, gold * (.85 + lift * .9), inF * smoothstep(.35, .7, fz.g));
        // gilded fillets under and over it
        float fil = aaLine(y - ${Y_RAIL.toFixed(3)}, .016) + aaLine(y - ${(Y_FR + FR_H + .02).toFixed(3)}, .012);
        alb = mix(alb, gold * (1.05 - .35 * step(y, ${Y_RAIL.toFixed(3)})), clamp(fil, 0., 1.));
        alb *= 1. - .5 * aaLine(y - (uH - .02), .02);
        float grad = (.66 + .34 * smoothstep(0., 1.8, y)) * (1. - .28 * smoothstep(2.8, uH - .9, y));
        float cove = smoothstep(uH - 1.6, uH - .05, y) * .5;
        float glow = step(${(Y_COR + .3).toFixed(3)}, y) * exp(-(y - ${(Y_COR + .3).toFixed(3)}) * 2.6);           // light hidden behind the cornice
        float ao = mix(.6, 1., smoothstep(0., .45, y));
        vec3 col = alb * (vec3(1., .985, .952) * uAmb * (grad + cove * .55) + vec3(1., .84, .62) * uAmb * glow * .5 + vec3(1., .87, .71) * light * .58) * ao;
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

const windows = buildWindows({ scene, P, RI, shared, layout: bays, tall: !MOBILE });
const night = buildNight({ scene, renderer, P, RI, shared, bays, tall: !MOBILE });
const interior = furnish({ scene, P, RI, bays: bays.bays, piers: bays.piers, tall: !MOBILE, aniso: 6, chunks: night.chunks });

// the cornice: a moulding that really projects, turned round both walls, with dentils and two gilded beads
{
  const prof = [[0, 0, 0], [.035, 0, 0], [.05, .012, 1], [.05, .03, 1], [.035, .04, 0], [.045, .05, 0], [.045, .135, 2], [.1, .14, 0], [.125, .16, 0], [.15, .185, 0], [.19, .2, 0],
    [.27, .205, 0], [.27, .262, 0], [.285, .268, 1], [.29, .28, 1], [.285, .29, 1], [.31, .31, 0], [.335, .335, 0], [.34, .36, 0], [0, .37, 0]];
  const k = MOBILE ? .8 : 1, N = MOBILE ? 240 : 420;
  for (const inner of [false, true]) {
    const pos = [], nor = [], kind = [], idx = [], rr = inner ? RI : R, sg = inner ? 1 : -1;
    prof.slice(0, -1).forEach(([p0, y0], j) => {                    // a flat-shaded band between each pair of points
      const [p1, y1, kd] = prof[j + 1], l = Math.hypot(p1 - p0, y1 - y0) || 1, nr = sg * (y1 - y0) / l, ny = -(p1 - p0) / l, b = pos.length / 3;
      for (let i = 0; i <= N; i++) { const a = i / N * TAU - Math.PI;
        for (const [p, y] of [[p0, y0], [p1, y1]]) { const v = P(a, rr + sg * p * k, Y_COR + y * k); pos.push(v.x, v.y, v.z); nor.push(nr, ny); kind.push(Math.min(prof[j][2], kd) === kd ? kd : 0); }
        if (i < N) { const q = b + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('nrm', new THREE.Float32BufferAttribute(nor, 2)); g.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1));
    g.setIndex(idx);
    scene.add(new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { uAmb: shared.uAmb, uSg: { value: sg } },
      vertexShader: `attribute vec2 nrm; attribute float kind; varying vec2 vN; varying float vK; varying vec3 vW;
        void main(){ vN = nrm; vK = kind; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform float uAmb, uSg; varying vec2 vN; varying float vK; varying vec3 vW;
        void main(){
          float arc = atan(vW.x, -vW.z) * ${rr.toFixed(3)};
          float lit = .66 + .3 * (vN.x * uSg) + .22 * vN.y;             // faces turned to the hall and up are lighter
          vec3 col = vec3(.93, .915, .885) * lit;
          if (vK > 1.5) {                                                // dentils, melting to their average far away
            float u = arc / ${(TAU * rr / Math.round(TAU * rr / .115)).toFixed(5)}, w = fwidth(u) + 1e-4, f = abs(fract(u) - .5);
            float gap = mix(smoothstep(.31 - w, .31 + w, f), .38, clamp(w * 2.2 - .3, 0., 1.));
            col *= 1. - .62 * gap;
          } else if (vK > .5) col = mix(vec3(.34, .2, .06), vec3(1., .78, .42), clamp(lit * 1.25 - .25, 0., 1.));
          gl_FragColor = vec4(col * uAmb * 1.05, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })));
  }
}

// ceiling: ivory coffers with gilded roses either side of a glowing laylight
{
  const geo = new THREE.RingGeometry(RI, R, 480, 8);
  geo.rotateX(Math.PI / 2); geo.translate(0, H, 0);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: Object.assign({ uCof: { value: cofferTexture(MOBILE ? 256 : 512, 6) } }, shared), vertexShader: WORLD_VS,
    fragmentShader: LAMP_GLSL + /* glsl */`
      varying vec3 vW; uniform sampler2D uCof;
      void main() {
        float r = length(vW.xz), ang = atan(vW.x, -vW.z), arc = ang * r;
        float l0 = uRI + 2.55, l1 = uR - 2.55;
        // two rows of coffers on each side; e runs from the wall (0) to the laylight (1)
        float d = min(uR - r, r - uRI), e = (d - .42) / 1.86, side = step(uR - 3.7, r);
        float ring = side > .5 ? uR - 1.35 : uRI + 1.35, n = floor(6.2831853 * ring / .93 + .5);
        vec3 ivory = vec3(.86, .845, .81);
        float in2 = step(0., e) * step(e, 1.);
        vec2 cu = vec2(ang / 6.2831853 * n, e * 2.);
        vec2 cf = textureGrad(uCof, cu, vec2(dFdx(arc) * n / (6.2831853 * r), dFdx(e) * 2.), vec2(dFdy(arc) * n / (6.2831853 * r), dFdy(e) * 2.)).rg;
        vec3 col = mix(ivory * .8, mix(ivory * cf.r, vec3(.78, .56, .26), smoothstep(.25, .6, cf.g)), in2);
        col = mix(col, vec3(.8, .58, .27), clamp(aaLine(e, .009) + aaLine(e - 1., .009) + aaLine(d - 2.44, .02), 0., 1.));
        col *= uAmb * (.44 + .3 * smoothstep(.9, 0., d) + .2 * smoothstep(1.4, 2.5, d));
        if (r > l0 && r < l1) {
          float u = (r - l0) / (l1 - l0);
          float cell = mod(arc, 1.35) - .675;
          float mull = max(aaLine(abs(cell) - .675, .022), aaLine(r - (l0 + l1) * .5, .02));
          float frame = 1. - smoothstep(.03, .07, min(r - l0, l1 - r));
          float diff = .9 + .1 * fbm3(vec2(arc, r) * .6) - .1 * pow(abs(u - .5) * 2., 2.);
          vec3 glass = vec3(1., .975, .93) * uAmb * 1.12 * diff;
          col = mix(glass, vec3(.42, .3, .14) * uAmb, clamp(mull + frame, 0., 1.));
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
    uniforms: Object.assign({ uBay: { value: null }, color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } }, shared),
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
      ${BAY_GLSL(bays.win)}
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
        for (int wall = 0; wall < 2; wall++) {
          vec4 near = nearest(ang, wall);
          for (int k = 0; k < 4; k++) {
            int i = int(near[k]); if (i < 0) continue;
            float I = uI[i]; if (I < .001) continue;
            float dx = arcDx(ang, uL[i].x, wall == 1 ? uRI : uR), dd = wall == 1 ? di : dw;
            spill += I * exp(-dx * dx / (uL[i].z * uL[i].z * 1.3) - dd * dd / 3.);
          }
        }
        float band = .5, arc = ang * (uR - 3.7);
        float fa = fwidth(arc) + fwidth(r);
        float detail = clamp(1. - fa * 5., 0., 1.);            // fade fine detail with distance so it never shimmers
        float cloud = fbm3(vec2(arc, r) * .32);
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
          float vein = pow(1. - abs(sin(dot(q, vec2(2.1, 1.3)) + fbm3(q * 1.7 + h * 7.) * 4.)), 28.) * detail;
          base = vec3(.0062, .0058, .0058) * (.75 + .55 * cloud + h * .18) + vec3(.042, .040, .038) * vein;
          base = mix(base, vec3(.3, .235, .13), joint * .7 * detail);
          base = mix(base, vec3(.11, .102, .09) * (.9 + .2 * cloud), cab * (.3 + .7 * detail));
        }
        // moonlight lying across the floor below each window, with the shadow of the glazing bars
        float bx = bayX(ang, uRI) / (1. + di * .05), hw = ${bays.win.hw.toFixed(2)};
        float moonlit = smoothstep(hw, hw - .16, abs(bx)) * smoothstep(.55, .95, di) * smoothstep(4.3, 2.2, di);
        moonlit *= 1. - .6 * max(smoothstep(.07, .02, abs(bx)), max(smoothstep(.05, .01, abs(abs(bx) - hw * .5)), smoothstep(.07, .02, abs(fract(di * 1.05) - .5) / 1.05)));
        float strip = max(aaLine(dw - band, .005), aaLine(di - band, .005));
        vec3 V = normalize(cameraPosition - vW);
        float fr = .05 + .95 * pow(1. - clamp(V.y, 0., 1.), 5.);
        vec3 col = base * (1. + uAmb * 1.4 + spill * 2.4) + refl * mix(.075, .34, fr) + moonlit * vec3(.055, .078, .13) * (1. - .5 * uAmb);
        col = mix(col, vec3(.62, .46, .24) * (.12 + uAmb * .55 + spill * .5) + refl * .25, strip);
        col *= mix(.5, 1., smoothstep(0., .3, dw)) * mix(.5, 1., smoothstep(0., .3, di));
        gl_FragColor = vec4(safe(col), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };
  floor = new Reflector(new THREE.RingGeometry(RI, R, 480, 6), {
    shader, clipBias: .003, multisample: 0,
    textureWidth: Math.round(innerWidth * DPR * REFL), textureHeight: Math.round(innerHeight * DPR * REFL),
  });
  floor.rotateX(-Math.PI / 2);
  for (const k of Object.keys(shared)) floor.material.uniforms[k] = shared[k];
  floor.material.uniforms.uBay = uBay;
  // it is blurred by the marble anyway, so in motion it is refreshed every other frame
  const mirror = floor.onBeforeRender; let turn = 0;
  floor.onBeforeRender = (...a) => { if (!resting && turn++ % 2) return; mirror(...a); };
  scene.add(floor);
}

// lamp tracks either side of the laylight, one fixture per painting
const fixtures = [];
{
  const trackY = H - .3, trackR = [R - 2.1, RI + 2.1];
  const metal = new THREE.MeshStandardMaterial({ color: 0x0e0e11, metalness: .6, roughness: .4 });
  for (const tr of [trackR[0]]) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(tr, .025, 5, 240), metal);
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
        for (int wall = 0; wall < 2; wall++) {
          vec4 near = nearest(ang, wall); float dw = wall == 1 ? r - uRI : uR - r;
          for (int k = 0; k < 4; k++) {
            int i = int(near[k]); if (i < 0) continue;
            float I = uI[i]; if (I < .001) continue;
            float across = arcDx(ang, uL[i].x, wall == 1 ? uRI : uR) / (uL[i].z * (.35 + dw * .12));
            b += I * exp(-across * across * 2.) * smoothstep(3.6, .4, dw) * smoothstep(-1.2, 1.2, p.y - uL[i].y + dw * .9);
          }
        }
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

// brass stanchions and red velvet rope before the paintings
const hideable = [...windows.far, ...night.far];                                 // things that can be round the bend
{
  const brass = new THREE.MeshStandardMaterial({ color: 0xbf9d62, metalness: 1, roughness: .28 });
  const velvet = new THREE.MeshStandardMaterial({ color: 0x560a17, roughness: .9, metalness: 0, envMapIntensity: .45 });
  const post = mergeGeometries([
    new THREE.CylinderGeometry(.02, .024, .9, 10, 1, true).translate(0, .46, 0),
    new THREE.CylinderGeometry(.13, .15, .03, 20, 1, true).translate(0, .015, 0),
    new THREE.CylinderGeometry(.05, .13, .03, 20, 1, true).translate(0, .045, 0),
    new THREE.SphereGeometry(.042, 14, 9).translate(0, .93, 0),
    new THREE.TorusGeometry(.03, .008, 5, 12).rotateX(Math.PI / 2).translate(0, .86, 0),
  ]);
  // built in short runs, so the ones round the bend are never drawn
  const rr = R - ROPE, n = Math.round(TAU * rr / 3.4), RUN = 6, o = new THREE.Object3D();
  for (let k = 0; k < n; k += RUN) {
    const m = Math.min(RUN, n - k), im = new THREE.InstancedMesh(post, brass, m), ropes = [];
    for (let q = 0; q < m; q++) {
      const i = k + q; o.position.copy(P(i / n * TAU, rr)); o.updateMatrix(); im.setMatrixAt(q, o.matrix);
      const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, pts = [];
      for (let v = 0; v <= 20; v++) { const t = v / 20; pts.push(P(a0 + (a1 - a0) * t, rr, .86 - .22 * 4 * t * (1 - t))); }
      ropes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, .019, 6));
    }
    im.computeBoundingSphere();
    const rope = new THREE.Mesh(mergeGeometries(ropes), velvet);
    im.userData.ang = rope.userData.ang = (k + m / 2) / n * TAU;
    hideable.push(im, rope); scene.add(im, rope);
  }
}

// a classical doorway at the entrance to every wing, its name in gilded letters on the lintel
const portalTexts = [], doorStone = [];
function drawInscription(pt) {
  const x = pt.c.getContext('2d', { willReadFrequently: true }), W = pt.c.width, Hc = pt.c.height;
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
  const stone = new THREE.MeshStandardMaterial({ color: 0xd8d1c4, roughness: .82, metalness: 0 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xe0d9cc, roughness: .6, metalness: 0 });
  const hP = MOBILE ? 3.3 : 3.75, pw = .82, pd = .6;
  const fluteM = new THREE.MeshStandardMaterial({ color: 0xb9b1a3, roughness: .9 });
  doorStone.push(stone, trim, fluteM);
  const fluteG = new THREE.BoxGeometry(.035, hP - 1.1, .01);
  for (const po of portals) {
    const th = po.theta;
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
    // the inscription in gilded capitals: facing you as you walk in
    {
      const sgn = 1, wing = po.wing;
      const c = document.createElement('canvas'); c.width = 2048; c.height = 220;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
      const pt = { m, c, tex, label: `${wing.no}  ·  ${wing.name.toUpperCase()}` };
      drawInscription(pt);
      portalTexts.push(pt);
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(CW * .9, CW * .9 * 220 / 2048), m);
      pl.position.set(sgn * (pw / 2 + .006), hP + .5, 0); pl.rotation.y = sgn * Math.PI / 2;
      g.add(pl);
    }
    scene.add(g);
  }
}

/* ───────────────────────── Frames ───────────────────────── */
const FINISH = {
  gold:     () => new THREE.MeshStandardMaterial({ color: 0xc8a565, metalness: 1, roughness: .34, vertexColors: true, envMapIntensity: 0 }),
  paleGold: () => new THREE.MeshStandardMaterial({ color: 0xd6c194, metalness: .95, roughness: .42, vertexColors: true, envMapIntensity: 0 }),
  ebony:    () => new THREE.MeshStandardMaterial({ color: 0x3a2014, metalness: .1, roughness: .42, vertexColors: true, envMapIntensity: 0 }),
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
  const x = c.getContext('2d', { willReadFrequently: true }), d = x.createImageData(N, N);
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
  uniform sampler2D map; uniform float uLamp, uHover, uReady, uAmb, uArch; uniform vec4 uCrop; uniform vec2 uSize; varying vec2 vUv;
  void main() {
    vec3 c = mix(vec3(.05), texture2D(map, uCrop.xy + vUv * uCrop.zw, -.5).rgb, uReady);
    c = pow(c, vec3(.88));                                     // open the shadows, which the final grade would otherwise swallow
    // up close the paint has a surface: the weave of the canvas and the ridges of the brush catch the lamp above
    vec2 px = fwidth(vUv); float near = smoothstep(.0022, .0007, max(px.x, px.y));
    if (near > 0. && uReady > .5) {
      vec2 o = vec2(0., .0011), u0 = uCrop.xy + vUv * uCrop.zw; const vec3 LUM = vec3(.3, .59, .11);
      float ridge = dot(texture2D(map, u0 - o).rgb - texture2D(map, u0 + o).rgb, LUM);
      vec2 w = vUv * uSize * 620.; float weave = sin(w.x) * sin(w.y) + .5 * sin(w.x * .5) * sin(w.y * .5);
      c *= 1. + near * (clamp(ridge * .55, -.12, .14) + weave * .012);
    }
    // round-topped paintings: the scan's blank corners become dark gilded spandrels
    vec2 q = vec2((vUv.x - .5) / .5, max(0., vUv.y - 1. + uArch) / max(uArch, .01));
    c = mix(c, vec3(.17, .115, .045) * (.8 + .3 * vUv.y), step(.01, uArch) * smoothstep(.968, .982, length(q)));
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
// 16 on a computer); the rest fall back to their light 500px image, so no device runs out of memory.
const HI_MAX = MOBILE ? 8 : 16, HI_W = MOBILE ? 960 : 1280, FOCUS_W = MOBILE ? 1280 : 1920, HI_PAR = MOBILE ? 2 : 3;
let hiBusy = 0;
const finest = [];                                                 // the last few paintings seen up close, at full sharpness
function showTex(w, tex) {
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = maxAniso;
  w.mat.uniforms.map.value = tex; w.mat.uniforms.uReady.value = 1; restart();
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
  scene.add(g); w.group = g;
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
    uniforms: { map: { value: null }, uLamp: { value: 0 }, uHover: { value: 0 }, uReady: { value: 0 }, uAmb: shared.uAmb, uArch: { value: work.arch || 0 }, uCrop: { value: cropOf(work) }, uSize: { value: new THREE.Vector2(dw, dh) } },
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
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#2a2620'; x.fillRect(0, 0, 512, 512);
  x.fillStyle = '#d8cfbf'; x.textAlign = 'center';
  x.font = 'italic 40px "Cormorant Garamond", Georgia, serif'; x.fillText(work.title.slice(0, 26), 256, 250);
  x.font = '22px Inter, sans-serif'; x.fillText('Image unavailable offline', 256, 290);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* wall text: labels and section titles */
const textMats = [];
const PLAQUE = MOBILE ? { w: .38, off: .16 } : { w: .44, off: .28 };   // the label beside each painting: its width and distance, in metres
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
    const c = document.createElement('canvas'); c.width = 640; c.height = 375;
    const x = c.getContext('2d', { willReadFrequently: true });
    const g2 = x.createLinearGradient(0, 0, 0, 375); g2.addColorStop(0, '#1b1916'); g2.addColorStop(1, '#0d0c0b');
    x.fillStyle = g2; x.fillRect(0, 0, 640, 375);
    x.strokeStyle = 'rgba(201,164,92,.75)'; x.lineWidth = 3; x.strokeRect(12, 12, 616, 351);
    x.fillStyle = '#f3ede2';
    x.font = 'italic 500 62px "Cormorant Garamond", Georgia, serif';
    const lines = wrapText(x, work.title, 556).slice(0, 2);
    let yy = lines.length > 1 ? 92 : 118;
    for (const l of lines) { x.fillText(l, 42, yy); yy += 60; }
    x.fillStyle = '#d8b36a'; x.font = '500 44px "Cormorant Garamond", Georgia, serif';
    x.fillText(work.artist, 42, yy + 12, 556); yy += 62;
    x.font = '400 31px Inter, sans-serif'; x.fillStyle = 'rgba(243,237,226,.8)';
    x.fillText(work.year, 42, yy + 12);
    x.fillStyle = 'rgba(243,237,226,.5)'; x.font = '500 23px Inter, sans-serif';
    x.fillText(`${w.wing.no}  ·  ${w.index + 1} / ${total}`, 42, 334);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    const m = new THREE.MeshBasicMaterial({ map: t });
    const lw = PLAQUE.w, lh = lw * 375 / 640;
    const dir = w.side ? -1 : 1;                                  // always to the viewer's right
    const a = w.theta + dir * (w.ow / 2 + PLAQUE.off + lw / 2) / w.r;
    const lr = w.side ? w.r + .015 : w.r - .015;
    scene.add(onWall(new THREE.Mesh(new THREE.PlaneGeometry(lw, lh), m), a, lr, Math.min(1.4, w.y), w.side));
    textMats.push({ m, lamp: w.lamp, label: true });
  }
  for (const it of items.filter(i => i.kind === 'wing')) {
    const { wing } = it;
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1000;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.textAlign = 'center';
    x.fillStyle = '#8a6526'; x.font = 'italic 500 250px "Cormorant Garamond", Georgia, serif';
    x.fillText(wing.no, 800, 290);
    x.fillStyle = '#0b0907'; x.font = '600 142px "Cormorant Garamond", Georgia, serif';
    let yy = 470;
    for (const l of wrapText(x, wing.name, 1500)) { x.fillText(l, 800, yy); yy += 130; }
    x.fillStyle = '#3a3128'; x.font = '600 42px Inter, sans-serif'; if ('letterSpacing' in x) x.letterSpacing = '5px';
    x.fillText(wing.span, 800, yy + 6);
    if ('letterSpacing' in x) x.letterSpacing = '0px';
    x.font = 'italic 600 64px "Cormorant Garamond", Georgia, serif'; x.fillStyle = '#15110d';
    yy += 100;
    for (const l of wrapText(x, wing.blurb, 980)) { x.fillText(l, 800, yy); yy += 70; }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false });
    const mesh = onWall(new THREE.Mesh(bend(new THREE.PlaneGeometry(3.2, 2, 24, 1), it.r + (it.side ? .015 : -.015), !!it.side), m), it.theta, it.r + (it.side ? .015 : -.015), 2.45, it.side);
    mesh.renderOrder = 2;
    scene.add(mesh);
    textMats.push({ m, lamp: it.lamp, label: false });
  }
}
drawWallText();

const key = new THREE.SpotLight(0xffe6c4, 0, 14, .45, .65, 1.2);
scene.add(key, key.target);
const hemi = new THREE.HemisphereLight(0xf6f0e6, 0x2a241e, 0);
const sun = new THREE.DirectionalLight(0xffeed6, 0);
scene.add(hemi, sun, sun.target);

/* ───────────────────────── Post ───────────────────────── */
// The hall is drawn once into a multisampled buffer (a compact float format, half the memory of the usual one).
// A quarter-size copy is blurred for a faint glow, and one last pass does everything else: glow, tone, grade, fade.
// Two ways to draw. While you move: fewer pixels, so it stays fluid. The moment you stand still: full resolution,
// and every new frame is nudged by a fraction of a pixel and averaged in, which smooths edges, carving and
// distant patterns far better than any single frame could.
const HDR = renderer.extensions.has('EXT_color_buffer_float')
  ? { format: THREE.RGBFormat, type: THREE.HalfFloatType, internalFormat: 'R11F_G11F_B10F' }
  : { type: THREE.HalfFloatType };                                  // some older phones cannot draw into the compact format
const sceneRT = new THREE.WebGLRenderTarget(4, 4, { ...HDR, samples: MOBILE ? 2 : 4 }), restRT = new THREE.WebGLRenderTarget(4, 4, { ...HDR, samples: 2 });
const accum = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
const glowA = new THREE.WebGLRenderTarget(4, 4, { ...HDR, depthBuffer: false }), glowB = glowA.clone();
const QUAD_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const pass = (uniforms, fragmentShader) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: QUAD_VS, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false }));
const blend = pass({ tMap: { value: restRT.texture }, uA: { value: 1 } }, `uniform sampler2D tMap; uniform float uA; varying vec2 vUv;
  void main(){ vec3 c = texture2D(tMap, vUv).rgb; if (any(isnan(c)) || any(isinf(c))) c = vec3(0.); gl_FragColor = vec4(min(c, 12.), uA); }`);
blend.material.transparent = true; blend.material.blending = THREE.NormalBlending;
const bright = pass({ tMap: { value: sceneRT.texture }, uPx: { value: new THREE.Vector2() } }, `uniform sampler2D tMap; uniform vec2 uPx; varying vec2 vUv;
  vec3 g(vec2 o){ vec3 c = texture2D(tMap, vUv + o * uPx).rgb; if (any(isnan(c)) || any(isinf(c))) c = vec3(0.); c = min(c, 6.); return c * smoothstep(.9, 1.15, max(c.r, max(c.g, c.b))); }
  void main(){ gl_FragColor = vec4((g(vec2(-1., -1.)) + g(vec2(1., -1.)) + g(vec2(-1., 1.)) + g(vec2(1., 1.))) * .25, 1.); }`);
const blur = pass({ tMap: { value: null }, uDir: { value: new THREE.Vector2() } }, `uniform sampler2D tMap; uniform vec2 uDir; varying vec2 vUv;
  void main(){ vec3 c = texture2D(tMap, vUv).rgb * .1964; 
    c += (texture2D(tMap, vUv + uDir * 1.41).rgb + texture2D(tMap, vUv - uDir * 1.41).rgb) * .2969;
    c += (texture2D(tMap, vUv + uDir * 3.29).rgb + texture2D(tMap, vUv - uDir * 3.29).rgb) * .0945;
    c += (texture2D(tMap, vUv + uDir * 5.18).rgb + texture2D(tMap, vUv - uDir * 5.18).rgb) * .0104;
    gl_FragColor = vec4(c, 1.); }`);
const finish = pass({ tMap: { value: sceneRT.texture }, tGlow: { value: glowA.texture }, uGlow: { value: .16 }, uAspect: { value: 1 }, tPrev: { value: null }, uMix: { value: 0 }, uSoft: { value: new THREE.Vector2() } }, `
  uniform sampler2D tMap, tGlow, tPrev; uniform float uGlow, uAspect, uMix; uniform vec2 uSoft; varying vec2 vUv;
  vec3 neutral(vec3 c) {                                          // after Khronos PBR Neutral: keeps the colours of the paintings true
    float x = min(c.r, min(c.g, c.b)); c -= (x < .08 ? x - 6.25 * x * x : .04) * .45;   // the full toe would sink the shadows of dark paintings
    float p = max(c.r, max(c.g, c.b)); if (p < .76) return c;
    float n = 1. - .0576 / (p + .24 - .76); c *= n / p; return mix(vec3(n), c, 1. / (.15 * (p - n) + 1.)); }
  void main(){
    vec3 c;
    if (uSoft.x > 0.) c = .25 * (min(texture2D(tMap, vUv + uSoft * vec2(.4, 1.)).rgb, 4.) + min(texture2D(tMap, vUv + uSoft * vec2(-1., .4)).rgb, 4.) + min(texture2D(tMap, vUv + uSoft * vec2(-.4, -1.)).rgb, 4.) + min(texture2D(tMap, vUv + uSoft * vec2(1., -.4)).rgb, 4.));
    else c = texture2D(tMap, vUv).rgb;
    if (any(isnan(c)) || any(isinf(c))) c = vec3(0.);
    c = neutral(clamp(c, 0., 12.) + texture2D(tGlow, vUv).rgb * uGlow);
    c = mix(c * 12.92, 1.055 * pow(max(c, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, c));
    vec2 d = (vUv - .5) * vec2(uAspect, 1.) / max(uAspect, 1.);
    // split tone: a trace of moonlight in the shadows, of candlelight in the highlights
    c += mix(vec3(-.003, .0005, .009), vec3(.007, .001, -.011), smoothstep(.12, .85, dot(c, vec3(.3, .59, .11))));
    c *= mix(.86, 1., smoothstep(1.1, .3, length(d * 1.25)));
    c = mix(c, c * c * (3. - 2. * c), .14) ;
    c = clamp(c, 0., 1.); if (uMix > 0.) c = mix(c, texture2D(tPrev, vUv).rgb, uMix);
    gl_FragColor = vec4(c, 1.); }`);
const prevRT = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
finish.uniforms = finish.material.uniforms;
// share of full resolution used in motion, learned separately for the hall and for close-ups, which are lighter
const scales = MOBILE ? { walk: .76, focus: .9 } : { walk: .8, focus: .95 };
const scaleNow = () => mode === 'focus' ? 'focus' : 'walk';
function fitMotion() { const k = scales[scaleNow()], w = Math.round(accum.width * k), h = Math.round(accum.height * k); if (sceneRT.width !== w || sceneRT.height !== h) sceneRT.setSize(w, h); }
let shots = 0;                                                     // frames averaged so far in the resting picture
const restart = () => { shots = 0; };
function sizeScene() {
  const p = renderer.getPixelRatio(), w = Math.floor(innerWidth * p), h = Math.floor(innerHeight * p);
  restRT.setSize(w, h); accum.setSize(w, h); sceneRT.setSize(Math.round(w * scales.walk), Math.round(h * scales.walk));
  glowA.setSize(w >> 2, h >> 2); glowB.setSize(w >> 2, h >> 2);
  bright.material.uniforms.uPx.value.set(1.5 / w, 1.5 / h);
  finish.uniforms.uAspect.value = innerWidth / innerHeight; restart();
}
sizeScene();
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
function draw(rt) { renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, camera); }
function render(rest = false) {
  let src = sceneRT;
  if (rest) {
    const p = renderer.getPixelRatio(), v = camera.view;
    camera.setViewOffset(v.fullWidth, v.fullHeight, offX + (halton(shots % 32 + 1, 2) - .5) / p, offY + (halton(shots % 32 + 1, 3) - .5) / p, innerWidth, innerHeight);
    draw(restRT);
    blend.material.uniforms.uA.value = Math.max(1 / (shots + 1), .09);
    renderer.autoClear = false; renderer.setRenderTarget(accum); blend.render(renderer); renderer.autoClear = true;
    camera.setViewOffset(v.fullWidth, v.fullHeight, offX, offY, innerWidth, innerHeight);
    shots++; src = accum;
  } else { shots = 0; fitMotion(); draw(sceneRT); }
  finish.uniforms.uSoft.value.set(rest ? 0 : .33 / sceneRT.width, rest ? 0 : .33 / sceneRT.height);
  bright.material.uniforms.tMap.value = finish.uniforms.tMap.value = src.texture;
  if (finish.uniforms.uGlow.value) {
    renderer.setRenderTarget(glowA); bright.render(renderer);
    const u = blur.material.uniforms;
    for (const k of [1, 2.2]) {
      u.tMap.value = glowA.texture; u.uDir.value.set(k / glowA.width, 0); renderer.setRenderTarget(glowB); blur.render(renderer);
      u.tMap.value = glowB.texture; u.uDir.value.set(0, k / glowA.height); renderer.setRenderTarget(glowA); blur.render(renderer);
    }
  }
  renderer.setRenderTarget(null); finish.render(renderer);
}
// Long trips never go through black: the view you are leaving is kept as a picture and melts into the new one.
let melt = 0;
function dissolve() {
  const u = finish.uniforms;
  prevRT.setSize(accum.width, accum.height);
  u.uMix.value = 0; u.tPrev.value = null;
  renderer.setRenderTarget(prevRT); finish.render(renderer); renderer.setRenderTarget(null);
  u.tPrev.value = prevRT.texture; melt = 1; u.uMix.value = 1;
}

/* ───────────────────────── State ───────────────────────── */
const sound = new Sound();
let mode = 'intro';
let t = 0;
const ign = new Array(NL).fill(null);
let yaw = items[0].theta, yawTarget = yaw;
const hd = -1;                                      // walking makes the angle grow
const lookSide = 1;                                 // towards the outer wall
let focusW = null, hoverW = null;
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
const wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
let kPos = 3, offX = 0, offY = 0;
let px = 0, py = 0, pxS = 0, pyS = 0;
let walked = 0, intro = null, paused = false;
let snapCam = false, yawV = 0, settle = false;      // settle: tuning only, jumps every easing to its end
// the camera is eased in polar coordinates round the ring, so it can never cut through the inner wall
const polar = v => [Math.atan2(v.x, -v.z), Math.hypot(v.x, v.z), v.y];
let cp, cl;

const portrait = () => innerWidth < innerHeight;
let ph = null;                                                       // the pose in use, eased from one painting to the next
if (/[?&]tune\b/.test(location.search)) { setTimeout(() => { window.Q = Q; window.G = { settle: () => { settle = true; }, closeUp, stage, STAGE, stages, turnTo, get tu() { return tu; }, clearArea, travel, renderer, render, works, items, R, RI, step, focus, get yaw() { return yaw; }, camera, sceneRT, scene, floor, finish, glowA, dust, setPixels, beams, restRT, night, get shots() { return shots; }, scales, fitTitle, get resting() { return resting; } }; }); }
// the resting lens; in close-up it may widen so a large painting fits a narrow screen
const baseFov = () => portrait() ? (ph ? ph.fov : 52) : innerWidth < 900 ? 66 : 60;
let fovTarget = baseFov();
function setFov() { fovTarget = baseFov(); }
camera.fov = fovTarget;

/* ── The upright screen ──
   You stand on the window side of the hall and look along the wall of art as it curves away: the painting you are at
   is whole and near on the left, the next ones follow it round the bend, with the ceiling above and the marble below.
   The same view as on a wide screen, composed for a tall one. The windows are behind you: the visit opens on them,
   and you can turn round to them at any time. */
const fitCam = new THREE.PerspectiveCamera(), fv = new THREE.Vector3(), fr = new THREE.Vector3();
// frames one painting inside a clear part of the screen: a camera d metres away, al radians off centre, centred on it
function framer(w, a, al, eye) {
  const fullW = innerWidth * 2 - (a.l + a.r), fullH = innerHeight * 2 - (a.t + a.b);
  const hx = (a.r - a.l) / fullW, hy = Math.max(120, a.b - a.t) / fullH;
  const wallP = (x, y, z) => P(w.theta + x / R, R - z, y);
  const C = wallP(0, w.y, .1), T = new THREE.Vector3(Math.cos(w.theta), 0, Math.sin(w.theta)), N = P(w.theta, -1, 0);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => wallP(i * w.ow / 2, w.y + j * w.oh / 2, w.F.d));
  const place = (d, fov) => {
    fitCam.fov = fov; fitCam.aspect = fullW / fullH; fitCam.updateProjectionMatrix();
    fitCam.position.copy(C).addScaledVector(N, d * Math.cos(al)).addScaledVector(T, -d * Math.sin(al)); fitCam.position.y = eye;
    const look = C.clone(), th = Math.tan(fov * Math.PI / 360); let bx0, bx1, by0, by1;
    for (let k = 0; k < 6; k++) {
      fitCam.lookAt(look); fitCam.updateMatrixWorld();
      bx0 = by0 = 9; bx1 = by1 = -9;
      for (const c of corners) { fv.copy(c).project(fitCam); bx0 = Math.min(bx0, fv.x); bx1 = Math.max(bx1, fv.x); by0 = Math.min(by0, fv.y); by1 = Math.max(by1, fv.y); }
      const D = look.distanceTo(fitCam.position), ex = (bx1 + bx0) / 2, ey = (by0 + by1) / 2;
      fr.setFromMatrixColumn(fitCam.matrixWorld, 0); look.addScaledVector(fr, ex * th * fitCam.aspect * D);
      fr.setFromMatrixColumn(fitCam.matrixWorld, 1); look.addScaledVector(fr, ey * th * D);
    }
    return { look, pos: fitCam.position.clone(), fov, ox: (bx1 - bx0) / (2 * hx), oy: (by1 - by0) / (2 * hy), fits: bx1 - bx0 <= 1.98 * hx && by1 - by0 <= 1.98 * hy };
  };
  return { place, T, N };
}
// the free part of an upright screen: under the header, above the caption. Measured now and then, not every frame
let stageArea = null, stageAt = -1e9;
function freeStage() {
  const now = performance.now();
  if (!stageArea || now - stageAt > 500) {
    stageAt = now;
    const f = $('#bottom'), h = f.offsetHeight - parseFloat(getComputedStyle(f).paddingTop);
    stageArea = { t: $('#top').offsetHeight + (innerWidth > 820 ? 14 : 0), b: innerHeight - h - 10, l: 0, r: innerWidth };
  }
  return stageArea;
}
// metres from the wall, how far you look along it (radians from straight on), how wide the lens sees (degrees across the
// screen, whatever its shape), eye height, upward tilt, and where the painting's left edge falls, as a share of the width
const STAGE = { d: 5.3, turn: 1.04, across: 51, eye: 1.6, tilt: .05, left: .04 };
const stages = new Map(); let stageKey = '';
function stage(w) {
  const a = freeStage(), key = [innerWidth, innerHeight, Math.round(a.t), Math.round(a.b)].join();
  if (key !== stageKey) { stages.clear(); stageKey = key; }
  if (stages.has(w)) return stages.get(w);
  const fullH = innerHeight * 2 - (a.t + a.b), edge = [-1, 1].map(j => P(w.theta - w.ow / 2 / R, R - w.F.d, w.y + j * w.oh / 2));
  const fov = Math.min(100, 2 * Math.atan(Math.tan(STAGE.across * Math.PI / 360) * fullH / innerWidth) * 180 / Math.PI);
  fitCam.fov = fov; fitCam.aspect = innerWidth / fullH; fitCam.updateProjectionMatrix();
  const pose = off => {                                               // standing `off` metres along the wall from the painting's middle
    const th = w.theta + off / R, h = th + STAGE.turn, pos = P(th, R - STAGE.d, STAGE.eye);
    return { pos, look: pos.clone().add(fv.set(Math.sin(h) * Math.cos(STAGE.tilt), Math.sin(STAGE.tilt), -Math.cos(h) * Math.cos(STAGE.tilt)).multiplyScalar(6)) };
  };
  let lo = -9, hi = 6;                                                // slide along until its left edge sits where we want it
  for (let k = 0; k < 18; k++) {
    const m = (lo + hi) / 2, q = pose(m); fitCam.position.copy(q.pos); fitCam.lookAt(q.look); fitCam.updateMatrixWorld();
    const x = Math.min(...edge.map(e => fr.copy(e).project(fitCam).x)) * .5 + .5;
    if (x > STAGE.left) lo = m; else hi = m;
  }
  const c = pose((lo + hi) / 2), p = polar(c.pos), l = polar(c.look);
  const g = { pa: wrap(p[0] - w.theta), pr: p[1], py: p[2], la: wrap(l[0] - w.theta), lr: l[1], ly: l[2], fov };
  stages.set(w, g); return g;
}
// where to stand to see a window with the moon in it: the nearest one, from the spot that brings the moon into its panes
function vista(at) {
  const per = TAU / MOONS, a = freeStage(), fullH = innerHeight * 2 - (a.t + a.b), D = CW - 1.35;
  let best = null, bc = 1e9;
  for (const b of bays.bays) {
    const off = wrap(b - at); if (Math.abs(off) > .5) continue;
    for (let q = -1.7; q <= 1.7; q += .1) {
      const p = P(b + q / (R - 1.35), R - 1.35, 1.55), t = P(b, RI, 0), az = Math.atan2(t.x - p.x, -(t.z - p.z));
      const m = az + .144, ma = m - per * Math.floor(m / per) - per / 2;     // the moon stands this far to the side of the window's middle
      const cost = Math.abs(ma - .045) * 30 + Math.abs(off) * 3 + Math.abs(q) * .35;
      if (cost < bc) { bc = cost; best = { pos: p, look: P(b, RI, 2.02) }; }
    }
  }
  best.fov = 2 * Math.atan(fullH / innerWidth * 1.78 / D) * 180 / Math.PI;
  return best;
}
let turned = false, tu = 0, tuV = 0, outside = null;                 // turned towards the windows: 0 = paintings, 1 = windows
const headingOf = v => Math.atan2(v.x, -v.z);
function phoneWalk(y, pos, look, lift, dt) {
  const g = stage(facing(yawTarget)); if (settle) ph = null;
  if (!ph) ph = { ...g }; else for (const k in g) ph[k] = damp(ph[k], g[k], 2.3, dt);
  pos.copy(P(y + ph.pa, ph.pr, ph.py + lift));
  look.copy(P(y + ph.la, ph.lr, ph.ly + lift));
  fovTarget = ph.fov;
  if (tu > .0005 && outside) {                                       // turning round: through the length of the hall, never through the wall
    const e = tu * tu * (3 - 2 * tu), dA = look.clone().sub(pos), dB = outside.look.clone().sub(outside.pos);
    const hA = headingOf(dA), hB = hA + ((headingOf(dB) - hA) % TAU + TAU) % TAU, h = hA + (hB - hA) * e;
    const pitch = d => Math.atan2(d.y, Math.hypot(d.x, d.z)), pt = pitch(dA) + (pitch(dB) - pitch(dA)) * e;
    pos.lerp(outside.pos, e);
    look.set(Math.sin(h) * Math.cos(pt), Math.sin(pt), -Math.cos(h) * Math.cos(pt)).multiplyScalar(6).add(pos);
    fovTarget = THREE.MathUtils.lerp(fovTarget, outside.fov, e) + Math.sin(Math.PI * e) * 9;      // a wider lens in mid-turn takes in the hall
    camera.fov = fovTarget; snapCam = true;                          // the turn is already smooth: follow it exactly
  }
}
function turnTo(windows) {
  if (windows && (!portrait() || mode !== 'walk')) return;
  if (windows && !turned) { outside = vista(yaw); hideWelcome(); }
  turned = windows; body.classList.toggle('turned', windows);
  if (windows) body.classList.add('been-out');
}

// stand in the middle of the hall a few steps back, turned a little towards the wall you are looking at
// (side: +1 = the wall on your left as you walk)
function walkPose(y, pos, look, lift = 0, side = 1, dt = 0) {
  if (portrait()) { phoneWalk(y, pos, look, lift, dt); return; }
  const back = 4.6 / MID, ahead = 4.5 / MID;
  pos.copy(P(y + hd * back, MID - side * .55, EYE + lift));
  look.copy(P(y - hd * ahead, MID + side * 1.9, 1.85));
}
// on portrait screens the scene is lifted so the art sits between the header and the controls
function viewShift() {
  if (mode === 'focus') return panelSize();
  if (portrait()) { const a = freeStage(); return { x: 0, y: innerHeight - (a.t + a.b) }; }
  return { x: 0, y: 0 };
}
walkPose(yaw + hd * .16, camPos, camLook);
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
    const ahead = -hd * wrap(lamps[i].theta - yaw) * MID;
    sound.clunk(delay, (lamps[i].side ? -.5 : .5) * hd, clamp(1.2 - Math.abs(ahead) / 40, .15, 1));
  }
}
// the painting you are looking at: nearest, but anything behind you counts as further away. Upright, the hang is so close
// that it is always the one you are walking to: the same one the camera is framing
function facing(at = portrait() ? yawTarget : yaw) {
  let best = null, bd = 1e9;
  for (const w of works) {
    const d = hd * wrap(w.theta - at), score = Math.abs(d) + (d > .002 ? 2.5 / MID : 0);
    if (score < bd) { bd = score; best = w; }
  }
  return best;
}
function wingAt(at = yaw) {
  if (portrait()) return facing().wing;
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
  closeIndex(); closeAbout(); unfocus();
  travel(it);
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
    $('#facing-title').textContent = f.work.title; fitCaption(); $('#facing-artist').textContent = `${f.work.artist}, ${f.work.year}`;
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
    travel(items.find(x => x.kind === 'wing' && x.wing === WINGS[+b.dataset.w]));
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
// the clear part of the screen in a close-up: under the header, beside or above the card
const sheet = () => innerWidth <= 820 && portrait();                 // the card is a sheet along the bottom edge
function clearArea() {
  const top = $('#top').getBoundingClientRect().bottom, card = $('#panel .pcard');
  if (sheet()) return { t: top + 13, b: innerHeight - card.offsetHeight - 13, l: 11, r: innerWidth - 11 };
  if (innerWidth <= 820) return { t: top + 8, b: innerHeight - 10, l: card.getBoundingClientRect().width + 26, r: innerWidth - 12 };     // a phone held sideways
  return { t: top + 14, b: innerHeight - 18, l: card.offsetWidth + 18 + 30, r: innerWidth - 16 };
}
function panelSize() { const a = clearArea(); return { x: innerWidth - (a.l + a.r), y: innerHeight - (a.t + a.b) }; }

// The close-up: you stand squarely in front of the painting, as close as it takes for it to fill the clear part of
// the screen. A few degrees off centre, just enough for the frame to keep its depth.
const ANGLE = () => portrait() ? .035 : .06;
let shot = null;
function closeUp(w) {
  const a = clearArea(), key = [w.index, innerWidth, innerHeight, Math.round(a.t), Math.round(a.b), Math.round(a.l)].join();
  if (shot && shot.key === key) return shot;
  const { place, T, N } = framer(w, a, ANGLE(), w.y), dMax = CW - 1.15;
  let best = null;
  for (const fov of [42, 46, 50, 56, 62, 70, 80, 90, 100]) {
    for (let d = 1.15; d <= dMax && !best; d += .06) { const c = place(d, fov); if (c.fits) best = c; }
    if (best) break;
  }
  shot = Object.assign(best || place(dMax, 100), { key, T, N });
  return shot;
}
// long trips melt into the new view a few steps short of it, and you walk the last of the way
const FAR = 15;
function isFar(it) { return Math.abs(wrap(it.theta - yaw)) * MID > FAR; }
function land(it) {
  dissolve();
  yawTarget = nearest(it.theta, yaw); yaw = yawTarget - 2.6 / MID; yawV = 0; snapCam = true; ph = null; turned = false; tu = tuV = 0; body.classList.remove('turned');
}
// anyone who sets off while the lights are still coming on gets all of them at once
function endIntro() {
  if (mode !== 'intro') return;
  lamps.forEach((l, i) => ignite(i, Math.random() * .4, true));
  mode = 'walk'; kPos = 1.9; yawV = 0; body.classList.add('live');
  if (tu > .3) { dissolve(); ph = null; snapCam = true; }          // left during the opening turn: melt straight to the paintings
  tu = tuV = 0; body.classList.remove('opening');
}
function travel(it) {
  endIntro(); hideWelcome(); turnTo(false);
  if (portrait() && it.kind === 'wing') it = works.find(w => w.wing === it.wing);     // upright, a room begins with its first painting
  if (isFar(it)) land(it); else yawTarget = nearest(it.theta, yaw);
}
function focus(w) {
  if (!w) return;
  endIntro(); hideWelcome();
  closeIndex();
  if (isFar(w) || tu > .04) {                           // arrive just before it, then step in
    land(w); walkPose(yaw, camPos, camLook, 0, lookSide); cp = polar(camPos); cl = polar(camLook); cpV = [0, 0, 0]; clV = [0, 0, 0]; snapCam = false;
  }
  const was = mode;
  mode = 'focus'; focusW = w;
  kPos = was === 'focus' ? 2.2 : 1.9;
  yaw = nearest(w.theta, yaw); yawTarget = yaw; yawV = 0;
  body.classList.add('focus');
  $('#panel').setAttribute('aria-hidden', 'false');
  fillPanel(w);
  sound.whoosh();
  try { history.replaceState(null, '', '#' + w.work.id); } catch (e) { /* sandboxed */ }
}
function unfocus() {
  if (mode !== 'focus') return;
  mode = 'walk'; kPos = 1.9; yawV = 0;
  yaw = yawTarget = nearest(focusW.theta, yaw);
  focusW = null;
  body.classList.remove('focus');
  $('#panel').setAttribute('aria-hidden', 'true');
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* sandboxed */ }
}
function step(dir) {
  if (mode === 'focus') { focus(works[(focusW.index + dir + total) % total]); return; }
  const f = facing(yawTarget);
  const ahead = -hd * wrap(f.theta - yawTarget);
  let target = f;
  if (dir > 0 && ahead <= .002) target = works[(f.index + 1) % total];
  if (dir < 0 && ahead >= -.002) target = works[(f.index - 1 + total) % total];
  walkTo(target);
}
function walkTo(w) {
  if (mode === 'focus') { focus(w); return; }
  travel(w);
}
function fillPanel(w) {
  const { work } = w;
  $('#p-wing').textContent = `${w.wing.no} · ${w.wing.name}`;
  $('#p-count').textContent = `${w.index + 1} of ${total}`;
  $('#p-title').textContent = work.title; fitTitle();
  $('#p-artist').textContent = work.artist;
  $('#p-life').textContent = work.life;
  $('#p-year').textContent = work.year;
  $('#p-medium').textContent = work.medium;
  $('#p-size').textContent = work.sizeText || `${work.size[0]} × ${work.size[1]} cm`;
  $('#p-where').textContent = work.where;
  $('#p-story').textContent = work.story;
  $('#p-look').textContent = work.look;
  $('#p-source').href = source(work);
  $('.p-body').scrollTop = 0;
  showTab('story');
  for (const el of [$('#p-title'), $('.p-artist'), $('.p-facts'), $('.p-body')]) {
    el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap');
  }
}

// on phones a title keeps to one line: long ones are set a little smaller rather than cut off
function fitCaption() {
  const e = $('#facing-title'); e.style.fontSize = '';
  if (innerWidth <= 820 && e.scrollWidth > e.clientWidth + 1) e.style.fontSize = Math.max(16, parseFloat(getComputedStyle(e).fontSize) * e.clientWidth / e.scrollWidth * .985) + 'px';
}
function fitTitle() {
  const e = $('#p-title'); e.style.fontSize = '';
  if (innerWidth <= 820 && e.scrollWidth > e.clientWidth) e.style.fontSize = Math.max(13.5, parseFloat(getComputedStyle(e).fontSize) * e.clientWidth / e.scrollWidth * .99) + 'px';
}
function showTab(which) {
  $('#t-story').setAttribute('aria-selected', String(which === 'story'));
  $('#t-look').setAttribute('aria-selected', String(which === 'look'));
  $('#t-facts').setAttribute('aria-selected', String(which === 'facts'));
  $('#panel .pcard').classList.toggle('facts', which === 'facts');
  $('#p-story').hidden = which !== 'story';
  $('#p-look').hidden = which !== 'look';
  $('.p-body').scrollTop = 0; fadeBody();
}
// when a text is longer than the card, its last line fades to show that it scrolls
function fadeBody() { const b = $('.p-body'); b.classList.toggle('more', b.scrollHeight - b.clientHeight - b.scrollTop > 6); }
$('.p-body').addEventListener('scroll', fadeBody, { passive: true });
addEventListener('resize', () => { fadeBody(); fitTitle(); fitCaption(); stageArea = null; });
$('#t-story').addEventListener('click', () => showTab('story'));
$('#t-look').addEventListener('click', () => showTab('look'));
$('#t-facts').addEventListener('click', () => showTab('facts'));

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
  closeMenu(); closeAbout(); hideWelcome();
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
$('#tab-room').addEventListener('click', () => { closeIndex(); closeAbout(); });
$('#brand').addEventListener('click', () => { closeZoom(); closeIndex(); closeAbout(); unfocus(); });
$('#tab-room').textContent = 'Hall';
$('#btn-index').addEventListener('click', () => body.classList.contains('indexing') ? closeIndex() : openIndex());

/* ───────────────────────── About and welcome ───────────────────────── */
const about = $('#about'), welcome = $('#welcome');
$('#about-rooms').innerHTML = WINGS.map((wg, k) => {
  const ws = works.filter(w => w.wing === wg), face = works.find(w => w.work.id === ['chess', 'crossroads', 'dream', 'caesar'][k]) || ws[0];
  return `<li><button data-w="${k}"><span class="room-pic"><img data-src="${img(face.work, 500)}" alt=""></span><span class="room-txt"><i>${wg.no}</i><b>${esc(wg.name)}</b><small>${esc(wg.blurb)}</small><em>${ws.length} paintings</em></span></button></li>`;
}).join('');
function openAbout() {
  hideWelcome(); closeMenu(); closeIndex(); endIntro();
  const ex = works.find(w => w.work.id === 'stanczyk'); if (!$('#about-pic').src) $('#about-pic').src = img(ex.work, 960);
  $('#tab-room').setAttribute('aria-selected', 'false');
  for (const i of about.querySelectorAll('img[data-src]')) { i.src = i.dataset.src; i.removeAttribute('data-src'); }
  about.inert = false; about.scrollTop = 0; body.classList.add('abouting');
  $('#btn-about').setAttribute('aria-pressed', 'true');
}
function closeAbout() {
  if (!body.classList.contains('abouting')) return;
  if (!body.classList.contains('indexing')) $('#tab-room').setAttribute('aria-selected', 'true');
  about.inert = true; body.classList.remove('abouting'); $('#btn-about').setAttribute('aria-pressed', 'false');
}
about.inert = true;
$('#btn-about').addEventListener('click', () => body.classList.contains('abouting') ? closeAbout() : openAbout());
$('#menu-about').addEventListener('click', openAbout);
for (const b of about.querySelectorAll('[data-begin]')) b.addEventListener('click', closeAbout);
$('#about-example').addEventListener('click', () => { closeAbout(); focus(works.find(w => w.work.id === 'stanczyk')); });
$('#about-index').addEventListener('click', () => { closeAbout(); openIndex(); });
$('#about-rooms').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  closeAbout(); unfocus(); travel(items.find(x => x.kind === 'wing' && x.wing === WINGS[+b.dataset.w]));
});
// first-time visitors are told in two sentences what this place is, once the lights are up. It never blocks the hall:
// the first step anyone takes puts it away.
const MET = 'nocturne-met';
const met = () => { try { return localStorage.getItem(MET); } catch (e) { return null; } };
function showWelcome() {
  if (met() || location.hash.length > 1 || mode !== 'walk' || body.classList.contains('abouting') || body.classList.contains('indexing') || body.classList.contains('menu-open')) return;
  welcome.inert = false; body.classList.add('welcoming');
}
function hideWelcome() {
  if (!body.classList.contains('welcoming')) return;
  body.classList.remove('welcoming'); welcome.inert = true;
  try { localStorage.setItem(MET, '1'); } catch (e) { /* private browsing */ }
}
welcome.inert = true;
$('#welcome-begin').addEventListener('click', hideWelcome);
$('#welcome-about').addEventListener('click', openAbout);

/* ───────────────────────── Phone menu ───────────────────────── */
const menu = $('#menu');
$('#menu-wings').innerHTML = WINGS.map((wg, k) => {
  const n = works.filter(w => w.wing === wg).length;
  return `<li><button data-w="${k}" aria-current="false"><i>${wg.no}</i><span><b>${esc(wg.name)}</b><small>${esc(wg.span)} · ${n} works</small></span></button></li>`;
}).join('');
$('#menu-count').textContent = `${total} works`;
function openMenu() {
  if (mode === 'intro') return;
  closeIndex(); closeAbout(); hideWelcome();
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
  travel(items.find(x => x.kind === 'wing' && x.wing === WINGS[+b.dataset.w]));
});
$('#menu-index').addEventListener('click', () => { closeMenu(); openIndex(); });
$('#menu-sound').addEventListener('click', () => $('#btn-sound').click());
$('#brand').addEventListener('click', closeMenu);

/* ───────────────────────── Zoom viewer ───────────────────────── */
const Z = { s: 1, x: 0, y: 0, fit: 1, w: 1, h: 1, open: false };
const zImg = $('#zoom-img'), zStage = $('#zoom-stage');
// where the painting is on screen right now, so the close view can grow out of it and shrink back into it
function onScreen(w) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    fv.copy(P(w.theta + i * w.dw / 2 / R, R - w.F.d, w.y + j * w.dh / 2)).project(camera);
    const x = (fv.x * .5 + .5) * innerWidth, y = (.5 - fv.y * .5) * innerHeight; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const sc = Math.min((x1 - x0) / Z.w, (y1 - y0) / Z.h);
  return `translate(${(x0 + x1) / 2 - Z.w * sc / 2}px, ${(y0 + y1) / 2 - Z.h * sc / 2}px) scale(${sc})`;
}
const zFoot = () => innerWidth <= 820 ? 128 : 92;                    // room kept for the caption
let zFrom = null, zPause = 0;
function zFit() { Z.fit = Math.min(innerWidth * (innerWidth <= 820 ? .92 : .86) / Z.w, (innerHeight - zFoot() - 44) / Z.h); }
function openZoom(w) {
  const { work } = w; zFrom = w;
  Z.open = true;
  body.classList.add('zooming');
  $('#zoom').setAttribute('aria-hidden', 'false');
  $('#zoom-title').textContent = work.title; $('#zoom-artist').textContent = `${work.artist}, ${work.year}`;
  Z.w = Math.min(1920, work.px[0]); Z.h = Z.w * work.px[1] / work.px[0]; Z.fine = false; Z.work = work;
  zImg.style.width = Z.w + 'px'; zImg.style.height = Z.h + 'px';
  zImg.alt = `${work.title} by ${work.artist}`;
  zImg.src = img(work, MOBILE ? 960 : 1280);
  $('#zoom-mini-img').src = img(work, 500);
  $('#zoom-loading').classList.remove('done');
  zFit(); Z.s = Z.fit; Z.x = Z.y = 0; zClamp();
  zImg.classList.remove('ease'); zImg.style.transform = onScreen(w); void zImg.offsetWidth;
  zImg.classList.add('ease'); zApply();
  const hi = new Image();
  hi.onload = () => { if (Z.open && Z.work === work && !Z.fine) zImg.src = hi.src; $('#zoom-loading').classList.add('done'); };
  hi.onerror = () => $('#zoom-loading').classList.add('done');
  hi.src = img(work, 1920);
  clearTimeout(zPause); zPause = setTimeout(() => { if (Z.open) paused = true; }, 900);
}
// the sharpest plate is fetched only when someone really goes close
function zFine() {
  if (Z.fine || MOBILE || Z.s < Z.fit * 2 || Z.work.px[0] < 2600) return;
  Z.fine = true; const work = Z.work, im = new Image(); $('#zoom-loading').classList.remove('done');
  im.onload = () => { if (Z.open && Z.work === work) zImg.src = im.src; $('#zoom-loading').classList.add('done'); };
  im.onerror = () => $('#zoom-loading').classList.add('done');
  im.src = img(work, 3840);
}
function closeZoom() {
  if (!Z.open) return;
  Z.open = false; paused = false; clearTimeout(zPause); restart();
  zImg.classList.add('ease'); if (zFrom) zImg.style.transform = onScreen(zFrom);
  body.classList.remove('zooming', 'zoomed');
  $('#zoom').setAttribute('aria-hidden', 'true');
}
function zClamp() {
  const W = innerWidth, Hh = innerHeight, sw = Z.w * Z.s, sh = Z.h * Z.s;
  Z.x = sw < W ? (W - sw) / 2 : clamp(Z.x, W - sw, 0);
  const foot = zFoot(), room = Hh - foot;                              // at rest it sits centred above the caption; zoomed in it may fill the screen
  Z.y = sh < room ? (room - sh) / 2 + 8 : clamp(Z.y, room - sh - 20, 20);
}
function zApply() {
  zClamp();
  zImg.style.transform = `translate(${Z.x}px, ${Z.y}px) scale(${Z.s})`;
  $('#z-level').textContent = Math.round(Z.s / Z.fit * 100) + '%';
  body.classList.toggle('zoomed', Z.s > Z.fit * 1.04); $('#z-out').disabled = Z.s <= Z.fit * 1.001;
  const bx = $('#zoom-mini-box'), sw = Z.w * Z.s, sh = Z.h * Z.s;
  const l = clamp(-Z.x / sw, 0, 1), tp = clamp(-Z.y / sh, 0, 1);
  const wd = clamp(innerWidth / sw, 0, 1 - l), ht = clamp(innerHeight / sh, 0, 1 - tp);
  Object.assign(bx.style, { left: l * 100 + '%', top: tp * 100 + '%', width: wd * 100 + '%', height: ht * 100 + '%' });
}
function zoomAt(cx, cy, f) {
  const ns = clamp(Z.s * f, Z.fit, Math.max(Z.fit * 12, 2.5));
  const k = ns / Z.s;
  Z.x = cx - (cx - Z.x) * k; Z.y = cy - (cy - Z.y) * k; Z.s = ns;
  zApply(); zFine();
}
{
  const ptrs = new Map(); let pinch = 0, lastTap = 0;
  zStage.addEventListener('wheel', e => { e.preventDefault(); zImg.classList.add('ease'); zoomAt(e.clientX, e.clientY, Math.exp(-clamp(e.deltaY, -160, 160) * .0018)); }, { passive: false });
  zStage.addEventListener('pointerdown', e => {
    try { zStage.setPointerCapture(e.pointerId); } catch (err) { /* the pointer already ended */ }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    zStage.classList.add('drag'); zImg.classList.remove('ease');
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
    const now = performance.now();
    if (now - lastTap < 300 && ptrs.size === 1) zImg.classList.add('ease'), zoomAt(e.clientX, e.clientY, Z.s < Z.fit * 2.2 ? 3 : Z.fit / Z.s);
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
  $('#z-in').addEventListener('click', () => zImg.classList.add('ease') || zoomAt(innerWidth / 2, innerHeight / 2, 1.6));
  $('#z-out').addEventListener('click', () => zImg.classList.add('ease') || zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.6));
  $('#z-close').addEventListener('click', closeZoom);
  zStage.addEventListener('click', e => { if (e.target === zStage && Z.s <= Z.fit * 1.04) closeZoom(); });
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
$('#btn-out').addEventListener('click', () => turnTo(!turned));
$('#out-back').addEventListener('click', () => turnTo(false));
$('#cta').addEventListener('click', () => { if (mode === 'walk') focus(facing()); });
$('#btn-full').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
});

{
  const card = $('#panel .pcard');
  let sy = null, dragY = 0;
  card.addEventListener('pointerdown', e => {
    if (!sheet() || e.target.closest('button, a')) return;
    if (e.clientY - card.getBoundingClientRect().top > 96) return;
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
let down = null, dragging = false, stepped = false, ptrX = 0, ptrY = 0, needsPick = false;
const tip = $('#hover-tip');
const PACE = 950;
let pull = 0, pullTo = 0;                          // how far a drag has drawn the view along, in metres, before it becomes a step
let lastStep = -1e9, lastWheel = 0, wheelAcc = 0, wheelArmed = true;
function canStep() {
  return mode !== 'intro' && melt < .3 && performance.now() - lastStep > PACE && Math.abs(wrap(yawTarget - yaw)) * MID < .7;
}
function paced(dir) {
  if (turned) { turnTo(false); lastStep = performance.now(); return true; }
  if (tu > .02 || !canStep()) return false;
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
  dragging = false; stepped = false;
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
  if (!dragging || stepped) return;
  pullTo = clamp(-mag / need, -1, 1) * .55;               // the view gives a little under the finger
  if (Math.abs(mag) > need && paced(mag < 0 ? 1 : -1)) {  // swipe left or up to walk on: one swipe, one painting
    stepped = true; pullTo = 0;
  }
});
canvas.addEventListener('pointerup', e => {
  if (!down) return;
  const wasDrag = dragging; pullTo = 0;
  canvas.classList.remove('grabbing');
  down = null; dragging = false;
  if (wasDrag) return;
  if (turned) { turnTo(false); return; }
  ptrX = e.clientX; ptrY = e.clientY;
  const w = pick();
  if (!w) { if (mode === 'focus') unfocus(); return; }
  if (mode === 'focus' && w === focusW) openZoom(w);
  else focus(w);
});
canvas.addEventListener('pointercancel', () => { pullTo = 0; down = null; dragging = false; canvas.classList.remove('grabbing'); });
canvas.addEventListener('pointerleave', () => { tip.classList.remove('on'); hoverW = null; px = py = 0; });

addEventListener('wheel', e => {
  if (mode === 'intro' || Z.open || body.classList.contains('indexing') || body.classList.contains('menu-open') || body.classList.contains('abouting')) return;
  if (e.target.closest('#panel')) return;
  const now = performance.now(), gap = now - lastWheel;
  lastWheel = now;
  // a fresh gesture (after a pause) re-arms the wheel; a stream of momentum events does not
  if (!wheelArmed && (gap > 180 || now - lastStep > 1900)) wheelArmed = true;
  if (!wheelArmed) return;
  wheelAcc += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 30 : 1);
  if (Math.abs(wheelAcc) < 40) return;
  const dir = Math.sign(wheelAcc);
  wheelAcc = 0; wheelArmed = false;
  paced(dir);
}, { passive: true });

addEventListener('keydown', e => {
  if (e.target.matches('input')) { if (e.key === 'Escape') closeIndex(); return; }
  if (mode === 'intro') { if (intro && (e.key === 'Escape' || e.key === ' ')) skipIntro(); return; }
  if (e.key === 'Escape' && body.classList.contains('menu-open')) { closeMenu(); return; }
  if (e.key === 'Escape') {
    if (Z.open) closeZoom(); else if (body.classList.contains('abouting')) closeAbout(); else if (body.classList.contains('welcoming')) hideWelcome(); else if (turned) turnTo(false); else if (body.classList.contains('indexing')) closeIndex(); else unfocus();
    return;
  }
  if (Z.open) {
    if (e.key === '+' || e.key === '=') zoomAt(innerWidth / 2, innerHeight / 2, 1.5);
    if (e.key === '-') zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.5);
    return;
  }
  if (body.classList.contains('indexing') || body.classList.contains('abouting')) return;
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
  sizeScene();
  floor.getRenderTarget().setSize(Math.round(innerWidth * DPR * REFL), Math.round(innerHeight * DPR * REFL));
  if (Z.open) { const was = Z.s <= Z.fit * 1.04; zFit(); Z.s = was ? Z.fit : Math.max(Z.s, Z.fit); zApply(); }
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
const CYCLE = ['mona', 'chess', 'satan', 'stanczyk', 'supper', 'jester', 'wanderer', 'angel', 'desert', 'crossroads']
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
let openedAt = 1e12;                                    // speed is judged only once the first pictures have settled
function finishLoader() {
  loadDone = true; openedAt = performance.now() + 4000;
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
  const end = portrait() ? works[0].theta : items[0].theta;
  if (portrait()) { yawTarget = end; if (!REDUCE) body.classList.add('opening'); }
  intro = { t: REDUCE ? INTRO_T : -.2, end, start: portrait() ? end : end + hd * .14 };
  yaw = intro.start;
  intro.when = lamps.map(l => {
    const ahead = -hd * wrap(l.theta - end) * MID;
    if (ahead < -3) return 4.2 + Math.random() * 1.2;
    return .25 + Math.max(0, ahead + 3) * .075 + (l.side ? .1 : 0);
  });
  setTimeout(() => body.classList.add('live'), REDUCE ? 0 : 700);
  if (REDUCE) skipIntro();
}
function skipIntro() {
  if (!intro || mode !== 'intro') return;
  if (intro.t >= INTRO_T - .4) return;
  if (portrait() && tu > .1) dissolve();                             // skipped during the opening turn: melt to the painting
  intro.t = INTRO_T - .4;
  lamps.forEach((l, i) => ignite(i, Math.random() * .3, true));
}
function updateIntro(dt) {
  intro.t += dt;
  const k = clamp(intro.t / (INTRO_T - .6), 0, 1);
  const e = 1 - Math.pow(1 - k, 3);
  yaw = intro.start + (intro.end - intro.start) * e;
  if (portrait() && !REDUCE) {                                       // the opening: the moon in the window, then the turn into the hall
    outside ||= vista(intro.end);
    const q = clamp((intro.t - 3.1) / (INTRO_T - 3.3), 0, 1); tu = 1 - q * q * (3 - 2 * q);
    body.classList.toggle('opening', tu > .12);
  }
  walkPose(yaw, wantPos, wantLook, portrait() ? 0 : (1 - e) * .1, lookSide, dt);
  kPos = 4;
  lamps.forEach((l, i) => {
    if (ign[i] === null && intro.t >= intro.when[i]) ignite(i, 0, intro.when[i] > 4 || i % 2 === 1);
  });
  const h = clamp((intro.t - 1.6) / 4, 0, 1);
  shared.uAmb.value = WALL_AMB * h * h * (3 - 2 * h);
  if (intro.t >= INTRO_T) {
    lamps.forEach((l, i) => ignite(i, 0, true));
    mode = 'walk'; yawTarget = yaw = intro.end; kPos = 3; tu = tuV = 0; body.classList.remove('opening');
    body.classList.add('live');
    const id = location.hash.slice(1), w = works.find(x => x.work.id === id);
    if (w) setTimeout(() => focus(w), 300); else setTimeout(showWelcome, 500);
  }
}

/* ───────────────────────── Loop ───────────────────────── */
let last = performance.now(), whereTimer = 0, hiTick = 0, lastMove = 0, lastDraw = 0, lastFov = 0, lastAmb = 0, lastHover = null;
const lastCam = new THREE.Vector3(), lastLook = new THREE.Vector3();

// The moving picture adapts to the device: if it cannot keep up, it uses fewer pixels; with time to spare, more.
// Nothing is ever switched off, and the resting picture is always drawn in full.
const Q = { t0: 0, last: 0, gaps: [], good: 0, hold: false };
function setPixels(p) { renderer.setPixelRatio(p); renderer.setSize(innerWidth, innerHeight); sizeScene(); }
function govern(now) {
  if (Q.hold || !loadDone || document.hidden || mode === 'intro' || now - openedAt < 5000) return;
  if (now - Q.last > 200) { Q.t0 = now; Q.last = now; Q.gaps.length = 0; return; }
  Q.gaps.push(now - Q.last); Q.last = now;
  if (now - Q.t0 < 900) return;
  const fps = 1000 * Q.gaps.length / (now - Q.t0); Q.t0 = now; Q.gaps.length = 0;
  const key = scaleNow(), moveScale = scales[key]; let to = moveScale;
  if (fps < 50) { to = Math.max(key === 'focus' ? .7 : .55, moveScale * (fps < 34 ? .8 : .9)); Q.good = 0; }
  else if (fps > 57 && ++Q.good >= 3) { to = Math.min(1, moveScale * 1.07); Q.good = 0; }
  if (Math.abs(to - moveScale) > .01) scales[key] = to;
}
const tmp = new THREE.Vector3(), lc = new THREE.Color();
// a critically damped spring: starts and stops softly, never overshoots. Returns [how far to move, new speed]
function spring(from, to, v, time, dt, max = 1e9) {
  const o = 2 / time, x = o * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x);
  const c = clamp(from - to, -max * time, max * time), q = (v + o * c) * dt;
  const out = from - c + (c + q) * e;
  return (to > from) === (out > to) && to !== from ? [to, 0] : [out, (v - o * q) * e];
}
let cpV = [0, 0, 0], clV = [0, 0, 0];
function approach(st, vel, v, time, dt) {
  const [a, r, y] = polar(v); let d;
  [d, vel[0]] = spring(0, wrap(a - st[0]), vel[0], time, dt); st[0] += d;
  [st[1], vel[1]] = spring(st[1], r, vel[1], time, dt);
  [st[2], vel[2]] = spring(st[2], y, vel[2], time, dt);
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

  if (melt > 0) { melt = Math.max(0, melt - dt / 1.15); finish.uniforms.uMix.value = melt * melt * (3 - 2 * melt); }

  pull = damp(pull, pullTo, pullTo ? 14 : 5, dt); if (!pullTo && Math.abs(pull) < .002) pull = 0;
  if (mode === 'intro') {
    if (intro) updateIntro(dt);
    else { if (portrait() && !REDUCE) { outside ||= vista(works[0].theta); tu = 1; } walkPose(portrait() ? works[0].theta : yaw + hd * .14, wantPos, wantLook, 0, lookSide, dt); }
  } else if (mode === 'walk') {
    const prev = yaw;
    // a stroll: it gathers pace gently, never goes faster than a walk, and slows before the next painting
    const [d, v] = spring(0, wrap(yawTarget - yaw), yawV, .62, dt, 2.7 / MID);
    yaw += d; yawV = v;
    const stepM = Math.abs(wrap(yaw - prev)) * MID;
    walked += stepM;
    const bob = Math.sin(walked * 2.2) * .025 * clamp(stepM / dt / 3, 0, 1);
    if (!portrait() && (turned || tu)) { turnTo(false); tu = 0; }
    [tu, tuV] = spring(tu, turned ? 1 : 0, tuV, .95, dt); if (!turned && tu < .001) tu = tuV = 0;
    walkPose(yaw + pull / MID, wantPos, wantLook, portrait() ? bob * .5 : bob, lookSide, dt);
    wantLook.addScaledVector(tmp.set(Math.cos(yaw), 0, Math.sin(yaw)), -hd * pxS * .5); wantLook.y -= pyS * .45;
    shared.uAmb.value = damp(shared.uAmb.value, WALL_AMB, 2, dt);
    kPos = damp(kPos, 8, .9, dt);
  } else if (mode === 'focus') {
    const c = closeUp(focusW);
    fovTarget = c.fov;
    // the view holds still, so it stays perfectly sharp; only a finger or a drag pulls it along
    wantPos.copy(c.pos).addScaledVector(c.T, pull * .5);
    wantLook.copy(c.look).addScaledVector(c.T, pull * .5);
    shared.uAmb.value = damp(shared.uAmb.value, WALL_AMB * .8, 1.6, dt);
    kPos = damp(kPos, 2.8, .5, dt);
  }

  if (settle) { snapCam = true; pxS = pyS = 0; if (mode === 'walk') { yaw = yawTarget; yawV = 0; } }
  if (snapCam) { cp = polar(wantPos); cl = polar(wantLook); cpV = [0, 0, 0]; clV = [0, 0, 0]; snapCam = false; }
  else { approach(cp, cpV, wantPos, 1.75 / kPos, dt); approach(cl, clV, wantLook, 1.6 / kPos, dt); }
  camPos.copy(P(cp[0], cp[1], cp[2]));
  camLook.copy(P(cl[0], cl[1], cl[2]));
  camera.position.copy(camPos);
  camera.lookAt(camLook);

  if (mode !== 'focus' && !portrait()) fovTarget = baseFov();
  camera.fov = damp(camera.fov, fovTarget, 2.1, dt);
  const ps = viewShift();
  offX = damp(offX, ps.x, 2.2, dt); offY = damp(offY, ps.y, 2.2, dt);
  if (settle) { settle = false; offX = ps.x; offY = ps.y; camera.fov = fovTarget; }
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
  hemi.intensity = amb * .7;
  // from anywhere in the hall the inner wall hides everything further round than this
  const here = cp[0];
  for (const m of hideable) m.visible = Math.abs(wrap(m.userData.ang - here)) < 1.15;
  for (const w of works) { const v = Math.abs(wrap(w.theta - here)) < 1.1; if (w.group.visible !== v) w.group.visible = v; beams[w.lamp].visible = v; }
  for (const m of doorStone) m.envMapIntensity = .16 + amb * .40;
  for (const [m, k] of interior.lit) m.envMapIntensity = (.10 + amb * .9) * k;
  // daylight from the laylight above, always from over your shoulder, gives round things their form
  sun.intensity = amb * 1.35;
  sun.position.copy(camera.position).add(fv.set(0, 5.5, 0)).addScaledVector(fr.set(Math.sin(cp[0]), 0, -Math.cos(cp[0])), 2.2).addScaledVector(fr.set(Math.cos(cp[0]), 0, Math.sin(cp[0])), -3);
  sun.target.position.copy(camera.position).addScaledVector(fr.set(Math.cos(cp[0]), 0, Math.sin(cp[0])), 4).setY(.8);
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
  // standing still: draw the fine picture, quickly at first while it sharpens, then slowly for the water and the
  // dust. In a close-up nothing moves, so once it is perfect the graphics chip can rest completely.
  const moved = camPos.distanceToSquared(lastCam) + camLook.distanceToSquared(lastLook) + Math.abs(camera.fov - lastFov) * .01;
  lastCam.copy(camPos); lastLook.copy(camLook); lastFov = camera.fov;
  if (moved > 2e-7 || melt > 0 || mode === 'intro') lastMove = now;
  resting = now - lastMove > 90;
  if (!resting) { render(); govern(now); return; }
  if (Math.abs(shared.uAmb.value - lastAmb) > .0004 || hoverW !== lastHover) shots = Math.min(shots, 6);
  lastAmb = shared.uAmb.value; lastHover = hoverW;
  if (shots > 26 && (mode === 'focus' ? shots > 60 : now - lastDraw < 62)) return;
  lastDraw = now;
  render(true);
}
requestAnimationFrame(frame);
renderer.compile(scene, camera);
