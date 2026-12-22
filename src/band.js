// The ROVE band, rebuilt from the product photo and the img2threejs spec (rove-work/band-photo).
// Units are millimetres. The closed loop lies in the XY plane, the strap's width runs along Z.
//
// The strap is one ribbon described by its curvature along its length, so it can lie flat,
// slide through the pod (thread) and curl shut (curl) as real geometry:
//   s = 0 is the tip of the short tab sewn round the buckle's upper edge; s runs up over the top, under the
//   pod, round the bottom, out through the buckle's lower slot, and ends as the tail, folded back flat outside.
// The pod is rigid, curved with the wrist, and fixed in the band's frame.
import {
  Group, Mesh, Matrix4, Vector2, Vector3, Shape, Path, BufferGeometry, Float32BufferAttribute,
  ExtrudeGeometry, ShapeGeometry, PlaneGeometry, CylinderGeometry, CircleGeometry, MeshStandardMaterial,
  MeshPhysicalMaterial, MeshBasicMaterial, CanvasTexture, SRGBColorSpace, RepeatWrapping, AdditiveBlending, DoubleSide,
} from 'three'

const A = 24, B = 30            // loop centreline: ellipse half-axes (perimeter about 170 mm)
const T = 1.6, W = 22, BIND = 1.2 // strap thickness, width, binding band on each edge
const T_BUCKLE = -0.15            // where the buckle sits on the ellipse (radians, right side)
const DS = 0.5                    // ribbon sampling step
// the buckle: a thin flat plate with two slots, from the product photo. Along the strap: rim, slot, middle, slot, rim.
// Each end of the strap turns round one rim, so the plate sits inside the band's own line and nothing bends over it
const SWING = 1 // radians the plate turns in when packed
const PLATE = { mid: 4.6, slot: 2.2, rim: 1.8, th: 0.9, side: 1.3 }
const TURN = PLATE.th / 2 + T / 2 + 0.03 // radius of the strap's centreline round a rim
const EDGE_AT = PLATE.mid / 2 + PLATE.slot // from the plate's centre to where the strap turns
const FLUSH = T + 0.1             // one layer lying on another: centre to centre
const TAB = 10, TAIL = 40         // the sewn tab inside, the folded tail outside
const POD_HALF = 21               // pod rail/body half-length along the strap
const PITCH = 1.1                 // cord pitch
let SEWN_AT = 0, LOOP_AT = 0      // sample indexes: the strap clear of the sewn tab; the loop back at the buckle's lower rim
const SPIRAL = -0.62, COIL_FROM = 0.8 // coiled strap (curl past COIL_FROM): curl change along the whole strap, so the turns nest

