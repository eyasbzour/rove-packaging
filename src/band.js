// The ROVE band, measured off the product photo (rove-work/band-photo/ref.png): tools/photofit.py solves the photo's
// camera and the loop's shape, photomeasure.py reads the parts in mm. The pod's plan (frame, opening, flared body, weave) is off the factory's straight-on
// view, 33 px a mm. Scale: the box maker's cut-out for the pod, 30 x 44.5 mm.
// The closed loop lies in the XY plane, the strap's width runs along Z, the pod is toward -X.
//
// The strap is one ribbon described by its curvature along its length, so it can lie flat,
// slide through the pod (thread) and curl shut (curl) as real geometry:
//   s = 0 is the tip of the short tab sewn round the buckle's lower edge; s runs down under the bottom, up
//   through the pod, over the top, out through the buckle's upper slot, and ends as the tail, folded back up outside.
// The sums are done with y (and z) turned over, so the loop runs anticlockwise with outside on its right; the parts
// hang in groups turned half round X to undo it. The pod is rigid, curved with the wrist, fixed in the band's frame.
import {
  Group, Mesh, Matrix4, Vector2, Vector3, Shape, Path, BufferGeometry, Float32BufferAttribute,
  BoxGeometry, TorusGeometry, ExtrudeGeometry, ShapeGeometry, PlaneGeometry, CylinderGeometry, CircleGeometry, MeshStandardMaterial,
  MeshPhysicalMaterial, MeshBasicMaterial, CanvasTexture, SRGBColorSpace, RepeatWrapping, AdditiveBlending, DoubleSide,
} from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'

// the loop's radius round its centre, as a0 + sum(ak cos kt + bk sin kt): 214 mm round, 61 x 73 mm
const LOOP = [33.214, -7.868, -1.469, -2.345, 0.318, 1.242, -0.439, -0.613, -0.729]
const T = 1.6, W = 22, BIND = 0.65 // strap thickness, woven width, binding on each face
const T_BUCKLE = -0.038           // where the buckle's middle sits (radians)
const DS = 0.5                    // ribbon sampling step
// the buckle: a thin flat plate with two slots, from the product photo. Along the strap: rim, slot, middle, slot, rim.
// Each end of the strap turns round one rim, so the plate sits inside the band's own line and nothing bends over it
const SWING = 1 // radians the plate turns in when packed
const PLATE = { mid: 5.9, slot: 2.3, rim: 2.2, th: 1.6, side: 1.7, lean: 0.65 } // lean: how far each rim is off the loop's line
const TURN = PLATE.th / 2 + T / 2 + 0.03 // radius of the strap's centreline round a rim
const EDGE_AT = PLATE.mid / 2 + 1.75 // from the plate's centre to where the strap turns: it fills the slot up to the middle bar
const FLUSH = T + 0.1             // one layer lying on another: centre to centre
const TAB = 10.5, TAB_EASE = 7, TAIL = 42         // the sewn tab inside, the folded tail outside
// the pod, mm along the loop from its middle (+ up) and r outside the loop's line: a frame of two bars and two side
// walls on a body that flares past it; the strap goes under the bars and rises over the body between them, proud of the frame
const FRAME = { top: [20, 22.3], bottom: [-22.3, -17.7], face: 4.2, wall: 12.8 }, ARCH = 5.5
const arch = (u) => ARCH * smooth((25.9 - u) / 10.5) * smooth((u + 23.8) / 10.9) // the strap's centre over the pod
const HOLD = 31.5                 // the pod holds the strap's shape this far either side of its middle
let SEWN_AT = 0, LOOP_AT = 0, POD_AT = 0      // sample indexes: the strap clear of the sewn tab; the loop back at the buckle; the pod's middle
const SPIRAL = -0.62, COIL_FROM = 0.8 // coiled strap (curl past COIL_FROM): curl change along the whole strap, so the turns nest

// ---------------------------------------------------------------- closed reference curve
// place and heading d mm along the loop from the buckle's centre, anticlockwise (d < 0: below the buckle)
const RING = (() => {
  const n = 4000, pts = [], at = [0]
  for (let i = 0; i <= n; i++) {
    const t = T_BUCKLE + (2 * Math.PI * i) / n; let r = LOOP[0]
    for (let k = 1; k <= 4; k++) r += LOOP[2 * k - 1] * Math.cos(k * t) - LOOP[2 * k] * Math.sin(k * t) // y turned over
    pts.push(new Vector2(r * Math.cos(t), r * Math.sin(t)))
  }
  for (let i = 1; i <= n; i++) at.push(at[i - 1] + pts[i].distanceTo(pts[i - 1]))
  return { pts, at, n, len: at[n], pod: at[Math.round(((Math.PI - T_BUCKLE) / (2 * Math.PI)) * n)] - 2.7 } // pod: its middle, just below where the loop crosses -X
})()
function ring(d) {
  d = ((d % RING.len) + RING.len) % RING.len
  let lo = 0, hi = RING.n
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (RING.at[m] <= d) lo = m; else hi = m }
  const a = RING.pts[lo], b = RING.pts[hi]
  const head = (i) => { const p = RING.pts[(i - 1 + RING.n) % RING.n], q = RING.pts[(i + 1) % RING.n]; return Math.atan2(q.y - p.y, q.x - p.x) }
  const k = (d - RING.at[lo]) / (RING.at[hi] - RING.at[lo]), h0 = head(lo); let dh = head(hi) - h0; if (dh < -Math.PI) dh += 2 * Math.PI; if (dh > Math.PI) dh -= 2 * Math.PI
  return { p: a.clone().lerp(b, k), th: h0 + dh * k }
}
const smooth = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k) }
const outward = (th) => dir(th - Math.PI / 2) // the loop runs anticlockwise: outside is on its right
const beside = (d, off) => { const { p, th } = ring(d); return p.addScaledVector(outward(th), off) } // off mm outside the loop's line
// the strap's own line, off the loop's: out over the pod's body; at the buckle one end passes outside its rim, the other inside
const lineOff = (d) => arch(d - RING.pod) + (TURN - PLATE.lean) * (smooth(1 - (d - EDGE_AT) / 18) - smooth(1 - (RING.len - EDGE_AT - d) / 18))
// two layers, x mm from their turn: the rim between them, then over the next few mm lying flush. Centre to centre
const settle = (x, over) => FLUSH + (2 * TURN - FLUSH) * (1 - smooth((x - PLATE.rim) / over))
// the finished band's whole line, as points
function closedReference() {
  const pts = [], step = DS / 4, end = RING.len - EDGE_AT
  for (let x = TAB; x > 0; x -= step) pts.push(beside(EDGE_AT + x, lineOff(EDGE_AT + x) - settle(x, TAB_EASE)))
  const turn = (d, side) => { // half round a rim, through the slot; side 1: from inside to outside
    const { th } = ring(d), c = beside(d, side * PLATE.lean), n = 24
    for (let i = 0; i <= n; i++) { const a = (Math.PI * i) / n; pts.push(c.clone().addScaledVector(outward(th), -TURN * Math.cos(a)).addScaledVector(dir(th), side * TURN * Math.sin(a))) }
  }
  turn(EDGE_AT, -1)
  const mark = () => { let l = 0; for (let i = 1; i < pts.length; i++) l += pts[i].distanceTo(pts[i - 1]); return l / DS }
  const run = (a, b) => { for (let d = a; d < b; d += step) pts.push(beside(d, lineOff(d))) }
  run(EDGE_AT + step, EDGE_AT + TAB + 1)
  SEWN_AT = Math.floor(mark())
  run(EDGE_AT + TAB + 1, RING.pod)
  POD_AT = Math.round(mark())
  run(RING.pod, end - 1.5)
  LOOP_AT = Math.floor(mark())
  run(end - 1.5, end)
  turn(end, 1)
  for (let x = step; x <= TAIL; x += step) pts.push(beside(end - x, lineOff(end - x) + settle(x, 32))) // in the photo it closes on the strap slowly
  return arcResample(pts, DS)
}
const dir = (th) => new Vector2(Math.cos(th), Math.sin(th))
function arcResample(pts, ds) {
  const out = [pts[0].clone()]
  let carry = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], seg = a.distanceTo(b)
    let d = ds - carry
    while (d <= seg) { out.push(a.clone().lerp(b, d / seg)); d += ds }
    carry = seg - (d - ds)
  }
  return out
}

