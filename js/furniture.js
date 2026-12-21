// Marble urns filled with roses, and tufted velvet benches. All modelled in code, once, and then set out along the wall.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x, y) => new THREE.Vector2(x, y);
const smooth = (pts, n) => new THREE.SplineCurve(pts.map(p => V(...p))).getPoints(n);
// every part ends up with the same attributes, so parts can be fused into one mesh per material
function part(g, { flat = false, color = null } = {}) {
  if (flat) { g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals(); } else if (g.index) g = g.toNonIndexed();
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.color) { const c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set(color || [1, 1, 1], i * 3); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); }
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}
const tint = (g, fn) => { const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c.set(fn(p.getX(i), p.getY(i), p.getZ(i)), i * 3); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; };
const grey = v => [v, v * .985, v * .96];

// a square moulded block: a profile turned with four sides
const square = (pts, flat = true) => { const g = new THREE.LatheGeometry(pts.map(([w, y]) => V(w * Math.SQRT2, y)), 4, Math.PI / 4); return part(g, { flat }); };

function urnParts() {
  const marble = [], gilt = [];
  // pedestal: moulded foot, panelled die, moulded cap
  marble.push(square([[0, 0], [.25, 0], [.25, .085], [.232, .1], [.226, .118], [.205, .135], [.196, .16], [.188, .165], [.188, .76], [.196, .765], [.206, .79], [.232, .812], [.238, .83], [.25, .836], [.25, .875], [0, .875]]));
  for (let k = 0; k < 4; k++) for (const [w, h, d, y] of [[.27, .013, .012, .705], [.27, .013, .012, .235]]) gilt.push(part(new THREE.BoxGeometry(w, h, d).translate(0, y, .19).rotateY(k * Math.PI / 2), { flat: true }));
  for (let k = 0; k < 4; k++) for (const s of [1, -1]) gilt.push(part(new THREE.BoxGeometry(.013, .483, .012).translate(s * .1285, .47, .19).rotateY(k * Math.PI / 2), { flat: true }));
  // the urn: spreading foot, fluted bowl, waisted neck, rolled lip
  const y0 = .875, SEG = 48;
  const foot = new THREE.LatheGeometry(smooth([[0, 0], [.118, .002], [.122, .02], [.108, .034], [.07, .05], [.045, .078], [.04, .105], [.052, .122], [.05, .134]], 26), 28).translate(0, y0, 0);
  marble.push(part(tint(foot, (x, y) => grey(.72 + .28 * Math.min(1, Math.abs(y - y0 - .08) * 14)))));
  const bowl = new THREE.LatheGeometry(smooth([[.045, .13], [.1, .15], [.155, .205], [.183, .275], [.188, .345], [.176, .395]], 20), SEG);
  { const p = bowl.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), t = Math.max(0, Math.min(1, (.335 - y) / .06)), k = 1 + .05 * t * (Math.abs(Math.sin(a * 12)) - .5); p.setX(i, x * k); p.setZ(i, z * k); } bowl.computeVertexNormals(); }
  marble.push(part(tint(bowl.translate(0, y0, 0), (x, y, z) => { const a = Math.atan2(z, x), t = Math.max(0, Math.min(1, (.335 - (y - y0)) / .06)); return grey(1 - .3 * t * (1 - Math.pow(Math.abs(Math.sin(a * 12)), .6)) - .18 * Math.max(0, 1 - (y - y0 - .13) / .1)); })));
  marble.push(part(new THREE.LatheGeometry(smooth([[.176, .395], [.158, .43], [.142, .475], [.146, .52], [.172, .556], [.196, .568], [.2, .58], [.192, .59], [.172, .586], [.15, .56], [.14, .52]], 30), 40).translate(0, y0, 0)));
  gilt.push(part(new THREE.TorusGeometry(.187, .0085, 8, 44).rotateX(Math.PI / 2).translate(0, y0 + .352, 0)), part(new THREE.TorusGeometry(.0545, .008, 8, 24).rotateX(Math.PI / 2).translate(0, y0 + .128, 0)), part(new THREE.TorusGeometry(.198, .005, 6, 44).rotateX(Math.PI / 2).translate(0, y0 + .58, 0)));
  // volute handles, thick at the root and curled at the end
  for (const s of [1, -1]) {
    const c = new THREE.CatmullRomCurve3([[.178, .37], [.225, .385], [.262, .43], [.262, .49], [.226, .53], [.188, .518], [.184, .486], [.206, .478], [.215, .494]].map(([x, y]) => new THREE.Vector3(s * x, y0 + y, 0)));
    const g = new THREE.TubeGeometry(c, 40, .0115, 8); gilt.push(part(g));
    gilt.push(part(new THREE.SphereGeometry(.0165, 12, 8).translate(s * .2, y0 + .497, 0)), part(new THREE.SphereGeometry(.02, 12, 8).scale(1, 1, .8).translate(s * .183, y0 + .37, 0)));
  }
  return { marble, gilt, top: y0 + .585 };
}

