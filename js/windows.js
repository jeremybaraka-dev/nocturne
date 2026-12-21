// The wall opposite the paintings: tall arched windows onto a moonlit sea, marble urns between them
// and velvet benches below. Everything is geometry and shader, no image files.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const wrap = a => a - TAU * Math.floor((a + Math.PI) / TAU);

// split the wall into bays between the doorways, one window in the middle of each
export function layoutBays(doors, RI, tall) {
  const win = tall ? { hw: 1.12, sill: .72, spring: 2.98 } : { hw: .92, sill: .7, spring: 2.36 };       // half width, sill and spring heights
  const bays = [], piers = [], th = doors.slice().sort((a, b) => a - b), clear = .95 / RI;
  th.forEach((a, i) => {
    const b = i + 1 < th.length ? th[i + 1] : th[0] + TAU, from = a + clear, len = b - clear - from;
    const n = Math.max(1, Math.round(len * RI / (tall ? 5.4 : 4.6)));
    for (let k = 0; k < n; k++) { bays.push(from + (k + .5) * len / n); if (k) piers.push(from + k * len / n); }
  });
  // which window is nearest in every direction round the ring, so a pixel can find it with one lookup
  const N = 2048, d = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const a = (i + .5) / N * TAU - Math.PI; let best = bays[0];
    for (const c of bays) if (Math.abs(wrap(c - a)) < Math.abs(wrap(best - a))) best = c;
    d[i * 4] = wrap(best);
  }
  const tex = new THREE.DataTexture(d, N, 1, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  return { win, bays, piers, tex };
}
// metres from the middle of the nearest window, measured along the wall
export const BAY_GLSL = ({ hw, sill, spring }) => /* glsl */`
  uniform sampler2D uBay;
  float bayX(float ang, float r) { float c = texelFetch(uBay, ivec2(int(fract((ang + 3.14159265) / 6.2831853) * 2048.), 0), 0).r;
    float d = ang - c; d -= 6.2831853 * floor((d + 3.14159265) / 6.2831853); return d * r; }
  bool opening(float x, float y) { return abs(x) < ${hw.toFixed(3)} && y > ${sill.toFixed(3)} && (y < ${spring.toFixed(3)} || length(vec2(x, y - ${spring.toFixed(3)})) < ${hw.toFixed(3)}); }
`;

// the night outside, looked up by direction, so it stays far away while the window frames move past it
const NIGHT = /* glsl */`
  uniform float uTime, uAmb;
  float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  float f2(vec2 p) { return n2(p) * .55 + n2(p * 2.1 + 9.) * .28 + n2(p * 4.3 + 3.) * .17; }
  vec3 night(vec3 d) {
    float el = asin(clamp(d.y, -1., 1.)), az = atan(d.x, -d.z), per = 6.2831853 / 7.;
    float ma = mod(az + .144, per) - per * .5, me = .215, m = length(vec2(ma, el - me));
    vec3 moon = vec3(1., .95, .84);
    vec3 col;
    if (el > 0.) {
      col = mix(vec3(.075, .125, .235), vec3(.012, .022, .062), smoothstep(0., .6, el));
      col += vec3(.10, .15, .24) * exp(-m * 4.2) + moon * .16 * exp(-m * 15.);
      vec2 g = vec2(az * 95., el * 95.), id = floor(g); float s = h2(id);
      float star = smoothstep(.34, 0., length(fract(g) - .5 - (vec2(h2(id + 3.), h2(id + 7.)) - .5) * .5)) * step(.962, s);
      col += star * vec3(.75, .82, 1.) * (.35 + .65 * h2(id + 1.)) * (.75 + .25 * sin(uTime * 1.4 + s * 900.)) * smoothstep(.03, .2, el);
      float c = f2(vec2(az * 5. + uTime * .006, el * 17.)), cl = smoothstep(.47, .8, c);
      vec3 lit = mix(vec3(.035, .055, .11), vec3(.42, .46, .52), exp(-m * 5.) * .9);
      float disc = smoothstep(.0415, .0385, m);
      col = mix(col, moon * (1.9 - .45 * f2(vec2(ma, el) * 75.)), disc);
      col = mix(col, lit, cl * .72);
      float hill = .016 + .03 * n2(vec2(az * 7., 1.)) + .011 * n2(vec2(az * 31., 4.));   // a far coast
      col = mix(col, vec3(.017, .027, .055), smoothstep(hill + .0025, hill - .0025, el) * .95);
    } else {
      float z = -1. / min(el, -.012);                                 // distance over the water
      col = mix(vec3(.05, .085, .16), vec3(.012, .02, .045), smoothstep(0., -.3, el));
      float rip = n2(vec2(az * 260. / (1. + z * .05), z * 3.2 + uTime * .5)) * n2(vec2(az * 90. + 5., z * 1.3 - uTime * .32));
      float path = exp(-ma * ma / (.0016 + .055 * -el));
      col += moon * path * (.12 + 1.9 * smoothstep(.3, .62, rip)) * .55 + vec3(.05, .08, .13) * smoothstep(.35, .7, rip) * .5;
    }
    return col;
  }`;

