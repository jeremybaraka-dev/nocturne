// The world outside the windows: a moonlit terrace with a stone balustrade, cypresses, and beyond them
// the sea, a coast with village lights, mountains and clouds. The sky is painted once, in high quality,
// into a panorama when the page opens; the water is live and reflects it.
import * as THREE from 'three';
import { weld } from './weld.js?v=132';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const TAU = Math.PI * 2;
export const MOONS = 7;                                              // one hangs in every seventh of the horizon, so a window always has one near
const COMMON = /* glsl */`
  #define TAU 6.2831853
  const float ELMAX = 1.35, MOON_EL = .235, PER = TAU / ${MOONS}.;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float moonAz(float az) { return mod(az + .144, PER) - PER * .5; }   // angle from the nearest moon
`;
const SKY_FS = COMMON + /* glsl */`
  varying vec2 vUv;
  const mat2 ROT = mat2(.8, .6, -.6, .8);
  float fbm(vec2 p, int n) { float v = 0., a = .5; for (int i = 0; i < 8; i++) { if (i >= n) break; v += a * vn(p); p = ROT * p * 2.03 + 11.3; a *= .5; } return v; }
  float cloud(vec2 p) { vec2 w = vec2(fbm(p * .9 + 3.1, 4), fbm(p * .9 + 8.7, 4)); return fbm(p + (w - .5) * 1.5, 8); }
  float ridge(vec2 c, float f, float seed) { float v = 0., a = .55; vec2 p = c * f + seed; for (int i = 0; i < 6; i++) { v += a * (1. - abs(vn(p) * 2. - 1.)); p = ROT * p * 2.1 + 5.; a *= .48; } return v; }
  void main() {
    float az = (vUv.x - .5) * TAU, el = vUv.y * vUv.y * ELMAX;
    vec3 d = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
    float ma = moonAz(az), m = length(vec2(ma * cos(el), el - MOON_EL)), side = smoothstep(PER * .5, PER * .36, abs(ma));
    vec3 col = mix(vec3(.082, .118, .178), vec3(.0065, .013, .034), pow(clamp(el / 1.1, 0., 1.), .55));
    col += vec3(.105, .135, .18) * exp(-m * 3.4) + vec3(.34, .33, .29) * exp(-m * 13.);
    // clouds on a flat layer overhead, so they crowd together towards the horizon as real ones do
    vec2 p = d.xz / (d.y + .13) * .92;
    float maz = az - ma; vec3 md = vec3(sin(maz) * cos(MOON_EL), sin(MOON_EL), -cos(maz) * cos(MOON_EL));
    vec2 to = md.xz / (md.y + .13) * .92 - p; to /= length(to) + .001;
    float c = cloud(p), c2 = cloud(p + to * .16), c3 = cloud(p + to * .42);
    float dens = smoothstep(.47, .78, c), thick = max(0., c2 - .44) * 3.4 + max(0., c3 - .46) * 2.;
    float through = exp(-thick * 1.7), ph = .22 + 1.5 * exp(-m * 3.1);
    vec3 cl = vec3(.030, .040, .062) + vec3(.40, .43, .47) * mix(.32, through, side) * ph;
    cl += vec3(.62, .60, .54) * exp(-m * 6.) * smoothstep(.62, .47, c) * .7;             // silver edges near the moon
    col = mix(col, cl, dens * smoothstep(.0, .09, el) * .93);
    col = mix(col, vec3(.092, .125, .178) + vec3(.1, .115, .13) * exp(-abs(ma) * 3.), exp(-el * 17.) * .72);   // sea haze
    // three ranges of coast, each paler with distance
    vec2 ci = vec2(cos(az), sin(az));
    float h1 = .018 + .064 * pow(ridge(ci, 3.2, 1.), 2.2), h2 = .008 + .040 * pow(ridge(ci, 5.5, 7.), 2.), h3 = .003 + .017 * ridge(ci, 9., 21.) * smoothstep(.35, .7, vn(ci * 2.3 + 4.)) + .0016 * vn(ci * 420.);
    float aa = .0011;
    vec3 rim = vec3(.10, .12, .15) * exp(-abs(ma) * 2.2);
    col = mix(col, vec3(.062, .086, .128) + rim * .35 + .012 * ridge(ci * 1. + el * 9., 30., 2.), smoothstep(h1 + aa, h1 - aa, el));
    col = mix(col, vec3(.032, .047, .076) + rim * .16 + .010 * ridge(ci + el * 14., 44., 5.), smoothstep(h2 + aa, h2 - aa, el));
    col = mix(col, vec3(.012, .019, .032) + rim * .05, smoothstep(h3 + aa, h3 - aa, el));
    col += vec3(.05, .066, .09) * exp(-el * 90.) * .6;                                    // mist lying on the water
    // villages: clusters of small warm lights along the shore and a few up the slopes
    float town = smoothstep(.5, .74, vn(ci * 3.1 + 9.));
    for (int k = 0; k < 3; k++) {
      float f = 380. + float(k) * 170., x = az * f, id = floor(x), r = h21(vec2(id, float(k) * 7. + 1.));
      float ey = .0022 + (r * r) * (k == 0 ? .003 : .017) , on = step(.58 + .12 * float(k), h21(vec2(id, 5. + float(k)))) * town;
      vec2 q = vec2((fract(x) - .5 - (r - .5) * .6) / f, el - ey);
      float s = dot(q, q);
      vec3 warm = mix(vec3(1., .62, .28), vec3(1., .86, .62), h21(vec2(id, 9.)));
      col += warm * on * (exp(-s / 9e-7) * 1.7 + exp(-s / 9e-6) * .10) * step(ey, max(h2, h3) + .002);
    }
    gl_FragColor = vec4(col, 1.);
  }`;