const REF = closedReference()
const N = REF.length
const L = (N - 1) * DS
const K = curvature(REF) // closed curvature per sample
function curvature(ref) {
  const k = new Float32Array(N)
  for (let i = 1; i < Math.min(N, ref.length) - 1; i++) {
    const a = Math.atan2(ref[i].y - ref[i - 1].y, ref[i].x - ref[i - 1].x)
    const b = Math.atan2(ref[i + 1].y - ref[i].y, ref[i + 1].x - ref[i].x)
    let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI
    k[i] = d / DS
  }
  return k
}
const S_POD_I = POD_AT
const POD_P = REF[S_POD_I].clone()
const POD_TH = Math.atan2(REF[S_POD_I + 1].y - REF[S_POD_I - 1].y, REF[S_POD_I + 1].x - REF[S_POD_I - 1].x)
const K_MEAN = (2 * Math.PI) / RING.len // a circle as long as the loop: the even curl of the loose strap

// Slack: the band goes on the way it does on a wrist. It closes as one larger round loop with the free end just short of
// the buckle's slot, then the end is pulled through and the whole loop draws in evenly. e: mm the loop is longer than closed
const POD_S = S_POD_I * DS, LOOP_LEN = LOOP_AT * DS
const ROUND = 1.5 + Math.PI * TURN // the bend round the buckle's rim ends this far past the loop's end, mm
const SLACK_MAX = L - LOOP_LEN + 4 // at full slack the end is 4 mm short of the slot
const ringK = (d) => { let a = ring(d + 1.5).th - ring(d - 1.5).th; while (a < -Math.PI) a += 2 * Math.PI; while (a > Math.PI) a -= 2 * Math.PI; return a / 3 }
const ringAt = (q, near) => { let best = near, bd = Infinity; for (let d = near - 8; d < near + 8; d += 0.05) { const l = ring(d).p.distanceToSquared(q); if (l < bd) { bd = l; best = d } } return best }
// where the strap leaves the pod, above and below, along the loop; and the loop's length outside the pod
const D_UP = ringAt(REF[Math.round((POD_S + HOLD) / DS)], RING.pod + HOLD), D_DOWN = ringAt(REF[Math.round((POD_S - HOLD) / DS)], RING.pod - HOLD), FREE = RING.len - D_UP + D_DOWN

// how far the strap is a coil rather than a loop
const coiled = (c, w) => Math.min(1, Math.max(0, (c - COIL_FROM) / 0.3)) * (1 - w)
// Centreline for given curl c (the loose strap's even curl, 1 = a circle as long as the loop; more: a coil), thread d
// (mm the strap is slid back through the pod; 0 = home), wrap w (0 open .. 1 closed), slack e, and f (the pulled-through
// end's tip pressed down). Writes positions and outward normals per sample.
function centreline(c, d, f, w, P, O, e = 0) {
  const sp = POD_S + d, Ls = LOOP_LEN + e, open = c * K_MEAN // strap length at the pod's middle; at the slot
  // packed tighter than closed (c > 1) the strap is a flat spiral, its curl easing off steadily so each turn sits
  // outside the last
  const coil = coiled(c, w)
  const kAt = (s) => {
    if (s < SEWN_AT * DS) return stepK(s / DS) // sewn round the buckle: always holds
    let k
    if (Math.abs(s - sp) <= HOLD) k = stepK((POD_S + s - sp) / DS) // the pod holds its curve
    else if (s > Ls && w === 1) k = stepK((s - e) / DS) // past the slot: straight round the rim and back up outside, longer as it is pulled
    else k = w ? open + (looseK(e, s > sp ? (s - sp - HOLD) / (FREE + e) : 1 - (sp - HOLD - s) / (FREE + e)) + DETAIL[Math.max(0, Math.min(N - 1, Math.floor((s > sp ? s - e : s) / DS)))] - open) * w : open
    return coil ? k + (c * K_MEAN * (1 + SPIRAL * (s / L - 0.5)) - k) * coil : k
  }
  // mean curvature over a step: the boundaries above move by fractions of a step while threading and pulling; point
  // samples would make the strap and its end twitch in 0.5 mm jumps
  const kSeg = (s) => (kAt(s + 0.125 * DS) + kAt(s + 0.375 * DS) + kAt(s + 0.625 * DS) + kAt(s + 0.875 * DS)) / 4
  const fill = (i, p, th) => { P[i * 2] = p.x; P[i * 2 + 1] = p.y; O[i * 2] = Math.sin(th); O[i * 2 + 1] = -Math.cos(th) }
  // samples are 0.5 mm apart but the pod centre sits anywhere between them: start each way from the exact
  // centre with a part step, so the strap slides continuously instead of in 0.5 mm jumps
  // (index may sit outside 0..N-1 while threading)
  const i0 = Math.ceil(sp / DS - 1e-9), a0 = i0 * DS - sp, k0 = kAt(sp)
  let th = POD_TH + k0 * a0, p = POD_P.clone().add(dir(POD_TH + (k0 * a0) / 2).multiplyScalar(a0))
  for (let i = i0; i < N; i++) {
    if (i >= 0) fill(i, p, th)
    th += kSeg(i * DS) * DS; p.add(dir(th).multiplyScalar(DS))
  }
  const b0 = DS - a0
  th = POD_TH - k0 * b0; p = POD_P.clone().sub(dir(POD_TH - (k0 * b0) / 2).multiplyScalar(b0))
  for (let i = i0 - 1; i >= 0; i--) {
    if (i < N) fill(i, p, th)
    p.sub(dir(th).multiplyScalar(DS)); th -= kSeg((i - 1) * DS) * DS // exact inverse of the forward step
  }
  // there it slides along lying on the strap under it, however loose the loop still is, so it is set on that; only
  // its last part lifts a touch until it is pressed down (f)
  if (w === 1) for (let i = Math.ceil((Ls + ROUND) / DS); i < N; i++) {
    const y = (i * DS - Ls - ROUND) * 0.96, x = (Ls + 1.5 - y) / DS, j = Math.floor(x), g = x - j, k = Math.min(1, y / 2) // 0.96: the outer layer's longer way round
    const off = settle(y, 32) + 1.6 * (1 - f) * (y / TAIL) ** 2
    for (let n = 0; n < 2; n++) {
      const o = O[j * 2 + n] * (1 - g) + O[(j + 1) * 2 + n] * g, q = P[j * 2 + n] * (1 - g) + P[(j + 1) * 2 + n] * g + o * off
      P[i * 2 + n] += (q - P[i * 2 + n]) * k; O[i * 2 + n] -= (o + O[i * 2 + n]) * k
    }
  }
}
// curvature is constant over each 0.5 mm step (that is how the shape was built); kSeg averages across steps
function stepK(x) { return K[Math.max(0, Math.min(K.length - 1, Math.floor(x)))] }

