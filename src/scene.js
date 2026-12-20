// The ROVE stage: one three.js scene behind the whole landing page, driven by a story position.
//   S 0..1 hero (closed box)   1..2 unboxing   2..3 the light   3..4 detail (drag)   4..5 the rest
// Unboxing: lid lifts, the pod's carton is pulled out of the tray, the strap springs up from the
// compartment underneath, the pod meets it, the strap threads through and curls shut.
// Units are millimetres. The box art is the original artwork.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Vector3, Quaternion, Matrix4, Euler,
  BoxGeometry, PlaneGeometry, ShapeGeometry, Shape, Path, MeshStandardMaterial, ShadowMaterial,
  MeshBasicMaterial, DirectionalLight, HemisphereLight, PMREMGenerator, TextureLoader,
  SRGBColorSpace, ACESFilmicToneMapping, VSMShadowMap, BackSide, MathUtils,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildBand } from './band.js'

const LID = { w: 120, h: 35, wall: 1.6 }
const TRAY = { w: 116, h: 30 }
const CUT = { x: 2.0, z: 4.9, w: 61, d: 33.6 } // the printed cut-out on inside.jpg, mm on the tray top
const CARTON = { w: 56, d: 32, h: 11, wall: 0.9 }
const CURL_COIL = 1.6, CURL_OPEN = 0.12

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const lerp = MathUtils.lerp
const seg = (q, a, b) => clamp((q - a) / (b - a))
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const out = (t) => 1 - Math.pow(1 - t, 4)
const spring = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.exp(-6 * t) * Math.cos(9 * t)) // one overshoot, settles
const v3 = (x, y, z) => new Vector3(x, y, z)
const lerpV = (a, b, t) => a.clone().lerp(b, t)

