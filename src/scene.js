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
import { buildBand } from './band.js'

const LID = { w: 120, h: 35, wall: 1.6 }
const TRAY = { w: 116, h: 30 }
// the cut-out printed in the tray artwork (inside.png), measured in mm on the 116 mm tray top
const CLOSE = (() => { const v = new URLSearchParams(location.search).get('closeup'); if (!v) return null; const [a, e, d] = v.split(',').map(Number); return [MathUtils.degToRad(a), MathUtils.degToRad(e), d] })()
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
  const band = await buildBand(aniso)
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
    if (CLOSE) { // ?closeup=az,el,dist : inspect the band on its own
      const [a, e, d] = CLOSE
      band.group.updateMatrixWorld()
      const c = new Vector3(0, 0, 0).applyMatrix4(band.group.matrixWorld)
      camera.position.set(c.x + d * Math.cos(e) * Math.sin(a), c.y + d * Math.sin(e), c.z + d * Math.cos(e) * Math.cos(a))
      camera.lookAt(c)
    }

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