// one garden rose: a tight whorl at the heart, then rings of petals that open wider and roll back at the lip
function rose(R, seed, fine) {
  const pos = [], nor = [], col = [], rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, detail = L => L < 2 ? [2, 2] : fine && L > 3 ? [5, 3] : [4, 2];   // the heart of the rose needs little
  // petals in the ring, reach, height, half-width (radians), how far open, how much the lip rolls
  const RINGS = [[3, .13, .74, 1.25, 0, 0], [4, .25, .78, 1.0, .06, .02], [5, .41, .76, .86, .16, .08], [6, .60, .66, .74, .34, .16], [7, .82, .48, .64, .62, .24], [7, 1.0, .24, .6, .95, .28]];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  RINGS.forEach(([count, reach, tall, half, open, roll], L) => { const [U, W] = detail(L); for (let q = 0; q < count; q++) {
    const a0 = (q + (L % 2) * .5 + (rnd() - .5) * .3) / count * Math.PI * 2, size = .92 + rnd() * .16, wave = rnd() * 6.3, warm = rnd();
    const at = (u, v0) => {
      const v = v0 * (1 - .2 * u * u - .1 * Math.pow(Math.abs(u), 5)), w = half * Math.pow(Math.max(v0, .02), .42), lip = Math.max(0, (v - .62) / .38);
      const rad = R * size * (.05 + reach * (open * Math.pow(v, .72) + (1 - open) * Math.min(1, v * 2.6)) + roll * lip * lip * .8 + .035 * Math.sin(u * 4 + wave) * v * (L > 1 ? 1 : .3) + .05 * u * u * v);
      return new THREE.Vector3(Math.cos(a0 + u * w) * rad, R * size * (tall * Math.sin(v * 1.5) - open * .34 * v * v - roll * lip * lip * .55), Math.sin(a0 + u * w) * rad);
    };
    for (let y = 0; y < W; y++) for (let x = 0; x < U; x++) for (const [i, k] of [[x, y], [x, y + 1], [x + 1, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) {
      const u = i / U * 2 - 1, v = k / W, p = at(u, v); pos.push(p.x, p.y, p.z);
      a.copy(at(u + .06, v)).sub(at(u - .06, v)); b.copy(at(u, Math.min(1, v + .06))).sub(at(u, Math.max(0, v - .06))); n.crossVectors(b, a).normalize();
      if (n.x * p.x + n.z * p.z + n.y * R * .5 < 0) n.negate();
      nor.push(n.x, n.y, n.z);
      // deep and warm where petals meet, pale at the lip
      const deep = Math.pow(v, .85) * (.5 + .5 * Math.min(1, reach + .18)), e = Math.min(1, deep * 1.12);
      col.push(.50 + .50 * e, (.29 + .67 * e) * (.985 - .03 * warm), (.20 + .70 * e) * (.98 - .07 * warm));
    }
  } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return part(g);
}
function leaf(len, wid, shade) {
  const pos = [], col = [], P = (t, s) => [s * wid * Math.sin(Math.PI * Math.pow(t, .8)), len * t, -.22 * len * t * t + Math.abs(s) * wid * .35], N = 4;
  for (let i = 0; i < N; i++) for (const s of [1, -1]) { const a = P(i / N, 0), b = P((i + 1) / N, 0), c = P(i / N, s), d = P((i + 1) / N, s); for (const v of [a, c, b, b, c, d]) { pos.push(...v); col.push(.09 * shade, .17 * shade, .07 * shade); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return part(g);
}
function bouquet(top, rich) {
  const out = []; let seed = 23; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4();
  const set = (g, dir, dist, y, sc = 1, spin = rnd() * 6.3) => { q.setFromUnitVectors(up, dir); m.compose(dir.clone().multiplyScalar(dist).add(new THREE.Vector3(0, top + y, 0)), q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(up, spin)), new THREE.Vector3(sc, sc, sc)); out.push(g.applyMatrix4(m)); };
  const dirs = [[0, 1, 0, .2]]; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + .3; dirs.push([Math.cos(a) * .72, .86, Math.sin(a) * .72, .185 + rnd() * .02]); } for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; dirs.push([Math.cos(a) * 1.25, .34 + rnd() * .16, Math.sin(a) * 1.25, .17 + rnd() * .02]); }
  for (const [x, y, z, d] of dirs) set(rose(.058 + rnd() * .018, 1 + Math.floor(rnd() * 9999), rich), new THREE.Vector3(x + (rnd() - .5) * .16, y, z + (rnd() - .5) * .16).normalize(), d, 0);
  for (let i = 0; i < (rich ? 74 : 44); i++) { const a = rnd() * 6.283, e = -.38 + rnd() * 1.25; set(leaf(.085 + rnd() * .06, .02 + rnd() * .012, .7 + rnd() * .8), new THREE.Vector3(Math.cos(a), e, Math.sin(a)).normalize(), .1 + rnd() * .055, .005); }
  return out;
}

// bench: a deep-buttoned seat on a carved gilt frame, with a scrolled arm at each end
function benchParts(tall) {
  const velvet = [], gilt = [], W = 1.5, D = .5;
  const NX = tall ? 56 : 40, NZ = tall ? 18 : 12, pos = [], uv = [], idx = [];
  const top = (u, v) => {                                            // u, v from -1 to 1
    const x = u * W / 2, z = v * D / 2, edge = Math.pow(1 - Math.pow(Math.abs(u), 16), .42) * Math.pow(1 - Math.pow(Math.abs(v), 7), .42);
    const a = Math.PI * (x / .2 + z / .167), b = Math.PI * (x / .2 - z / .167), puff = Math.sqrt(Math.abs(Math.sin(a / 1) * Math.sin(b / 1)));
    return [x, .405 + edge * (.052 + .034 * puff), z];
  };
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { pos.push(...top(i / NX * 2 - 1, j / NZ * 2 - 1)); uv.push(i / NX, j / NZ); }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i; idx.push(a, a + NX + 1, a + 1, a + 1, a + NX + 1, a + NX + 2); }
  const seat = new THREE.BufferGeometry(); seat.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); seat.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); seat.setIndex(idx); seat.computeVertexNormals();
  velvet.push(part(tint(seat, (x, y) => { const k = .5 + .5 * Math.min(1, Math.max(0, (y - .43) / .055)); return [k, k, k]; })));
  velvet.push(part(new THREE.BoxGeometry(W - .015, .06, D - .015).translate(0, .378, 0), { flat: true, color: [.75, .75, .75] }));
  for (let i = -3; i <= 3; i++) for (let j = -1; j <= 1; j++) if ((i + j) % 2 === 0) velvet.push(part(new THREE.SphereGeometry(.0105, 8, 5).scale(1, .55, 1).translate(i * .2, .462, j * .167), { color: [.7, .7, .7] }));
  // arms: a padded roll carried on a curving side
  for (const s of [1, -1]) {
    const c = [[.72, .39], [.735, .47], [.725, .56], [.735, .64], [.775, .695]];
    const sh = smooth(c, 14), w = .03, g = [], u2 = [];
    for (let i = 0; i < sh.length - 1; i++) for (const o of [w, -w]) { const a = sh[i], b = sh[i + 1]; for (const [p, z] of o > 0 === s > 0 ? [[a, 1], [b, 1], [a, -1], [a, -1], [b, 1], [b, -1]] : [[a, 1], [a, -1], [b, 1], [b, 1], [a, -1], [b, -1]]) { g.push(s * (p.x + o), p.y, z * D * .47); u2.push(0, 0); } }
    const side = new THREE.BufferGeometry(); side.setAttribute('position', new THREE.Float32BufferAttribute(g, 3)); side.computeVertexNormals(); velvet.push(part(side));
    velvet.push(part(new THREE.CylinderGeometry(.068, .068, D * .95, 28, 1).rotateX(Math.PI / 2).translate(s * .8, .735, 0)));
    for (const z of [1, -1]) {                                       // gilt scroll ends
      const at = z * D * .478;
      gilt.push(part(new THREE.TorusGeometry(.061, .0085, 8, 30).translate(s * .8, .735, at)), part(new THREE.TorusGeometry(.033, .006, 6, 22).translate(s * .8, .735, at)), part(new THREE.SphereGeometry(.0165, 12, 8).scale(1, 1, .6).translate(s * .8, .735, at)));
      const e = new THREE.CatmullRomCurve3(c.map(([x, y]) => new THREE.Vector3(s * x, y, at))); gilt.push(part(new THREE.TubeGeometry(e, 18, .0125, 7)));
    }
  }
  // frame: moulded rails with a row of beads, a shell at the middle
  for (const z of [1, -1]) {
    gilt.push(part(new THREE.BoxGeometry(W + .03, .052, .03).translate(0, .33, z * (D / 2 - .012)), { flat: true }), part(new THREE.CylinderGeometry(.0085, .0085, W + .03, 8).rotateZ(Math.PI / 2).translate(0, .357, z * (D / 2 + .003))), part(new THREE.CylinderGeometry(.007, .007, W + .03, 8).rotateZ(Math.PI / 2).translate(0, .304, z * (D / 2 + .003))));
    for (let i = 0; i <= 36; i++) gilt.push(part(new THREE.SphereGeometry(.0075, 6, 4).translate((i / 36 - .5) * (W - .1), .331, z * (D / 2 + .005))));
    for (let k = -3; k <= 3; k++) gilt.push(part(new THREE.SphereGeometry(.02, 8, 6).scale(.42, 1.35, .5).translate(0, .021, 0).rotateZ(k * .33).translate(0, .29, z * (D / 2 + .006))));
  }
  for (const s of [1, -1]) gilt.push(part(new THREE.BoxGeometry(.03, .052, D - .02).translate(s * (W / 2), .33, 0), { flat: true }));
  const leg = smooth([[0, 0], [.014, .002], [.019, .016], [.012, .032], [.0145, .045], [.0235, .215], [.026, .235], [.019, .246], [.031, .262], [.033, .285], [.026, .305], [0, .31]], 30);
  for (const x of [-.69, -.0, .69]) for (const z of [-.205, .205]) { const g = new THREE.LatheGeometry(leg, 14); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > .05 && y < .21) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + .08 * Math.cos(a * 7); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } } g.computeVertexNormals(); gilt.push(part(g.translate(x, 0, z))); }
  return { velvet, gilt };
}