export async function createScene(canvas, { lowPower = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(devicePixelRatio, lowPower ? 1.5 : 2))
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.outputColorSpace = SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = VSMShadowMap

  const scene = new Scene()
  const pmrem = new PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.5
  const camera = new PerspectiveCamera(26, 1, 10, 5000)

  scene.add(new HemisphereLight(0xdfe4ea, 0x0c0d0f, 0.35))
  const key = new DirectionalLight(0xffffff, 2.6)
  key.position.set(-90, 420, 160)
  key.castShadow = true
  key.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048)
  Object.assign(key.shadow.camera, { left: -200, right: 200, top: 200, bottom: -200, near: 50, far: 1000 })
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.6; key.shadow.radius = 12; key.shadow.blurSamples = 16
  scene.add(key, key.target)
  const rim = new DirectionalLight(0xd8e2ff, 1.3); rim.position.set(260, 160, -260); scene.add(rim)
  const glow = new DirectionalLight(0x3dff95, 0); glow.position.set(60, -40, 140); scene.add(glow) // the light section

  const floor = new Mesh(new PlaneGeometry(1400, 1400), new ShadowMaterial({ opacity: 0.45 }))
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true
  scene.add(floor)

  // ---- textures and materials
  const loader = new TextureLoader(), aniso = renderer.capabilities.getMaxAnisotropy()
  const load = (url) => new Promise((ok, no) => loader.load(url, (t) => { t.colorSpace = SRGBColorSpace; t.anisotropy = aniso; ok(t) }, undefined, no))
  const [frontTex, sideTex, insideTex] = await Promise.all(['assets/front.jpg', 'assets/side-lying.png', 'assets/inside.jpg'].map(load))
  const art = (map) => new MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.28, roughness: 0.42 })
  const hidden = new MeshBasicMaterial({ visible: false })
  const board = new MeshStandardMaterial({ color: 0x131315, roughness: 0.6 })
  const felt = new MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.95, side: BackSide })
  const card = new MeshStandardMaterial({ color: 0x17171a, roughness: 0.7 })

  // ---- box: tray and lid, grouped so the hero can turn them together
  const box = new Group(); scene.add(box)
  const tray = new Group(); box.add(tray)
  const trayBody = new Mesh(new BoxGeometry(TRAY.w, TRAY.h, TRAY.w), [board, board, hidden, board, board, board])
  trayBody.position.y = TRAY.h / 2
  const half = TRAY.w / 2
  const top = new Shape().moveTo(-half, -half).lineTo(half, -half).lineTo(half, half).lineTo(-half, half).lineTo(-half, -half)
  top.holes.push(roundedRect(new Path(), CUT.x, -CUT.z, CUT.w, CUT.d, 3))
  const topGeo = new ShapeGeometry(top, 12)
  const tp = topGeo.attributes.position, tuv = topGeo.attributes.uv
  for (let i = 0; i < tp.count; i++) tuv.setXY(i, tp.getX(i) / TRAY.w + 0.5, tp.getY(i) / TRAY.w + 0.5)
  const trayTop = new Mesh(topGeo, art(insideTex))
  trayTop.rotation.x = -Math.PI / 2; trayTop.position.y = TRAY.h + 0.02
  const well = new Mesh(new BoxGeometry(CUT.w, TRAY.h - 2, CUT.d), [felt, felt, hidden, felt, felt, felt])
  well.position.set(CUT.x, 2 + (TRAY.h - 2) / 2, CUT.z)
  for (const m of [trayBody, trayTop]) { m.castShadow = true; m.receiveShadow = true }
  well.receiveShadow = true
  tray.add(trayBody, trayTop, well)

  const lid = new Group(); box.add(lid)
  const side = art(sideTex)
  const lidOuter = new Mesh(new BoxGeometry(LID.w, LID.h, LID.w), [side, side, art(frontTex), hidden, side, side])
  lidOuter.position.y = LID.h / 2
  const inW = LID.w - LID.wall * 2
  const lidInner = new Mesh(new BoxGeometry(inW, LID.h - LID.wall, inW), [felt, felt, felt, hidden, felt, felt])
  lidInner.position.y = (LID.h - LID.wall) / 2
  const lip = new Shape().moveTo(-60, -60).lineTo(60, -60).lineTo(60, 60).lineTo(-60, 60).lineTo(-60, -60)
  lip.holes.push(roundedRect(new Path(), 0, 0, inW, inW, 0.01))
  const lidLip = new Mesh(new ShapeGeometry(lip), board); lidLip.rotation.x = Math.PI / 2
  lidOuter.castShadow = true; lidOuter.receiveShadow = true
  lid.add(lidOuter, lidInner, lidLip)

  // ---- the pod's carton: an open card tray with a fabric pull tab, seated in the cut-out
  const carton = new Group(); box.add(carton)
  const cw = CARTON.w, cd = CARTON.d, ch = CARTON.h, t = CARTON.wall
  const slab = (w, h, d, x, y, z) => { const m = new Mesh(new BoxGeometry(w, h, d), card); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; carton.add(m) }
  slab(cw, t, cd, 0, t / 2, 0)
  slab(cw, ch, t, 0, ch / 2, cd / 2 - t / 2); slab(cw, ch, t, 0, ch / 2, -cd / 2 + t / 2)
  slab(t, ch, cd, cw / 2 - t / 2, ch / 2, 0); slab(t, ch, cd, -cw / 2 + t / 2, ch / 2, 0)
  const tab = new Mesh(new BoxGeometry(14, 0.6, 7), new MeshStandardMaterial({ color: 0x5f6166, roughness: 0.9 }))
  tab.position.set(cw / 2 + 4, ch - 0.3, 0); tab.castShadow = true; carton.add(tab)
  const CARTON_HOME = v3(CUT.x, TRAY.h - ch + 0.4, CUT.z)

  // ---- the band
  const band = await buildBand(aniso)
  scene.add(band.group)
  const clear = band.threadClear
  const Rflat = new Quaternion().setFromEuler(new Euler(0, 0, -Math.PI / 2)) // strap along +X, pod face up
  const HOLE = v3(CUT.x, 0, CUT.z)
  // where the pod sits when the strap has sprung open: worked out once from the strap's own shape
  band.setStrap(CURL_OPEN, clear)
  const popAnchor = band.strapCenter(new Vector3())
  const POP_TOP = 150
  const popPos = (rise, anchor) => HOLE.clone().add(v3(0, rise, 0)).sub(anchor.clone().applyQuaternion(Rflat))
  const podAtPopEnd = band.podCenter.clone().applyQuaternion(Rflat).add(popPos(POP_TOP, popAnchor))
  const SHOW = v3(0, 150, 0)                    // where the finished band is presented
  const podShow = SHOW.clone().add(band.podCenter) // band frame centred on its loop
  const podSeated = v3(CUT.x, TRAY.h - ch + 0.4 + t + 7.6, CUT.z)

  // drag rotation for the detail section
  const drag = { yaw: 0, pitch: 0 }

  // ---- layout
  let W = 1, H = 1, narrow = false
  function resize(w, h) {
    W = w; H = h; narrow = w <= 760
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }

  const target = new Vector3()
  const G = new Matrix4(), Ginv = new Matrix4(), M = new Matrix4(), tmpQ = new Quaternion(), tmpV = new Vector3(), one = new Vector3(1, 1, 1)
  const podFree = { p: new Vector3(), q: new Quaternion() }

  // place the band group so that band-frame point `anchor` lands on world point `at`
  function placeGroup(q, anchor, at) {
    band.group.quaternion.copy(q)
    band.group.position.copy(at).sub(anchor.clone().applyQuaternion(q))
  }
  // put the pod at a free world pose (centre p, rotation q), blended toward its home on the strap by k
  function placePod(p, q, k) {
    band.group.updateMatrixWorld()
    Ginv.copy(band.group.matrixWorld).invert()
    M.compose(p, q, one).multiply(new Matrix4().makeTranslation(-band.podCenter.x, -band.podCenter.y, 0))
    M.premultiply(Ginv)
    const lp = new Vector3(), lq = new Quaternion(), ls = new Vector3()
    M.decompose(lp, lq, ls)
    band.pod.position.copy(lp.lerp(new Vector3(), k))
    band.pod.quaternion.copy(lq.slerp(new Quaternion(), k))
  }

  // camera pose from (target, azimuth, elevation, distance); azimuth 0 = +X, 90 = +Z
  function aim(tgt, az, el, dist, offsetX) {
    const fit = narrow ? Math.max(1.35, 0.75 / camera.aspect) : Math.max(1, 1.2 / camera.aspect)
    const a = MathUtils.degToRad(az), e = MathUtils.degToRad(el), d = dist * fit
    camera.position.set(tgt.x + d * Math.cos(e) * Math.cos(a), tgt.y + d * Math.sin(e), tgt.z + d * Math.cos(e) * Math.sin(a))
    camera.lookAt(tgt)
    // shift the subject off-centre: sideways on wide screens, upward on phones
    if (narrow) camera.setViewOffset(W, H, 0, H * 0.14, W, H)
    else camera.setViewOffset(W, H, -W * offsetX, 0, W, H)
    camera.updateProjectionMatrix()
  }

  // camera keys: [S, target, az, el, dist, offsetX]
  const keys = [
    [0.0, v3(0, 22, 0), 58, 20, 390, 0.16],
    [0.6, v3(0, 22, 0), 64, 26, 380, 0.16],
    [1.0, v3(0, 30, 0), 66, 32, 430, 0.15],
    [1.16, v3(0, 50, 0), 74, 40, 400, 0.15],
    [1.34, v3(0, 62, 0), 82, 46, 330, 0.15],
    [1.44, v3(-10, 105, 0), 84, 30, 470, 0.15],
    [1.56, v3(0, 135, 0), 88, 20, 560, 0.15],
    [1.64, v3(-20, 145, 0), 90, 24, 500, 0.15],
    [1.80, v3(-10, 150, 0), 96, 22, 380, 0.15],
    [1.95, v3(0, 150, 0), 128, 16, 270, 0.15],
    [2.0, v3(0, 150, 0), 128, 16, 260, 0.15],
    [2.5, v3(-16, 150, 0), 70, 8, 210, -0.16],
    [3.0, v3(0, 150, 0), 118, 14, 250, -0.15],
    [3.5, v3(0, 150, 0), 128, 16, 245, 0.0],
    [4.0, v3(0, 150, 0), 140, 18, 280, -0.2],
    [5.0, v3(0, 150, 0), 150, 22, 300, -0.2],
  ]
  function camAt(S) {
    let i = 0; while (i < keys.length - 2 && S > keys[i + 1][0]) i++
    const a = keys[i], b = keys[i + 1], k = ease(seg(S, a[0], b[0]))
    return [lerpV(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k), lerp(a[4], b[4], k), lerp(a[5], b[5], k)]
  }

  function render(S, time) {
    const u = clamp(S - 1)                     // unboxing progress
    const lift = ease(seg(u, 0.02, 0.18))
    const away = ease(seg(u, 0.14, 0.3))
    const pull = ease(seg(u, 0.16, 0.32))
    const podUp = ease(seg(u, 0.28, 0.4))
    const cartonGone = ease(seg(u, 0.32, 0.46))
    const pop = seg(u, 0.4, 0.56)
    const meet = ease(seg(u, 0.54, 0.62))
    const thread = ease(seg(u, 0.6, 0.8))
    const curl = ease(seg(u, 0.78, 0.94))
    const light = clamp(S - 2), detail = clamp(S - 3), rest = clamp(S - 4)

    // hero: the closed box turns slowly
    const idle = S < 1.2 ? 1 - seg(S, 0.9, 1.15) : 0
    box.rotation.y = idle * (0.25 * Math.sin(time * 0.35) - 0.35)
    box.position.y = -320 * ease(seg(u, 0.5, 0.85)) // the empty tray sinks away once the strap is out

    // lid lifts, tilts and drifts away up and back
    lid.position.set(lerp(0, -70, away), lerp(0, 120, lift) + 260 * away, lerp(0, -160, away))
    lid.rotation.set(MathUtils.degToRad(-6 * lift - 20 * away), MathUtils.degToRad(10 * lift), MathUtils.degToRad(4 * lift + 14 * away))
    lid.visible = away < 0.999

    // carton rises out of the cut-out by its tab, then slides off to the left and down
    const cartonPos = CARTON_HOME.clone().add(v3(-40 * pull - 260 * cartonGone, 64 * pull - 120 * cartonGone, 30 * cartonGone))
    carton.position.copy(cartonPos)
    carton.rotation.set(MathUtils.degToRad(8 * pull), 0, MathUtils.degToRad(-10 * pull + 40 * cartonGone))
    carton.visible = cartonGone < 0.999

    // the pod rides up in the carton, then floats clear and turns
    const inCarton = podSeated.clone().add(v3(-40 * pull, 64 * pull, 0))
    const hover = v3(-70, 120, 10)
    podFree.p.copy(lerpV(inCarton, hover, podUp))
    podFree.q.copy(Rflat).multiply(tmpQ.setFromEuler(new Euler(MathUtils.degToRad(20 * podUp), 0, 0)))

    // strap: coiled below the carton, springs up and open, then threads and curls shut
    const curlNow = pop <= 0 ? CURL_COIL : curl > 0 ? lerp(CURL_OPEN, 1, curl) : lerp(CURL_COIL, CURL_OPEN, out(pop))
    const threadNow = lerp(clear, 0, thread)
    band.setStrap(curlNow, threadNow)
    band.strap.visible = band.stitches.visible = band.buckle.visible = u > 0.33 || S >= 2
    if (u < 0.54) { // anchored by the strap's centre over the hole
      const rise = lerp(16, POP_TOP, spring(pop))
      placeGroup(Rflat, band.strapCenter(tmpV), HOLE.clone().add(v3(0, rise, 0)))
      placePod(podFree.p, podFree.q, 0)
    } else if (u < 0.6 || thread === 0) { // the strap holds still; the pod flies to its end
      placeGroup(Rflat, popAnchor, HOLE.clone().add(v3(0, POP_TOP, 0)))
      placePod(lerpV(hover, podAtPopEnd, meet), podFree.q.slerp(Rflat, meet), meet)
    } else { // anchored by the pod: the strap slides through it, then curls and stands up
      const q = Rflat.clone().slerp(new Quaternion(), curl)
      placeGroup(q, band.podCenter, lerpV(podAtPopEnd, lerpV(podAtPopEnd, podShow, 0.35), thread).lerp(podShow, curl))
      placePod(band.podCenter, q, 1)
    }

    // after the unboxing: the finished band, presented; turned for the light; draggable for detail
    if (S >= 2) {
      const turn = MathUtils.degToRad(80 * ease(seg(light, 0, 0.5)) * (1 - ease(seg(light, 0.7, 1))))
      const spin = MathUtils.degToRad(drag.yaw * detail * (1 - rest) + 18 * rest * Math.sin(time * 0.3))
      const q = new Quaternion().setFromEuler(new Euler(MathUtils.degToRad(drag.pitch * detail * (1 - rest)), turn + spin + 0.12 * Math.sin(time * 0.5) * (1 - detail), 0))
      placeGroup(q, new Vector3(), SHOW.clone().add(v3(0, 2 * Math.sin(time * 0.8), 0)))
      band.pod.position.set(0, 0, 0); band.pod.quaternion.identity()
    }
    // green light pulses while we look at it
    const pulse = light > 0.15 && light < 0.95 ? 0.55 + 0.45 * Math.max(0, Math.sin(time * 4.2)) : 0.35
    for (const l of band.led) l.material.color.setRGB(0.17 * pulse, 1.0 * pulse, 0.53 * pulse)
    glow.intensity = 3 * Math.sin(Math.PI * light)
    box.visible = S < 1.9

    const [tg, az, el, dist, off] = camAt(S)
    target.copy(tg)
    aim(target, az, el, dist, off)
    key.target.position.copy(target); key.position.copy(target).add(v3(-90, 420, 160))
    renderer.render(scene, camera)
  }

  // screen positions of the detail labels
  const toScreen = (v) => { v.project(camera); return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, front: v.z < 1 } }
  function marks() {
    band.group.updateMatrixWorld()
    const mw = band.group.matrixWorld
    return {
      engraving: toScreen(band.marks.engraving.clone().applyMatrix4(mw)),
      sensor: toScreen(band.marks.sensor.clone().applyMatrix4(mw)),
      weave: toScreen(band.strapWorld(band.podIndex * band.ds - 70)),
      buckle: toScreen(band.strapWorld(4)),
    }
  }

  return { resize, render, marks, drag }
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