// LOOSE[j]: the larger loop's curvature at M + 1 even steps from the pod's upper edge round to its lower one, for slack
// j * LOOSE_STEP mm: the loop scaled up, the sewn end by the buckle kept stiff, and three smooth terms solved so it
// closes on the pod exactly
const M = 400, LOOSE_STEP = 4, LOOSE = (() => {
  const i0 = Math.round((POD_S + HOLD) / DS), thA = Math.atan2(REF[i0 + 1].y - REF[i0].y, REF[i0 + 1].x - REF[i0].x)
  const slot = LOOP_LEN - POD_S - HOLD, stiff = FREE - (POD_S - HOLD - SEWN_AT * DS) // the stiff part, mm from the upper edge (closed)
  const base = Float32Array.from({ length: M + 1 }, (_, j) => ringK(D_UP + (j / M) * FREE))
  const at = (k, t) => { const y = t * M, j = Math.min(M - 1, Math.floor(y)); return k[j] + (k[j + 1] - k[j]) * (y - j) }
  const stroll = (kOf, len) => { // walk len mm from the pod's edge along curvature kOf(0..1): where it ends, and its heading
    const n = 1200, h = len / n, p = REF[i0].clone(); let th = thA
    for (let i = 0; i < n; i++) { const kk = kOf((i + 0.5) / n), mid = th + (kk * h) / 2; p.x += Math.cos(mid) * h; p.y += Math.sin(mid) * h; th += kk * h }
    return [p, th]
  }
  const [q0, thB] = stroll((t) => at(base, t), FREE), out = []
  for (let e = 0; e <= SLACK_MAX + LOOSE_STEP; e += LOOSE_STEP) {
    const len = FREE + e, k = Float32Array.from(base, (b, j) => {
      const y = (j / M) * len - e, hold = smooth((y - slot + 4) / 4) * smooth((stiff + 4 - y) / 4)
      return (b * FREE) / len + hold * (at(base, Math.min(1, Math.max(0, y / FREE))) - (b * FREE) / len)
    })
    const terms = (x, t) => (x[0] + x[1] * (t - 0.5) + x[2] * ((t - 0.5) ** 2 - 1 / 12)) / len
    const miss = (x) => { const [p, th] = stroll((t) => at(k, t) + terms(x, t), len); return [p.x - q0.x, p.y - q0.y, (th - thB) * 10] } // 0.1 rad weighs as 1 mm
    let x = [0, 0, 0]
    for (let it = 0; it < 5; it++) {
      const m = miss(x), J = [0, 1, 2].map((c) => { const y = x.slice(); y[c] += 0.01; return miss(y).map((v, r) => (v - m[r]) / 0.01) })
      const A = [0, 1, 2].map((r) => [J[0][r], J[1][r], J[2][r], -m[r]]) // sum_c J[c][r] dx_c = -m[r]
      for (let c = 0; c < 3; c++) {
        let piv = c; for (let r = c + 1; r < 3; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r
        ;[A[c], A[piv]] = [A[piv], A[c]]
        for (let r = 0; r < 3; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let q = c; q < 4; q++) A[r][q] -= f * A[c][q] }
      }
      x = x.map((v, c) => v + A[c][3] / A[c][c])
    }
    out.push(k.map((v, j) => v + terms(x, j / M)))
  }
  return out
})()
// what the closed strap's own curve adds to the loop's (its way round the buckle), per sample: with no slack, exactly itself
const DETAIL = Float32Array.from(K, (k, i) => { const s = i * DS; return s < SEWN_AT * DS || Math.abs(s - POD_S) <= HOLD || s > LOOP_LEN ? 0 : k - looseK(0, s > POD_S ? (s - POD_S - HOLD) / FREE : 1 - (POD_S - HOLD - s) / FREE) })
function looseK(e, t) {
  const x = Math.min(LOOSE.length - 1.001, e / LOOSE_STEP), i = Math.floor(x), f = x - i
  const y = Math.min(M, Math.max(0, t * M)), j = Math.min(M - 1, Math.floor(y)), g = y - j
  const at = (k) => k[j] * (1 - g) + k[j + 1] * g
  return at(LOOSE[i]) * (1 - f) + at(LOOSE[i + 1]) * f
}

