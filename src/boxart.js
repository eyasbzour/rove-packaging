// The box art, drawn as vectors so it stays sharp at any zoom. Every position is measured from the box artwork,
// in its own pixels: the lid and the base are 359 x 357.9, the tray 361.6 x 357.9, the lid's side 357.9 x 166.8.
// The QR code is the one image: assets/qr.svg (rove.co.il with the logo R, from rove-work/tools/qr_rove.py).

export const BOX = { // mm, from the box maker's drawing
  lid: { w: 109.8, h: 51 },
  base: { w: 104.3, h: 48.5 },
  tray: { w: 100.2, d: 99.5 },
  cut: { w: 46.4, d: 30.7 }, // the pod's place in the tray's middle, lying across: 44.5 x 30 on the drawing, eased to clear the modelled pod
}

const INK = '#f4f4f4', RULE = '#707070', CARD = '#0c0b0e'
const FONT = 'Figtree, system-ui, sans-serif'

// ---- the wordmark, traced off the artwork at 8 times its size: 1625 x 283, the R standing taller than the rest
const MARK = 1625
function wordmark(ctx, x, y, w) {
  const k = w / MARK
  ctx.save()
  ctx.translate(x - 125 * k, y - 57 * k); ctx.scale(k, k)
  const steel = (y0, y1, stops) => { const g = ctx.createLinearGradient(0, y0, 0, y1); stops.forEach(([o, c]) => g.addColorStop(o, c)); return g }
  // R: a bar with a slanted start runs round the bowl and back; a stem folds out of it to the left, a leg to the right
  ctx.fillStyle = steel(57, 340, [[0, '#ffffff'], [0.18, '#f0f0f0'], [0.45, '#d0d0d0'], [0.56, '#c2c2c2'], [0.72, '#e0e0e0'], [1, '#d4d4d4']])
  ctx.beginPath(); ctx.moveTo(168, 57); ctx.lineTo(462, 57)
  ctx.bezierCurveTo(526, 57, 562, 88, 562, 138); ctx.bezierCurveTo(562, 184, 532, 214, 482, 219)
  ctx.lineTo(570, 321); ctx.lineTo(462, 321); ctx.lineTo(368, 228); ctx.lineTo(284, 228); ctx.quadraticCurveTo(272, 228, 264, 239)
  ctx.lineTo(202, 328); ctx.lineTo(125, 340); ctx.lineTo(214, 190); ctx.quadraticCurveTo(221, 178, 236, 178)
  ctx.lineTo(456, 178); ctx.bezierCurveTo(484, 178, 497, 164, 497, 144); ctx.bezierCurveTo(497, 124, 484, 110, 456, 110)
  ctx.lineTo(222, 110); ctx.closePath(); ctx.fill()
  // O V E share one sheen: bright at both ends, a grey band across the middle
  ctx.fillStyle = steel(80, 313, [[0, '#ffffff'], [0.2, '#efefef'], [0.38, '#d2d2d2'], [0.52, '#b6b6b6'], [0.68, '#dedede'], [0.84, '#f8f8f8'], [1, '#ffffff']])
  ctx.beginPath(); ctx.ellipse(807, 196.5, 183, 116.5, 0, 0, Math.PI * 2); ctx.ellipse(807, 196.5, 111, 74.5, 0, 0, Math.PI * 2, true); ctx.fill()
  ctx.beginPath(); ctx.moveTo(1025, 88); ctx.lineTo(1105, 88); ctx.lineTo(1207, 247); ctx.lineTo(1317, 88); ctx.lineTo(1386, 88); ctx.lineTo(1239, 306); ctx.lineTo(1172, 306); ctx.closePath(); ctx.fill()
  ctx.beginPath(); ctx.moveTo(1455, 88); ctx.lineTo(1742, 88); ctx.lineTo(1742, 128); ctx.lineTo(1526, 128); ctx.lineTo(1526, 177); ctx.lineTo(1705, 177); ctx.lineTo(1705, 216); ctx.lineTo(1526, 216)
  ctx.lineTo(1526, 265); ctx.lineTo(1750, 265); ctx.lineTo(1750, 305); ctx.lineTo(1455, 305); ctx.closePath(); ctx.fill()
  ctx.restore()
}

