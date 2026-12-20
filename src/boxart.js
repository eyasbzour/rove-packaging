// The box art, redrawn as vectors so it stays sharp at any zoom. Layouts are measured from the printed
// artwork: the lid top and the tray top in a 720-unit square, the base in 319 x 282, the lid sides in 272 x 82.
// Only the QR code stays a picture (it is copied from the print, pixel for pixel).

const INK = '#ececec', DIM = '#8d8d8d'
const FONT = 'Archivo, system-ui, sans-serif'

// ---- the wordmark, measured off the print: letters in a box from (30, 45) to (1385, 228)
function wordmark(ctx, x, y, w) {
  const k = w / 1355
  ctx.save()
  ctx.translate(x - 30 * k, y - 45 * k); ctx.scale(k, k)
  ctx.beginPath(); ctx.rect(0, 45, 1420, 183); ctx.clip() // cap height and baseline cut the strokes flat
  const g = ctx.createLinearGradient(0, 45, 0, 228)
  g.addColorStop(0, '#fbfbfb'); g.addColorStop(0.38, '#d6d6d6'); g.addColorStop(0.56, '#8f9092'); g.addColorStop(0.8, '#e2e2e2'); g.addColorStop(1, '#b4b4b4')
  ctx.fillStyle = ctx.strokeStyle = g
  ctx.lineWidth = 34; ctx.lineCap = 'butt'; ctx.lineJoin = 'round'
  // R: top bar with a cut start, a wide bowl, the middle bar back to the stem, a slanted stem and a long leg
  ctx.beginPath(); ctx.moveTo(62, 45); ctx.lineTo(270, 45); ctx.lineTo(270, 79); ctx.lineTo(86, 79); ctx.closePath(); ctx.fill()
  ctx.beginPath(); ctx.moveTo(262, 62); ctx.ellipse(266, 100, 76, 38, 0, -Math.PI / 2, Math.PI / 2); ctx.lineTo(118, 138); ctx.stroke()
  ctx.lineWidth = 38
  ctx.beginPath(); ctx.moveTo(132, 128); ctx.lineTo(40, 250); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(228, 132); ctx.lineTo(384, 248); ctx.stroke()
  // O: thin at top and bottom, heavy at the sides
  ctx.beginPath(); ctx.ellipse(588, 136.5, 147, 91.5, 0, 0, Math.PI * 2); ctx.ellipse(588, 136.5, 103, 65.5, 0, 0, Math.PI * 2, true); ctx.fill()
  // V
  ctx.beginPath(); ctx.moveTo(780, 45); ctx.lineTo(824, 45); ctx.lineTo(932, 196); ctx.lineTo(1041, 45); ctx.lineTo(1085, 45); ctx.lineTo(951, 228); ctx.lineTo(913, 228); ctx.closePath(); ctx.fill()
  // E: stem and three bars, the middle one shorter
  ctx.fillRect(1150, 45, 42, 183)
  ctx.fillRect(1150, 45, 235, 32); ctx.fillRect(1150, 121, 190, 30); ctx.fillRect(1150, 196, 235, 32)
  ctx.restore()
}

// text with even tracking, centred on cx (canvas letterSpacing is not everywhere yet)
function tracked(ctx, text, cx, y, track) {
  const ws = [...text].map((c) => ctx.measureText(c).width)
  let x = cx - (ws.reduce((a, b) => a + b, 0) + track * (text.length - 1)) / 2
  ctx.textAlign = 'left'
  for (let i = 0; i < text.length; i++) { ctx.fillText(text[i], x, y); x += ws[i] + track }
}

// fine concentric lines sweeping past a corner, brightest mid-arc
const corner = (ctx, flip) => flip
  ? swoosh(ctx, 353, 353, 352, 13, 6, 0.1 * Math.PI, 0.4 * Math.PI)
  : swoosh(ctx, 367, 367, 352, 13, 6, 1.1 * Math.PI, 1.4 * Math.PI)