// ---------------------------------------------------------------- textures
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
function heightToNormal(hgt, w, h, strength) {
  const c = canvas(w, h), ctx = c.getContext('2d'), img = ctx.createImageData(w, h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = hgt[y * w + ((x - 1 + w) % w)], r = hgt[y * w + ((x + 1) % w)]
    const u = hgt[((y - 1 + h) % h) * w + x], d = hgt[((y + 1) % h) * w + x]
    let nx = (l - r) * strength, ny = (d - u) * strength, nz = 1
    const n = Math.hypot(nx, ny, nz); nx /= n; ny /= n; nz /= n
    const k = (y * w + x) * 4
    img.data[k] = (nx * 0.5 + 0.5) * 255; img.data[k + 1] = (ny * 0.5 + 0.5) * 255; img.data[k + 2] = (nz * 0.5 + 0.5) * 255; img.data[k + 3] = 255
  }
  ctx.putImageData(img, 0, 0); return c
}
function rand(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }
function tex(c, aniso, srgb) {
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = aniso
  if (srgb) t.colorSpace = SRGBColorSpace
  return t
}
// 10 cords along u (19.3 mm) x 28 bumps across (17.4 mm), as on the product: each cord is a row of long lens-shaped
// bumps of straight fibres, the bumps in line from cord to cord, near black between
const WEAVE = { cords: 10, u: 19.3, bumps: 28, v: 17.4 }
function wovenTextures(aniso) {
  const w = 512, h = 512, hgt = new Float32Array(w * h), R = rand(7)
  const fibre = Array.from({ length: h * WEAVE.cords }, () => R()), size = Array.from({ length: WEAVE.cords * WEAVE.bumps }, () => 0.86 + 0.14 * R())
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const cu = (x / w) * WEAVE.cords, ci = Math.floor(cu), a = (cu - ci) * 2 - 1 // -1..1 over the cord
    const cv = (y / h) * WEAVE.bumps, bi = Math.floor(cv), b = (cv - Math.floor(cv)) * 2 - 1
    const lens = 1 - Math.pow(Math.abs(a) / 0.86, 2.6) - Math.pow(Math.abs(b) / 0.94, 2) // a bump: long along the strap
    hgt[y * w + x] = Math.sqrt(Math.max(0, lens)) * size[ci * WEAVE.bumps + bi] * (0.8 + 0.2 * fibre[ci * h + y])
  }
  const col = canvas(w, h), cx = col.getContext('2d'), img = cx.createImageData(w, h)
  const rough = canvas(w, h), rx = rough.getContext('2d'), rimg = rx.createImageData(w, h)
  for (let i = 0; i < w * h; i++) {
    const v = hgt[i], g = 9 + 112 * Math.pow(v, 1.7)
    img.data[i * 4] = g; img.data[i * 4 + 1] = g + 1; img.data[i * 4 + 2] = g + 3; img.data[i * 4 + 3] = 255
    const r = 255 * (0.95 - 0.25 * v); rimg.data[i * 4] = rimg.data[i * 4 + 1] = rimg.data[i * 4 + 2] = r; rimg.data[i * 4 + 3] = 255
  }
  cx.putImageData(img, 0, 0); rx.putImageData(rimg, 0, 0)
  return { map: tex(col, aniso, true), normal: tex(heightToNormal(hgt, w, h, 6), aniso), rough: tex(rough, aniso) }
}
function loopTextures(aniso) { // soft loop fabric: fine fuzz, no ribs
  const w = 256, h = 256, hgt = new Float32Array(w * h), R = rand(3)
  for (let i = 0; i < w * h; i++) hgt[i] = R()
  for (let k = 0; k < 2; k++) for (let i = 0; i < w * h; i++) hgt[i] = (hgt[i] + hgt[(i + 1) % (w * h)] + hgt[(i + w) % (w * h)]) / 3
  const col = canvas(w, h), cx = col.getContext('2d'), img = cx.createImageData(w, h)
  for (let i = 0; i < w * h; i++) { const g = 22 + 40 * hgt[i]; img.data[i * 4] = g; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = g + 3; img.data[i * 4 + 3] = 255 }
  cx.putImageData(img, 0, 0)
  return { map: tex(col, aniso, true), normal: tex(heightToNormal(hgt, w, h, 3), aniso) }
}
function bindingTexture(aniso) { // grey tape, an open basket weave: upright strands over cross bars, dark eyes between (1.9 mm square)
  const w = 128, h = 128, c = canvas(w, h), x = c.getContext('2d')
  x.fillStyle = '#1b1c1f'; x.fillRect(0, 0, w, h)
  for (let r = 0; r < 4; r++) for (let k = -1; k < 5; k++) {
    const cx = k * 32 + (r % 2) * 16, cy = r * 32
    x.fillStyle = '#4c4e53'; x.fillRect(cx - 1, cy + 2, 34, 17) // cross bar
    x.fillStyle = '#616369'; x.beginPath(); x.roundRect(cx + 7, cy + 13, 18, 25, 6); x.fill() // strand passing over
  }
  return tex(c, aniso, true)
}
function haloTexture() { // round falloff on black, for additive light
  const c = canvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, '#fff'); g.addColorStop(0.25, '#555'); g.addColorStop(0.6, '#141414'); g.addColorStop(1, '#000')
  x.fillStyle = g; x.fillRect(0, 0, 64, 64)
  return tex(c, 1, true)
}
function brushedTexture(aniso) { // streaks for the anisotropic highlight: red and green hold its direction, one all over (where they fall to mid-grey there is none, and the pixel comes out black); blue its strength
  const w = 512, h = 64, c = canvas(w, h), x = c.getContext('2d'), R = rand(11)
  x.fillStyle = '#ffff80'; x.fillRect(0, 0, w, h)
  for (let i = 0; i < 900; i++) { const g = 100 + R() * 70; x.fillStyle = `rgba(255,255,${g},0.35)`; x.fillRect(R() * w, R() * h, 40 + R() * 200, 1) }
  return tex(c, aniso)
}

// ---------------------------------------------------------------- geometry helpers
// Sweep a closed section (list of [r, z, material]) along a centreline (positions + outward
// normals in the XY plane). u = length in mm, v = distance around the section in mm.
// capMat: close both ends, and bind their last 2 mm, with this material; the corners there are rounded (the end rings are repeated, so the caps keep flat normals)
// swap: [rows, a, b]: over the first rows, faces of material a take b
function sweep(P, O, from, to, section, capMat, swap = [0]) {
  const n = to - from + 1, m = section.length, rings = capMat === undefined ? n : n + 2
  const pos = new Float32Array(rings * (m + 1) * 3), uv = new Float32Array(rings * (m + 1) * 2)
  const vAt = [0]
  for (let j = 1; j <= m; j++) { const a = section[j - 1], b = section[j % m]; vAt.push(vAt[j - 1] + Math.hypot(a[0] - b[0], a[1] - b[1])) }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  const mats = section.map((p) => p[2] ?? 0), byMat = new Map(mats.map((k) => [k, []]))
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) {
    const a = i * (m + 1) + j, b = a + 1, c = a + m + 1, d = c + 1
    const end = capMat !== undefined && (i < 4 || i > n - 6), k = end ? capMat : i < swap[0] && mats[j] === swap[1] ? swap[2] : mats[j]
    byMat.get(k).push(a, c, b, b, c, d)
  }
  const index = []
  if (capMat !== undefined) for (let j = 1; j < m - 1; j++) {
    const a = n * (m + 1), b = a + m + 1
    byMat.get(capMat).push(a, a + j, a + j + 1, b, b + j + 1, b + j)
  }
  for (const [k, list] of byMat) { geo.addGroup(index.length, list.length, k); index.push(...list) }
  geo.setIndex(index)
  geo.userData = { P, O, from, to, section, vAt }
  restroke(geo)
  return geo
}
function restroke(geo) {
  const { P, O, from, to, section, vAt } = geo.userData
  const pos = geo.attributes.position.array, uv = geo.attributes.uv.array, m = section.length, n = to - from + 1
  for (let i = 0; i < pos.length / 3 / (m + 1); i++) {
    const s = i < n ? from + i : i === n ? from : to, px = P[s * 2], py = P[s * 2 + 1], ox = O[s * 2], oy = O[s * 2 + 1]
    const e = Math.min(s - from, to - s) * DS, w = section.round && e < 1.6 ? 1 - (1.6 - Math.sqrt(1.6 * 1.6 - (1.6 - e) ** 2)) / 12 : 1
    for (let j = 0; j <= m; j++) {
      const [r, z0] = section[j % m], z = z0 * w, k = (i * (m + 1) + j)
      pos[k * 3] = px + ox * r; pos[k * 3 + 1] = py + oy * r; pos[k * 3 + 2] = z
      uv[k * 2] = i < n ? s * DS : r; uv[k * 2 + 1] = i < n ? vAt[j] : z
    }
  }
  geo.attributes.position.needsUpdate = true; geo.attributes.uv.needsUpdate = true
  vertexNormals(geo)
}
// three's computeVertexNormals on the raw arrays: the strap is reshaped every frame while it moves, and the
// general version was over half of that frame's script time
function vertexNormals(geo) {
  const p = geo.attributes.position.array, ix = geo.index.array
  if (!geo.attributes.normal) geo.setAttribute('normal', new Float32BufferAttribute(new Float32Array(p.length), 3))
  const n = geo.attributes.normal.array.fill(0)
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3
    const ux = p[c] - p[b], uy = p[c + 1] - p[b + 1], uz = p[c + 2] - p[b + 2], vx = p[a] - p[b], vy = p[a + 1] - p[b + 1], vz = p[a + 2] - p[b + 2]
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    n[a] += x; n[a + 1] += y; n[a + 2] += z; n[b] += x; n[b + 1] += y; n[b + 2] += z; n[c] += x; n[c + 1] += y; n[c + 2] += z
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.sqrt(n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l }
  geo.attributes.normal.needsUpdate = true
}

