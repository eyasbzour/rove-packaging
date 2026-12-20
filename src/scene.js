// The ROVE box and band as real 3D models, opened by scrolling.
// Units are millimetres. The box art on the lid and tray is the original artwork, unchanged.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Vector3,
  BoxGeometry, PlaneGeometry, ShapeGeometry, ExtrudeGeometry, BufferGeometry, Float32BufferAttribute,
  Shape, Path, CatmullRomCurve3, MeshStandardMaterial, MeshPhysicalMaterial, ShadowMaterial, MeshBasicMaterial,
  DirectionalLight, HemisphereLight, PMREMGenerator, TextureLoader, CanvasTexture,
  SRGBColorSpace, RepeatWrapping, ACESFilmicToneMapping, VSMShadowMap, BackSide, DoubleSide, MathUtils,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const LID = { w: 120, h: 35, wall: 1.6 }
const TRAY = { w: 116, h: 30 }
// the cut-out printed in the tray artwork (inside.png), measured in mm on the 116 mm tray top
const CUT = { x: 2.2, z: 2.05, w: 56.8, d: 34.5, floor: 9 }

export async function createScene(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.outputColorSpace = SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = VSMShadowMap

  const scene = new Scene()
  const pmrem = new PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.55

  const camera = new PerspectiveCamera(28, 1, 10, 4000)

  scene.add(new HemisphereLight(0xffffff, 0x101012, 0.35))
  const key = new DirectionalLight(0xffffff, 2.4)
  key.position.set(-70, 420, 140)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -170, right: 170, top: 170, bottom: -170, near: 50, far: 900 })
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.6
  key.shadow.radius = 10
  key.shadow.blurSamples = 20
  scene.add(key)
  const rim = new DirectionalLight(0xdfe6ff, 1.1)
  rim.position.set(260, 120, -240)
  scene.add(rim)

  const floor = new Mesh(new PlaneGeometry(900, 900), new ShadowMaterial({ opacity: 0.42 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)

  // ---- textures
  const loader = new TextureLoader()
  const aniso = renderer.capabilities.getMaxAnisotropy()
  const load = (url) => new Promise((ok, no) => loader.load(url, (t) => { t.colorSpace = SRGBColorSpace; t.anisotropy = aniso; ok(t) }, undefined, no))
  const [frontTex, sideTex, insideTex] = await Promise.all(['assets/front.png', 'assets/side-lying.png', 'assets/inside.png'].map(load))
  const art = (map, extra = {}) => new MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.32, roughness: 0.42, metalness: 0, ...extra })
  const hidden = new MeshBasicMaterial({ visible: false })
  const board = new MeshStandardMaterial({ color: 0x141416, roughness: 0.55 })
  const felt = new MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.95, side: BackSide })
  const recess = new MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.9, side: BackSide })

  // ---- the tray: dark board, its top is the inside artwork with the pod cut-out opened up
  const tray = new Group()
  const trayBody = new Mesh(new BoxGeometry(TRAY.w, TRAY.h, TRAY.w), [board, board, hidden, board, board, board])
  trayBody.position.y = TRAY.h / 2
  const half = TRAY.w / 2
  const top = new Shape().moveTo(-half, -half).lineTo(half, -half).lineTo(half, half).lineTo(-half, half).lineTo(-half, -half)
  top.holes.push(roundedRect(new Path(), CUT.x, -CUT.z, CUT.w, CUT.d, 2.5))
  const topGeo = new ShapeGeometry(top, 12)
  const p = topGeo.attributes.position, uv = topGeo.attributes.uv
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / TRAY.w + 0.5, p.getY(i) / TRAY.w + 0.5)
  const trayTop = new Mesh(topGeo, art(insideTex))
  trayTop.rotation.x = -Math.PI / 2
  trayTop.position.y = TRAY.h + 0.01
  const cavity = new Mesh(new BoxGeometry(CUT.w, TRAY.h - CUT.floor, CUT.d), [recess, recess, hidden, felt, recess, recess])
  cavity.position.set(CUT.x, CUT.floor + (TRAY.h - CUT.floor) / 2 + 0.02, CUT.z)
  for (const m of [trayBody, trayTop]) { m.castShadow = true; m.receiveShadow = true }
  cavity.receiveShadow = true
  tray.add(trayBody, trayTop, cavity)
  scene.add(tray)

  // ---- the lid: a hollow shell, front artwork on top, the ROVE side panel on all four sides
  const lid = new Group()
  const side = art(sideTex)
  const lidOuter = new Mesh(new BoxGeometry(LID.w, LID.h, LID.w), [side, side, art(frontTex), hidden, side, side])
  lidOuter.position.y = LID.h / 2
  const inW = LID.w - LID.wall * 2
  const lidInner = new Mesh(new BoxGeometry(inW, LID.h - LID.wall, inW), [felt, felt, felt, hidden, felt, felt])
  lidInner.position.y = (LID.h - LID.wall) / 2
  const lip = new Shape().moveTo(-60, -60).lineTo(60, -60).lineTo(60, 60).lineTo(-60, 60).lineTo(-60, -60)
  lip.holes.push(roundedRect(new Path(), 0, 0, inW, inW, 0.01))
  const lidLip = new Mesh(new ShapeGeometry(lip), board)
  lidLip.rotation.x = Math.PI / 2
  lidOuter.castShadow = true; lidOuter.receiveShadow = true
  lid.add(lidOuter, lidInner, lidLip)
  scene.add(lid)

  // ---- the band
  const band = await buildBand()
  scene.add(band.group)

  // ---- what scroll progress does
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const lerp = MathUtils.lerp
  const seg = (q, a, b) => clamp((q - a) / (b - a))
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
  const out = (t) => 1 - Math.pow(1 - t, 3)
  const backOut = (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2)

  const target = new Vector3()
  let W = 1, H = 1, narrow = false
  const anchors = { lid: new Vector3(), band: new Vector3(), tray: new Vector3() }

  function resize(w, h) {
    W = w; H = h; narrow = w <= 760
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    // move the scene off-centre: right of the copy on wide screens, above it on phones
    if (narrow) camera.setViewOffset(w, h, 0, h * 0.11, w, h)
    else camera.setViewOffset(w, h, -w * 0.12, 0, w, h)
    camera.updateProjectionMatrix()
  }

  function render(q) {
    const lift = ease(seg(q, 0.1, 0.4))
    const look = ease(seg(q, 0.4, 0.52)) * (1 - ease(seg(q, 0.58, 0.68)))
    const pull = seg(q, 0.6, 0.8)
    const pop = 0.04 * out(seg(pull, 0, 0.2)) + 0.96 * backOut(seg(pull, 0.2, 1))
    const rise = out(seg(pull, 0.28, 0.85))   // unfold and turn, once clear of the cut-out
    const all = out(seg(q, 0.86, 0.96))

    // lid lifts and turns a little
    const tw = lift * (1 - 0.3 * look)
    lid.position.set(0, lerp(0, 150, lift) + 22 * rise + 6 * all, 0)
    lid.rotation.set(MathUtils.degToRad(-4 * tw), MathUtils.degToRad(6 * tw), MathUtils.degToRad(3 * tw))

    // band unfolds as it leaves the cut-out, then turns toward the camera
    band.setOpen(rise)
    band.group.position.set(lerp(CUT.x, 0, rise), lerp(1.2, 78, pop), lerp(CUT.z, 0, rise))
    band.group.scale.setScalar(lerp(1, 1.3, rise))
    band.group.rotation.set(MathUtils.degToRad(lerp(0, 16, rise)), MathUtils.degToRad(lerp(0, 34, rise) - 8 * all), 0)
    band.group.visible = lift > 0.02

    // camera: a slow orbit the whole way down, leaning in over the tray in the middle
    const az = MathUtils.degToRad(lerp(28, 46, ease(q)) - 6 * look)
    const el = MathUtils.degToRad(lerp(30, 24, lift) + 20 * look - 2 * all)
    const fit = narrow ? 1.75 * Math.max(1, 0.62 / camera.aspect) : Math.max(1, 1.25 / camera.aspect)
    const dist = (lerp(520, 680, lift) - 40 * look + 30 * all) * fit
    target.set(0, lerp(20, 92, lift) - 10 * look + 10 * rise + 4 * all, 0)
    camera.position.set(target.x + dist * Math.cos(el) * Math.sin(az), target.y + dist * Math.sin(el), target.z + dist * Math.cos(el) * Math.cos(az))
    camera.lookAt(target)

    renderer.render(scene, camera)

    // screen points for the part labels
    const toScreen = (v) => { v.project(camera); return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H } }
    lid.updateMatrixWorld()
    band.group.updateMatrixWorld()
    return {
      all,
      lid: toScreen(anchors.lid.set(LID.w / 2, LID.h * 0.5, 10).applyMatrix4(lid.matrixWorld)),
      band: toScreen(band.keeperWorld(anchors.band)),
      tray: toScreen(anchors.tray.set(TRAY.w / 2, TRAY.h * 0.5, 10)),
      lidFront: toScreen(new Vector3(-10, LID.h * 0.5, LID.w / 2).applyMatrix4(lid.matrixWorld)),
      bandFront: toScreen(band.sideWorld(new Vector3())),
      trayFront: toScreen(new Vector3(-12, TRAY.h * 0.5, TRAY.w / 2)),
    }
  }

  return { resize, render }
}

