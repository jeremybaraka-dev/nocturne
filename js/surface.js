// The materials of the hall: veined marble, woven silk, plaster, gold leaf, velvet and canvas.
// They were painted once, in code (tools/surfaces.html), and travel as one sheet of grey tiles. As the hall opens the
// graphics chip lays the tiles out as repeating textures, so drawing them costs a single read each.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// where each tile sits on the sheet: left, top, size
export const SHEET = [2048, 2304];
export const TILES = {
  nero: [0, 0, 1024], carrara: [1024, 0, 1024],
  silk: [0, 1024, 512], plaster: [512, 1024, 512], linen: [1024, 1024, 512], smear: [1536, 1024, 512],
  leafTone: [0, 1536, 512], leafWear: [512, 1536, 512], leafDull: [1024, 1536, 512], crack: [1536, 1536, 512],
  cloud: [0, 2048, 256], bolt: [256, 2048, 256], tone: [512, 2048, 256], pile: [768, 2048, 256], fibre: [1024, 2048, 256], drag: [1280, 2048, 256],
};
// what goes into red, green, blue and alpha. A slope is worked out from the height of a tile and fills red and green
const LAYOUT = {
  nero: [1024, ['nero', 'cloud', 'smear', 'smear'], 0, [0, .5, .5, .5]],                    // veins, cloud, polish
  carrara: [1024, ['carrara', 'carrara', 'carrara', 'carrara'], 0, [.92, .92, .92, 1]],      // white to grey
  silk: [512, ['silk', 'silk', 'silk', 'bolt'], 1.6, [.5, .5, .5, .5]],                      // slope, thread, tone along the bolt
  plaster: [512, ['plaster', 'plaster', 'plaster', 'tone'], 2.2, [.5, .5, .5, .5]],          // slope, height, tone
  linen: [512, ['linen', 'linen', 'crack', 'drag'], .8, [.5, .5, 0, .5]],                    // slope of the weave, age cracks, drag of the brush
  leaf: [512, ['leafTone', 'leafWear', 'leafDull', 'leafDull'], 0, [.5, 0, .46, 1]],         // tone, wear, dullness
  velvet: [256, ['pile', 'fibre', 'fibre', 'fibre'], 0, [.5, .5, .5, 1]],                    // lie of the pile, fibres
};

export function makeSurfaces(renderer, url, ready) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()), out = {}, jobs = [];
  const tile = k => { const [x, y, n] = TILES[k]; return new THREE.Vector3(x, y, n); };
  const mat = new THREE.ShaderMaterial({
    uniforms: { tSheet: { value: null }, uR: { value: null }, uG: { value: null }, uB: { value: null }, uA: { value: null }, uSlope: { value: 0 }, uN: { value: 1 }, uFlat: { value: new THREE.Vector4() }, uHave: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: /* glsl */`
      precision highp float; uniform sampler2D tSheet; uniform vec3 uR, uG, uB, uA; uniform float uSlope, uN, uHave; uniform vec4 uFlat; varying vec2 vUv;
      float at(vec3 t, vec2 p) { vec2 q = mod(p, t.z); return texelFetch(tSheet, ivec2(t.xy + q), 0).r; }
      float tap(vec3 t, vec2 uv) { vec2 p = uv * t.z - .5, i = floor(p), f = p - i; return mix(mix(at(t, i), at(t, i + vec2(1., 0.)), f.x), mix(at(t, i + vec2(0., 1.)), at(t, i + 1.), f.x), f.y); }
      void main() {
        if (uHave < .5) { gl_FragColor = uFlat; return; }
        vec2 uv = vec2(vUv.x, 1. - vUv.y), e = vec2(1. / uN, 0.);
        gl_FragColor = vec4(tap(uR, uv), tap(uG, uv), tap(uB, uv), tap(uA, uv));
        if (uSlope > 0.) gl_FragColor.rg = .5 + .5 * uSlope * vec2(tap(uR, uv - e) - tap(uR, uv + e), tap(uR, uv + e.yx) - tap(uR, uv - e.yx));
      }`, depthTest: false, depthWrite: false, toneMapped: false });
  const quad = new FullScreenQuad(mat), u = mat.uniforms;
  for (const [name, [N, from, slope, flat]] of Object.entries(LAYOUT)) {
    const rt = new THREE.WebGLRenderTarget(N, N, { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: aniso });
    out[name] = { value: rt.texture }; jobs.push([rt, N, from.map(tile), slope, flat]);
  }
  let sheet = null;
  const paint = () => {
    const was = renderer.getRenderTarget(); u.tSheet.value = sheet; u.uHave.value = sheet ? 1 : 0;
    for (const [rt, N, [r, g, b, a], slope, flat] of jobs) { u.uR.value = r; u.uG.value = g; u.uB.value = b; u.uA.value = a; u.uSlope.value = slope; u.uN.value = N; u.uFlat.value.fromArray(flat); renderer.setRenderTarget(rt); quad.render(renderer); }
    renderer.setRenderTarget(was);
    if (sheet) sheet.dispose();                                      // its picture stays in memory, in case the graphics chip is reset
  };
  paint();
  if (url) new THREE.TextureLoader().load(url, t => {
    t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.NoColorSpace;
    sheet = t; paint(); ready();
  }, undefined, () => ready());                                      // without it the hall is simply smoother
  return Object.assign({}, out, { linenTex: out.linen, paint, ...finishes(out) });
}

