// The wall opposite the paintings: tall arched windows with moulded surrounds and real glazing bars.
// What is outside is in night.js; what stands in front is in furniture.js.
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

export function buildWindows({ scene, P, RI, shared, layout, tall, surfaces }) {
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
  // glazing bars, set into the depth of the wall
  const bars = [], zb = -DEEP + .06, H1 = spring - sill;
  const bar = (w, h, d, x, y, turnBy = 0) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.deleteAttribute('uv'); g.rotateZ(turnBy); g.translate(x, y, -(RI + zb)); g.setAttribute('kind', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count), 1)); bars.push(g); };
  for (const q of [-.5, 0, .5]) bar(q ? .028 : .05, H1, q ? .04 : .06, q * hw, sill + H1 / 2);
  for (let i = 1; i < 4; i++) bar(hw * 2, .026, .038, 0, sill + H1 * i / 4);
  bar(hw * 2, .06, .065, 0, spring); bar(hw * 2, .055, .06, 0, sill + .03);
  for (let i = 1; i < 4; i++) { const an = i * Math.PI / 4, r0 = hw * .46; bar(hw - r0, .026, .038, -Math.cos(an) * (hw + r0) / 2, spring + Math.sin(an) * (hw + r0) / 2, -an); }
  for (const r of [hw * .46, hw - .02]) { const n = 16; for (let i = 0; i < n; i++) { const an = (i + .5) / n * Math.PI; bar(r * Math.PI / n * 1.04, .03, .04, -Math.cos(an) * r, spring + Math.sin(an) * r, Math.PI / 2 - an); } }
  const frame = mergeGeometries([surround, key, keyG, ...bars,
    box(hw * 2 + .62, .07, .26 + DEEP, sill - .03, .13 - DEEP / 2), box(hw * 2 + .5, .05, .15, sill - .09, .075), box(hw * 2 + .56, .018, .19, sill - .068, .1, 1)]);
  const stone = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uAmb: shared.uAmb, uCarr: surfaces.carrara, uLeaf: surfaces.leaf },
    vertexShader: `attribute float kind; varying vec3 vN; varying float vK, vIn; varying vec2 vC;
      void main(){ vec4 w = instanceMatrix * vec4(position, 1.); vN = mat3(instanceMatrix) * normal; vK = kind; vC = vec2(position.x + position.z * .8, position.y + position.z * .35) + vec2(w.x, w.z) * .13; vIn = smoothstep(${(RI + .01).toFixed(3)}, ${(RI - DEEP).toFixed(3)}, length(position.xz));
        vec3 r = normalize(vec3(w.x, 0., w.z)); vN = vec3(dot(vN, r), vN.y, dot(vN, vec3(-r.z, 0., r.x))); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uAmb; uniform sampler2D uCarr, uLeaf; varying vec3 vN; varying float vK, vIn; varying vec2 vC;
      void main(){ vec3 n = normalize(vN); float lit = .56 + .3 * n.x + .2 * n.y;
        vec3 c = mix(vec3(.16, .165, .18), vec3(.99, .97, .935), texture2D(uCarr, vC * .75, -.7).r) * lit; vec4 lf = texture2D(uLeaf, vC * 2., -.7);
        if (vK > .5) c = mix(vec3(.3, .18, .05), vec3(1., .78, .42), clamp(lit * 1.3 - .22 + (lf.r - .5) * .5, 0., 1.)) * (1. - .4 * lf.g);
        c = c * uAmb * (1. - .35 * vIn) + vec3(.145, .185, .265) * vIn * (.45 + .3 * abs(n.z)) * (1. - .5 * uAmb) + vec3(.012, .017, .03);
        gl_FragColor = vec4(c, 1.); }`,
  });

  // glass: almost nothing, only a faint reflection of the lit hall
  const sh = new THREE.Shape(); sh.moveTo(-hw, sill); sh.lineTo(hw, sill); sh.lineTo(hw, spring); sh.absarc(0, spring, hw, 0, Math.PI, false); sh.lineTo(-hw, sill);
  const pane = new THREE.ShapeGeometry(sh, 20); pane.translate(0, 0, -(RI - DEEP + .05));
  const glass = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uAmb: shared.uAmb },
    vertexShader: `varying vec3 vW; varying vec2 vL; void main(){ vL = position.xy; vec4 w = instanceMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uAmb; varying vec3 vW; varying vec2 vL;
      void main(){ vec3 v = normalize(cameraPosition - vW), n = normalize(vec3(vW.x, 0., vW.z)); float f = .035 + .6 * pow(1. - abs(dot(v, n)), 4.);
        float s = smoothstep(.0, .5, sin(vL.x * 2.3 + vL.y * .9 + v.x * 3.) * .5 + .5) * .5 + .5;
        gl_FragColor = vec4(vec3(.30, .28, .25) * uAmb * f * s, 1.); }`,
  });

  const far = [];
  const turn = (list, geo, mat) => {
    // in short runs along the wall, so whatever is out of view or round the bend is never drawn
    for (let k = 0; k < list.length; k += 4) {
      const part = list.slice(k, k + 4), m = new THREE.InstancedMesh(geo, mat, part.length), o = new THREE.Object3D();
      part.forEach((a, i) => { o.rotation.y = -a; o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
      m.computeBoundingSphere(); Object.assign(m.userData, { ang: part.reduce((q, a) => q + a, 0) / part.length, half: (part.at(-1) - part[0]) / 2, hug: true }); far.push(m); scene.add(m);
    }
  };
  turn(bays, frame, stone); turn(bays, pane, glass);
  return { far };
}
