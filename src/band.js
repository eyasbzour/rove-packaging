// The ROVE band, modelled from the product photo: a brushed gunmetal pod with the woven strap
// running across its face under two end bars, side rails with a groove, a gunmetal buckle,
// and the strap end folded back through the buckle with its soft loop side out.
// Units are millimetres. The loop lies in the XY plane; the strap's width runs along Z.
import {
  Group, Mesh, Vector3, Shape, Path, BufferGeometry, Float32BufferAttribute, CatmullRomCurve3,
  ExtrudeGeometry, PlaneGeometry, MeshStandardMaterial, MeshPhysicalMaterial, CanvasTexture,
  SRGBColorSpace, RepeatWrapping, MathUtils, Vector2,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const SW = 24     // strap width
const ST = 2.6    // strap thickness
const TOP = 27    // height of the strap's centreline at the middle of the pod
const RP = 36     // radius of the pod's curve (at the strap's centreline)
const PL = 52, PW = 29, PH = 8 // pod length, width, height
const TILE = 26   // mm of strap per texture tile
const KT = 0.36   // where the buckle sits along the loop (0..1, clockwise from the pod)
const TAIL = 0.15 // how much of the loop the folded-back end covers

export async function buildBand(maxAniso = 8) {
  const group = new Group()

  // ---- the loop. The pod is curved: it and the strap under it follow an arc of radius RP,
  // then the strap rounds off into a wrist-sized loop. It can fold flat to sit in the tray.
  const C = TOP - RP                     // centre of the pod's arc
  const HA = (PL / 2) / RP               // half the angle the pod covers
  const XE = RP * Math.sin(HA), YE = C + RP * Math.cos(HA) // where the pod ends
  const arc = []
  for (let i = 0; i <= 6; i++) { const a = -HA + (2 * HA * i) / 6; arc.push([RP * Math.sin(a), C + RP * Math.cos(a)]) }
  const loopPts = [
    ...arc,
    [31, 7.5], [32.5, -4], [28.5, -16], [16.5, -24.5], [0, -27], [-16.5, -24.5], [-28.5, -16], [-32.5, -4], [-31, 7.5],
  ]
  const fold = ([x, y], f) => {
    const kx = MathUtils.lerp(0.15, 1, f), ky = MathUtils.lerp(0.42, 1, f), kb = MathUtils.lerp(0.12, 1, f)
    const X = Math.abs(x) > XE ? Math.sign(x) * (XE + (Math.abs(x) - XE) * kx) : x
    const Y = y >= YE - 0.01 ? y : y >= 0 ? YE - (YE - y) * ky : YE - YE * ky + y * kb
    return new Vector3(X, Y, 0)
  }
  const curve = (f) => new CatmullRomCurve3(loopPts.map((p) => fold(p, f)), true, 'centripetal')
  const open = curve(1), flat = curve(0)
  const loopLen = open.getLength()

  // ---- textures, drawn to match the photo
  const tex = fabricTextures(maxAniso)
  const knit = new MeshStandardMaterial({ map: tex.knit, normalMap: tex.knitN, normalScale: new Vector2(1.4, 1.4), roughness: 0.82 })
  const loopSide = new MeshStandardMaterial({ map: tex.loop, normalMap: tex.loopN, normalScale: new Vector2(0.6, 0.6), roughness: 0.95 })
  const binding = new MeshStandardMaterial({ map: tex.binding, roughness: 0.75 })

  // ---- strap: one closed loop, ribbed knit on both faces, bound edges
  const strap = new Mesh(strapGeometry(open, flat, 0, 1, 0, 360, loopLen), [knit, binding, knit])
  // ---- the end, folded back over the strap after the buckle, loop side out
  const tail = new Mesh(strapGeometry(open, flat, KT, KT + TAIL, ST + 0.05, 70, loopLen), [loopSide, binding, knit])
  for (const m of [strap, tail]) { m.castShadow = true; m.receiveShadow = true; m.morphTargetInfluences = [0] }
  group.add(strap, tail)

  // ---- metal
  const brushed = brushedTexture(maxAniso)
  const gunmetal = new MeshPhysicalMaterial({
    color: 0x5a5d63, metalness: 1, roughness: 0.42, roughnessMap: brushed,
    anisotropy: 0.75, anisotropyRotation: 0, clearcoat: 0.25, clearcoatRoughness: 0.35,
  })
  const darkMetal = new MeshPhysicalMaterial({ color: 0x1c1d20, metalness: 0.85, roughness: 0.5 })
  // small parts: the same metal, without the streak map (their uvs span a whole face, which would blow the streaks up)
  const satin = new MeshPhysicalMaterial({ color: 0x5a5d63, metalness: 1, roughness: 0.36, clearcoat: 0.25, clearcoatRoughness: 0.35 })
  const grooveMetal = new MeshPhysicalMaterial({ color: 0x2e3034, metalness: 1, roughness: 0.5 })

  // ---- the pod, bent along the arc
  const pod = new Group()
  const rUnder = RP - ST / 2 // the strap rests on the pod body here
  // place a part on the arc: angle a from the top, radius r
  const onArc = (m, a, r) => { m.position.set(r * Math.sin(a), C + r * Math.cos(a), m.position.z); m.rotation.z = -a; return m }
  const body = new Mesh(arcSolid(C, rUnder - PH, rUnder, HA, PW - 1.6, 0.8), satin)
  // side rails up to the strap's face, and a groove along each side
  for (const s of [1, -1]) {
    const rail = new Mesh(arcSolid(C, rUnder - 0.4, RP + ST / 2 + 0.2, HA - 4 / RP, 0.9, 0.4), satin)
    rail.position.z = s * (PW / 2 - 0.85)
    const groove = new Mesh(arcSolid(C, rUnder - PH / 2 - 0.35, rUnder - PH / 2 + 0.35, HA - 9 / RP, 0.2, 0.08), grooveMetal)
    groove.position.z = s * (PW / 2 + 0.05)
    pod.add(rail, groove)
  }
  // end bars: the strap runs under them; the wider one carries the R
  const barH = ST + 2.2
  const rBar = rUnder + barH / 2 - 0.6
  const barA = onArc(new Mesh(new RoundedBoxGeometry(4.2, barH, PW + 0.4, 4, 1.4), satin), -HA + 2.1 / RP, rBar)
  const barB = onArc(new Mesh(new RoundedBoxGeometry(7.2, barH, PW + 0.4, 4, 1.6), satin), HA - 3.6 / RP, rBar)
  const logo = new Mesh(new PlaneGeometry(6.2, 6.2), new MeshPhysicalMaterial({
    map: await logoTexture(), transparent: true, metalness: 1, roughness: 0.12, color: 0xe8eaee, polygonOffset: true, polygonOffsetFactor: -2,
  }))
  logo.rotation.set(-Math.PI / 2, 0, Math.PI / 2) // reads upright with the pod's long side vertical, as on the box
  logo.position.y = barH / 2 + 0.02
  barB.add(logo)
  // sensor window underneath
  const sensor = onArc(new Mesh(new RoundedBoxGeometry(20, 1, 14, 3, 0.45), darkMetal), 0, rUnder - PH - 0.3)
  pod.add(body, barA, barB, sensor)
  for (const m of pod.children) { m.castShadow = true; m.receiveShadow = true }
  group.add(pod)

  // ---- the buckle: a slider wrapped round strap and tail, with small side lugs
  const buckle = new Group()
  const plate = new Mesh(new RoundedBoxGeometry(9, ST * 2 + 1.4, SW + 3.2, 4, 1.3), satin)
  buckle.add(plate)
  for (const s of [1, -1]) {
    const lug = new Mesh(new RoundedBoxGeometry(4, 2.2, 1.4, 2, 0.5), satin)
    lug.position.set(0, -0.6, s * (SW / 2 + 2.4))
    buckle.add(lug)
  }
  for (const m of buckle.children) { m.castShadow = true; m.receiveShadow = true }
  group.add(buckle)
  const kO = open.getPointAt(KT), kF = flat.getPointAt(KT)
  const tO = open.getTangentAt(KT), tF = flat.getTangentAt(KT)
  const nO = new Vector3(-tO.y, tO.x, 0), nF = new Vector3(-tF.y, tF.x, 0) // outward: Z × t on a clockwise loop

  function setOpen(f) {
    strap.morphTargetInfluences[0] = 1 - f
    tail.morphTargetInfluences[0] = 1 - f
    const t = new Vector3().lerpVectors(tF, tO, f)
    const n = new Vector3().lerpVectors(nF, nO, f).normalize()
    buckle.position.lerpVectors(kF, kO, f).addScaledVector(n, ST / 2 + 0.05)
    buckle.rotation.z = Math.atan2(t.y, t.x)
  }
  setOpen(1)

  return {
    group,
    setOpen,
    keeperWorld: (v) => v.copy(buckle.position).add(new Vector3(0, 0, SW / 2)).applyMatrix4(group.matrixWorld),
    sideWorld: (v) => v.set(-37, -4, SW / 2).applyMatrix4(group.matrixWorld),
  }
}

// A strap section along the curve from t0 to t1, offset outward by `off`, with the folded shape as a
// morph target. Groups: 0 outside face, 1 edges, 2 inside face.
function strapGeometry(open, flat, t0, t1, off, M, loopLen) {
  const ring = (c, t) => {
    const p = c.getPointAt(((t % 1) + 1) % 1), tg = c.getTangentAt(((t % 1) + 1) % 1)
    const n = new Vector3(-tg.y, tg.x, 0) // Z × t points outward on a clockwise loop
    const at = (r, z) => new Vector3(p.x + n.x * (off + r), p.y + n.y * (off + r), z)
    return { oP: at(ST / 2, SW / 2), oM: at(ST / 2, -SW / 2), iP: at(-ST / 2, SW / 2), iM: at(-ST / 2, -SW / 2) }
  }
  const build = (c) => {
    const rings = []
    for (let i = 0; i <= M; i++) rings.push(ring(c, t0 + (t1 - t0) * (i / M)))
    return rings
  }
  // each face is a strip of A/B rows; winding gives outward normals (see the A/B order per face)
  const faces = [
    { g: 0, A: 'oP', B: 'oM', vA: 1, vB: 0 },          // outside
    { g: 1, A: 'iP', B: 'oP', vA: 0.1, vB: 0.9 },      // +z edge
    { g: 1, A: 'oM', B: 'iM', vA: 0.9, vB: 0.1 },      // -z edge
    { g: 2, A: 'iM', B: 'iP', vA: 0, vB: 1 },          // inside
  ]
  const make = (rings) => {
    const pos = [], uv = [], idx = [], groups = []
    let base = 0
    for (const f of faces) {
      const start = idx.length
      for (let i = 0; i <= M; i++) {
        const r = rings[i], u = ((t1 - t0) * (i / M) * loopLen) / TILE
        pos.push(r[f.A].x, r[f.A].y, r[f.A].z, r[f.B].x, r[f.B].y, r[f.B].z)
        uv.push(u, f.vA, u, f.vB)
        if (i < M) { const a = base + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) }
      }
      groups.push([start, idx.length - start, f.g])
      base += (M + 1) * 2
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    for (const [s, c, m] of groups) g.addGroup(s, c, m)
    g.computeVertexNormals()
    return g
  }
  const gO = make(build(open)), gF = make(build(flat))
  const d = (a, b) => new Float32BufferAttribute(Array.from(b.array, (v, i) => v - a.array[i]), 3)
  gO.morphAttributes.position = [d(gO.attributes.position, gF.attributes.position)]
  gO.morphAttributes.normal = [d(gO.attributes.normal, gF.attributes.normal)]
  gO.morphTargetsRelative = true
  return gO
}

// a curved slab: the ring between radii r0 and r1 over angles -ha..ha (from the top), centred at (0, cy),
// extruded across the strap (z) with rounded edges
function arcSolid(cy, r0, r1, ha, depth, bevel) {
  const s = new Shape()
  const A = Math.PI / 2
  s.moveTo(r0 * Math.cos(A + ha), cy + r0 * Math.sin(A + ha))
  s.lineTo(r1 * Math.cos(A + ha), cy + r1 * Math.sin(A + ha))
  s.absarc(0, cy, r1, A + ha, A - ha, true)
  s.lineTo(r0 * Math.cos(A - ha), cy + r0 * Math.sin(A - ha))
  s.absarc(0, cy, r0, A - ha, A + ha, false)
  const g = new ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 48 })
  g.translate(0, 0, -depth / 2)
  return g
}