/* ───────────── Giving the standard materials a surface ───────────── */
// Everything is mapped by its place in space, so no seam or stretch ever shows, and each piece gets its own part of the stone.
const HEAD_VS = '#include <common>\nvarying vec3 vSp, vSn;';
const BODY_VS = `#include <begin_vertex>
  vSp = position; vSn = normal;
  { vec3 o = modelMatrix[3].xyz;
    #ifdef USE_INSTANCING
      o += instanceMatrix[3].xyz;
    #endif
    vSp += vec3(o.x * .37 + o.z * .11, 0., o.z * .29 - o.x * .17); }`;
const TRI = /* glsl */`
  varying vec3 vSp, vSn;
  vec3 triW() { vec3 w = pow(abs(vSn), vec3(6.)); return w / (w.x + w.y + w.z + 1e-5); }
  vec4 tri(sampler2D t, float k) { vec3 w = triW(), p = vSp * k; return texture2D(t, p.zy, -.7) * w.x + texture2D(t, p.xz, -.7) * w.y + texture2D(t, p.xy, -.7) * w.z; }
`;
function finishes(S) {
  const wire = (m, uniforms, edits) => {
    const before = m.onBeforeCompile;
    m.onBeforeCompile = s => {
      if (before) before(s);
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', HEAD_VS).replace('#include <begin_vertex>', BODY_VS);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + Object.keys(uniforms).map(k => `uniform sampler2D ${k};`).join('') + TRI);
      for (const [at, code] of edits) s.fragmentShader = s.fragmentShader.replace(`#include <${at}>`, `#include <${at}>\n${code}`);
    };
    m.customProgramCacheKey = () => edits.map(e => e[1]).join('|') + (before || '');
    return m;
  };
  return {
    // gold leaf over red clay. wear: how far time has rubbed it
    gild: (m, wear = .55, k = 2.3) => wire(m, { tLeaf: S.leaf }, [
      ['color_fragment', `vec4 lf = texture2D(tLeaf, (vSp.xy + vec2(vSp.z * .71, vSp.z * .93)) * ${k.toFixed(2)}, -.7); float worn = lf.g * ${wear.toFixed(2)};
        diffuseColor.rgb *= mix(vec3(.80, .765, .69), vec3(1.15, 1.14, 1.12), lf.r); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.27, .075, .03), worn * .62);`],
      ['roughnessmap_fragment', 'roughnessFactor = clamp(roughnessFactor + (lf.b - .46) * .42 + worn * .25, .12, 1.);'],
      ['metalnessmap_fragment', 'metalnessFactor *= 1. - worn * .72;'],
    ]),
    // polished white marble
    marble: (m, k = .8) => wire(m, { tMarble: S.carrara }, [['color_fragment', `diffuseColor.rgb *= mix(vec3(.05, .052, .058), vec3(1., .985, .955), tri(tMarble, ${k.toFixed(2)}).r);`]]),
    // cut limestone: faint pits and tooling
    limestone: (m, k = 1.1) => wire(m, { tPlaster: S.plaster }, [
      ['color_fragment', `vec4 ls = tri(tPlaster, ${k.toFixed(2)}); diffuseColor.rgb *= .86 + .2 * ls.a + .1 * (ls.b - .5);`],
      ['normal_fragment_maps', `{ vec3 w = triW(), p = vSp * ${k.toFixed(2)}; vec2 a = texture2D(tPlaster, p.zy, -.7).rg - .5, b = texture2D(tPlaster, p.xz, -.7).rg - .5, c = texture2D(tPlaster, p.xy, -.7).rg - .5;
        normal = normalize(normal + normalMatrix * (vec3(0., a.y, a.x) * w.x + vec3(b.x, 0., b.y) * w.y + vec3(c.x, c.y, 0.) * w.z) * .55); }`],
    ]),
    // brushed, handled brass
    brass: m => wire(m, { tLeaf: S.leaf }, [
      ['color_fragment', 'vec4 lf = texture2D(tLeaf, vec2(atan(vSn.z, vSn.x) * .16, vSp.y * 1.1), -.7); diffuseColor.rgb *= .92 + .14 * lf.r;'],
      ['roughnessmap_fragment', 'roughnessFactor = clamp(roughnessFactor + (lf.r - .5) * .22, .1, 1.);'],
    ]),
    velvet: m => wire(m, { tVelvet: S.velvet }, [['color_fragment', 'vec2 pile = texture2D(tVelvet, (vSp.xz + vSp.y * vec2(.83, .61)) * 1.9, -.7).rg; diffuseColor.rgb *= (.55 + .8 * pile.r) * (.72 + .56 * pile.g);']]),
    linen: m => wire(m, { tLinen: S.linen }, [['color_fragment', 'vec2 wv = texture2D(tLinen, vSp.xy * 4.4, -.7).rg - .5; diffuseColor.rgb *= 1. + (wv.y - wv.x * .4) * .85;']]),
    // polished dark wood: only the shine wanders
    wood: m => wire(m, { tLeaf: S.leaf }, [['roughnessmap_fragment', 'roughnessFactor = clamp(roughnessFactor + (texture2D(tLeaf, vSp.xy * vec2(1.3, 1.7), -.7).b - .46) * .55, .14, 1.);']]),
  };
}

