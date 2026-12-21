// Ornament drawn in code: the damask relief on the walls and the carving on the frames.
import * as THREE from 'three';

/* ───────────── Damask: a half-drop repeat, white on black ───────────── */
export function damaskTexture(size, aniso) {
  const W = size, H = size * 1.5, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  const U = W / 100;                                              // the motif is designed on a 100 × 150 grid
  const both = fn => { for (const s of [1, -1]) { x.save(); x.scale(s, 1); fn(); x.restore(); } };
  const ink = on => { x.fillStyle = x.strokeStyle = on ? '#fff' : '#000'; };
  // a round-tipped lobe, narrow at the root, with a fine vein: the building block of all the foliage
  function lobe(px, py, a, len, wid) {
    x.save(); x.translate(px, py); x.rotate(a);
    x.beginPath(); x.moveTo(0, 0);
    x.bezierCurveTo(wid * .2, -len * .4, wid, -len * .5, wid, -len * .78);
    x.bezierCurveTo(wid, -len * 1.07, -wid, -len * 1.07, -wid, -len * .78);
    x.bezierCurveTo(-wid, -len * .5, -wid * .2, -len * .4, 0, 0);
    ink(1); x.fill();
    if (len > 7) { x.beginPath(); x.moveTo(0, -len * .28); x.lineTo(0, -len * .78); ink(0); x.lineWidth = Math.max(.4, wid * .16); x.lineCap = 'round'; x.stroke(); }
    x.restore();
  }
  const disc = (px, py, r, on = 1) => { x.beginPath(); x.arc(px, py, r, 0, 7); ink(on); x.fill(); };
  // an acanthus frond: lobes on both sides of a curved stem, shrinking towards a curled tip
  function frond([x0, y0, x1, y1, x2, y2, x3, y3], n, len, wid) {
    const at = t => { const m = 1 - t; return [m * m * m * x0 + 3 * m * m * t * x1 + 3 * m * t * t * x2 + t * t * t * x3, m * m * m * y0 + 3 * m * m * t * y1 + 3 * m * t * t * y2 + t * t * t * y3]; };
    for (let i = 0; i < n; i++) {
      const t = (i + .6) / n, [px, py] = at(t), [qx, qy] = at(Math.min(1, t + .02)), a = Math.atan2(qx - px, -(qy - py)), k = 1 - .55 * t;
      lobe(px, py, a + .95, len * k, wid * k); lobe(px, py, a - .95, len * k * .8, wid * k * .9);
    }
    const [ex, ey] = at(1), [fx, fy] = at(.97);
    lobe(ex, ey, Math.atan2(ex - fx, -(ey - fy)), len * .55, wid * .6);
    x.beginPath(); x.moveTo(x0, y0); x.bezierCurveTo(x1, y1, x2, y2, x3, y3); ink(1); x.lineWidth = 1.5; x.lineCap = 'round'; x.stroke();
  }
  function motif() {
    both(() => {
      frond([1, 17, 17, 20, 33, 6, 23, -22], 7, 10.5, 2.5);          // the great leaves embracing the fruit
      frond([1, 21, 8, 23, 17, 24, 12.5, 37], 4, 6.5, 1.8);              // and those falling below it
    });
    // a crown of petals above the pomegranate
    for (const [a, l] of [[-.98, 15], [.98, 15], [-.5, 20], [.5, 20], [0, 24]]) lobe(0, -12, a, l, 3.3);
    // the pomegranate, its skin cut into a diaper of seeds
    x.beginPath(); x.ellipse(0, -1, 11, 14.5, 0, 0, 7); ink(0); x.fill();
    x.beginPath(); x.ellipse(0, -1, 9.2, 12.6, 0, 0, 7); ink(1); x.fill();
    x.beginPath(); x.ellipse(0, -1, 7.8, 11.2, 0, 0, 7); ink(0); x.fill();
    for (let j = -3; j <= 3; j++) for (let i = -2; i <= 2; i++) {
      const px = i * 3.5 + (j & 1 ? 1.75 : 0), py = -1 + j * 3.1;
      if ((px / 6.6) ** 2 + ((py + 1) / 10) ** 2 < 1) disc(px, py, 1.05);
    }
    for (const a of [-.55, 0, .55]) lobe(0, 24, Math.PI + a, a ? 12 : 19, 2.6);       // pendant
    disc(0, 21, 2.6); disc(0, 21, 1.1, 0);
    disc(0, -40.5, 1.4); disc(0, -44.5, 1); disc(0, 47, 1.3);
  }
  // the trellis: two bands that sway apart round every motif and meet between them
  function trellis() {
    for (const [off, w] of [[0, 1.5], [-3, .55]]) both(() => {
      x.beginPath();
      for (let y = -75; y <= 75; y += 1.5) { const px = 25 + 25 * Math.cos(Math.PI * y / 75) + off * Math.min(1, (75 - Math.abs(y)) / 14); y === -75 ? x.moveTo(px, y) : x.lineTo(px, y); }
      ink(1); x.lineWidth = w; x.stroke();
    });
    both(() => { for (const y of [-52, -37, -22, 22, 37, 52]) {        // small leaves growing from the band
      const px = 25 + 25 * Math.cos(Math.PI * y / 75) - 3, up = y < 0 ? 1 : -1;
      lobe(px, y, up > 0 ? -.35 : Math.PI + .35, 6.5, 1.7);
    } });
  }
  function rosette() { disc(0, 0, 8, 0); for (let i = 0; i < 8; i++) lobe(0, 0, i * Math.PI / 4, 7.4, 2.1); disc(0, 0, 2.1, 0); disc(0, 0, 1.3); }
  const put = (pts, fn) => { for (const [px, py] of pts) { x.save(); x.scale(U, U); x.translate(px, py); fn(); x.restore(); } };
  const M = [[50, 75], [0, 0], [100, 0], [0, 150], [100, 150]];
  put(M, trellis); put(M, motif); put([[50, 0], [50, 150], [0, 75], [100, 75]], rosette);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
  return t;
}