function swoosh(ctx, cx, cy, r0, n, gap, a0, a1) {
  for (let i = 0; i < n; i++) {
    const r = r0 + i * gap, p = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)]
    const g = ctx.createLinearGradient(...p(a0), ...p(a1))
    const peak = `rgba(235,235,235,${0.7 - i * 0.035})`
    g.addColorStop(0, 'rgba(235,235,235,0)'); g.addColorStop(0.5, peak); g.addColorStop(1, 'rgba(235,235,235,0)')
    ctx.strokeStyle = g; ctx.lineWidth = 1.1
    ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke()
  }
}

// ---- icons: line drawings in a unit box (-0.5 .. 0.5), drawn at (x, y) with size s
const ICONS = {
  heart(c) {
    c.beginPath(); c.moveTo(0, 0.4)
    c.bezierCurveTo(-0.3, 0.18, -0.5, 0, -0.48, -0.17); c.bezierCurveTo(-0.46, -0.42, -0.12, -0.48, 0, -0.24)
    c.bezierCurveTo(0.12, -0.48, 0.46, -0.42, 0.48, -0.17); c.bezierCurveTo(0.5, 0, 0.3, 0.18, 0, 0.4); c.stroke()
    c.beginPath(); c.moveTo(-0.4, 0.02); c.lineTo(-0.16, 0.02); c.lineTo(-0.09, -0.16); c.lineTo(0.02, 0.2); c.lineTo(0.1, -0.04); c.lineTo(0.16, 0.02); c.lineTo(0.4, 0.02); c.stroke()
  },
  moon(c) { // crescent: the outer circle less a second one up and to the right
    const r1 = 0.42, x2 = 0.2, y2 = -0.16, r2 = 0.36, d = Math.hypot(x2, y2)
    const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(r1 * r1 - a * a), bx = (a * x2) / d, by = (a * y2) / d
    const p1 = [bx - (h * y2) / d, by + (h * x2) / d], p2 = [bx + (h * y2) / d, by - (h * x2) / d]
    c.beginPath(); c.arc(0, 0, r1, Math.atan2(p1[1], p1[0]), Math.atan2(p2[1], p2[0]))
    c.arc(x2, y2, r2, Math.atan2(p2[1] - y2, p2[0] - x2), Math.atan2(p1[1] - y2, p1[0] - x2), true); c.closePath(); c.stroke()
  },
  runner(c) {
    c.beginPath(); c.arc(0.2, -0.38, 0.08, 0, Math.PI * 2); c.stroke()
    c.beginPath(); c.moveTo(0.12, -0.22); c.lineTo(-0.04, 0.08) // body
    c.moveTo(0.1, -0.18); c.lineTo(0.24, -0.04); c.lineTo(0.38, -0.1) // front arm
    c.moveTo(0.1, -0.18); c.lineTo(-0.1, -0.2); c.lineTo(-0.22, -0.06) // back arm
    c.moveTo(-0.04, 0.08); c.lineTo(0.16, 0.2); c.lineTo(0.12, 0.42) // front leg
    c.moveTo(-0.04, 0.08); c.lineTo(-0.18, 0.28); c.lineTo(-0.42, 0.24); c.stroke() // back leg
  },
  smile(c) {
    c.beginPath(); c.arc(0, 0, 0.42, 0, Math.PI * 2); c.stroke()
    c.beginPath(); c.arc(0, 0.02, 0.21, 0.18 * Math.PI, 0.82 * Math.PI); c.stroke()
    for (const x of [-0.14, 0.14]) { c.beginPath(); c.arc(x, -0.1, 0.04, 0, Math.PI * 2); c.fill() }
  },
  drop(c) {
    c.beginPath(); c.moveTo(0, -0.46); c.bezierCurveTo(0.12, -0.26, 0.34, -0.06, 0.34, 0.14)
    c.arc(0, 0.14, 0.34, 0, Math.PI); c.bezierCurveTo(-0.34, -0.06, -0.12, -0.26, 0, -0.46); c.stroke()
    c.font = `600 0.26px ${FONT}`; c.textAlign = 'center'; c.fillText('O', -0.05, 0.28)
    c.font = `600 0.15px ${FONT}`; c.fillText('2', 0.08, 0.32)
  },
  lungs(c) {
    c.beginPath(); c.moveTo(0, -0.46); c.lineTo(0, -0.06); c.lineTo(-0.12, 0.06); c.moveTo(0, -0.06); c.lineTo(0.12, 0.06); c.stroke()
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(s * 0.08, -0.22)
      c.bezierCurveTo(s * 0.3, -0.3, s * 0.46, 0.0, s * 0.44, 0.3); c.bezierCurveTo(s * 0.43, 0.44, s * 0.2, 0.44, s * 0.09, 0.34)
      c.lineTo(s * 0.08, -0.22); c.stroke()
    }
  },
  globe(c) {
    c.beginPath(); c.arc(0, 0, 0.42, 0, Math.PI * 2); c.stroke()
    c.save(); c.clip()
    c.beginPath(); c.ellipse(0, 0, 0.19, 0.42, 0, 0, Math.PI * 2); c.moveTo(0, -0.42); c.lineTo(0, 0.42)
    for (const y of [-0.2, 0, 0.2]) { c.moveTo(-0.42, y); c.lineTo(0.42, y) }
    c.stroke(); c.restore()
  },
  whatsapp(c) {
    c.save(); c.fillStyle = '#25d366'; c.beginPath(); c.arc(0, 0, 0.5, 0, Math.PI * 2); c.fill(); c.restore()
    c.save(); c.strokeStyle = c.fillStyle = '#ffffff'
    c.beginPath(); c.arc(0, 0, 0.32, 0.72 * Math.PI, 2.62 * Math.PI); c.lineTo(-0.36, 0.34); c.closePath(); c.stroke()
    c.beginPath(); c.moveTo(-0.13, -0.15); c.quadraticCurveTo(-0.14, 0.1, 0.13, 0.16); c.lineWidth *= 1.9; c.stroke()
    c.restore()
  },
  ce(c) {
    for (const x of [-0.22, 0.22]) { c.beginPath(); c.arc(x, 0, 0.26, 0.5 * Math.PI, 1.5 * Math.PI); c.stroke() }
    c.beginPath(); c.moveTo(0.02, 0); c.lineTo(0.2, 0); c.stroke()
  },
  fc(c) {
    c.beginPath(); c.moveTo(-0.12, -0.28); c.lineTo(-0.42, -0.28); c.lineTo(-0.42, 0.28); c.moveTo(-0.42, 0); c.lineTo(-0.2, 0); c.stroke()
    for (const r of [0.28, 0.14]) { c.beginPath(); c.arc(0.16, 0, r, 0.3 * Math.PI, 1.7 * Math.PI); c.stroke() }
  },
  recycle(c) { // three chasing arrows round a triangle
    for (let k = 0; k < 3; k++) {
      const a0 = (k * 2 * Math.PI) / 3 - Math.PI / 2 + 0.35, a1 = a0 + 1.45, r = 0.34
      c.beginPath(); c.arc(0, 0, r, a0, a1); c.stroke()
      const tip = [r * Math.cos(a1 + 0.2), r * Math.sin(a1 + 0.2)], back = a1 - 0.05
      c.beginPath(); c.moveTo(...tip)
      c.lineTo((r + 0.13) * Math.cos(back), (r + 0.13) * Math.sin(back)); c.lineTo((r - 0.13) * Math.cos(back), (r - 0.13) * Math.sin(back)); c.closePath(); c.fill()
    }
  },
  bin(c) { // crossed-out wheelie bin
    c.beginPath(); c.moveTo(-0.22, -0.26); c.lineTo(0.22, -0.26); c.moveTo(-0.26, -0.32); c.lineTo(0.26, -0.32)
    c.moveTo(-0.2, -0.26); c.lineTo(-0.15, 0.3); c.lineTo(0.15, 0.3); c.lineTo(0.2, -0.26)
    c.moveTo(-0.38, -0.42); c.lineTo(0.38, 0.4); c.moveTo(0.38, -0.42); c.lineTo(-0.38, 0.4); c.stroke()
    c.beginPath(); c.arc(-0.12, 0.34, 0.05, 0, Math.PI * 2); c.arc(0.12, 0.34, 0.05, 0, Math.PI * 2); c.fill()
  },
}
function icon(ctx, name, x, y, s, width = 0.075) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s)
  ctx.lineWidth = width; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = INK
  ICONS[name](ctx); ctx.restore()
}