const VIEW_FS = COMMON + /* glsl */`
  uniform sampler2D tSky, tWave; uniform float uTime; varying vec3 vW;
  vec3 sky(vec3 d) { float el = max(asin(clamp(d.y, -1., 1.)), .0004); return textureLod(tSky, vec2(atan(d.x, -d.z) / TAU + .5, sqrt(min(el, ELMAX) / ELMAX)), 0.).rgb; }
  void main() {
    vec3 d = normalize(vW - cameraPosition), col;
    float az = atan(d.x, -d.z), el = asin(clamp(d.y, -1., 1.));
    vec3 moonC = vec3(1., .955, .86);
    if (el > 0.) {
      col = sky(d);
      float ma = moonAz(az), clear = smoothstep(.16, .05, dot(col, vec3(.333)));
      for (int k = 0; k < 2; k++) {                                   // stars: many faint, few bright
        vec2 g = vec2(az * cos(el), el) * (k == 0 ? 150. : 62.), id = floor(g); float r = h21(id + float(k) * 31.);
        vec2 o = vec2(h21(id + 3.), h21(id + 7.)) - .5; float s = length(fract(g) - .5 - o * .7);
        float tw = .8 + .2 * sin(uTime * (1. + r * 2.) + r * 80.);
        col += mix(vec3(.72, .82, 1.), vec3(1., .88, .72), h21(id + 11.)) * step(k == 0 ? .8 : .93, r) * exp(-s * s * (k == 0 ? 190. : 260.)) * (k == 0 ? .28 : 1.1) * tw * clear * smoothstep(.05, .22, el);
      }
      vec2 mq = vec2(ma * cos(el), el - MOON_EL) / .0365; float mr = length(mq);
      if (mr < 1.12) {                                                // the moon itself: seas, bright rays, a soft limb
        float seas = vn(mq * 1.7 + 4.) * .55 + vn(mq * 3.9 + 1.) * .3 + vn(mq * 9.) * .15;
        float face = mix(.48, 1.08, smoothstep(.34, .62, seas)) + .10 * vn(mq * 22.);
        float veil = smoothstep(.5, .2, dot(col, vec3(.333)) - .3);
        col = mix(col, moonC * face * 1.12 * (.8 + .2 * sqrt(max(0., 1. - mr * mr))), smoothstep(1.03, .97, mr) * mix(.55, 1., veil));
      }
    } else {
      float t = min((cameraPosition.y + 9.) / max(-d.y, .0045), 2600.);
      vec2 p = cameraPosition.xz + d.xz * t; float T = uTime;
      vec2 n = (texture2D(tWave, p * .021 + vec2(T * .0065, T * .004)).xy - .5) * 1.0 + (texture2D(tWave, p.yx * .067 + vec2(-T * .012, T * .015)).xy - .5) * .75
             + (texture2D(tWave, p * .23 + vec2(T * .03, -T * .022)).xy - .5) * .42;
      float far = smoothstep(20., 700., t);
      vec3 N = normalize(vec3(n.x * mix(.42, .13, far), 1., n.y * mix(.42, .13, far)));
      vec3 r = reflect(d, N); r.y = abs(r.y) + .004; r = normalize(r);
      float F = .02 + .98 * pow(1. - clamp(dot(-d, N), 0., 1.), 5.);
      col = vec3(.0035, .0085, .015) + sky(r) * F * .95;
      float ra = atan(r.x, -r.z), rm = moonAz(ra), re = asin(clamp(r.y, -1., 1.)) - MOON_EL, wide = mix(.05, .085, far);
      col += moonC * F * exp(-(rm * rm + re * re) / (wide * wide)) * mix(5.5, 3.4, far);
      col = mix(col, vec3(.075, .1, .142) + vec3(.16, .155, .14) * exp(-abs(moonAz(az)) * 5.), smoothstep(350., 2600., t) * .75);
    }
    gl_FragColor = vec4(col, 1.);
  }`;