/* ───────────── Carving: height field → normal, colour and roughness maps ───────────── */
// u runs along the frame (one repeat), v across it from the painting (0) to the outer edge (1)
const fr = a => a - Math.floor(a);
const bead = (u, v, n, vc, rv, asp) => {                            // a row of n pearls
  const du = (fr(u * n) - .5) / n * asp, dv = v - vc, d = (du * du + dv * dv) / (rv * rv);
  return d < 1 ? Math.sqrt(1 - d) : 0;
};
const leafH = (u, v, L) => {                                       // [u0, v0, angle, length, width] in v units
  const [u0, v0, a, len, wid, asp] = L, x = (u - u0) * asp, y = v - v0;
  const p = (x * Math.cos(a) + y * Math.sin(a)) / len, q = -x * Math.sin(a) + y * Math.cos(a);
  if (p <= 0 || p >= 1) return 0;
  const w = wid * Math.sin(Math.PI * Math.pow(p, .72)), k = Math.abs(q) / w;
  if (k >= 1) return 0;
  return Math.sqrt(1 - k * k) * (.62 + .38 * Math.min(1, k * 5)) * (.75 + .25 * p);     // a grooved centre vein
};
const CARVE = {
  // sight-edge pearls, a leaf-tip cove, an acanthus crown with rosettes, and a gadrooned back edge
  gilt: (u, v, asp) => {
    let h = bead(u, v, 10, .075, .036, asp) * .8;
    if (v > .15 && v < .37) { const q = (v - .15) / .22, a = Math.abs(fr(u * 5) - .5) * 2, w = .96 * Math.sqrt(1 - q * q * .9);
      if (a < w) h = Math.max(h, Math.sqrt(1 - (a / w) ** 2) * (.5 + .4 * Math.min(1, a * 6))); }
    if (v > .37 && v < .76) {
      const m = Math.abs(u - .5), du = m * asp, dv = v - .56, r = Math.hypot(du, dv), ph = Math.atan2(dv, du);
      const R = .125 * (1 + .16 * Math.cos(ph * 6));                 // rosette
      if (r < R) h = Math.max(h, r < .035 ? 1 : .35 + .6 * Math.sqrt(Math.max(0, 1 - (r / R - .55) ** 2 * 3)));
      for (const L of [[.09, .56, 0, .5, .075], [.12, .57, .75, .2, .05], [.12, .55, -.75, .2, .05], [.24, .57, .62, .22, .05], [.24, .55, -.62, .22, .05], [.33, .56, 0, .3, .06]])
        h = Math.max(h, leafH(m, v, [...L, asp]) * .9);
    }
    if (v > .85 && v < .975) { const a = fr(u * 12 + (u < .5 ? 1 : -1) * v * 1.5) - .5, q = (v - .9125) / .0625;
      h = Math.max(h, Math.sqrt(Math.max(0, 1 - 4 * a * a)) * Math.sqrt(Math.max(0, 1 - q * q)) * .7); }
    return h;
  },
  // Louis XVI: a pearl row, a reeded band and a leaf tip
  light: (u, v, asp) => {
    let h = Math.max(bead(u, v, 12, .06, .034, asp) * .8, bead(u, v, 9, .78, .045, asp) * .8);
    if (v > .24 && v < .62) { const q = (v - .43) / .19, a = fr(u * 9) - .5; h = Math.max(h, Math.sqrt(Math.max(0, 1 - 5 * a * a)) * Math.sqrt(1 - q * q) * .55); }
    return h;
  },
  // Dutch ripple moulding: fine waves cut into black wood, with a smooth polished crown
  ebony: (u, v) => {
    const band = (a, b) => Math.max(0, 1 - Math.abs((v - (a + b) / 2) / ((b - a) / 2)) ** 6);
    return Math.max(band(.16, .34), band(.8, .96)) * (.5 + .5 * Math.sin(u * Math.PI * 2 * 15)) * .3;
  },
  lip: (u, v, asp) => bead(u, v, 14, .06, .03, asp) * .8,
};
export const REPEAT = .26;                                          // metres of frame per repeat
export function carving(kind, t, aniso, N = 512) {
  const fn = CARVE[kind], M = Math.round(N * .75), asp = REPEAT / t;    // asp: repeat length in profile widths
  const hgt = new Float32Array(N * M);
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) hgt[j * N + i] = fn((i + .5) / N, (j + .5) / M, asp);
  const nd = new Uint8Array(N * M * 4), cd = new Uint8Array(N * M * 4), rd = new Uint8Array(N * M * 4);
  const at = (i, j) => hgt[Math.min(M - 1, Math.max(0, j)) * N + (i + N) % N];
  const depth = .014, sx = depth / (2 * REPEAT / N), sy = depth / (2 * t / M);
  const wood = kind === 'ebony';
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const k = (j * N + i) * 4, h = at(i, j);
    const nx = -(at(i + 1, j) - at(i - 1, j)) * sx, ny = -(at(i, j + 1) - at(i, j - 1)) * sy, l = 1 / Math.hypot(nx, ny, 1);
    nd[k] = (nx * l * .5 + .5) * 255; nd[k + 1] = (ny * l * .5 + .5) * 255; nd[k + 2] = (l * .5 + .5) * 255; nd[k + 3] = 255;
    // crevices keep old warm patina, raised parts are burnished by time
    const around = (at(i + 6, j) + at(i - 6, j) + at(i, j + 6) + at(i, j - 6)) / 4, occ = Math.min(1, Math.max(0, (around - h) * 1.6));
    const g = wood ? .74 + .2 * Math.sin(j * .55 + Math.sin(i * Math.PI * 2 / N * 2) * 1.6 + Math.sin(j * .13) * 3.) * (.5 + .5 * Math.sin(j * .07)) + .1 * h : .86 + .14 * h - .5 * occ;   // wood grain runs along the frame
    cd[k] = 255 * Math.min(1, g + .03 * occ); cd[k + 1] = 255 * g * (1 - .1 * occ); cd[k + 2] = 255 * g * (1 - .22 * occ); cd[k + 3] = 255;
    const n = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453, grain = fr(n) * .08;
    rd[k] = 255; rd[k + 1] = 255 * Math.min(1, .72 + .5 * occ + grain - .22 * h); rd[k + 2] = 255; rd[k + 3] = 255;
  }
  const tex = (d, srgb) => {
    const x = new THREE.DataTexture(d, N, M, THREE.RGBAFormat);
    x.wrapS = THREE.RepeatWrapping; x.wrapT = THREE.ClampToEdgeWrapping;
    x.magFilter = THREE.LinearFilter; x.minFilter = THREE.LinearMipmapLinearFilter; x.generateMipmaps = true;
    x.anisotropy = aniso; if (srgb) x.colorSpace = THREE.SRGBColorSpace; x.needsUpdate = true; return x;
  };
  return { normalMap: tex(nd), map: tex(cd, true), roughnessMap: tex(rd) };
}

