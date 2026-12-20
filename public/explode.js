/* An exploded unboxing in CSS 3D, dressed only in the box's own artwork:
   lid on top (front panel), the band floating, the tray below (inside panel). */
function explode(stage, { S = 2.2, lidZ = 150, bandZ = 88, trayH = 30, x = 0, y = 0 } = {}) {
  const camera = document.createElement('div')
  camera.className = 'x-camera'
  const ground = document.createElement('div')
  ground.className = 'x-ground'
  ground.style.transform = `translate(${x}px, ${y}px) rotateX(58deg) rotateZ(40deg)`
  camera.appendChild(ground)
  stage.appendChild(camera)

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
    const el = face(ground, { U: [1, 0, 0], V: [0, 1, 0], O: [60 - w / 2, 60 - d / 2, z], w, h: d, cls: 'x-flat' })
    el.style.background = `radial-gradient(closest-side, rgba(0,0,0,${alpha}), rgba(0,0,0,0))`
    el.style.filter = `blur(${blur}px)`
  }

  // floor shadow, then the tray: black outside, its top is the inside panel
  blurPlane(0, 160, 160, 0.9, 16)
  const tray = block(ground, [1.5, 1.5, 0], [117, 117, trayH], {
    top: { img: 'assets/x-inside.jpg' },
    south: { bg: 'linear-gradient(#232325, #0b0b0c)' },
    east: { bg: 'linear-gradient(#141416, #060607)' },
  })
  tray.south.style.boxShadow = 'inset 0 1px 0 #ffffff26'
  blurPlane(trayH + 0.3, 90, 70, 0.6, 12) // the band's shadow on the tray

  // the lid, lifted and a little turned
  const lid = group(ground, `translate3d(${60 * S}px, ${60 * S}px, ${lidZ * S}px) rotateZ(-6deg) rotateX(4deg) rotateY(-3deg) translate3d(${-60 * S}px, ${-60 * S}px, 0)`)
  const lidEls = block(lid, [0, 0, 0], [120, 120, 35], {
    top: { img: 'assets/x-front.jpg' },
    south: { img: 'assets/x-side.png' },
    east: { img: 'assets/x-side.png' },
  })
  lidEls.east.style.filter = 'brightness(0.55)'
  lidEls.south.style.filter = 'brightness(0.9)'
  const sheen = document.createElement('div')
  sheen.className = 'x-sheen'
  lidEls.top.appendChild(sheen)

  // dashed guides from the tray's corners to the lid
  for (const [gx, gy] of [[118.5, 118.5], [1.5, 118.5], [118.5, 1.5]]) {
    const el = face(ground, { U: [0.64, -0.77, 0], V: [0, 0, -1], O: [gx, gy, lidZ - 2], w: 0.45, h: lidZ - 3 - trayH, cls: 'x-guide' })
  }

  // a marker where the band floats; the band itself is a render of the 3D model (x-* files: exported from src/boxart.js and src/band.js), facing the camera
  const mark = face(ground, { U: [1, 0, 0], V: [0, 1, 0], O: [60, 60, bandZ], w: 0.1, h: 0.1 })
  const band = document.createElement('img')
  band.src = 'assets/x-band.webp'
  band.className = 'x-band'
  stage.appendChild(band)
  return new Promise((done) => requestAnimationFrame(() => {
    const s = stage.getBoundingClientRect(), m = mark.getBoundingClientRect()
    const w = 120 * S * 0.82 // fits between the lifted lid and the tray
    band.style.width = w + 'px'
    band.style.height = w * 376 / 366 + 'px'
    band.style.left = m.left - s.left - w / 2 + 'px'
    band.style.top = m.top - s.top - (w * 376 / 366) / 2 + 'px'
    done({ lid: lidEls, tray, band })
  }))
}