// ---------------------------------------------------------------- closed reference curve
// place and heading d mm along the loop from the buckle's centre, anticlockwise (d < 0: below the buckle)
const RING = (() => {
  const n = 4000, pts = [], at = [0]
  for (let i = 0; i <= n; i++) { const t = T_BUCKLE + (2 * Math.PI * i) / n; pts.push(new Vector2(A * Math.cos(t), B * Math.sin(t))) }
  for (let i = 1; i <= n; i++) at.push(at[i - 1] + pts[i].distanceTo(pts[i - 1]))
  return { pts, at, n, len: at[n] }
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
// the strap's whole line, as points. free: 'flat' the finished band; 'high' the tail not yet pressed down past the
// rim (the fold's first stage); 'through' the end pulled out of the slot and lying on along the strap, before it folds
function closedReference(free = 'flat') {
  const pts = [], step = DS / 4
  const settle = (x, over) => FLUSH + (2 * TURN - FLUSH) * (1 - smooth((x - PLATE.rim) / over)) // two layers with the rim between, then lying flush
  for (let x = TAB; x > 0; x -= step) pts.push(beside(EDGE_AT + x, -settle(x, 6)))
  const turn = (d, side) => { // half round a rim, through the slot; side 1: from inside to outside
    const { th } = ring(d), c = beside(d, side > 0 ? TURN : -TURN), n = 24
    for (let i = 0; i <= n; i++) { const a = (Math.PI * i) / n; pts.push(c.clone().addScaledVector(outward(th), -TURN * Math.cos(a)).addScaledVector(dir(th), side * TURN * Math.sin(a))) }
  }
  turn(EDGE_AT, -1)
  const mark = () => { let l = 0; for (let i = 1; i < pts.length; i++) l += pts[i].distanceTo(pts[i - 1]); return Math.floor(l / DS) }
  for (let d = EDGE_AT + step; d < EDGE_AT + TAB + 1; d += step) pts.push(beside(d, 0))
  SEWN_AT = mark()
  const end = RING.len - EDGE_AT
  for (let d = EDGE_AT + TAB + 1; d < end - 1.5; d += step) pts.push(beside(d, 0))
  LOOP_AT = mark()
  if (free === 'through') for (let d = end - 1.5; d < end + 80; d += step) pts.push(beside(d, FLUSH * smooth((d - end + 0.9) / 3.4)))
  else {
    for (let d = end - 1.5; d < end; d += step) pts.push(beside(d, 0))
    turn(end, 1)
    for (let x = step; x <= TAIL; x += step) pts.push(beside(end - x, free === 'high' ? 2 * TURN : settle(x, 11)))
  }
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
const K_HIGH = curvature(closedReference('high')), THROUGH = closedReference('through'), K_THROUGH = curvature(THROUGH)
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
// the pod sits where the ellipse crosses -X (t = pi)
const S_POD_I = nearestIndex(new Vector2(-A, 0))
function nearestIndex(v) { let best = 0, bd = Infinity; for (let i = 0; i < N; i++) { const d = REF[i].distanceToSquared(v); if (d < bd) { bd = d; best = i } } return best }
const POD_P = REF[S_POD_I].clone()
const POD_TH = Math.atan2(REF[S_POD_I + 1].y - REF[S_POD_I - 1].y, REF[S_POD_I + 1].x - REF[S_POD_I - 1].x)
const K_END = (K[LOOP_AT - 6] + K[LOOP_AT - 5] + K[LOOP_AT - 4]) / 3 // loop curvature just before the buckle
const K_MEAN = (2 * Math.PI) / RING.len // a circle as long as the loop

// Slack: the band goes on the way it does on a wrist. It closes as a loose loop with the free end just short of the
// buckle's slot, then the end is pulled through, lengthwise, and the loop tightens. With slack e (mm the loop is
// longer than closed) the free side, pod to slot, bulges out: a smooth curve leaving the pod and meeting the slot
// the way the closed band does, e mm longer (see LOOSE)
const LOOP_LEN = LOOP_AT * DS, HF0 = S_POD_I * DS + POD_HALF + 4, HF = LOOP_LEN - HF0
const SLACK_MAX = L - LOOP_LEN + 4 // at full slack the end is 4 mm short of the slot

// how far the strap is a coil rather than a loop
const coiled = (c, w) => Math.min(1, Math.max(0, (c - COIL_FROM) / 0.3)) * (1 - w)
// Centreline for given curl c (0 flat .. 1 closed) and thread d (mm the strap is slid back
// through the pod; 0 = home). Writes positions and outward normals per sample.
function centreline(c, d, f, w, P, O, flex = 0, phase = 0, e = 0) {
  const sp = S_POD_I * DS + d // strap length at the pod centre
  const Ls = LOOP_LEN + e, lenF = HF + e
  const loose = (s) => { // curvature of the (loose) closed loop: the bulge's own, eased in over the first 2 mm of slack
    if (s < sp || !e) return stepK(s / DS)
    const t = (s - sp - POD_HALF - 4) / lenF, k = stepK((HF0 + t * HF) / DS) * (HF / lenF)
    return k + (looseK(e, t) - k) * Math.min(1, e / 2)
  }
  // fabric: a soft wave travelling along the strap (flex = curvature amplitude), fading in away from the pod
  const give = (s) => {
    if (!flex) return 0
    const away = Math.min(1, Math.max(0, (Math.abs(s - sp) - POD_HALF - 4) / 20))
    return flex * away * Math.sin(s * 0.055 - phase)
  }
  // packed tighter than closed (c > 1) the strap is a coil, off the pod: round, not the loop's ellipse, and a
  // flat spiral, its curl easing off steadily along the whole strap so each turn sits outside the last.
  // It turns back into the loop's own shape as it opens
  const coil = coiled(c, w) // never once wrapped: the closed band (and the pod built on it) keeps its shape
  const kAt = (s) => {
    if (s < SEWN_AT * DS) return stepK(s / DS) // sewn round the buckle: always holds
    const rel = s - sp
    const k = Math.abs(rel) <= POD_HALF + 4 ? stepK((S_POD_I * DS + rel) / DS) : kFree(s) + give(s) // pod holds its curve
    return coil ? k + (c * K_MEAN * (1 + SPIRAL * (s / L - 0.5)) - k) * coil : k
  }
  const kFree = (s) => {
    // wrap (w) closes the loop the way it goes round a wrist: a front runs from the pod out to both ends; material
    // behind the front takes its closed curve, the rest keeps the open curl c, so the free end travels the loop's
    // own path and on through the buckle
    if (s <= Ls) {
      const x = s < sp ? s - sp + w * (sp + 8) : sp + w * (Ls - sp + 8) - s
      const closed = Math.min(1, Math.max(0, x / 8 + 0.5)), open = s <= LOOP_LEN ? c * stepK(s / DS) : c * 0.8 * K_END
      return open + (loose(s) - open) * closed * closed * (3 - 2 * closed)
    }
    // past the slot the end lies on the strap, no gap. (Before the loop is closed it just curls on.) Folding (f) then
    // rolls it back round the buckle's lower rim, and only then lays the tail down flush
    const i = Math.max(0, Math.min(N - 1, Math.floor((s - e) / DS))), curled = w < 1 ? (c + (1 - c) * w) * 0.8 * K_END : K_THROUGH[i]
    const a = 1 - (1 - Math.min(1, f / 0.7)) ** 2, b = smooth((f - 0.45) / 0.55) // one even roll, no whip
    return curled + (K_HIGH[i] - curled) * a + (K[i] - K_HIGH[i]) * b
  }
  // mean curvature over a step: the boundaries above (pod edges, loop end, fold) move by fractions of a step
  // while threading and cinching; point samples would make the strap and its end twitch in 0.5 mm jumps
  const kSeg = (s) => { let a = 0; for (let j = 0; j < 8; j++) a += kAt(s + ((j + 0.5) * DS) / 8); return a / 8 }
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
  // summed curvature drifts by tenths of a millimetre, enough to open a gap or sink in: until it folds, the
  // pulled-through end is set exactly on its line
  const lie = w === 1 ? smooth(1 - f / 0.3) : 0
  if (lie) for (let i = Math.ceil(Ls / DS); i < N; i++) {
    const x = i - e / DS, j = Math.floor(x), k = lie * Math.min(1, (i * DS - Ls) / 3), q = THROUGH[j].clone().lerp(THROUGH[j + 1], x - j)
    P[i * 2] += (q.x - P[i * 2]) * k; P[i * 2 + 1] += (q.y - P[i * 2 + 1]) * k
  }
}
// curvature is constant over each 0.5 mm step (that is how the shape was built); kSeg averages across steps
function stepK(x) { return K[Math.max(0, Math.min(K.length - 1, Math.floor(x)))] }

// LOOSE[j]: the bulging free side's curvature, at M + 1 even steps along it, for slack j * LOOSE_STEP mm: the closed
// band's free side pushed out by a smooth swell (none at the pod or the slot, so it leaves and meets them as the
// closed band does), as high as the length wanted needs
const M = 400, LOOSE_STEP = 2, LOOSE = (() => {
  const base = REF.slice(Math.round(HF0 / DS), LOOP_AT + 1)
  const out0 = base.map((p, i) => { const a = base[Math.max(0, i - 1)], b = base[Math.min(base.length - 1, i + 1)]; return new Vector2(b.y - a.y, -(b.x - a.x)).normalize() })
  const curve = (h) => base.map((p, i) => { const t = i / (base.length - 1); return p.clone().addScaledVector(out0[i], h * Math.sin(Math.PI * t) ** 2) })
  const length = (pts) => { let l = 0; for (let i = 1; i < pts.length; i++) l += pts[i].distanceTo(pts[i - 1]); return l }
  // curvature measured off a polyline drifts a little when walked again: three smooth terms put the walk's end
  // exactly on the slot, at the closed band's angle
  const i0 = Math.round(HF0 / DS), thA = Math.atan2(REF[i0 + 1].y - REF[i0].y, REF[i0 + 1].x - REF[i0].x)
  const stroll = (kOf, len) => { // walk len mm from the pod's edge along curvature kOf(0..1): where it ends, and its heading
    const n = 2000, h = len / n, p = REF[i0].clone(); let th = thA
    for (let i = 0; i < n; i++) { const kk = kOf((i + 0.5) / n), mid = th + (kk * h) / 2; p.x += Math.cos(mid) * h; p.y += Math.sin(mid) * h; th += kk * h }
    return [p, th]
  }
  const [q0, thB] = stroll((t) => stepK((HF0 + t * HF) / DS), HF)
  const walk = (k, len, x) => { // how far off that the walk ends, with the three terms x added: [x, y, angle]
    const [p, th] = stroll((t) => {
      const y = t * M, j = Math.min(M - 1, Math.floor(y)), u = t - 0.5
      return k[j] + (k[j + 1] - k[j]) * (y - j) + (x[0] + x[1] * u + x[2] * (u * u - 1 / 12)) / len
    }, len)
    let da = th - thB; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI
    return [p.x - q0.x, p.y - q0.y, da * 10] // 0.1 rad weighs as 1 mm
  }
  const close = (k, len) => {
    let x = [0, 0, 0]
    for (let it = 0; it < 2; it++) { // nearly linear: a third round changes nothing
      const m = walk(k, len, x), J = [0, 1, 2].map((c) => { const y = x.slice(); y[c] += 0.01; return walk(k, len, y).map((v, r) => (v - m[r]) / 0.01) })
      // solve J^T columns: sum_c J[c][r] dx_c = -m[r]
      const A = [0, 1, 2].map((r) => [J[0][r], J[1][r], J[2][r], -m[r]])
      for (let c = 0; c < 3; c++) {
        let piv = c; for (let r = c + 1; r < 3; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r
        ;[A[c], A[piv]] = [A[piv], A[c]]
        for (let r = 0; r < 3; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let q = c; q < 4; q++) A[r][q] -= f * A[c][q] }
      }
      x = x.map((v, c) => v + A[c][3] / A[c][c])
    }
    for (let j = 0; j <= M; j++) { const u = j / M - 0.5; k[j] += (x[0] + x[1] * u + x[2] * (u * u - 1 / 12)) / len }
  }
  const out = []
  for (let e = 0; e <= SLACK_MAX + LOOSE_STEP; e += LOOSE_STEP) {
    let lo = 0, hi = 200
    for (let it = 0; it < 40; it++) { const mid = (lo + hi) / 2; if (length(curve(mid)) < HF + e) lo = mid; else hi = mid }
    const pts = arcResample(curve(lo), (HF + e) / M), k = new Float32Array(M + 1)
    for (let i = 1; i < Math.min(M, pts.length - 1); i++) {
      let a = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x) - Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x)
      while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI
      k[i] = a / ((HF + e) / M)
    }
    k[0] = k[1]; k[M] = k[M - 1]
    close(k, HF + e)
    out.push(k)
  }
  return out
})()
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
// 16 cords along u (17.6 mm) x 17.6 mm across. Each cord is a twisted yarn: a rounded rib with
// diagonal plies, crests catching grey light (photo: near-black valleys, grey crests).
function wovenTextures(aniso) {
  const w = 512, h = 512, hgt = new Float32Array(w * h), cords = 16, R = rand(7)
  const jitter = Array.from({ length: cords }, () => R() * 0.4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const cu = (x / w) * cords, ci = Math.floor(cu), ph = cu - ci
    const rib = Math.pow(Math.sin(Math.PI * ph), 0.55)
    const ply = 0.5 + 0.5 * Math.sin(2 * Math.PI * ((y / h) * 44 + ph * 1.6 + jitter[ci]))
    hgt[y * w + x] = rib * (0.72 + 0.28 * ply)
  }
  const col = canvas(w, h), cx = col.getContext('2d'), img = cx.createImageData(w, h)
  const rough = canvas(w, h), rx = rough.getContext('2d'), rimg = rx.createImageData(w, h)
  for (let i = 0; i < w * h; i++) {
    const v = hgt[i], g = 18 + 62 * Math.pow(v, 2.2)
    img.data[i * 4] = g; img.data[i * 4 + 1] = g + 1; img.data[i * 4 + 2] = g + 4; img.data[i * 4 + 3] = 255
    const r = 255 * (0.95 - 0.22 * v); rimg.data[i * 4] = rimg.data[i * 4 + 1] = rimg.data[i * 4 + 2] = r; rimg.data[i * 4 + 3] = 255
  }
  cx.putImageData(img, 0, 0); rx.putImageData(rimg, 0, 0)
  return { map: tex(col, aniso, true), normal: tex(heightToNormal(hgt, w, h, 9), aniso), rough: tex(rough, aniso) }
}
function loopTextures(aniso) { // soft loop fabric: fine fuzz, no ribs
  const w = 256, h = 256, hgt = new Float32Array(w * h), R = rand(3)
  for (let i = 0; i < w * h; i++) hgt[i] = R()
  for (let k = 0; k < 2; k++) for (let i = 0; i < w * h; i++) hgt[i] = (hgt[i] + hgt[(i + 1) % (w * h)] + hgt[(i + w) % (w * h)]) / 3
  const col = canvas(w, h), cx = col.getContext('2d'), img = cx.createImageData(w, h)
  for (let i = 0; i < w * h; i++) { const g = 20 + 26 * hgt[i]; img.data[i * 4] = g; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = g + 3; img.data[i * 4 + 3] = 255 }
  cx.putImageData(img, 0, 0)
  return { map: tex(col, aniso, true), normal: tex(heightToNormal(hgt, w, h, 3), aniso) }
}
function bindingTexture(aniso) { // grey tape, fine twill
  const w = 128, h = 128, c = canvas(w, h), x = c.getContext('2d')
  x.fillStyle = '#6d6f73'; x.fillRect(0, 0, w, h)
  x.strokeStyle = 'rgba(30,31,34,0.45)'; x.lineWidth = 1.2
  for (let i = -h; i < w; i += 6) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + h, h); x.stroke() }
  return tex(c, aniso, true)
}
function haloTexture() { // round falloff on black, for additive light
  const c = canvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, '#fff'); g.addColorStop(0.25, '#555'); g.addColorStop(0.6, '#141414'); g.addColorStop(1, '#000')
  x.fillStyle = g; x.fillRect(0, 0, 64, 64)
  return tex(c, 1, true)
}
function brushedTexture(aniso) { // streaks along the bar for the anisotropic highlight
  const w = 512, h = 64, c = canvas(w, h), x = c.getContext('2d'), R = rand(11)
  x.fillStyle = '#808080'; x.fillRect(0, 0, w, h)
  for (let i = 0; i < 900; i++) { const g = 100 + R() * 70; x.fillStyle = `rgba(${g},${g},${g},0.35)`; x.fillRect(R() * w, R() * h, 40 + R() * 200, 1) }
  return tex(c, aniso)
}

