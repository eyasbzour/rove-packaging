/* An exploded unboxing in CSS 3D, dressed only in the box's own artwork:
   lid on top (front panel), the band floating, the open base below with the tray in it (inside panel). */
// mm: the lid's footprint is the ground square; base, tray and rim sit inside it (sizes as BOX in src/boxart.js)
const LID = 109.8, LID_H = 51, BASE = 104.3, BASE_H = 48.5, TRAY = [100.2, 99.5], WALL = 1.9, RECESS = 5
function explode(stage, { S = 2.2, lidZ = 150, bandZ = 88, x = 0, y = 0 } = {}) {
  const camera = document.createElement('div')
  camera.className = 'x-camera'
  const ground = document.createElement('div')
  ground.className = 'x-ground'
  ground.style.transform = `translate(${x}px, ${y}px) rotateX(58deg) rotateZ(40deg)`
  camera.appendChild(ground)
  stage.appendChild(camera)

  const mid = LID / 2
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  function face(parent, { U, V, O, w, h, img, bg, cls = '' }) {
    const el = document.createElement('div')
    el.className = 'x-f ' + cls
    el.style.width = w * S + 'px'; el.style.height = h * S + 'px'
    if (bg) el.style.background = bg
    if (img) el.style.background = `url(${img}) center / 100% 100% no-repeat`
    const N = cross(U, V)
    el.style.transform = `matrix3d(${[...U, 0, ...V, 0, ...N, 0, ...O.map((v) => v * S), 1].join(',')})`
    parent.appendChild(el)
    return el
  }
  function group(parent, transform) {
    const g = document.createElement('div')
    g.className = 'x-g'
    g.style.transform = transform
    parent.appendChild(g)
    return g
  }
  function block(parent, [x0, y0, z0], [w, d, h], f) {
    const out = {}
    const put = (k, spec) => { if (f[k]) out[k] = face(parent, { ...spec, ...f[k] }) }
    put('top', { U: [1, 0, 0], V: [0, 1, 0], O: [x0, y0, z0 + h], w, h: d })
    put('south', { U: [1, 0, 0], V: [0, 0, -1], O: [x0, y0 + d, z0 + h], w, h })
    put('east', { U: [0, -1, 0], V: [0, 0, -1], O: [x0 + w, y0 + d, z0 + h], w: d, h })
    return out
  }
  const blurPlane = (z, w, d, alpha, blur) => {
    const el = face(ground, { U: [1, 0, 0], V: [0, 1, 0], O: [mid - w / 2, mid - d / 2, z], w, h: d, cls: 'x-flat' })
    el.style.background = `radial-gradient(closest-side, rgba(0,0,0,${alpha}), rgba(0,0,0,0))`
    el.style.filter = `blur(${blur}px)`
  }

  // floor shadow, then the base with the tray sunk in it: black outside, the tray's top is the inside panel
  blurPlane(0, 150, 150, 0.9, 16)
  const b0 = (LID - BASE) / 2, inner = BASE - 2 * WALL, trayZ = BASE_H - RECESS
  const tray = block(ground, [b0, b0, 0], [BASE, BASE, BASE_H], {
    south: { bg: 'linear-gradient(#232325, #0b0b0c)' },
    east: { bg: 'linear-gradient(#141416, #060607)' },
  })
  face(ground, { U: [1, 0, 0], V: [0, 1, 0], O: [mid - TRAY[0] / 2, mid - TRAY[1] / 2, trayZ], w: TRAY[0], h: TRAY[1], img: 'assets/x-inside.jpg' })
  face(ground, { U: [1, 0, 0], V: [0, 0, -1], O: [b0 + WALL, b0 + WALL, BASE_H], w: inner, h: RECESS, bg: '#101012' }) // the far walls' insides
  face(ground, { U: [0, -1, 0], V: [0, 0, -1], O: [b0 + WALL, b0 + WALL + inner, BASE_H], w: inner, h: RECESS, bg: '#18181a' })
  const rim = face(ground, { U: [1, 0, 0], V: [0, 1, 0], O: [b0, b0, BASE_H], w: BASE, h: BASE })
  rim.style.border = `${WALL * S}px solid #47474c`
  blurPlane(trayZ + 0.3, 90, 70, 0.6, 12) // the band's shadow on the tray

  // the lid, lifted straight up: square over the tray, so the guides meet its corners
  const lid = group(ground, `translate3d(0, 0, ${lidZ * S}px)`)
  const lidEls = block(lid, [0, 0, 0], [LID, LID, LID_H], {
    top: { img: 'assets/x-front.jpg' },
    south: { img: 'assets/x-side.png' },
    east: { img: 'assets/x-side.png' },
  })
  lidEls.east.style.filter = 'brightness(0.55)'
  lidEls.south.style.filter = 'brightness(0.9)'
  const sheen = document.createElement('div')
  sheen.className = 'x-sheen'
  lidEls.top.appendChild(sheen)

  // dashed guides from the base's corners to the lid
  const b1 = b0 + BASE
  for (const [gx, gy] of [[b1, b1], [b0, b1], [b1, b0]]) {
    face(ground, { U: [0.64, -0.77, 0], V: [0, 0, -1], O: [gx, gy, lidZ - 2], w: 0.45, h: lidZ - 3 - BASE_H, cls: 'x-guide' })
  }

  // a marker where the band floats; the band itself is a render of the 3D model (x-* files: exported from src/boxart.js and src/band.js), facing the camera
  const mark = face(ground, { U: [1, 0, 0], V: [0, 1, 0], O: [mid, mid, bandZ], w: 0.1, h: 0.1 })
  const band = document.createElement('img')
  band.src = 'assets/x-band.webp'
  band.className = 'x-band'
  stage.appendChild(band)
  return new Promise((done) => requestAnimationFrame(() => {
    const s = stage.getBoundingClientRect(), m = mark.getBoundingClientRect()
    const w = LID * S * 0.9 // fits between the lifted lid and the tray
    band.style.width = w + 'px'
    band.style.height = w * 376 / 366 + 'px'
    band.style.left = m.left - s.left - w / 2 + 'px'
    band.style.top = m.top - s.top - (w * 376 / 366) / 2 + 'px'
    done({ lid: lidEls, tray, band })
  }))
}