function roundedRect(path, cx, cy, w, h, r) {
  const x = cx - w / 2, y = cy - h / 2
  path.moveTo(x + r, y)
  path.lineTo(x + w - r, y); path.quadraticCurveTo(x + w, y, x + w, y + r)
  path.lineTo(x + w, y + h - r); path.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  path.lineTo(x + r, y + h); path.quadraticCurveTo(x, y + h, x, y + h - r)
  path.lineTo(x, y + r); path.quadraticCurveTo(x, y, x + r, y)
  return path
}

// ---------------------------------------------------------------- band
// A woven loop strap through a metal pod, with a sliding keeper. The loop lies along x;
// the strap is 26 mm wide along z. It can fold flat to sit in the tray and open to a wrist loop.
async function buildBand() {
  const group = new Group()
  const STRAP_W = 25, STRAP_T = 2.2, TOP = 26.5

  const loopPts = [
    [-24, TOP], [-12, TOP + 0.3], [0, TOP + 0.4], [12, TOP + 0.3], [24, TOP],
    [32.5, 16], [35, 1], [31, -15], [19, -24.5], [0, -27.5], [-19, -24.5], [-31, -15], [-35, 1], [-32.5, 16],
  ]
  const fold = ([x, y], f) => {
    const kx = MathUtils.lerp(0.2, 1, f), ky = MathUtils.lerp(0.42, 1, f), kb = MathUtils.lerp(0.12, 1, f)
    const X = Math.abs(x) > 24 ? Math.sign(x) * (24 + (Math.abs(x) - 24) * kx) : x
    const Y = y >= TOP ? y : y >= 0 ? TOP - (TOP - y) * ky : TOP - TOP * ky + y * kb
    return new Vector3(X, Y, 0)
  }
  const curveAt = (f) => new CatmullRomCurve3(loopPts.map((pt) => fold(pt, f)), true, 'centripetal')
  const N = 320
  const sweep = (curve) => {
    // a flat strap with a rectangular section, built along the curve
    const pts = curve.getSpacedPoints(N)
    const pos = [], nrm = []
    const Z = new Vector3(0, 0, 1)
    const frame = (i) => {
      const t = curve.getTangentAt(i / N).normalize()
      const n = new Vector3().crossVectors(Z, t).normalize() // the loop runs clockwise, so Z × t points outward
      return n
    }
    for (let i = 0; i <= N; i++) {
      const c = pts[i % N], n = frame(i % N)
      const o = c.clone().addScaledVector(n, STRAP_T / 2), inn = c.clone().addScaledVector(n, -STRAP_T / 2)
      const zs = [STRAP_W / 2, -STRAP_W / 2]
      // order per ring: outer+z, outer-z, inner-z, inner+z
      for (const [v, z] of [[o, zs[0]], [o, zs[1]], [inn, zs[1]], [inn, zs[0]]]) pos.push(v.x, v.y, z)
      nrm.push(n.x, n.y, n.z)
    }
    return { pos, nrm }
  }

  // index and uv layout is shared by both shapes, so the fold can be a morph
  const open = sweep(curveAt(1)), flat = sweep(curveAt(0))
  const len = curveAt(1).getLength()
  const idx = [], uvs = []
  const positions = [], morph = []
  // four faces, each its own vertex strip so normals stay sharp at the edges
  const faces = [[0, 1, 'outer'], [1, 2, 'edge'], [2, 3, 'inner'], [3, 0, 'edge']]
  let base = 0
  for (const [a, b, kind] of faces) {
    for (let i = 0; i <= N; i++) {
      for (const k of [a, b]) {
        const j = (i * 4 + k) * 3
        positions.push(open.pos[j], open.pos[j + 1], open.pos[j + 2])
        morph.push(flat.pos[j], flat.pos[j + 1], flat.pos[j + 2])
        const u = (i / N) * len / 26
        uvs.push(u, kind === 'edge' ? 0.5 : k === a ? (kind === 'outer' ? 1 : 0) : (kind === 'outer' ? 0 : 1))
      }
      if (i < N) {
        const s = base + i * 2
        if (kind === 'inner' || (kind === 'edge' && a === 1)) idx.push(s, s + 2, s + 1, s + 1, s + 2, s + 3)
        else idx.push(s, s + 1, s + 2, s + 1, s + 3, s + 2)
      }
    }
    base += (N + 1) * 2
  }
  const strapGeo = new BufferGeometry()
  strapGeo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  strapGeo.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  strapGeo.setIndex(idx)
  strapGeo.morphAttributes.position = [new Float32BufferAttribute(morph.map((v, i) => v - positions[i]), 3)]
  strapGeo.morphTargetsRelative = true
  strapGeo.computeVertexNormals()
  // normals for the folded shape, so light follows the fold
  const flatGeo = strapGeo.clone(); flatGeo.morphAttributes = {}
  flatGeo.setAttribute('position', new Float32BufferAttribute(morph, 3)); flatGeo.computeVertexNormals()
  const openN = strapGeo.attributes.normal.array, flatN = flatGeo.attributes.normal.array
  strapGeo.morphAttributes.normal = [new Float32BufferAttribute(Array.from(flatN, (v, i) => v - openN[i]), 3)]

  const weave = wovenTexture()
  const strapMat = new MeshStandardMaterial({ map: weave.color, bumpMap: weave.bump, bumpScale: 3, roughness: 0.86, metalness: 0, side: DoubleSide })
  const strap = new Mesh(strapGeo, strapMat)
  strap.castShadow = true; strap.receiveShadow = true
  strap.morphTargetInfluences = [1]
  group.add(strap)

  // the pod: polished frame around the strap, a dark body underneath, the R on the wide end
  const chrome = new MeshPhysicalMaterial({ color: 0x9a9da3, metalness: 1, roughness: 0.16, clearcoat: 0.6, clearcoatRoughness: 0.12 })
  const gunmetal = new MeshPhysicalMaterial({ color: 0x2c2e32, metalness: 0.9, roughness: 0.34 })
  const PL = 50, PW = 31
  const frameShape = roundedRect(new Shape(), 0, 0, PL, PW, 8)
  frameShape.holes.push(roundedRect(new Path(), -3.2, 0, 39, 24.5, 4.5))
  const frameGeo = new ExtrudeGeometry(frameShape, { depth: 2.4, bevelEnabled: true, bevelThickness: 1.1, bevelSize: 1.1, bevelSegments: 5, curveSegments: 24 })
  frameGeo.rotateX(-Math.PI / 2)
  const frame = new Mesh(frameGeo, chrome)
  frame.position.y = TOP - 0.6
  const body = new Mesh(new RoundedBoxGeometry(PL - 3, 7, PW - 3, 4, 3), gunmetal)
  body.position.y = TOP - 1.2 - 3.5
  const logo = new Mesh(new PlaneGeometry(8.5, 8.5), new MeshStandardMaterial({ map: await logoTexture(), transparent: true, metalness: 0.6, roughness: 0.25 }))
  logo.rotation.x = -Math.PI / 2
  logo.rotation.z = Math.PI / 2
  logo.position.set(PL / 2 - 4.6, frame.position.y + 3.55, 0)
  const faceShape = roundedRect(new Shape(), -3.2, 0, 39.6, 25.1, 4.6)
  const faceGeo = new ShapeGeometry(faceShape, 16)
  const fp = faceGeo.attributes.position, fu = faceGeo.attributes.uv
  for (let i = 0; i < fp.count; i++) fu.setXY(i, (fp.getX(i) + 23) / 40 * 1.55, (fp.getY(i) + 12.6) / 25.2 * 0.86 + 0.07)
  faceGeo.rotateX(-Math.PI / 2)
  const face = new Mesh(faceGeo, new MeshStandardMaterial({ map: weave.face, bumpMap: weave.faceBump, bumpScale: 3, roughness: 0.78 }))
  face.position.y = TOP + STRAP_T / 2 + 0.55
  face.receiveShadow = true
  for (const m of [frame, body]) { m.castShadow = true; m.receiveShadow = true }
  const pod = new Group()
  pod.add(frame, body, logo, face)
  group.add(pod)

  // the keeper, a metal slider on the strap
  const keeper = new Mesh(new RoundedBoxGeometry(6, 6.4, STRAP_W + 4, 3, 1.6), chrome)
  keeper.castShadow = true
  group.add(keeper)
  const openCurve = curveAt(1), flatCurve = curveAt(0)
  const KT = 0.34 // where along the loop the keeper sits
  const kOpen = openCurve.getPointAt(KT), kFlat = flatCurve.getPointAt(KT)
  const tOpen = openCurve.getTangentAt(KT), tFlat = flatCurve.getTangentAt(KT)

  let openness = 1
  function setOpen(f) {
    openness = f
    strap.morphTargetInfluences[0] = 1 - f
    keeper.position.lerpVectors(kFlat, kOpen, f)
    const t = new Vector3().lerpVectors(tFlat, tOpen, f)
    keeper.rotation.z = Math.atan2(t.y, t.x)
  }
  setOpen(1)
  return {
    group,
    setOpen,
    keeperWorld: (v) => v.copy(keeper.position).add(new Vector3(3, 0, STRAP_W / 2)).applyMatrix4(group.matrixWorld),
    sideWorld: (v) => v.set(-36, -4, STRAP_W / 2).applyMatrix4(group.matrixWorld),
  }
}