export function buildWindows({ scene, P, RI, shared, layout, tall }) {
  const { win: { hw, sill, spring }, bays, piers } = layout, DEEP = .3;
  // pieces are modelled once at angle 0, wrapped onto the wall, then turned into place
  const put = (x, y, z) => P(x / RI, RI + z, y);
  const pos = [], nor = [], kind = [];
  const tri = (a, b, c, na, nb, nc, k) => { for (const [v, n] of [[a, na], [b, nb], [c, nc]]) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); kind.push(k); } };

  // the moulded surround, swept up one side, over the arch and down the other
  const path = [];
  path.push([-hw, sill, -1, 0], [-hw, spring, -1, 0]);
  const A = tall ? 20 : 14;
  for (let i = 1; i < A; i++) { const a = Math.PI - i / A * Math.PI; path.push([Math.cos(a) * hw, spring + Math.sin(a) * hw, Math.cos(a), Math.sin(a)]); }
  path.push([hw, spring, 1, 0], [hw, sill, 1, 0]);
  const prof = [[0, -DEEP, 0], [0, .02, 0], [.012, .045, 1], [.034, .045, 1], [.046, .025, 0], [.06, .05, 0], [.135, .055, 0], [.15, .085, 0], [.185, .1, 0], [.21, .095, 0], [.225, .07, 1], [.24, .06, 1], [.245, 0, 0]];
  for (let j = 0; j < prof.length - 1; j++) {
    const [o0, z0] = prof[j], [o1, z1, k1] = prof[j + 1], l = Math.hypot(o1 - o0, z1 - z0), no = -(z1 - z0) / l, nz = (o1 - o0) / l, k = k1 && prof[j][2] ? 1 : 0;
    for (let i = 0; i < path.length - 1; i++) {
      const q = (p, o, z) => put(p[0] + p[2] * o, p[1] + p[3] * o, z), n = p => new THREE.Vector3(p[2] * no, p[3] * no, -nz);
      const a = path[i], b = path[i + 1], [va, vb, vc, vd] = [q(a, o0, z0), q(b, o0, z0), q(b, o1, z1), q(a, o1, z1)];
      tri(va, vb, vc, n(a), n(b), n(b), k); tri(va, vc, vd, n(a), n(b), n(a), k);
    }
  }
  const surround = new THREE.BufferGeometry();
  surround.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); surround.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); surround.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1));
  const box = (w, h, d, y, z, k = 0) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.deleteAttribute('uv'); g.translate(0, y, -(RI + z)); g.setAttribute('kind', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); return g; };
  const key = box(.24, .42, .16, spring + hw + .17, .06), keyG = box(.12, .2, .03, spring + hw + .18, .15, 1);
  const frame = mergeGeometries([surround, key, keyG,
    box(hw * 2 + .62, .07, .26 + DEEP, sill - .03, .13 - DEEP / 2), box(hw * 2 + .5, .05, .15, sill - .09, .075), box(hw * 2 + .56, .018, .19, sill - .068, .1, 1)]);
  const stone = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uAmb: shared.uAmb },
    vertexShader: `attribute float kind; varying vec3 vN; varying float vK, vIn;
      void main(){ vec4 w = instanceMatrix * vec4(position, 1.); vN = mat3(instanceMatrix) * normal; vK = kind; vIn = smoothstep(${(RI + .01).toFixed(3)}, ${(RI - DEEP).toFixed(3)}, length(position.xz));
        vec3 r = normalize(vec3(w.x, 0., w.z)); vN = vec3(dot(vN, r), vN.y, dot(vN, vec3(-r.z, 0., r.x))); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uAmb; varying vec3 vN; varying float vK, vIn;
      void main(){ vec3 n = normalize(vN); float lit = .56 + .3 * n.x + .2 * n.y;
        vec3 c = vec3(.94, .925, .895) * lit;
        if (vK > .5) c = mix(vec3(.3, .18, .05), vec3(1., .78, .42), clamp(lit * 1.3 - .22, 0., 1.));
        c = c * uAmb * (1. - .35 * vIn) + vec3(.16, .23, .38) * vIn * (.45 + .3 * abs(n.z)) * (1. - .5 * uAmb) + vec3(.012, .017, .03);
        gl_FragColor = vec4(c, 1.); }`,
  });

  // the glass, set back in the wall
  const sh = new THREE.Shape(); sh.moveTo(-hw, sill); sh.lineTo(hw, sill); sh.lineTo(hw, spring); sh.absarc(0, spring, hw, 0, Math.PI, false); sh.lineTo(-hw, sill);
  const pane = new THREE.ShapeGeometry(sh, 20); pane.translate(0, 0, -(RI - DEEP));
  const glass = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uAmb: shared.uAmb, uTime: shared.uTime },
    vertexShader: `varying vec3 vW; varying vec2 vL; void main(){ vL = position.xy; vec4 w = instanceMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: NIGHT + `varying vec3 vW; varying vec2 vL;
      float bar(float d, float w) { float f = fwidth(d) + 1e-5; return (1. - smoothstep(w - f, w + f, abs(d))) * clamp(w / f, 0., 1.); }
      void main(){
        vec3 c = night(normalize(vW - cameraPosition));
        float b = 0., y = vL.y - ${spring.toFixed(3)};
        if (y < 0.) {
          b = max(bar(vL.x, .022), max(bar(abs(vL.x) - ${(hw / 2).toFixed(3)}, .012), bar(mod(vL.y - ${sill.toFixed(3)}, ${((spring - sill) / 4).toFixed(4)}) - ${((spring - sill) / 8).toFixed(4)}, .012)));
        } else {                                                      // a fan of glazing bars in the arch
          float r = length(vec2(vL.x, y)), a = atan(y, vL.x), k = 3.14159265 / 4.;
          b = max(bar(r - ${(hw * .48).toFixed(3)}, .012), step(${(hw * .48).toFixed(3)}, r) * bar((mod(a + k * .5, k) - k * .5) * r, .012));
        }
        b = max(b, bar(y, .03));
        c = mix(c, vec3(.55, .53, .49) * (uAmb * .62) + vec3(.012, .018, .03), b);
        gl_FragColor = vec4(c, 1.); }`,
  });

  const far = [];
  const turn = (list, geo, mat) => {
    // in short runs along the wall, so whatever is out of view or round the bend is never drawn
    for (let k = 0; k < list.length; k += 4) {
      const part = list.slice(k, k + 4), m = new THREE.InstancedMesh(geo, mat, part.length), o = new THREE.Object3D();
      part.forEach((a, i) => { o.rotation.y = -a; o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
      m.computeBoundingSphere(); m.userData.ang = part.reduce((q, a) => q + a, 0) / part.length; far.push(m); scene.add(m);
    }
  };
  turn(bays, frame, stone); turn(bays, pane, glass);

  // marble urns on pedestals against the piers
  const marble = new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: .38, metalness: 0 });
  const gilt = new THREE.MeshStandardMaterial({ color: 0xcfa355, roughness: .32, metalness: 1 });
  const at = (g, y, z = .4) => { g.translate(0, y, -(RI + z)); return g.index ? g.toNonIndexed() : g; };
  const seg = tall ? 20 : 14;
  const urn = new THREE.LatheGeometry([[0, 0], [.13, 0], [.13, .025], [.075, .05], [.045, .1], [.05, .13], [.1, .17], [.165, .25], [.195, .35], [.19, .43], [.15, .49], [.12, .53], [.125, .56], [.175, .6], [.18, .62], [.15, .63], [.12, .61], [0, .58]].map(p => new THREE.Vector2(...p)), seg);
  const handle = s => { const g = new THREE.TorusGeometry(.085, .013, 8, 16, Math.PI * 1.15); g.rotateZ(s > 0 ? -Math.PI * .55 : Math.PI * .4); g.translate(s * .175, .47, 0); return g; };
  turn(piers, mergeGeometries([
    at(new THREE.BoxGeometry(.5, .1, .5), .05), at(new THREE.BoxGeometry(.44, .04, .44), .12), at(new THREE.BoxGeometry(.37, .72, .37), .5), at(new THREE.BoxGeometry(.44, .04, .44), .88), at(new THREE.BoxGeometry(.49, .06, .49), .93), at(urn, .96)]), marble);
  turn(piers, mergeGeometries([
    at(handle(1), .96), at(handle(-1), .96), at(new THREE.TorusGeometry(.193, .009, 6, seg).rotateX(Math.PI / 2), 1.31), at(new THREE.BoxGeometry(.4, .014, .4), .848), at(new THREE.BoxGeometry(.4, .014, .4), .152)]), gilt);

  // a velvet bench under every other window
  const seats = bays.filter((_, i) => i % 2 === 0);
  const velvet = new THREE.MeshStandardMaterial({ color: 0x6d0f1b, roughness: .85, metalness: 0 });
  const pad = new THREE.CapsuleGeometry(.075, 1.32, 3, 9).rotateZ(Math.PI / 2);
  const cushion = [-.13, 0, .13].map(z => { const g = pad.clone(); g.scale(1, 1, 1.05); return at(g, .47, .62 + z); });
  turn(seats, mergeGeometries([...cushion, at(new THREE.BoxGeometry(1.4, .1, .36), .43, .62)]), velvet);
  const legs = []; for (const x of [-.62, .62]) for (const z of [-.13, .13]) { const g = new THREE.CylinderGeometry(.026, .014, .37, 8); g.translate(x, 0, 0); legs.push(at(g, .185, .62 + z)); }
  turn(seats, mergeGeometries([...legs, at(new THREE.BoxGeometry(1.44, .035, .4), .372, .62)]), gilt);
  return { lit: [marble, gilt, velvet], far };                              // follow the room's light
}