// ---------------------------------------------------------------- the band
export async function buildBand(aniso = 8) {
  const group = new Group()
  const turned = () => { const g = new Group(); g.rotation.x = Math.PI; return g } // from the sums' upside-down frame (see the top)
  const woven = wovenTextures(aniso), loop = loopTextures(aniso)
  const tile = (t, u, v) => { t.repeat.set(1 / u, 1 / v); return t }
  for (const t of [woven.map, woven.normal, woven.rough]) tile(t, WEAVE.u, WEAVE.v)
  for (const t of [loop.map, loop.normal]) tile(t, 12, 12)
  const bindingMap = tile(bindingTexture(aniso), 1.9, 1.9)

  const mWoven = new MeshPhysicalMaterial({ map: woven.map, normalMap: woven.normal, normalScale: new Vector2(1.1, 1.1), roughnessMap: woven.rough, roughness: 1, specularIntensity: 0.45, envMapIntensity: 0.55 })
  const mLoop = new MeshPhysicalMaterial({ map: loop.map, normalMap: loop.normal, normalScale: new Vector2(0.5, 0.5), roughness: 0.96, specularIntensity: 0.3, envMapIntensity: 0.4 })
  const mBind = new MeshStandardMaterial({ map: bindingMap, roughness: 0.88, envMapIntensity: 0.5 })
  const brushed = brushedTexture(aniso)
  // black anodized aluminium: a dark satin coat over metal, brushed along the bars
  const metal = (o = {}) => new MeshPhysicalMaterial({ color: 0x1b1c1f, metalness: 0.85, roughness: 0.42, anisotropy: 0.5, anisotropyMap: brushed, envMapIntensity: 0.6, ...o })
  const mFrame = metal()
  const mPlate = metal({ color: 0x2c2d30, roughness: 0.5, anisotropy: 0.2 }) // the buckle reads a shade lighter than the pod
  const mBar = metal({ envMapIntensity: 0.85, color: 0x2b2c30, roughness: 0.46, anisotropy: 0.3 })
  const mLipIn = new MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.85, metalness: 0.1 }) // the groove, and the glass's hidden ends: matte, so no bright seam
  const mRib = new MeshStandardMaterial({ color: 0x1c1c1f, roughness: 0.9, envMapIntensity: 0.6 }) // the ribbed band round the body, under the frame
  const mEngrave = new MeshStandardMaterial({ color: 0x9c9ea3, metalness: 1, roughness: 0.42 })
  const mGlass = new MeshPhysicalMaterial({ color: 0x050506, roughness: 0.06, clearcoat: 1, metalness: 0 })
  const mPin = new MeshStandardMaterial({ color: 0xd2a650, metalness: 1, roughness: 0.45, envMapIntensity: 0.6 })
  const mLed = new MeshBasicMaterial({ color: 0x2bff88, toneMapped: false }) // tone mapping would wash it out to mint

  // ---- strap: outer face woven, inner face loop fabric, grey binding round both edges
  const P = new Float32Array(N * 2), O = new Float32Array(N * 2)
  centreline(1, 0, 1, 1, P, O)
  const half = W / 2, t = T / 2
  const zs = [-half, -half + BIND, half - BIND, half]
  // outer face: binding | woven | binding; edge round; inner face: binding | loop | binding
  const edge = (zc, sgn) => { const o = []; for (let i = 0; i <= 6; i++) { const a = Math.PI / 2 - Math.PI * (i / 6); o.push([t * Math.sin(a), zc + sgn * t * 0.9 * Math.cos(a), 1]) } return o }
  // each point's material colours the segment that starts at it
  const section = [
    [t, zs[1], 0],                     // outer face, woven, between the bindings
    [t, zs[2], 1], ...edge(zs[3], 1),  // binding over the far edge
    [-t, zs[2], 2],                    // inner face, loop fabric
    [-t, zs[1], 1], ...edge(zs[0], -1).reverse(), // binding over the near edge
  ]
  section.round = true
  const strapGeo = sweep(P, O, 0, N - 1, section, 1, [Math.round((TAB + TURN) / DS), 0, 2]) // the tab shows the soft side
  const strap = new Mesh(strapGeo, [mWoven, mBind, mLoop])
  strap.castShadow = strap.receiveShadow = true
  strap.frustumCulled = false // it changes shape: no bounding sphere to keep up to date
  const ribbon = turned(); ribbon.add(strap); group.add(ribbon)

  // ---- pod: a slim frame, two bars and two side walls, over a body whose crown carries the strap proud of the frame.
  // u runs along the loop from the pod's middle (+ up), r outward from the loop's line
  const pod = new Group(), shell = turned(); pod.add(shell)
  const PP = new Float32Array(N * 2), PO = new Float32Array(N * 2)
  centreline(1, 0, 1, 1, PP, PO)
  const at = (u) => { const { p, th } = ring(RING.pod + u), o = outward(th); return { x: p.x, y: p.y, ox: o.x, oy: o.y } }
  const roundBox = (r0, r1, z0, z1, rt, rb, seg = 4) => { // counter-clockwise in (r, z), like the strap
    const o = [], arc = (cr, cz, rad, a0) => { for (let k = 0; k <= seg; k++) { const a = a0 + (Math.PI / 2) * (k / seg); o.push([cr + rad * Math.cos(a), cz + rad * Math.sin(a)]) } }
    arc(r1 - rt, z1 - rt, rt, 0); arc(r0 + rb, z1 - rb, rb, Math.PI / 2)
    arc(r0 + rb, z0 + rb, rb, Math.PI); arc(r1 - rt, z0 + rt, rt, 1.5 * Math.PI)
    return o
  }
  // a straight bar across: its profile [u, r] from its near side, soft edged, brushed the short way like the photo's
  const bar = (u0, u1, profile) => {
    const mid = (u0 + u1) / 2, soft = 0.3, f = at(mid), long = 2 * (FRAME.wall - soft)
    const geo = new ExtrudeGeometry(new Shape(profile.map(([u, r]) => new Vector2(u - mid, r))), { depth: long, bevelEnabled: true, bevelThickness: soft, bevelSize: soft, bevelOffset: -soft, bevelSegments: 3 })
    geo.translate(0, 0, -long / 2)
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 30, uv.getY(i) / 5)
    const mesh = new Mesh(toCreasedNormals(geo, 0.5), mBar)
    mesh.applyMatrix4(new Matrix4().makeBasis(new Vector3(-f.oy, f.ox, 0), new Vector3(f.ox, f.oy, 0), new Vector3(0, 0, -1)).setPosition(f.x, f.y, 0))
    return mesh
  }
  const [T0, T1] = FRAME.top, [B0, B1] = FRAME.bottom, F = FRAME.face, UNDER = -1.5
  const roll = (u, dir, len, drop) => Array.from({ length: 13 }, (_, k) => { const a = (Math.PI / 2) * (k / 12); return [u + dir * len * Math.sin(a), F - drop * (1 - Math.cos(a))] }) // the face rolling over to the end
  const round = (u, dir) => Array.from({ length: 6 }, (_, k) => { const a = (Math.PI / 2) * (k / 6); return [u + dir * 1.7 * (1 - Math.cos(a)), 0.4 - (0.4 - UNDER) * Math.sin(a)] }) // and under again
  const topBar = bar(T0, T1, [[T0, UNDER], [T0, F], ...roll(T0 + 0.6, 1, T1 - T0 - 0.6, 1.9), ...round(T1, -1), [T1 - 1.7, UNDER]].reverse())
  const lowBar = bar(B0, B1, [[B1, UNDER], [B1, F - 0.5], [B1 - 0.4, F], ...roll(B0 + 1.2, -1, 1.2, 1.4), ...round(B0, 1), [B0 + 1.7, UNDER]])
  // side walls between the bars, then a cheek outside each bar's end. Straight down from the face, stepping out over the
  // body, and drawing in toward the pod's ends
  const step = (u) => FRAME.wall + 0.08 + 0.75 * Math.min(1, Math.max(0, (Math.min(u - B0, T1 - u) - 0.2) / 3))
  const side = (s, u0, u1, top) => podPart(at, u0, u1, 0.4, (u) => {
    const Z = FRAME.wall, out = step(u), I = Z - 0.95
    const q = [...(top === F ? [[F, I, 1], [F, Z - 0.35, 1], [F - 0.3, Z, 1], [F - 0.35, Z]] : [[top, I, 1], [top, Z - 0.3, 1], [top - 0.05, Z - 0.2, 1], [top - 0.1, Z + 0.06]]),
      [2.5, Z + 0.06], [1.9, out - 0.12], [1.5, out], [0.9, out], [0.6, out - 0.3], [0.6, I]].map(([r, z, k]) => [r, s * z, k])
    return s > 0 ? q : q.reverse()
  }, [mFrame, mLipIn])
  const walls = [1, -1].flatMap((s) => [side(s, B1 - 0.02, T0 + 0.02, F), side(s, B0 + 0.35, B1, 2.7), side(s, T0, T1 - 0.35, 2.6)])
  // the body: crowned under the strap, flaring out past the frame (widest near its ends, waisted between), its underside
  // on the wrist
  const BODY = -2.6, BE = 18.5
  const flare = (u) => { const a = Math.abs(u); return a > 16.2 ? 15.05 - (1.3 * (a - 16.2)) / (BE - 16.2) : 14.35 + 0.7 * (a / 16.2) ** 2 }
  const crownAt = (u) => arch(u) - T / 2 - 0.06
  const crown = podPart(at, B1 - 0.4, T0 + 0.4, 0.5, (u) => {
    const c = crownAt(u), q = [[c, 10.4], [c - 0.2, 11], [c - 0.8, 11.4], [Math.min(c - 0.85, 2.4), 11.4], [Math.min(c - 0.9, 2.35), 12.2], [0.2, 12.2]]
    return [...q, ...q.map(([r, z]) => [r, -z]).reverse()]
  }, mFrame)
  const base = podPart(at, -BE, BE, 0.4, (u) => {
    const w = flare(u), low = BODY + 1.4 * (1 - smooth((BE - Math.abs(u)) / 3.5))
    const q = [[1.5, 12.2], [1.5, w - 0.7], [1.25, w - 0.15], [1.05, w], [0.35, w], [-0.1, w - 0.25], [low + 0.35, 12.4], [low + 0.05, 11.8], [low, 11]]
    return [...q, ...q.map(([r, z]) => [r, -z]).reverse()]
  }, mFrame)
  const ribs = (s) => podPart(at, -15.8, 15.8, 0.12, (u) => { // the fine ribbed band round its edge
    const z = flare(u) + 0.02 + 0.035 * Math.sin((2 * Math.PI * u) / 0.7), q = [[0.98, z - 0.3], [0.98, z], [0.4, z], [0.4, z - 0.3]].map(([r, zz]) => [r, s * zz])
    return s > 0 ? q : q.reverse()
  }, mRib)
  shell.add(topBar, lowBar, ...walls, crown, base, ribs(1), ribs(-1))
  // the small ring set in the crown near the narrow bar, seen when the strap is off
  const RING_AT = 13.8, rf = at(RING_AT), rr = crownAt(RING_AT) + 0.02
  const eye = new Group(); eye.position.set(rf.x + rf.ox * rr, rf.y + rf.oy * rr, 0); eye.rotation.z = Math.atan2(-rf.ox, rf.oy)
  eye.add(new Mesh(new TorusGeometry(0.75, 0.13, 8, 32).rotateX(Math.PI / 2), mEngrave), new Mesh(new CylinderGeometry(0.62, 0.62, 0.06, 24), mLipIn), new Mesh(new CylinderGeometry(0.24, 0.24, 0.12, 16), mEngrave))
  shell.add(eye)
  // the logo R on the lower bar's flat face, upright with that bar at the bottom: the wordmark's R (boxart.js wordmark:
  // top bar with a cut start, wide bowl, middle bar, slanted stem, long leg, cut flat at the baseline y 228), drawn in
  // the wordmark's units with y flipped up
  const strokeQuad = (x0, y0, x1, y1, w) => {
    const l = Math.hypot(x1 - x0, y1 - y0), nx = (-(y1 - y0) / l) * w / 2, ny = ((x1 - x0) / l) * w / 2
    return [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]]
  }
  const toBaseline = (pts) => { // the part of a convex piece above the baseline
    const out = []
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length]
      if (a[1] <= 228) out.push(a)
      if ((a[1] <= 228) !== (b[1] <= 228)) out.push([a[0] + ((b[0] - a[0]) * (228 - a[1])) / (b[1] - a[1]), 228])
    })
    return out
  }
  const bowl = []
  for (let k = 0; k <= 16; k++) { const a = -Math.PI / 2 + (Math.PI * k) / 16; bowl.push([266 + 93 * Math.cos(a), 100 + 55 * Math.sin(a)]) }
  for (let k = 16; k >= 0; k--) { const a = -Math.PI / 2 + (Math.PI * k) / 16; bowl.push([266 + 59 * Math.cos(a), 100 + 21 * Math.sin(a)]) }
  const rPieces = [[[62, 45], [270, 45], [270, 79], [86, 79]], bowl, [[118, 121], [266, 121], [266, 155], [118, 155]],
    toBaseline(strokeQuad(132, 128, 40, 250, 38)), toBaseline(strokeQuad(228, 132, 384, 248, 38))]
  const rGeo = new ShapeGeometry(rPieces.map((p) => new Shape(p.map(([x, y]) => new Vector2(x, -y)))), 8)
  const RU = (B0 + 1.1 + B1) / 2, RS = 2.5 / 183 // centred on the flat, 2.5 mm tall
  rGeo.translate(-200, 136.5, 0); rGeo.scale(RS, RS, 1)
  const rp = rGeo.attributes.position, rn = rGeo.attributes.normal, bf = at((B0 + B1) / 2)
  for (let i = 0; i < rp.count; i++) {
    const du = RU + rp.getY(i) - (B0 + B1) / 2, r = F + 0.02, z = -rp.getX(i)
    rp.setXYZ(i, bf.x + bf.ox * r - bf.oy * du, bf.y + bf.oy * r + bf.ox * du, z); rn.setXYZ(i, bf.ox, bf.oy, 0)
  }
  shell.add(new Mesh(rGeo, mEngrave))
  // underside: sensor window, green light, two charging pins, all following the pod's curve (a flat window sinks into it)
  const WIN = { at: 2.5, u: 5, z: 7, r: 2.6, proud: 0.35 }, LIGHT = -6, PINS = -11.5
  shell.add(podPart(at, WIN.at - WIN.u, WIN.at + WIN.u, 0.25, (u) => {
    const d = Math.max(0, Math.abs(u - WIN.at) - (WIN.u - WIN.r)), w = WIN.z - WIN.r + Math.sqrt(Math.max(0, WIN.r * WIN.r - d * d))
    return roundBox(BODY - WIN.proud, BODY + 0.1, -w, w, 0.05, 0.12)
  }, mGlass))
  const onUnder = (mesh, u, z, lift) => { // mesh faces +Y, set on the underside at u, z
    const f = at(u), r = BODY - lift
    mesh.position.set(f.x + f.ox * r, f.y + f.oy * r, z); mesh.rotation.z = Math.atan2(f.ox, -f.oy)
    shell.add(mesh)
    return mesh
  }
  const led = onUnder(new Mesh(new CircleGeometry(0.9, 24).rotateX(-Math.PI / 2), mLed), LIGHT, 0, 0.04) // one light, next to the window
  // the light it throws on the pod: a soft green patch, bent with the underside; the page sets its strength
  const haloGeo = new PlaneGeometry(20, 22, 20, 1), hp = haloGeo.attributes.position
  for (let i = 0; i < hp.count; i++) { const f = at(LIGHT + hp.getX(i)), r = BODY - 0.03; hp.setXYZ(i, f.x + f.ox * r, f.y + f.oy * r, hp.getY(i)) }
  const halo = new Mesh(haloGeo, new MeshBasicMaterial({ map: haloTexture(), color: 0x2bff88, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }))
  const pinGeo = new CylinderGeometry(0.9, 0.9, 0.4, 24)
  for (const z of [-3.2, 3.2]) onUnder(new Mesh(pinGeo, mPin), PINS, z, 0.05)
  pod.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
  shell.add(halo) // after the shadow flags: light casts none
  group.add(pod)

  // ---- buckle: the slotted plate and the tab's stitching, carried by the strap where it leaves the rim it is sewn round
  const buckle = new Group(), hold = SEWN_AT, frameAt = (X, Y, i) => ({ p: new Vector2(X[i * 2], X[i * 2 + 1]), o: new Vector2(Y[i * 2], Y[i * 2 + 1]) })
  const local = (q) => { // a point of the closed band in the buckle's frame: x back along the strap, y outward
    const { p, o } = frameAt(PP, PO, hold), v = q.clone().sub(p)
    return new Vector2(v.x * o.y - v.y * o.x, v.dot(o))
  }
  const reach = PLATE.mid / 2 + PLATE.slot + PLATE.rim / 2, lower = local(beside(-reach, PLATE.lean)), upper = local(beside(reach, -PLATE.lean)) // the free end's rim, and the sewn one
  const slotZ = half + 1, bev = 0.2, plateShape = roundRect(new Shape(), 0, 0, 2 * (reach + PLATE.rim / 2) - 2 * bev, 2 * (slotZ + PLATE.side) - 2 * bev, 2)
  for (const sx of [-1, 1]) plateShape.holes.push(roundRect(new Path(), sx * (PLATE.mid + PLATE.slot) / 2, 0, PLATE.slot + 2 * bev, 2 * (slotZ + bev), 0.5))
  const plate = new Mesh(new ExtrudeGeometry(plateShape, { depth: PLATE.th - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, bev - PLATE.th / 2).rotateX(-Math.PI / 2), mPlate)
  // it swivels on the sewn end: in the packed coil it turns in, out of the next layer's way
  const swivel = new Group(), lie = Math.atan2(lower.y - upper.y, lower.x - upper.x)
  swivel.position.set(upper.x, upper.y, 0); plate.position.x = lower.distanceTo(upper) / 2; swivel.add(plate)
  plate.add(new Mesh(new BoxGeometry(3.5, 0.8, 2 * (slotZ + PLATE.side) - 1).translate(-1, PLATE.th / 2 + 0.38, 0), metal({ color: 0x232427, roughness: 0.7, envMapIntensity: 0.3 }))) // the low ridge across its outside, seen end on in the photo
  plate.traverse((o) => { o.castShadow = o.receiveShadow = true })
  // seven dashes across the tab, 2.8 mm from its end, on the side seen inside the loop: 1.05 mm long, 3.17 apart
  const dashes = [-3, -2, -1, 0, 1, 2, 3].map((k) => { const z = 3.17 * k; return new Shape().moveTo(0, z - 0.56).quadraticCurveTo(0.26, z, 0, z + 0.56).quadraticCurveTo(-0.26, z, 0, z - 0.56) })
  const stitches = new Mesh(new ShapeGeometry(dashes, 4).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: 0xb8babd, roughness: 0.8 }))
  const onTab = (i) => { const { p, o } = frameAt(PP, PO, i); return local(p.addScaledVector(o, T / 2 + 0.05)) }, da = onTab(6), db = onTab(5) // laid on the tab's own face, 2.8 mm from its tip
  stitches.position.set((da.x + db.x) / 2, (da.y + db.y) / 2, 0); stitches.rotation.z = Math.atan2(da.y - db.y, da.x - db.x)
  buckle.add(swivel, stitches)
  const clasp = turned(); clasp.add(buckle); group.add(clasp)

  // label points on the closed band, with the way each surface faces (band frame)
  const mark = (f, r) => ({ p: new Vector3(f.x + f.ox * r, -(f.y + f.oy * r), 0), n: new Vector3(f.ox, -f.oy, 0).multiplyScalar(Math.sign(r)) })
  const mid = beside(0, 0), marks = { sensor: mark(at(WIN.at), BODY), weave: mark(at(33), T / 2), buckle: { p: new Vector3(mid.x, -mid.y, slotZ + PLATE.side), n: new Vector3(0, 0, 1) } }

  function placeBuckle(coil = 0) {
    swivel.rotation.z = lie - SWING * coil
    const { p, o } = frameAt(P, O, hold)
    buckle.position.set(p.x, p.y, 0); buckle.rotation.z = Math.atan2(-o.x, o.y)
  }
  placeBuckle()

  let last = ''
  // curl: the loose strap's own curl; thread: mm slid out of the pod; fold: 0 the pulled-through end's tip a touch off
  // the strap .. 1 pressed flat; wrap: 0 open .. 1 closed; pull: 0 a larger loop, the end short of the buckle's slot ..
  // 1 pulled through and tight (see SLACK_MAX)
  function setStrap(curl, thread, fold = 1, wrap = 1, pull = 1) {
    const now = [curl, thread, fold, wrap, pull].map((v) => v.toFixed(4)).join()
    if (now === last) return
    last = now
    centreline(curl, thread, fold, wrap, P, O, SLACK_MAX * (1 - pull))
    restroke(strapGeo); placeBuckle(coiled(curl, wrap))
  }

  return {
    group, pod, strap, buckle, led, halo, marks,
    setStrap,
    // world position of a point on the strap
    strapWorld(s, v = new Vector3()) { const i = Math.max(0, Math.min(N - 1, Math.round(s / DS))); return v.set(P[i * 2], -P[i * 2 + 1], 0).applyMatrix4(group.matrixWorld) },
    strapCenter(v = new Vector3()) { // centroid of the strap's current shape, band frame
      let x = 0, y = 0
      for (let i = 0; i < N; i++) { x += P[i * 2]; y += P[i * 2 + 1] }
      return v.set(x / N, -y / N, 0)
    },
    podCenter: new Vector3(POD_P.x, -POD_P.y, 0),
    // strap slid this far is fully out of the pod (its end clear of the narrow bar)
    loopLength: LOOP_LEN, slackMax: SLACK_MAX, // for the checks
    threadClear: L - POD_S + HOLD + 4,
  }
}