// woven fabric: ribs across the strap, a lighter stitched edge along both sides
function wovenTexture() {
  const W = 512, H = 128
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const b = document.createElement('canvas'); b.width = W; b.height = H
  const g = c.getContext('2d'), h = b.getContext('2d')
  g.fillStyle = '#111113'; g.fillRect(0, 0, W, H)
  h.fillStyle = '#000'; h.fillRect(0, 0, W, H)
  const ribs = 64
  for (let i = 0; i < ribs; i++) {
    const x = (i / ribs) * W, w = W / ribs
    const grad = g.createLinearGradient(x, 0, x + w, 0)
    grad.addColorStop(0, '#101012'); grad.addColorStop(0.5, '#4b4c51'); grad.addColorStop(1, '#101012')
    g.fillStyle = grad; g.fillRect(x, 0, w, H)
    const bg = h.createLinearGradient(x, 0, x + w, 0)
    bg.addColorStop(0, '#000'); bg.addColorStop(0.5, '#fff'); bg.addColorStop(1, '#000')
    h.fillStyle = bg; h.fillRect(x, 0, w, H)
  }
  // fine cross threads
  for (let y = 0; y < H; y += 3) {
    g.fillStyle = `rgba(255,255,255,${0.025 + Math.random() * 0.03})`; g.fillRect(0, y, W, 1)
    h.fillStyle = 'rgba(0,0,0,0.25)'; h.fillRect(0, y, W, 1)
  }
  // edge binding
  for (const y of [0, H - 9]) {
    g.fillStyle = '#4a4b4f'; g.fillRect(0, y, W, 9)
    for (let x = 0; x < W; x += 8) { g.fillStyle = '#8d8e93'; g.fillRect(x, y + 3, 5, 3) }
    h.fillStyle = '#888'; h.fillRect(0, y, W, 9)
  }
  // the pod face: the same weave, without the binding, a touch brighter where the light catches it
  const fc = document.createElement('canvas'); fc.width = 512; fc.height = 128
  const f = fc.getContext('2d')
  f.drawImage(c, 0, 9, W, H - 18, 0, 0, 512, 128)
  f.fillStyle = 'rgba(255,255,255,0.06)'; f.fillRect(0, 0, 512, 128)
  const fb = document.createElement('canvas'); fb.width = 512; fb.height = 128
  fb.getContext('2d').drawImage(b, 0, 9, W, H - 18, 0, 0, 512, 128)
  const color = new CanvasTexture(c), bump = new CanvasTexture(b), face = new CanvasTexture(fc), faceBump = new CanvasTexture(fb)
  color.colorSpace = face.colorSpace = SRGBColorSpace
  for (const t of [color, bump, face, faceBump]) { t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8 }
  return { color, bump, face, faceBump }
}

async function logoTexture() {
  try { await document.fonts.load('italic 700 200px Archivo') } catch {}
  const c = document.createElement('canvas'); c.width = c.height = 256
  const g = c.getContext('2d')
  const grad = g.createLinearGradient(0, 40, 0, 220)
  grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.55, '#b9bcc2'); grad.addColorStop(1, '#eef0f3')
  g.fillStyle = grad
  g.font = 'italic 700 220px Archivo, system-ui, sans-serif'
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText('R', 128, 140)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