// text set so its ink runs from x0 to x1, the difference spread evenly between the letters
function set(ctx, text, x0, x1, y, size, weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = INK
  const m = ctx.measureText(text), track = (x1 - x0 - (m.actualBoundingBoxLeft + m.actualBoundingBoxRight)) / (text.length - 1)
  for (let i = 0; i < text.length; i++) {
    const at = ctx.measureText(text.slice(0, i + 1)).width - ctx.measureText(text[i]).width // keeps the kerning
    if (text[i] !== ' ') ctx.fillText(text[i], x0 + m.actualBoundingBoxLeft + at + i * track, y)
  }
}
const rule = (ctx, w, style, ...lines) => { // hairlines, each [x0, y0, x1, y1]
  ctx.lineWidth = w; ctx.strokeStyle = style; ctx.lineCap = 'butt'
  ctx.beginPath(); for (const [a, b, c, d] of lines) { ctx.moveTo(a, b); ctx.lineTo(c, d) } ctx.stroke()
}

// the lines swept across a corner: eleven copies of one arc, each meeting both edges at p; the inner ones are brighter.
// The corner is (x, y); s = 1 opens it down and right, -1 up and left
function sweep(ctx, x, y, s, p0, step, bright) {
  const a = Math.atan(0.5), turn = s > 0 ? Math.PI : 0
  for (let i = 0; i < 11; i++) {
    const p = p0 + step * i // a circle centred 2p in from both edges, so its radius is p times the root of 5
    ctx.strokeStyle = `rgba(255,255,255,${bright * (0.34 + 0.066 * i)})`; ctx.lineWidth = 0.95; ctx.lineCap = 'butt'
    ctx.beginPath(); ctx.arc(x + s * 2 * p, y + s * 2 * p, Math.sqrt(5) * p, turn + a, turn + Math.PI / 2 - a); ctx.stroke()
  }
}