// a tileable field of waves, stored as slopes
function waveTexture(aniso) {
  const N = 256, g = new Float32Array(N * N * 2), W = [];
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) { const k = 2 + Math.pow(rnd(), 1.6) * 26, a = (rnd() - .5) * 2.1 + .5; W.push([Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k), rnd() * TAU, 1 / Math.pow(k, .85)]); }
  const S = new Float32Array(N * 4).map((_, i) => Math.cos(i / N * TAU));
  for (const [kx, ky, ph, am] of W) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const c = S[(((kx * i + ky * j + (ph / TAU * N | 0)) % N) + N) % N] * am; g[(j * N + i) * 2] += c * kx; g[(j * N + i) * 2 + 1] += c * ky;
  }
  let mx = 0; for (const v of g) mx = Math.max(mx, Math.abs(v));
  const d = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) { d[i * 4] = 127.5 + 127 * g[i * 2] / mx; d[i * 4 + 1] = 127.5 + 127 * g[i * 2 + 1] / mx; d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

export function buildNight({ scene, renderer, P, RI, shared, bays, tall }) {
  const W = tall ? 4096 : 2048;
  const pano = new THREE.WebGLRenderTarget(W, W / 4, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
  const painter = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`, fragmentShader: SKY_FS, depthTest: false, depthWrite: false }));
  const paint = () => { const was = renderer.getRenderTarget(); renderer.setRenderTarget(pano); painter.render(renderer); renderer.setRenderTarget(was); };
  paint();

  const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); scene.add(m); return m; };
  // the inside of the ring itself carries the view, so every line of sight through a window ends in sky or sea
  const back = new THREE.CylinderGeometry(RI - .33, RI - .33, 130, 200, 1, true); back.translate(0, 30, 0);
  add(back, new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { tSky: { value: pano.texture }, tWave: { value: waveTexture(8) }, uTime: shared.uTime },
    vertexShader: `varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`, fragmentShader: VIEW_FS,
  }));

  // stone and leaves lit by the moon from beyond, with a little warm light spilling out of the hall
  const moonlit = (body, extra = '') => new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uAmb: shared.uAmb },
    vertexShader: `varying vec3 vN, vW, vO; void main(){ vec4 w = vec4(position, 1.); vec3 n = normal;
      #ifdef USE_INSTANCING
        w = instanceMatrix * w; n = mat3(instanceMatrix) * n;
      #endif
      vO = position; vW = w.xyz; vN = n; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: COMMON + extra + `uniform float uAmb; varying vec3 vN, vW, vO;
      void main(){ vec3 n = normalize(vN), out_ = normalize(vec3(vW.x, 0., vW.z)); if (!gl_FrontFacing) n = -n;
        float az = atan(-out_.x, out_.z), ma = moonAz(az); vec3 L = normalize(vec3(sin(az - ma), .55, -cos(az - ma)));
        float moon = max(dot(n, L), 0.) * 1.15, hall = max(dot(n, out_), 0.), up = n.y * .5 + .5; vec3 col; ${body}
        gl_FragColor = vec4(col, 1.); }`,
  });
  const stone = moonlit(`float g = vn(vO.xz * 9. + vO.y * 7.) * .5 + vn(vO.xz * 31. + vO.y * 26.) * .5;
      vec3 a = vec3(.62, .6, .56) * (.72 + .4 * g);
      col = a * (vec3(.30, .37, .50) * moon + vec3(.035, .05, .08) * up + vec3(.36, .28, .19) * uAmb * hall * .26);`);

  // the terrace floor, with the windows' warm light lying across it
  const rail = RI - 2.75, floor = new THREE.RingGeometry(rail - .25, RI + .02, 360, 3); floor.rotateX(-Math.PI / 2); floor.translate(0, .02, 0);
  add(floor, moonlit(`float r = length(vW.xz), arc = atan(vW.x, -vW.z) * ${RI.toFixed(2)}; vec2 q = vec2(arc, r) / .62; vec2 f = fract(q); float id = h21(floor(q));
      float jt = 1. - smoothstep(.0, .025, min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)));
      vec3 a = vec3(.5, .49, .46) * (.65 + .35 * id + .25 * vn(vW.xz * 14.)) * (1. - .6 * jt);
      col = a * (vec3(.17, .215, .30) + vec3(.42, .32, .2) * uAmb * smoothstep(2.6, .1, ${RI.toFixed(2)} - r) * .6);`));

  // balustrade: turned balusters between piers
  const turn = [[0, 0], [.07, 0], [.07, .05], [.045, .07], [.04, .1], [.075, .2], [.085, .27], [.07, .36], [.038, .48], [.032, .54], [.05, .57], [.05, .6], [.035, .62], [.065, .66], [.065, .7], [0, .7]].map(p => new THREE.Vector2(...p));
  const baluster = new THREE.LatheGeometry(turn, 10), n = Math.round(TAU * rail / .235), per = 14, places = [], piers = [];
  for (let i = 0; i < n; i++) (i % per ? places : piers).push(i / n * TAU);
  const o = new THREE.Object3D(), far = [];
  // layer 1 is seen by you but left out of the floor's reflection, where nobody would notice it
  const chunks = (list, geo, mat, size, place, layer = 1) => {
    geo = weld(geo); const made = [];
    for (let k = 0; k < list.length; k += size) {
      const part = list.slice(k, k + size), m = new THREE.InstancedMesh(geo, mat, part.length);
      part.forEach((a, i) => { o.scale.set(1, 1, 1); o.rotation.set(0, -a, 0); place(o, a); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
      m.layers.set(layer); m.computeBoundingSphere(); m.userData.ang = part.reduce((q, a) => q + a, 0) / part.length; m.userData.half = (part.at(-1) - part[0]) / 2; far.push(m); made.push(m); scene.add(m);
    }
    return made;
  };
  chunks(places, baluster, stone, 26, (q, a) => q.position.copy(P(a, rail, .14)));
  const plain = g => { const t = g.index ? g.toNonIndexed() : g; t.deleteAttribute('uv'); return t; };
  const box = (w, h, d, y) => plain(new THREE.BoxGeometry(w, h, d).translate(0, y, 0));
  chunks(piers, mergeGeometries([box(.36, .84, .32, .42), box(.44, .07, .4, .035), box(.44, .06, .4, .97), plain(new THREE.SphereGeometry(.15, 18, 12).translate(0, 1.18, 0)), plain(new THREE.CylinderGeometry(.06, .11, .06, 14).translate(0, 1.02, 0))]), stone, 4, (q, a) => q.position.copy(P(a, rail, 0)));
  for (const [y, h, w] of [[.08, .13, .26], [.89, .1, .3]]) {
    const g = new THREE.LatheGeometry([[rail - w / 2, y - h / 2], [rail + w / 2, y - h / 2], [rail + w / 2, y + h / 2], [rail - w / 2, y + h / 2], [rail - w / 2, y - h / 2]].map(p => new THREE.Vector2(...p)), 300).toNonIndexed();
    g.computeVertexNormals(); add(g, stone);
  }

  // cypresses and clipped shrubs in the garden below the terrace
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lump = (g, amp, f) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + amp * (Math.sin(x * f + y * 3.1) * Math.sin(z * f * 1.3 + y * 5.7) + .6 * Math.sin(x * f * 2.7 + 1) * Math.sin(y * f * 1.9) * Math.sin(z * f * 2.3)); p.setXYZ(i, x * k, y, z * k); } g.computeVertexNormals(); return g; };
  const leaves = moonlit(`float g = vn(vO.xy * vec2(26., 11.) + vO.z * 19.) * .55 + vn(vO.zy * vec2(58., 27.) + vO.x * 41.) * .45, rim = pow(1. - abs(dot(n, normalize(cameraPosition - vW))), 2.);
      col = vec3(.075, .115, .07) * (.25 + 1.5 * g * g) * (vec3(.32, .42, .58) * (moon * 1.1 + rim * .55 * g) + vec3(.05, .07, .10) + vec3(.35, .24, .13) * uAmb * hall * .35);`);
  const cyp = lump(new THREE.LatheGeometry([[0, 0], [.34, .15], [.62, .9], [.7, 1.9], [.62, 3.2], [.44, 4.6], [.24, 5.8], [.09, 6.7], [0, 7.1]].flatMap((p, i, A) => i < A.length - 1 ? [0, .25, .5, .75].map(t => new THREE.Vector2(p[0] + (A[i + 1][0] - p[0]) * t, p[1] + (A[i + 1][1] - p[1]) * t)) : [new THREE.Vector2(...p)]), 30), .15, 9);
  const bush = lump(new THREE.IcosahedronGeometry(1, 4), .06, 8);
  const trees = [], shrubs = [];
  for (let a = 0; a < TAU; a += .062) { if (rnd() < .42) trees.push(a + rnd() * .03); shrubs.push(a + rnd() * .04); }
  chunks(trees, cyp, leaves, 4, (q, a) => { const s = .55 + rnd() * .5; q.scale.set(s, s * (.85 + rnd() * .3), s); q.position.copy(P(a, rail - 2.2 - rnd() * 4.2, -2.3)); });
  chunks(shrubs, bush, leaves, 5, (q, a) => { const s = .7 + rnd() * .55; q.scale.set(s, s * .85, s); q.position.copy(P(a, rail - 1.3 - rnd() * 1.4, -.55)); });
  return { paint, far, chunks };
}