// ---------------------------------------------------------------- geometry helpers
// Sweep a closed section (list of [r, z, material]) along a centreline (positions + outward
// normals in the XY plane). u = length in mm, v = distance around the section in mm.
// capMat: close both ends, and bind their last 1.5 mm, with this material (the end rings are repeated, so the caps keep flat normals)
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
    const end = capMat !== undefined && (i < 3 || i > n - 5), k = end ? capMat : i < swap[0] && mats[j] === swap[1] ? swap[2] : mats[j]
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
    for (let j = 0; j <= m; j++) {
      const [r, z] = section[j % m], k = (i * (m + 1) + j)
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
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l }
  geo.attributes.normal.needsUpdate = true
}

// ---------------------------------------------------------------- the band
export async function buildBand(aniso = 8) {
  const group = new Group()
  const woven = wovenTextures(aniso), loop = loopTextures(aniso)
  const tile = (t, u, v) => { t.repeat.set(1 / u, 1 / v); return t }
  for (const t of [woven.map, woven.normal, woven.rough]) tile(t, 17.6, 17.6)
  for (const t of [loop.map, loop.normal]) tile(t, 12, 12)
  const bindingMap = tile(bindingTexture(aniso), 6, 6)

  const mWoven = new MeshPhysicalMaterial({ map: woven.map, normalMap: woven.normal, normalScale: new Vector2(1.1, 1.1), roughnessMap: woven.rough, roughness: 1, specularIntensity: 0.45, envMapIntensity: 0.55 })
  const mLoop = new MeshPhysicalMaterial({ map: loop.map, normalMap: loop.normal, normalScale: new Vector2(0.5, 0.5), roughness: 0.96, specularIntensity: 0.3, envMapIntensity: 0.4 })
  const mBind = new MeshStandardMaterial({ map: bindingMap, roughness: 0.88, envMapIntensity: 0.5 })
  const brushed = brushedTexture(aniso)
  // black anodized aluminium: a dark satin coat over metal, brushed along the bars
  const metal = (o = {}) => new MeshPhysicalMaterial({ color: 0x1b1c1f, metalness: 0.85, roughness: 0.42, anisotropy: 0.5, anisotropyMap: brushed, envMapIntensity: 0.6, ...o })
  const mFrame = metal()
  const mBar = metal({ roughness: 0.34 })
  const mLipIn = new MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.85, metalness: 0.1 }) // inside of the rails' lips and the bars' ends: matte, so no bright seam and no glare off the flat ends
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
  const strapGeo = sweep(P, O, 0, N - 1, section, 1, [Math.round((TAB + TURN) / DS), 0, 2]) // the tab shows the soft side
  const strap = new Mesh(strapGeo, [mWoven, mBind, mLoop])
  strap.castShadow = strap.receiveShadow = true
  strap.frustumCulled = false // it changes shape: no bounding sphere to keep up to date
  group.add(strap)

  // ---- pod: a curved bezel. Two end bars and two rails frame the strap, which sits 1.6 mm below
  // the rim; the rails' top lips reach over the strap's grey edges, so only the woven face shows; the body fills the space under the strap. Pieces are swept along the
  // pod's arc with sections that change along it, so the plan-view corners are round.
  const pod = new Group()
  const PP = new Float32Array(N * 2), PO = new Float32Array(N * 2)
  centreline(1, 0, 1, 1, PP, PO)
  const at = (u) => { // frame at u mm from the pod centre (+u toward the wide, lower bar)
    const x = S_POD_I + u / DS, i = Math.floor(x), f = x - i
    const g = (a, k) => a[i * 2 + k] * (1 - f) + a[(i + 1) * 2 + k] * f
    return { x: g(PP, 0), y: g(PP, 1), ox: g(PO, 0), oy: g(PO, 1) }
  }
  const TOP = 2.4, BOT = -7.4, EDGE = 14.5, OPEN = 11.3, U0 = -24.6, U1 = 24.6, IN0 = -20.4, IN1 = 18.0, RC = 4.6
  const BODY = BOT + 0.06 // the body's underside, a hair above the rails': in one plane the two flicker through each other
  const inset = (u) => { // plan-view corner rounding at both ends
    const d = Math.max(0, u - (U1 - RC), (U0 + RC) - u)
    return RC - Math.sqrt(Math.max(0, RC * RC - d * d))
  }
  const roundBox = (r0, r1, z0, z1, rt, rb, seg = 4) => { // counter-clockwise in (r, z), like the strap
    const o = [], arc = (cr, cz, rad, a0) => { for (let k = 0; k <= seg; k++) { const a = a0 + (Math.PI / 2) * (k / seg); o.push([cr + rad * Math.cos(a), cz + rad * Math.sin(a)]) } }
    arc(r1 - rt, z1 - rt, rt, 0); arc(r0 + rb, z1 - rb, rb, Math.PI / 2)
    arc(r0 + rb, z0 + rb, rb, Math.PI); arc(r1 - rt, z0 + rt, rt, 1.5 * Math.PI)
    return o
  }
  const bar = (u0, u1) => podPart(at, u0, u1, 0.25, (u) => { const w = EDGE - inset(u); return roundBox(BOT, TOP, -w, w, 1.15, 1.4) }, [mBar, mLipIn])
  const railSec = (s) => {
    // a slit or a thin groove here reads as a crack from any distance: the lip closes over the strap's
    // edge (just clear of its face, which is at T / 2) and the outer face is one smooth surface
    const LIP = W / 2 - BIND - 0.1
    const p = [[BOT, OPEN], [T / 2 + 0.2, OPEN, 1], [T / 2 + 0.2, LIP, 1], [TOP - 0.35, LIP, 1], [TOP, LIP + 0.35, 1], [TOP, 13.6], [2.25, 14.05], [1.95, 14.35], [1.5, EDGE], [-6.2, EDGE], [-6.8, 14.35], [-7.2, 13.95], [BOT, 13.3]]
    const q = p.map(([r, z, k]) => [r, s * z, k])
    return s > 0 ? q : q.reverse()
  }
  pod.add(
    bar(U0, IN0 + 0.2), bar(IN1 - 0.2, U1),
    podPart(at, IN0, IN1, 0.5, () => railSec(1), [mFrame, mLipIn]),
    podPart(at, IN0, IN1, 0.5, () => railSec(-1), [mFrame, mLipIn]),
    podPart(at, IN0, IN1, 0.5, () => roundBox(BODY, -T / 2 - 0.06, -OPEN - 0.1, OPEN + 0.1, 0.01, 0.01, 1), mFrame),
  )
  // the logo R on the wide bar, upright when the pod stands with the wide bar at the bottom: the wordmark's R
  // (boxart.js wordmark: top bar with a cut start, wide bowl, middle bar, slanted stem, long leg, cut flat at the
  // baseline y 228), drawn in the wordmark's units with y flipped up, then 0.021 mm a unit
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
  rGeo.translate(-200, 136.5, 0); rGeo.scale(0.021, 0.021, 1)
  // laid onto the bar's face, following the pod's curve so no part sinks in, centred on the flat part (the bar
  // rounds off toward U1); upright with the narrow bar above
  const rp = rGeo.attributes.position, rn = rGeo.attributes.normal
  for (let i = 0; i < rp.count; i++) {
    const f = at(20.2 - rp.getY(i)), z = rp.getX(i) // shape y runs toward the narrow bar (-u)
    rp.setXYZ(i, f.x + f.ox * (TOP + 0.05), f.y + f.oy * (TOP + 0.05), z); rn.setXYZ(i, f.ox, f.oy, 0)
  }
  const rMesh = new Mesh(rGeo, mEngrave)
  pod.add(rMesh)
  // underside: sensor window, green light, two charging pins, all following the pod's curve (a flat window sinks into it)
  const WIN = { u: 5.5, z: 7.5, r: 3, proud: 0.35 }
  pod.add(podPart(at, -WIN.u, WIN.u, 0.25, (u) => {
    const d = Math.max(0, Math.abs(u) - (WIN.u - WIN.r)), w = WIN.z - WIN.r + Math.sqrt(Math.max(0, WIN.r * WIN.r - d * d))
    return roundBox(BODY - WIN.proud, BODY + 0.1, -w, w, 0.05, 0.12)
  }, mGlass))
  const onUnder = (mesh, u, z, lift) => { // mesh faces +Y, set on the underside at u, z
    const f = at(u), r = BODY - lift
    mesh.position.set(f.x + f.ox * r, f.y + f.oy * r, z); mesh.rotation.z = Math.atan2(f.ox, -f.oy)
    pod.add(mesh)
    return mesh
  }
  const led = onUnder(new Mesh(new CircleGeometry(0.9, 24).rotateX(-Math.PI / 2), mLed), 9, 0, 0.04) // one light, next to the window
  // the light it throws on the pod: a soft green patch, bent with the underside; the page sets its strength
  const haloGeo = new PlaneGeometry(22, 22, 20, 1), hp = haloGeo.attributes.position
  for (let i = 0; i < hp.count; i++) { const f = at(9 + hp.getX(i)), r = BODY - 0.03; hp.setXYZ(i, f.x + f.ox * r, f.y + f.oy * r, hp.getY(i)) }
  const halo = new Mesh(haloGeo, new MeshBasicMaterial({ map: haloTexture(), color: 0x2bff88, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }))
  const pinGeo = new CylinderGeometry(0.9, 0.9, 0.4, 24)
  for (const z of [-3.2, 3.2]) onUnder(new Mesh(pinGeo, mPin), 14.5, z, 0.05)
  pod.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
  pod.add(halo) // after the shadow flags: light casts none
  group.add(pod)

  // ---- buckle: the slotted plate and the tab's stitching, carried by the strap where it leaves the upper rim
  const buckle = new Group(), hold = SEWN_AT, frameAt = (X, Y, i) => ({ p: new Vector2(X[i * 2], X[i * 2 + 1]), o: new Vector2(Y[i * 2], Y[i * 2 + 1]) })
  const local = (q) => { // a point of the closed band in the buckle's frame: x back along the strap, y outward
    const { p, o } = frameAt(PP, PO, hold), v = q.clone().sub(p)
    return new Vector2(v.x * o.y - v.y * o.x, v.dot(o))
  }
  const reach = EDGE_AT + PLATE.rim / 2, lower = local(beside(-reach, TURN)), upper = local(beside(reach, -TURN)) // the strap runs inside the lower rim, outside the upper
  const slotZ = half + 0.9, bev = 0.15, plateShape = roundRect(new Shape(), 0, 0, 2 * (EDGE_AT + PLATE.rim) - 2 * bev, 2 * (slotZ + PLATE.side) - 2 * bev, 1.6)
  for (const sx of [-1, 1]) plateShape.holes.push(roundRect(new Path(), sx * (EDGE_AT - PLATE.slot / 2), 0, PLATE.slot + 2 * bev, 2 * (slotZ + bev), 0.5))
  const plate = new Mesh(new ExtrudeGeometry(plateShape, { depth: PLATE.th - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, bev - PLATE.th / 2).rotateX(-Math.PI / 2), mBar)
  // it swivels on the sewn end: in the packed coil it turns in, out of the next layer's way
  const swivel = new Group(), lie = Math.atan2(lower.y - upper.y, lower.x - upper.x)
  swivel.position.set(upper.x, upper.y, 0); plate.position.x = lower.distanceTo(upper) / 2; swivel.add(plate)
  plate.castShadow = plate.receiveShadow = true
  // seven dashes across the tab, near its end, on the side seen inside the loop
  const dashAt = EDGE_AT + TAB - 2.8, dashes = [-3, -2, -1, 0, 1, 2, 3].map((k) => roundRect(new Shape(), 0, k * 2.9, 0.32, 1.7, 0.12))
  const stitches = new Mesh(new ShapeGeometry(dashes, 2).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: 0x8a8c90, roughness: 0.9 }))
  const da = local(beside(dashAt - 0.5, -FLUSH - T / 2 - 0.1)), db = local(beside(dashAt + 0.5, -FLUSH - T / 2 - 0.1))
  stitches.position.set((da.x + db.x) / 2, (da.y + db.y) / 2, 0); stitches.rotation.z = Math.atan2(da.y - db.y, da.x - db.x)
  buckle.add(swivel, stitches)
  group.add(buckle)

  // label points on the closed band, with the way each surface faces (band frame)
  const mark = (f, r, z, side) => ({ p: new Vector3(f.x + f.ox * r, f.y + f.oy * r, z), n: side ? new Vector3(0, 0, 1) : new Vector3(f.ox, f.oy, 0).multiplyScalar(Math.sign(r)) })
  const marks = { sensor: mark(at(0), BODY, 0), weave: mark(at(-32), T / 2, 0), buckle: mark({ ...beside(0, 0), ox: 0, oy: 0 }, 0, slotZ + PLATE.side, true) }

  function placeBuckle(coil = 0) {
    swivel.rotation.z = lie - SWING * coil
    const { p, o } = frameAt(P, O, hold)
    buckle.position.set(p.x, p.y, 0); buckle.rotation.z = Math.atan2(-o.x, o.y)
  }
  placeBuckle()

  let lastC = 1, lastD = 0, lastF = 1, lastW = 1, lastX = 0, lastP = 0, lastS = 1
  // curl: the strap's own curl, 0 flat .. 1 closed; thread: mm slid out of the pod;
  // fold: 0 end straight .. 1 folded back; wrap: 0 open .. 1 wrapped closed from the pod outward
  // flex, phase: the fabric's travelling give (see centreline); 0 for a strap at rest
  // pull: 0 loose, the end short of the buckle's slot .. 1 pulled through and tight (see SLACK_MAX)
  function setStrap(curl, thread, fold = 1, wrap = 1, flex = 0, phase = 0, pull = 1) {
    if (Math.abs(curl - lastC) < 1e-4 && Math.abs(thread - lastD) < 1e-3 && Math.abs(fold - lastF) < 1e-4 && Math.abs(wrap - lastW) < 1e-4 &&
      Math.abs(flex - lastX) < 1e-6 && (flex === 0 || Math.abs(phase - lastP) < 1e-3) && Math.abs(pull - lastS) < 1e-4) return
    lastC = curl; lastD = thread; lastF = fold; lastW = wrap; lastX = flex; lastP = phase; lastS = pull
    const e = SLACK_MAX * (1 - pull)
    centreline(curl, thread, fold, wrap, P, O, flex, phase, e)
    restroke(strapGeo); placeBuckle(coiled(curl, wrap))
  }

  return {
    group, pod, strap, buckle, led, halo, marks,
    setStrap,
    // world position of a point on the strap
    strapWorld(s, v = new Vector3()) { const i = Math.max(0, Math.min(N - 1, Math.round(s / DS))); return v.set(P[i * 2], P[i * 2 + 1], 0).applyMatrix4(group.matrixWorld) },
    strapCenter(v = new Vector3()) { // centroid of the strap's current shape, band frame
      let x = 0, y = 0
      for (let i = 0; i < N; i++) { x += P[i * 2]; y += P[i * 2 + 1] }
      return v.set(x / N, y / N, 0)
    },
    podCenter: new Vector3(POD_P.x, POD_P.y, 0),
    // strap slid this far is fully out of the pod (its end clear of the narrow bar)
    threadClear: L - S_POD_I * DS + POD_HALF + 8,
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