/* ───────────── What the gold reflects ───────────── */
// A plain picture of this very hall, the same all the way round: ivory walls, a glowing laylight, dark marble,
// dark windows and a ring of small bright lamps. It is what makes metal look like metal.
export function hallLight() {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */`varying vec3 vD;
      void main() {
        vec3 d = normalize(vD); float el = asin(clamp(d.y, -1., 1.)) * 57.29578, az = atan(d.x, d.z) * 57.29578;
        vec3 wall = vec3(1., .955, .88) * mix(.82, 1.35, smoothstep(-8., 26., el));
        vec3 c = mix(wall, vec3(.85, .8, .7), smoothstep(30., 34., el));                       // cornice and coffers
        c = mix(c, vec3(4.6, 4.4, 4.05), smoothstep(50., 54., el) * smoothstep(84., 78., el));     // laylight
        c = mix(c, vec3(.10, .095, .09) + wall * .24 * smoothstep(-46., -8., el), smoothstep(-7., -9.5, el));   // marble floor, with the wall lying in it
        float w = abs(fract(az / 36.) - .5) * 36.; c = mix(c, vec3(.10, .13, .19), smoothstep(5., 4., w) * smoothstep(-3., -1., el) * smoothstep(27., 24., el) * .8);     // windows
        vec2 l = vec2((abs(fract(az / 18.) - .5)) * 18. * cos(el / 57.3), el - 44.); c += vec3(60., 50., 36.) * smoothstep(2.6, 1.6, length(l));                            // lamps
        gl_FragColor = vec4(c, 1.);
      }`,
  })));
  return s;
}