function extrudeRounded(l, w, r, depth, bevel) {
  const s = new Shape()
  const x = -l / 2, y = -w / 2
  s.moveTo(x + r, y)
  s.lineTo(x + l - r, y); s.quadraticCurveTo(x + l, y, x + l, y + r)
  s.lineTo(x + l, y + w - r); s.quadraticCurveTo(x + l, y + w, x + l - r, y + w)
  s.lineTo(x + r, y + w); s.quadraticCurveTo(x, y + w, x, y + w - r)
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y)
  const g = new ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 5, curveSegments: 16 })
  g.rotateX(-Math.PI / 2)
  // ExtrudeGeometry's uvs are in mm; scale them so the brushed texture tiles every 20 mm
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 20, uv.getY(i) / 20)
  return g
}

// ---------------------------------------------------------------- textures
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
function finish(c, color, aniso) {
  const t = new CanvasTexture(c)
  if (color) t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.anisotropy = aniso
  return t
}
// normal map from a height map (Sobel)
function normalFrom(hc, strength) {
  const w = hc.width, h = hc.height
  const src = hc.getContext('2d').getImageData(0, 0, w, h).data
  const out = canvas(w, h), o = out.getContext('2d'), img = o.createImageData(w, h)
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x - 1, y) + H(x - 1, y + 1))
    const dy = (H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x, y - 1) + H(x + 1, y - 1))
    let nx = -dx * strength, ny = dy * strength, nz = 1
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l
    const i = (y * w + x) * 4
    img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255
  }
  o.putImageData(img, 0, 0)
  return out
}