const FEATURES = [['heart', 'Heart', 'Health'], ['moon', 'Sleep', 'Insights'], ['runner', 'Activity', 'Tracking'],
  ['smile', 'Mood', 'Tracking'], ['drop', 'Blood', 'Oxygen'], ['lungs', 'Respiratory', 'Rate']]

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
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
function ground(ctx, w, h, lift = 0.07) { // black card, a touch lighter in the middle
  const g = ctx.createRadialGradient(w * 0.5, h * 0.45, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.75)
  g.addColorStop(0, `rgb(${30 + lift * 100},${30 + lift * 100},${31 + lift * 100})`); g.addColorStop(1, '#070707')
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h)
}
function lockup(ctx, cx, y, w, tagSize, gap) { // wordmark with the tagline under it
  wordmark(ctx, cx - w / 2, y, w)
  ctx.fillStyle = INK; ctx.font = `400 ${tagSize}px ${FONT}`; ctx.textBaseline = 'alphabetic'
  tracked(ctx, 'OWN YOUR HEALTH', cx, y + w * (183 / 1355) + gap + tagSize * 0.72, tagSize * 0.42)
}

// lid top: lockup, the band, and the six features in two rows
function front(S, shot) {
  const c = canvas(S, S), ctx = c.getContext('2d'); ctx.scale(S / 720, S / 720)
  ground(ctx, 720, 720)
  corner(ctx); swoosh(ctx, 353, 353, 352, 13, 6, -0.02 * Math.PI, 0.2 * Math.PI) // the lid's right sweep stops above the features
  if (shot) fit(ctx, shot, 150, 150, 450, 420) // where the print has its band photo
  lockup(ctx, 426, 45, 452, 22, 12)
  ctx.strokeStyle = DIM; ctx.lineWidth = 1.4
  ctx.beginPath(); ctx.moveTo(95, 635); ctx.lineTo(625, 635)
  for (const x of [257, 445]) { ctx.moveTo(x, 587); ctx.lineTo(x, 622); ctx.moveTo(x, 647); ctx.lineTo(x, 682) }
  ctx.stroke()
  ctx.font = `500 13px ${FONT}`; ctx.textBaseline = 'middle'
  FEATURES.forEach(([name, a, b], i) => {
    const col = i % 3, y = i < 3 ? 606 : 665, ix = [128, 317, 502][col], tx = [170, 362, 542][col]
    icon(ctx, name, ix, y, 34)
    ctx.fillStyle = INK; ctx.textAlign = 'left'
    ctx.fillText(a.toUpperCase(), tx, y - 8, 90); ctx.fillText(b.toUpperCase(), tx, y + 8, 90)
  })
  return c
}