/* ───────────── Upper walls and ceiling ───────────── */
// red = height of the relief, green = where it is gilded
function penOn(x) {
  const lobe = (px, py, a, len, wid, col) => {
    x.save(); x.translate(px, py); x.rotate(a); x.beginPath(); x.moveTo(0, 0);
    x.bezierCurveTo(wid * .2, -len * .4, wid, -len * .5, wid, -len * .78);
    x.bezierCurveTo(wid, -len * 1.07, -wid, -len * 1.07, -wid, -len * .78);
    x.bezierCurveTo(-wid, -len * .5, -wid * .2, -len * .4, 0, 0);
    x.fillStyle = col; x.fill();
    x.beginPath(); x.moveTo(0, -len * .3); x.lineTo(0, -len * .75); x.strokeStyle = '#300'; x.lineWidth = wid * .22; x.lineCap = 'round'; x.stroke();
    x.restore();
  };
  const disc = (px, py, r, col) => { x.beginPath(); x.arc(px, py, r, 0, 7); x.fillStyle = col; x.fill(); };
  const rosette = (px, py, r, n = 8) => {
    for (let i = 0; i < n; i++) lobe(px, py, i * Math.PI * 2 / n, r, r * .3, '#ff0');
    disc(px, py, r * .3, '#300'); disc(px, py, r * .2, '#ff0');
  };
  return { lobe, disc, rosette };
}
function finishTex(c, aniso) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; return t; }