export function furnish({ scene, P, RI, bays, piers, tall, surfaces, chunks: lay }) {
  const chunks = (...a) => { for (const m of lay(...a)) m.userData.hug = true; };                   // it stands against the inner wall
  const marble = surfaces.marble(new THREE.MeshStandardMaterial({ color: 0xa4a6aa, roughness: .2, metalness: 0, vertexColors: true }), 1.7);
  const gilt = surfaces.gild(new THREE.MeshStandardMaterial({ color: 0xc8a565, roughness: .27, metalness: 1, vertexColors: true }), .8, 3.4);
  const petals = new THREE.MeshStandardMaterial({ color: 0xe9e1d6, roughness: .8, metalness: 0, vertexColors: true, side: THREE.DoubleSide });
  const velvet = new THREE.MeshStandardMaterial({ color: 0x4a0615, roughness: .95, metalness: 0, vertexColors: true, side: THREE.DoubleSide });
  // velvet catches light at grazing angles: the edges of every fold glow
  velvet.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
    float graze = 1. - clamp(dot(normalize(normal), normalize(vViewPosition)), 0., 1.);
    outgoingLight += vec3(.40, .035, .07) * pow(graze, 3.) * (.06 + .9 * dot(outgoingLight, vec3(1.)));
    #include <opaque_fragment>`); };
  surfaces.velvet(velvet);
  const u = urnParts(), b = benchParts(tall), seats = bays.filter((_, i) => i % 2 === 0);
  const stand = z => (q, a) => q.position.copy(P(a, RI + z, 0));
  chunks(piers, mergeGeometries(u.marble), marble, 3, stand(.36), 0);
  chunks(piers, mergeGeometries(u.gilt), gilt, 3, stand(.36));
  chunks(piers, mergeGeometries(bouquet(u.top, tall)), petals, 3, stand(.36));
  chunks(seats, mergeGeometries(b.velvet), velvet, 3, stand(.52), 0);
  chunks(seats, mergeGeometries(b.gilt), gilt, 3, stand(.52));
  // soft contact shadows, so everything truly stands on the marble
  const N = 64, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d', { willReadFrequently: true }), g = x.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, '#fff'); g.addColorStop(.45, '#8a8a8a'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, N, N);
  const shade = new THREE.MeshBasicMaterial({ color: 0, alphaMap: new THREE.CanvasTexture(c), transparent: true, opacity: .78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const flat = (w, d) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(0, .008, 0);
  chunks(piers, flat(.98, .98), shade, 4, stand(.36)); chunks(seats, flat(2.15, .98), shade, 4, stand(.52));
}