// ---- icons, traced off the artwork in a unit box (-0.5 .. 0.5), drawn at (x, y) with size s
const line = (c, ...pts) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))) }
const ring = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2) }
const ICONS = {
  heart(c) {
    c.beginPath()
    for (const s of [-1, 1]) {
      c.moveTo(0, -0.293); c.bezierCurveTo(s * 0.06, -0.35, s * 0.13, -0.384, s * 0.21, -0.384); c.bezierCurveTo(s * 0.345, -0.384, s * 0.451, -0.28, s * 0.451, -0.149)
      c.bezierCurveTo(s * 0.451, -0.07, s * 0.41, -0.012, s * 0.348, 0.048); c.lineTo(0, 0.389)
    }
    c.stroke()
    line(c, [-0.365, 0.012], [-0.216, 0.02], [-0.12, -0.115], [0, 0.17], [0.125, -0.14], [0.216, 0.02], [0.365, 0.012]); c.stroke()
  },
  moon(c) { // from the upper tip round the back to the lower one, and home along a second circle
    const [ax, ay, bx, by] = [0, -0.424, 0.406, 0.18], [ox, oy, ix, iy] = [0.024, 0.005, 0.303, -0.19]
    c.beginPath(); c.arc(ox, oy, 0.425, Math.atan2(ay - oy, ax - ox), Math.atan2(by - oy, bx - ox), true)
    c.arc(ix, iy, 0.385, Math.atan2(by - iy, bx - ix), Math.atan2(ay - iy, ax - ix)); c.closePath(); c.stroke()
  },
  runner(c) {
    ring(c, 0.134, -0.348, 0.084); c.stroke()
    line(c, [-0.396, -0.029], [-0.2, -0.19], [-0.06, -0.211], [0.096, -0.067], [0.283, -0.046], [0.427, -0.152]); c.stroke() // arms, through the shoulders
    line(c, [-0.084, -0.2], [-0.17, 0.11], [-0.147, 0.206], [-0.33, 0.329], [-0.42, 0.326]); c.stroke() // back, and the leg behind
    line(c, [0.043, -0.12], [-0.053, 0.093], [0.187, 0.23], [0.115, 0.44]); c.stroke() // chest, and the leg in front
  },
  smile(c) {
    ring(c, 0, 0, 0.422); c.stroke()
    c.beginPath(); c.arc(0, -0.01, 0.221, 0.12 * Math.PI, 0.88 * Math.PI); c.stroke()
    for (const x of [-0.146, 0.146]) { ring(c, x, -0.115, 0.045); c.fill() }
  },
  drop(c) {
    c.beginPath(); c.moveTo(0, -0.456); c.bezierCurveTo(0.08, -0.34, 0.18, -0.225, 0.245, -0.125); c.bezierCurveTo(0.31, -0.03, 0.335, 0.045, 0.335, 0.112)
    c.arc(0, 0.112, 0.335, 0, Math.PI); c.bezierCurveTo(-0.335, 0.045, -0.31, -0.03, -0.245, -0.125); c.bezierCurveTo(-0.18, -0.225, -0.08, -0.34, 0, -0.456); c.closePath(); c.stroke()
    ring(c, -0.077, 0.1, 0.104); c.stroke()
    c.font = `600 0.25px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillText('2', 0.158, 0.29)
  },
  lungs(c) {
    for (const s of [-1, 1]) {
      line(c, [s * 0.048, -0.44], [s * 0.048, -0.12], [s * 0.228, 0.096]); c.stroke()
      c.beginPath(); c.moveTo(s * 0.06, 0.04); c.lineTo(s * 0.06, 0.2); c.bezierCurveTo(s * 0.06, 0.26, s * 0.08, 0.29, s * 0.13, 0.31); c.lineTo(s * 0.29, 0.376)
      c.bezierCurveTo(s * 0.4, 0.425, s * 0.447, 0.385, s * 0.445, 0.3); c.bezierCurveTo(s * 0.44, 0.13, s * 0.36, -0.08, s * 0.262, -0.215)
      c.bezierCurveTo(s * 0.2, -0.3, s * 0.14, -0.3, s * 0.115, -0.23); c.bezierCurveTo(s * 0.1, -0.19, s * 0.093, -0.15, s * 0.093, -0.09); c.stroke()
    }
  },
  whatsapp(c) {
    c.beginPath(); c.arc(0.017, 0.012, 0.391, 0.858 * Math.PI, 2.661 * Math.PI); c.quadraticCurveTo(-0.2, 0.34, -0.372, 0.403); c.quadraticCurveTo(-0.3, 0.26, -0.336, 0.18); c.closePath(); c.stroke()
    const w = c.lineWidth // the handset: a curved grip with a pad at each end
    c.lineWidth = 0.085; c.beginPath(); c.moveTo(-0.15, -0.12); c.bezierCurveTo(-0.135, 0.02, -0.02, 0.15, 0.12, 0.17); c.stroke()
    c.lineWidth = 0.135; line(c, [-0.152, -0.14], [-0.135, -0.105]); c.stroke(); line(c, [0.1, 0.165], [0.168, 0.15]); c.stroke()
    c.lineWidth = w
  },
  globe(c) {
    ring(c, 0, 0, 0.377); c.stroke()
    c.beginPath(); c.ellipse(0, 0, 0.197, 0.377, 0, 0, Math.PI * 2); c.stroke()
    line(c, [0, -0.377], [0, 0.377]); c.stroke()
    for (const y of [-0.162, 0.004, 0.17]) { const x = Math.sqrt(0.377 * 0.377 - y * y); line(c, [-x, y], [x, y]); c.stroke() }
  },
  // the four marks, cut to the edges they have in print
  ce(c) {
    c.lineCap = 'butt'; c.lineWidth = 0.146
    for (const [x, cut] of [[-0.113, -0.031], [0.41, 0.492]]) {
      c.save(); c.beginPath(); c.rect(x - 0.4, -0.4, cut - x + 0.4, 0.8); c.clip()
      c.beginPath(); c.arc(x, 0, 0.303, 0.35 * Math.PI, 1.65 * Math.PI); c.stroke(); c.restore()
    }
    c.fillRect(0.13, -0.065, 0.326, 0.127)
  },
  fc(c) {
    c.lineCap = 'butt'
    c.fillRect(-0.571, -0.372, 0.127, 0.725); c.fillRect(-0.571, -0.372, 0.458, 0.117); c.fillRect(-0.571, -0.06, 0.367, 0.113)
    for (const [r, w] of [[0.32, 0.089], [0.158, 0.115]]) { c.lineWidth = w; c.beginPath(); c.arc(0.283, -0.005, r, 0.19 * Math.PI, 1.81 * Math.PI); c.stroke() }
  },
  recycle(c) { // three chasing arrows, solid
    c.beginPath()
    for (const path of [
      [[-0.02, -0.365], [0.13, -0.362], [0.2, -0.3], [0.288, -0.18], [0.322, -0.235], [0.308, -0.11], [0.396, 0.1], [0.36, 0.23], [0.276, 0.324], [0.12, 0.336], [0.096, 0.41], [0.048, 0.324], [-0.204, 0.317], [-0.3, 0.264], [-0.38, 0.1], [-0.324, -0.04], [-0.36, -0.1], [-0.24, -0.12], [-0.144, -0.29], [-0.084, -0.348]],
      [[0.036, -0.24], [-0.012, -0.168], [-0.084, -0.024], [-0.072, 0.072], [-0.156, 0.048], [-0.204, 0.15], [0.024, 0.163], [0.084, 0.096], [0.132, 0.163], [0.24, 0.146], [0.132, -0.024], [0.06, -0.06], [0.1, -0.11]],
    ]) { path.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath() }
    c.fill('evenodd')
  },
  bin(c) { // crossed-out wheelie bin over a bar
    c.lineWidth = 0.036; c.lineCap = 'butt'
    line(c, [-0.36, -0.432], [0.372, 0.341]); c.stroke(); line(c, [0.372, -0.432], [-0.36, 0.341]); c.stroke()
    c.beginPath(); c.roundRect(-0.118, -0.4, 0.248, 0.09, 0.03); c.stroke(); line(c, [-0.28, -0.295], [0.31, -0.295]); c.lineWidth = 0.05; c.stroke(); c.lineWidth = 0.036
    line(c, [-0.24, -0.27], [-0.187, 0.257], [0.211, 0.257], [0.264, -0.27]); c.stroke()
    ring(c, 0.156, 0.252, 0.045); c.fill(); c.fillRect(-0.295, 0.377, 0.6, 0.074)
  },
}
function icon(ctx, name, x, y, s, width = 0.058) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s)
  ctx.lineWidth = width; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = INK
  ICONS[name](ctx); ctx.restore()
}

// draw a picture trimmed to its visible pixels, as large as fits in (x, y, w, h), centred
function fit(ctx, img, x, y, w, h) {
  const d = img.getContext('2d').getImageData(0, 0, img.width, img.height).data
  let x0 = img.width, y0 = img.height, x1 = 0, y1 = 0
  for (let j = 0; j < img.height; j++) for (let i = 0; i < img.width; i++) {
    if (d[(j * img.width + i) * 4 + 3] > 8) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j }
  }
  if (x1 < x0) return
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, k = Math.min(w / bw, h / bh)
  ctx.drawImage(img, x0, y0, bw, bh, x + (w - bw * k) / 2, y + (h - bh * k) / 2, bw * k, bh * k)
}

// a face: a canvas S wide and tall enough for w x h mm, drawn on in artwork pixels (W x H of them; the panel's own
// corner is half a pixel in)
function face(S, w, h, W, H) {
  const c = document.createElement('canvas'); c.width = S; c.height = Math.round((S * h) / w)
  const ctx = c.getContext('2d'); ctx.fillStyle = CARD; ctx.fillRect(0, 0, c.width, c.height)
  ctx.scale(S / W, c.height / H); ctx.translate(-0.5, -0.5)
  return [c, ctx]
}

// lid top: lockup, the band, and the six features in two rows
function front(S, shot) {
  const [c, ctx] = face(S, BOX.lid.w, BOX.lid.w, 359, 357.9)
  sweep(ctx, 0.5, 0.5, 1, 27.1, 9.33, 0.78); sweep(ctx, 359.5, 358.4, -1, 16.6, 5.79, 0.6)
  if (shot) fit(ctx, shot, 96.6, 76.5, 170.3, 204.7)
  wordmark(ctx, 88.9, 22.3, 203.1); set(ctx, 'OWN YOUR HEALTH', 98.3, 281.6, 71.8, 11.4, 500)
  rule(ctx, 1, RULE, [41, 317.6, 313, 317.6], ...[127.6, 219.8].flatMap((x) => [[x, 289.5, x, 310], [x, 323.4, x, 345]]))
  const at = [['heart', 53.55, 300.7], ['moon', 145.4, 300.3], ['runner', 237.6, 300.2], ['smile', 53.7, 334.3], ['drop', 145.9, 334.1], ['lungs', 237.8, 334]]
  for (const [name, x, y] of at) icon(ctx, name, x, y, 23, 0.066)
  const words = [['HEART', 73.1, 97.2, 299.2], ['HEALTH', 73.1, 102, 308.9], ['SLEEP', 165, 186.8, 299.2], ['INSIGHTS', 165.2, 199.7, 308.9], ['ACTIVITY', 257, 290.5, 299.2], ['TRACKING', 257, 295.7, 308.9],
    ['MOOD', 73.1, 98.3, 332.7], ['TRACKING', 73, 111.5, 342.6], ['BLOOD', 165.1, 192.3, 332.7], ['OXYGEN', 165, 197.3, 342.6], ['RESPIRATORY', 257.2, 308.4, 332.7], ['RATE', 257.2, 276, 342.6]]
  for (const [t, x0, x1, y] of words) set(ctx, t, x0, x1, y, 7.6)
  return c
}

// tray top: lockup over the cut-out, which gets a fine rim
function inside(S) {
  const W = 361.6, H = 357.9, k = W / BOX.tray.w, [c, ctx] = face(S, BOX.tray.w, BOX.tray.d, W, H)
  sweep(ctx, 0.5, 0.5, 1, 23.8, 8.22, 0.85); sweep(ctx, W + 0.5, H + 0.5, -1, 25.6, 8.9, 0.85)
  wordmark(ctx, 90.1, 29.1, 186); set(ctx, 'OWN YOUR HEALTH', 98.9, 265.9, 74, 10.6, 500)
  const w = BOX.cut.w * k + 2.4, h = BOX.cut.d * k + 2.4
  ctx.strokeStyle = '#8a8a8a'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.roundRect((W - w) / 2 + 0.5, (H - h) / 2 + 0.5, w, h, 6); ctx.stroke()
  return c
}

// lid sides: the wordmark alone, along the side
function side(S) {
  const [c, ctx] = face(S, BOX.lid.w, BOX.lid.h, 357.9, 166.8)
  wordmark(ctx, 100.7, 70.3, 154.9)
  return c
}

// base: lockup, the features, the QR code, the two contacts and the marks
function back(S, qr) {
  const [c, ctx] = face(S, BOX.base.w, BOX.base.w, 359, 357.9)
  wordmark(ctx, 99, 15.6, 162.4); set(ctx, 'OWN YOUR HEALTH', 106, 253.4, 55, 9.1, 500)
  rule(ctx, 1.1, RULE, [24.4, 131.3, 336.4, 131.3], [28, 329.7, 91.5, 329.7], [268.6, 329.7, 332.4, 329.7], [131.4, 219.4, 131.4, 303.5],
    ...[126.1, 233.7].flatMap((x) => [[x, 72.4, x, 122.8], [x, 143.2, x, 193.2]]))
  rule(ctx, 1.3, '#c4c4c4', [23.1, 205.4, 337, 205.4])
  const at = [['heart', 72.5, 83.7], ['moon', 179.7, 83.6], ['runner', 287.1, 83.4], ['smile', 72.5, 154.7], ['drop', 179.7, 154.5], ['lungs', 287.4, 154.2],
    ['whatsapp', 168.6, 238.2], ['globe', 168.7, 284.4], ['ce', 125.6, 330.5], ['fc', 168.1, 330.5], ['recycle', 203.6, 330.7], ['bin', 237.9, 331.2]]
  for (const [name, x, y] of at) icon(ctx, name, x, y, 30, name === 'globe' ? 0.045 : name === 'whatsapp' ? 0.05 : 0.058)
  const words = [['Heart', 58, 87.5, 110.6], ['Health', 55.1, 90, 123.2], ['Sleep', 164.9, 195.1, 110.6], ['Insights', 159.5, 200.8, 123.2], ['Activity', 267.1, 307.4, 110.6], ['Tracking', 264.1, 310.4, 123.2],
    ['Mood', 57, 88.2, 181.2], ['Tracking', 49, 95.4, 194.4], ['Blood', 164.5, 195.6, 181.2], ['Oxygen', 158.8, 201.2, 194.4], ['Respiratory', 256.7, 318.4, 181.2], ['Rate', 275.8, 299.6, 194.4]]
  for (const [t, x0, x1, y] of words) set(ctx, t, x0, x1, y, 11.2, 600)
  ctx.strokeStyle = '#bdbdbd'; ctx.lineWidth = 1.2
  ctx.beginPath(); ctx.roundRect(144.9, 220.6, 190.8, 37, 15.5); ctx.roundRect(144.9, 265.7, 190.8, 37.2, 15.5); ctx.stroke()
  for (const [t, x0, x1] of [['+1', 188.6, 205.9], ['213', 213.5, 240.7], ['951', 246.6, 273.1], ['1902', 281, 318.1]]) set(ctx, t, x0, x1, 243.9, 16.4)
  set(ctx, 'rove.co.il', 209.8, 296.8, 289.6, 20.4)
  ctx.fillStyle = '#fff'; ctx.fillRect(27.2, 215.9, 90.7, 90.5)
  if (qr) ctx.drawImage(qr, 27.2, 215.9, 90.7, 90.5)
  return c
}

// what the art needs from the server: the lettering's font and the QR code
export async function artFiles() {
  const load = new FontFace('Figtree', 'url(fonts/figtree-box.woff2)', { weight: '500 700' }).load().then((f) => document.fonts.add(f)).catch(() => {})
  const qr = new Image(); qr.src = 'assets/qr.svg'
  await Promise.all([load, qr.decode().catch(() => {})])
  return qr
}

// size: canvas width in px; shot: a picture of the band for the lid; files: from artFiles
export async function boxArt({ size, shot, files }) {
  const qr = await files
  return { front: front(size, shot), inside: inside(size), side: side(size), back: back(size, qr.naturalWidth ? qr : null) }
}
