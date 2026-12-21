// Corners shared by several triangles are stored once, so the graphics chip works each of them out once instead of
// four or five times. The shape and its shading stay exactly the same.
import * as THREE from 'three';
export function weld(g) {
  const names = Object.keys(g.attributes), at = names.map(k => g.attributes[k]);
  if (at.some(a => a.isInterleavedBufferAttribute || !(a.array instanceof Float32Array))) return g;
  const n = at[0].count, src = g.index ? g.index.array : null, m = src ? src.length : n;
  let size = 1024; while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1), to = new Uint32Array(n), keep = [];
  const same = (i, j) => { for (const a of at) for (let k = 0, s = a.itemSize; k < s; k++) if (Math.abs(a.array[i * s + k] - a.array[j * s + k]) > 2e-5) return false; return true; };
  for (let i = 0; i < n; i++) {
    let h = 2166136261;
    for (const a of at) for (let k = 0, s = a.itemSize; k < s; k++) h = Math.imul(h ^ Math.round(a.array[i * s + k] * 8192), 16777619);
    h = (h ^ (h >>> 15)) & (size - 1);
    while (table[h] !== -1 && !same(i, keep[table[h]])) h = (h + 1) & (size - 1);
    if (table[h] === -1) { table[h] = keep.length; keep.push(i); }
    to[i] = table[h];
  }
  if (keep.length > n * .9 && src) return g;
  const out = new THREE.BufferGeometry(), idx = keep.length > 65535 ? new Uint32Array(m) : new Uint16Array(m);
  names.forEach((name, q) => { const a = at[q], s = a.itemSize, d = new Float32Array(keep.length * s); keep.forEach((i, j) => { for (let k = 0; k < s; k++) d[j * s + k] = a.array[i * s + k]; }); out.setAttribute(name, new THREE.BufferAttribute(d, s, a.normalized)); });
  for (let i = 0; i < m; i++) idx[i] = to[src ? src[i] : i];
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