// tray top: lockup over the cut-out, which gets a fine rim. hole: [x, y, w, h] in the 720 square
function inside(S, hole) {
  const c = canvas(S, S), ctx = c.getContext('2d'); ctx.scale(S / 720, S / 720)
  ground(ctx, 720, 720, 0.05)
  corner(ctx); corner(ctx, true)
  lockup(ctx, 402, 122, 392, 20, 14)
  const [x, y, w, h] = hole
  ctx.strokeStyle = 'rgba(230,230,230,0.35)'; ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.roundRect(x - 3, y - 3, w + 6, h + 6, 12); ctx.stroke()
  return c
}

// lid sides: the wordmark alone
function side(S) {
  const h = Math.round((S * 82) / 272), c = canvas(S, h), ctx = c.getContext('2d'); ctx.scale(S / 272, h / 82)
  const g = ctx.createLinearGradient(0, 0, 0, 82); g.addColorStop(0, '#1a1a1b'); g.addColorStop(1, '#0b0b0c')
  ctx.fillStyle = g; ctx.fillRect(0, 0, 272, 82)
  wordmark(ctx, 75, 31, 130)
  return c
}

// base: square, the 319 x 282 artwork centred on it with black above and below
function back(S, qr) {
  const c = canvas(S, S), ctx = c.getContext('2d'), k = S / 319
  ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, S, S)
  ctx.translate(0, (S - 282 * k) / 2); ctx.scale(k, k)
  ground(ctx, 319, 282, 0.04)
  lockup(ctx, 162, 8, 139, 7.5, 4.5)
  ctx.strokeStyle = DIM; ctx.lineWidth = 0.6
  ctx.beginPath(); ctx.moveTo(23, 109); ctx.lineTo(303, 109); ctx.moveTo(17, 172); ctx.lineTo(302, 172)
  for (const x of [114, 215]) { ctx.moveTo(x, 60); ctx.lineTo(x, 103); ctx.moveTo(x, 117); ctx.lineTo(x, 160) }
  ctx.moveTo(116, 183); ctx.lineTo(116, 243); ctx.moveTo(28, 267); ctx.lineTo(82, 267); ctx.moveTo(255, 267); ctx.lineTo(297, 267)
  ctx.stroke()
  ctx.font = `500 9.6px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  FEATURES.forEach(([name, a, b], i) => {
    const x = [63, 164, 267][i % 3], y = i < 3 ? 68 : 127
    icon(ctx, name, x, y, 21, 0.08)
    ctx.fillStyle = INK; ctx.fillText(a, x, y + 21); ctx.fillText(b, x, y + 31)
  })
  if (qr) { ctx.imageSmoothingEnabled = false; ctx.drawImage(qr, 27, 180, 70, 67) }
  ctx.strokeStyle = '#9a9a9a'; ctx.lineWidth = 0.8
  ctx.beginPath(); ctx.roundRect(133, 181, 173, 28, 14); ctx.roundRect(133, 218, 173, 28, 14); ctx.stroke()
  icon(ctx, 'whatsapp', 153, 195, 21, 0.09); icon(ctx, 'globe', 150, 232, 18, 0.075)
  ctx.fillStyle = INK; ctx.font = `600 14.5px ${FONT}`; ctx.fillText('+1 213 951 1902', 233, 195.5, 124)
  ctx.font = `500 14px ${FONT}`; ctx.fillText('rovegroup.co', 236, 232, 124)
  icon(ctx, 'ce', 114, 267, 20, 0.1); icon(ctx, 'fc', 149, 267, 20, 0.1); icon(ctx, 'recycle', 178, 267, 20, 0.11); icon(ctx, 'bin', 217, 267, 18, 0.08)
  return c
}

// the QR from the printed base, snapped to black and white so it scales with hard edges
async function qrCode(url) {
  const img = new Image(); img.src = url; await img.decode()
  const c = canvas(70, 67), ctx = c.getContext('2d')
  ctx.drawImage(img, 27, 180, 70, 67, 0, 0, 70, 67)
  const d = ctx.getImageData(0, 0, 70, 67)
  for (let i = 0; i < d.data.length; i += 4) { const v = d.data[i] + d.data[i + 1] + d.data[i + 2] > 380 ? 240 : 10; d.data[i] = d.data[i + 1] = d.data[i + 2] = v }
  ctx.putImageData(d, 0, 0)
  return c
}

// size: canvas edge in px; shot: a picture of the band for the lid; hole: the tray's cut-out in the 720 square
export async function boxArt({ size, shot, hole }) {
  await Promise.all(['400', '500', '600'].map((w) => document.fonts.load(`${w} 20px Archivo`).catch(() => {})))
  const qr = await qrCode('assets/back.png').catch(() => null)
  return { front: front(size, shot), inside: inside(size, hole), side: side(size), back: back(size, qr) }
}