// the frieze: laurel swags hung between gilded rosettes, with a ribbon drop at each one. 400 × 100 units, two swags
export function friezeTexture(width, aniso) {
  const c = document.createElement('canvas'); c.width = width; c.height = width / 4;
  const x = c.getContext('2d', { willReadFrequently: true }), { lobe, disc, rosette } = penOn(x);
  x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
  x.scale(width / 400, width / 400);
  for (let k = -1; k < 3; k++) {
    const x0 = k * 200;
    // the garland, thicker in the middle, leaves lying both ways from its lowest point
    const at = t => [x0 + 14 + 172 * t, 24 + 44 * 4 * t * (1 - t)];
    for (let i = 0; i <= 30; i++) {
      const t = i / 30, [px, py] = at(t), [qx, qy] = at(t + .01), a = Math.atan2(qx - px, -(qy - py)), k2 = .55 + .45 * Math.sin(Math.PI * t), out = t < .5 ? 0 : Math.PI;
      for (const s of [-.75, 0, .75]) lobe(px, py, a + out + Math.PI + s, 15 * k2, 4 * k2, '#c00');
    }
    for (let i = 2; i < 29; i += 3) { const [px, py] = at(i / 30); disc(px + 1.5, py + 1, 2.3, '#ff0'); }
    // ribbon drop
    for (let j = 0; j < 5; j++) for (const s of [1, -1]) lobe(x0 + s * 1.5, 38 + j * 10, Math.PI + s * -.45, 12 - j, 3.2, '#c00');
    disc(x0, 90, 3, '#ff0');
    // small palmette in the hollow above each swag
    for (const a of [-1.05, -.55, 0, .55, 1.05]) lobe(x0 + 100, 40, a, a ? 19 : 24, 3.6, '#c00');
    disc(x0 + 100, 41, 3.4, '#ff0');
    rosette(x0, 24, 15);
  }
  return finishTex(c, aniso);
}

// one ceiling coffer: stepped mouldings going down to a panel with a gilded rose.
// red = shade, green = gold
export function cofferTexture(size, aniso) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d', { willReadFrequently: true }), { rosette, lobe } = penOn(x);
  x.scale(size / 100, size / 100);
  const box = (a, col) => { x.fillStyle = col; x.fillRect(a, a, 100 - 2 * a, 100 - 2 * a); };
  const bevel = (a, b, lo, hi) => {                              // a frame lit from one side
    const q = (p, v) => { x.beginPath(); p.forEach(([i, j], k) => k ? x.lineTo(i, j) : x.moveTo(i, j)); x.fillStyle = `rgb(${v},0,0)`; x.fill(); };
    const A = 100 - a, B = 100 - b;
    q([[a, a], [A, a], [B, b], [b, b]], lo); q([[a, A], [A, A], [B, B], [b, B]], hi);
    q([[a, a], [b, b], [b, B], [a, A]], (lo + hi) / 2); q([[A, a], [B, b], [B, B], [A, A]], (lo + hi) / 2);
  };
  box(0, 'rgb(225,0,0)');
  box(9, 'rgb(225,190,0)'); box(10.6, 'rgb(150,0,0)');
  bevel(10.6, 19, 120, 235); box(19, 'rgb(205,0,0)');
  bevel(22, 28, 105, 225); box(28, 'rgb(170,0,0)');
  x.save(); x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) lobe(50, 50, Math.PI / 4 + i * Math.PI / 2, 21, 4.6, 'rgb(40,170,0)');
  rosette(50, 50, 14, 10);
  x.restore();
  return finishTex(c, aniso);
}