// A rigid part swept along the pod's arc. secFn(u) gives the (r, z) section at u; every section
// has the same point count. Both ends are capped, with mat[1] when mat is an array.
// a section point may carry a third value, 1: faces between two such points use mat[1] too
function podPart(at, u0, u1, step, secFn, mat) {
  const us = []; for (let u = u0; u < u1 - 1e-6; u += step) us.push(u); us.push(u1)
  const rings = us.map((u) => { const f = at(u); return secFn(u).map(([r, z]) => [f.x + f.ox * r, f.y + f.oy * r, z]) })
  const m = rings[0].length, pos = [], idx = [], alt = [], uv = [] // uv: u along the sweep (brushing direction), v around
  const tag = secFn(u0).map((p) => p[2] ?? 0)
  rings.forEach((ring, i) => { for (let j = 0; j <= m; j++) { pos.push(...ring[j % m]); uv.push((us[i] - u0) / 40, j / m) } })
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < m; j++) {
    const a = i * (m + 1) + j, b = a + 1, c = a + m + 1, d = c + 1
    ;(tag[j] && tag[(j + 1) % m] ? alt : idx).push(a, c, b, b, c, d)
  }
  const cap = (ring, toward) => { // fan, wound to face `toward`
    const base = pos.length / 3, ctr = [0, 0, 0]
    ring.forEach((p) => { ctr[0] += p[0] / m; ctr[1] += p[1] / m; ctr[2] += p[2] / m })
    ring.forEach((p) => { pos.push(...p); uv.push(p[2] / 40, p[0] / 5) }); pos.push(...ctr); uv.push(ctr[2] / 40, ctr[0] / 5)
    const c = new Vector3(...ctr), p0 = new Vector3(...ring[0]), p1 = new Vector3(...ring[1])
    const flip = p0.clone().sub(c).cross(p1.clone().sub(c)).dot(toward) < 0
    for (let j = 0; j < m; j++) { const a = base + j, b = base + ((j + 1) % m), o = base + m; alt.push(...(flip ? [o, b, a] : [o, a, b])) }
  }
  const dirAt = (k) => new Vector3(...rings[k][0]).sub(new Vector3(...rings[k + (k === 0 ? 1 : -1)][0])).normalize()
  cap(rings[0], dirAt(0)); cap(rings[rings.length - 1], dirAt(rings.length - 1))
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setIndex([...idx, ...alt]); geo.addGroup(0, idx.length, 0); geo.addGroup(idx.length, alt.length, 1); geo.computeVertexNormals()
  return new Mesh(geo, mat)
}

function roundRect(shape, cx, cy, w, h, r) {
  const x = cx - w / 2, y = cy - h / 2
  shape.moveTo(x + r, y).lineTo(x + w - r, y).quadraticCurveTo(x + w, y, x + w, y + r).lineTo(x + w, y + h - r)
    .quadraticCurveTo(x + w, y + h, x + w - r, y + h).lineTo(x + r, y + h).quadraticCurveTo(x, y + h, x, y + h - r)
    .lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y)
  return shape
}
export { roundRect }