// u runs along the strap (one tile = 26 mm), v across its 24 mm width
function fabricTextures(aniso) {
  const W = 1024, Hh = 512
  const ribs = 18                       // about 1.45 mm a rib, as in the photo
  const rw = W / ribs
  const edge = Math.round(Hh * 1.2 / SW) // grey binding, about 1.2 mm each side

  // --- outside: ribbed knit
  const c = canvas(W, Hh), g = c.getContext('2d')
  const hc = canvas(W, Hh), h = hc.getContext('2d')
  g.fillStyle = '#121315'; g.fillRect(0, 0, W, Hh)
  h.fillStyle = '#000'; h.fillRect(0, 0, W, Hh)
  // each rib is a round cord: shaded like a cylinder, with a fine twist running across it
  for (let i = 0; i < ribs; i++) {
    const x0 = i * rw
    for (const [ctx, light, mid, dark] of [[g, '#55575d', '#2a2b2f', '#09090a'], [h, '#ffffff', '#8c8c8c', '#000000']]) {
      const gr = ctx.createLinearGradient(x0, 0, x0 + rw, 0)
      gr.addColorStop(0, dark); gr.addColorStop(0.18, mid); gr.addColorStop(0.45, light); gr.addColorStop(0.62, mid); gr.addColorStop(0.92, dark); gr.addColorStop(1, dark)
      ctx.fillStyle = gr; ctx.fillRect(x0, 0, rw, Hh)
    }
    // twist: short slanted dark strokes up the cord
    g.save(); h.save()
    g.beginPath(); g.rect(x0, 0, rw, Hh); g.clip(); h.beginPath(); h.rect(x0, 0, rw, Hh); h.clip()
    for (let y = -rw; y < Hh + rw; y += 7) {
      g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 1.6
      g.beginPath(); g.moveTo(x0, y + rw * 0.55); g.lineTo(x0 + rw, y); g.stroke()
      h.strokeStyle = 'rgba(0,0,0,0.55)'; h.lineWidth = 1.6
      h.beginPath(); h.moveTo(x0, y + rw * 0.55); h.lineTo(x0 + rw, y); h.stroke()
    }
    g.restore(); h.restore()
  }
  // tiny fibre noise
  const noise = (ctx, a) => { for (let n = 0; n < 9000; n++) { ctx.fillStyle = `rgba(255,255,255,${Math.random() * a})`; ctx.fillRect(Math.random() * W, Math.random() * Hh, 1 + Math.random() * 2, 1) } }
  noise(g, 0.06)
  bindEdges(g, h, W, Hh, edge)

  // --- inside: soft loop fabric with stitching inside the binding
  const lc = canvas(W, Hh), l = lc.getContext('2d')
  const lh = canvas(W, Hh), lhx = lh.getContext('2d')
  l.fillStyle = '#1b1c1f'; l.fillRect(0, 0, W, Hh)
  lhx.fillStyle = '#808080'; lhx.fillRect(0, 0, W, Hh)
  for (let n = 0; n < 60000; n++) {
    const x = Math.random() * W, y = Math.random() * Hh, v = Math.random()
    l.fillStyle = `rgba(${v > 0.5 ? '255,255,255' : '0,0,0'},${0.05 + Math.random() * 0.07})`; l.fillRect(x, y, 2, 2)
    lhx.fillStyle = `rgba(${v > 0.5 ? '255,255,255' : '0,0,0'},0.35)`; lhx.fillRect(x, y, 2, 2)
  }
  bindEdges(l, lhx, W, Hh, edge)
  for (const y of [edge + 10, Hh - edge - 14]) {
    for (let x = 6; x < W; x += 34) {
      l.fillStyle = '#8e9095'; l.fillRect(x, y, 20, 4)
      lhx.fillStyle = '#fff'; lhx.fillRect(x, y, 20, 4)
    }
  }

  // --- edges: binding tape only
  const bc = canvas(256, 64), b = bc.getContext('2d')
  b.fillStyle = '#4e5055'; b.fillRect(0, 0, 256, 64)
  for (let x = 0; x < 256; x += 4) { b.fillStyle = 'rgba(0,0,0,0.18)'; b.fillRect(x, 0, 1, 64) }

  return {
    knit: finish(c, true, aniso), knitN: finish(normalFrom(hc, 2.6), false, aniso),
    loop: finish(lc, true, aniso), loopN: finish(normalFrom(lh, 1.2), false, aniso),
    binding: finish(bc, true, aniso),
  }
}
function bindEdges(g, h, W, H, e) {
  for (const y of [0, H - e]) {
    const gr = g.createLinearGradient(0, y, 0, y + e)
    const top = y === 0
    gr.addColorStop(0, top ? '#4a4c51' : '#686a6f'); gr.addColorStop(1, top ? '#686a6f' : '#4a4c51')
    g.fillStyle = gr; g.fillRect(0, y, W, e)
    for (let x = 0; x < W; x += 5) { g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(x, y, 1.2, e) }
    h.fillStyle = '#b0b0b0'; h.fillRect(0, y, W, e)
  }
  // a thin dark seam where binding meets the body
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, e, W, 2); g.fillRect(0, H - e - 2, W, 2)
  h.fillStyle = '#000'; h.fillRect(0, e, W, 2); h.fillRect(0, H - e - 2, W, 2)
}

// fine streaks along the pod's length, for brushed metal
function brushedTexture(aniso) {
  const c = canvas(512, 512), g = c.getContext('2d')
  g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, 512, 512)
  for (let n = 0; n < 2600; n++) {
    const y = Math.random() * 512, v = 90 + Math.random() * 90
    g.fillStyle = `rgba(${v},${v},${v},0.5)`
    g.fillRect(Math.random() * 512 - 100, y, 80 + Math.random() * 300, 1)
  }
  return finish(c, false, aniso)
}

async function logoTexture() {
  try { await document.fonts.load('italic 700 200px Archivo') } catch {}
  const c = canvas(256, 256), g = c.getContext('2d')
  g.fillStyle = '#ffffff'
  g.font = 'italic 700 230px Archivo, system-ui, sans-serif'
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText('R', 128, 140)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}
