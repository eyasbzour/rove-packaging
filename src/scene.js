// The ROVE stage: one three.js scene behind the whole landing page, driven by a story position.
//   S 0..1 hero (closed box)   1..2 unboxing   2..3 the light   3..4 detail   4..5 what it tracks   5..6 the close
// drag.yaw / drag.pitch (degrees, set by the page) orbit the camera around whatever is on screen
// Unboxing: lid lifts, the pod's carton is pulled out of the tray, the strap rises from the
// compartment underneath, the pod meets it, the strap threads through and curls shut.
// Units are millimetres. The box art is the original artwork.
import {
  WebGLRenderer, WebGLRenderTarget, Scene, PerspectiveCamera, Group, Mesh, Vector3, Quaternion, Matrix4, Euler,
  BoxGeometry, Box3, CubicBezierCurve3, PlaneGeometry, ShapeGeometry, Shape, Path, MeshStandardMaterial, ShadowMaterial,
  MeshBasicMaterial, DirectionalLight, HemisphereLight, PMREMGenerator, CanvasTexture,
  SRGBColorSpace, ACESFilmicToneMapping, PCFShadowMap, BackSide, DoubleSide, MathUtils,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildBand } from './band.js'
import { boxArt } from './boxart.js'

const LID = { w: 120, h: 35, wall: 1.6 }
const TRAY = { w: 116, h: 30 }
const CUT = { x: 2.0, z: 4.9, w: 61, d: 33.6 } // the cut-out in the tray top, mm (the inside art draws its rim)
const CURL_COIL = 1.8, CURL_OPEN = 0.62 // relaxed curl, as it comes out of the box; it keeps this curl while it threads, open enough that the buckle end misses the pod

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const lerp = MathUtils.lerp
const seg = (q, a, b) => clamp((q - a) / (b - a))
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const even = (t) => t * t * (3 - 2 * t) // for the strapping: close to the scroll's own pace, only the ends softened
const v3 = (x, y, z) => new Vector3(x, y, z)
const lerpV = (a, b, t) => a.clone().lerp(b, t)

export async function createScene(canvas, { reduce = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.outputColorSpace = SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap

  const scene = new Scene()
  const camera = new PerspectiveCamera(26, 1, 10, 5000)
  // Shaders are most of the start-up. compileAsync builds them off the main thread, so the page scrolls meanwhile, and
  // before they are needed, so nothing stalls when a part first shows.
  // The room the metal and glass reflect: it is drawn into a texture, so it is compiled for one
  const room = new RoomEnvironment(), offscreen = new WebGLRenderTarget(1, 1)
  renderer.setRenderTarget(offscreen)
  const roomReady = renderer.compileAsync(room, camera)
  renderer.setRenderTarget(null)
  await roomReady
  offscreen.dispose()
  const reflect = () => {
    const pmrem = new PMREMGenerator(renderer)
    scene.environment = pmrem.fromScene(room, 0.04).texture
    pmrem.dispose()
  }
  reflect()
  // phones take the GPU back from background tabs; three restores all but what was drawn on it
  canvas.addEventListener('webglcontextrestored', reflect)
  scene.environmentIntensity = 0.5

  scene.add(new HemisphereLight(0xdfe4ea, 0x0c0d0f, 0.35))
  const key = new DirectionalLight(0xffffff, 3.1)
  key.position.set(-50, 560, 100); key.target.position.set(0, 100, 0) // fixed: a moving light makes shadows swim
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -300, right: 300, top: 300, bottom: -300, near: 100, far: 1200 })
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.6; key.shadow.radius = 5
  scene.add(key, key.target)
  const rim = new DirectionalLight(0xd8e2ff, 1.3); rim.position.set(260, 160, -260); scene.add(rim)

  const floor = new Mesh(new PlaneGeometry(1400, 1400), new ShadowMaterial({ opacity: 0.32 }))
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true
  scene.add(floor)

  // ---- the band, built first: the lid's picture of it is a render of this model
  const aniso = renderer.capabilities.getMaxAnisotropy()
  const band = await buildBand(aniso)
  const artSize = Math.min(renderer.capabilities.maxTextureSize, innerWidth <= 760 ? 1024 : 2048)

  // ---- box art, drawn as vectors (src/boxart.js)
  const hole = [((CUT.x - CUT.w / 2) / TRAY.w + 0.5) * 720, (0.5 - (CUT.d / 2 - CUT.z) / TRAY.w) * 720, (CUT.w / TRAY.w) * 720, (CUT.d / TRAY.w) * 720]
  const drawn = await boxArt({ size: artSize, shot: await shootBand(Math.round(artSize * 0.66)), hole })
  const tex = (c) => { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = aniso; return t }
  const [frontTex, sideTex, insideTex, backTex] = [drawn.front, drawn.side, drawn.inside, drawn.back].map(tex)
  const art = (map) => new MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.14, roughness: 0.42, shadowSide: DoubleSide })
  const hidden = new MeshBasicMaterial({ visible: false })
  const board = new MeshStandardMaterial({ color: 0x131315, roughness: 0.6 })
  const felt = new MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.95, side: BackSide })
  const card = new MeshStandardMaterial({ color: 0x17171a, roughness: 0.7 })
  // the box parts are open shells: cast from both sides, or only the walls facing away throw a shadow
  for (const m of [board, felt, card]) m.shadowSide = DoubleSide

  // ---- box: tray and lid, grouped so the hero can turn them together
  const box = new Group(); scene.add(box)
  const tray = new Group(); box.add(tray)
  const trayBody = new Mesh(new BoxGeometry(TRAY.w, TRAY.h, TRAY.w), [board, board, hidden, art(backTex), board, board])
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
  lidOuter.castShadow = true; lidOuter.receiveShadow = true; lidInner.castShadow = true
  lid.add(lidOuter, lidInner, lidLip)

  // ---- the band
  scene.add(band.group)
  const clear = band.threadClear
  const relief = band.strap.material.filter((m) => m.normalMap).map((m) => [m, m.normalScale.x])
  const Rflat = new Quaternion().setFromEuler(new Euler(0, 0, -Math.PI / 2)) // strap along +X, pod face up
  const HOLE = v3(CUT.x, 0, CUT.z)
  // where the pod sits when the strap has opened: worked out once from the strap's own shape
  band.setStrap(CURL_OPEN, clear, 0, 0)
  const popAnchor = band.strapCenter(new Vector3())
  const POP_TOP = 130
  // packed, the coil is taller than the well is deep: it waits sunk in the tray, its top just under the rim
  band.setStrap(CURL_COIL, clear, 0, 0)
  const coilC = band.strapCenter(new Vector3()).applyQuaternion(Rflat), p = new Vector3()
  let coilTop = 0
  for (let s = 0; s < 260; s++) coilTop = Math.max(coilTop, band.strapWorld(s, p).applyQuaternion(Rflat).y - coilC.y)
  const POP_FROM = TRAY.h - coilTop - 1
  const popPos = (rise, anchor) => HOLE.clone().add(v3(0, rise, 0)).sub(anchor.clone().applyQuaternion(Rflat))
  const podAtPopEnd = band.podCenter.clone().applyQuaternion(Rflat).add(popPos(POP_TOP, popAnchor))
  const SHOW = v3(0, 150, 0)                    // where the finished band is presented
  const BAND = v3(-6, 150, 0)                   // its middle
  const podShow = SHOW.clone().add(band.podCenter) // band frame centred on its loop

  // ---- the pod's carton, sized from the pod itself (it is curved, so taller than it looks)
  band.setStrap(1, 0, 1); band.group.quaternion.copy(Rflat); band.group.position.set(0, 0, 0); band.group.updateMatrixWorld(true)
  const podBox = new Box3().setFromObject(band.pod), podSize = podBox.getSize(new Vector3()), podMid = podBox.getCenter(new Vector3())
  const podFromMid = band.podCenter.clone().applyQuaternion(Rflat).sub(podMid) // pod centre relative to its box centre
  const t = 0.9, gap = 1
  const cw = Math.max(podSize.x + 2 * (t + gap), CUT.w - 7), cd = Math.min(Math.max(podSize.z + 2 * (t + gap), CUT.d - 3), CUT.d - 1), ch = podSize.y + t + 1.2 // it fills the cut-out; the pod sits in the middle, as in the print
  const carton = new Group(); box.add(carton)
  const slab = (w, h, d, x, y, z) => { const m = new Mesh(new BoxGeometry(w, h, d), card); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; carton.add(m) }
  slab(cw, t, cd, 0, t / 2, 0)
  slab(cw, ch, t, 0, ch / 2, cd / 2 - t / 2); slab(cw, ch, t, 0, ch / 2, -cd / 2 + t / 2)
  slab(t, ch, cd, cw / 2 - t / 2, ch / 2, 0); slab(t, ch, cd, -cw / 2 + t / 2, ch / 2, 0)
  // fabric pull tab: stands up inside the end wall, 3 mm above the rim (the lid clears it)
  const tabH = 10, tab = new Mesh(new BoxGeometry(0.6, tabH, 9), new MeshStandardMaterial({ color: 0x5f6166, roughness: 0.9 }))
  tab.position.set(cw / 2 - t - 0.45, ch + 3 - tabH / 2, 0); tab.castShadow = true; carton.add(tab)
  const CARTON_HOME = v3(CUT.x, TRAY.h - ch + 0.3, CUT.z) // rim level with the tray top
  const SEAT = v3(0, t + 0.3 + podSize.y / 2, 0).add(podFromMid) // pod centre in the carton's frame
  // pod stations: shown front and centre (forward of the strap in z) while the strap rises, then over the strap and
  // down onto its end. podAtPopEnd is the pod's place on the risen strap, where its face points straight up, so
  // coming down onto it from above meets nothing. ASIDE is only a framing point for the camera
  const PRESENT = v3(0, 100, 40), ASIDE = v3(60, 105, 40)
  const OVER = new CubicBezierCurve3(PRESENT, v3(PRESENT.x, podAtPopEnd.y + 40, PRESENT.z), podAtPopEnd.clone().add(v3(0, 60, 10)), podAtPopEnd)
  const STRAP_TOP = HOLE.clone().add(v3(0, POP_TOP, 0))

  const drag = { yaw: 0, pitch: 0 }

  // a picture of the closed band for the lid, seen the way the print shows it: pod to the left, buckle right
  async function shootBand(px) {
    const shot = new Scene(), cam = new PerspectiveCamera(24, 1, 10, 1000)
    shot.environment = scene.environment; shot.environmentIntensity = 0.75
    const k = new DirectionalLight(0xffffff, 2.4); k.position.set(-80, 120, 90)
    const r = new DirectionalLight(0xdfe6ff, 1.4); r.position.set(90, 60, -100)
    // an unseen shadow brings the lights to the stage's own set (two, one with a shadow), so the band's shaders are built once for both
    k.castShadow = true; k.shadow.intensity = 0; k.shadow.mapSize.set(16, 16)
    shot.add(k, r, new HemisphereLight(0xd0d4da, 0x202226, 0.4), band.group)
    const a = MathUtils.degToRad(147), e = MathUtils.degToRad(-4), d = 222 // the product photo's angle and tilt
    cam.position.set(-7 + d * Math.cos(e) * Math.cos(a), d * Math.sin(e), d * Math.cos(e) * Math.sin(a)); cam.lookAt(-7, 0, 0); cam.rotateZ(MathUtils.degToRad(20))
    await renderer.compileAsync(shot, cam)
    renderer.setSize(px, px, false); renderer.render(shot, cam)
    const c = document.createElement('canvas'); c.width = c.height = px
    c.getContext('2d').drawImage(renderer.domElement, 0, 0)
    k.dispose()
    scene.add(band.group)
    return c
  }

  // ---- layout
  // w, h: the canvas. seen: the height sure to be on screen; on phones the address bar covers the rest at times, and
  // framing by what is always seen keeps the model still when the bar slides. stacked: the page has its words below the model
  let W = 1, H = 1, SEEN = 1, narrow = false
  function resize(w, h, seen = h, stacked = w <= 760) {
    W = w; H = h; SEEN = seen; narrow = stacked
    // phones have a third of a desktop's pixels: draw them sharper, or thin edge highlights break into dots.
    // Big screens: at most 5 million pixels, which integrated graphics can still draw smoothly
    renderer.setDrawingBufferSize(w, h, Math.min(devicePixelRatio, narrow ? 2 : 1.5, Math.max(1, Math.sqrt(5e6 / (w * h)))))
    camera.aspect = w / seen
  }

  const target = new Vector3()
  const Ginv = new Matrix4(), M = new Matrix4(), tmpQ = new Quaternion(), tmpV = new Vector3(), one = new Vector3(1, 1, 1)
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
  // explore: the model alone, centred on the whole screen (phones open it from a button); eased in and out
  let explore = 0, exploreTo = 0
  const setExplore = (on) => { exploreTo = on ? 1 : 0 }
  function aim(tgt, az, el, dist, offsetX, S, dt) {
    explore += (exploreTo - explore) * (reduce ? 1 : 1 - Math.exp(-7.7 * dt))
    if (Math.abs(exploreTo - explore) < 1e-3) explore = exploreTo
    // phones: the model lives in the top ~55% of the screen; the copy has the bottom to itself
    // phones: the open box needs the room; once it is gone the band is framed closer
    const story = narrow ? Math.max(1.7, lerp(1.06, 0.86, clamp((S - 1.3) / 0.3)) / camera.aspect) : 1 + 1.3 * Math.max(0, 1.6 - camera.aspect) // squarer screens: further back, clear of the words beside it
    const fit = lerp(story, Math.max(1.1, 0.62 / camera.aspect), explore)
    const a = MathUtils.degToRad(az), e = MathUtils.degToRad(el), d = dist * fit
    camera.position.set(tgt.x + d * Math.cos(e) * Math.cos(a), tgt.y + d * Math.sin(e), tgt.z + d * Math.cos(e) * Math.sin(a))
    camera.lookAt(tgt)
    // shift the subject off-centre: sideways on wide screens, upward on phones
    if (narrow) camera.setViewOffset(W, SEEN, 0, SEEN * 0.2 * (1 - explore), W, H)
    else camera.setViewOffset(W, SEEN, -W * offsetX * (1 - explore), 0, W, H)
  }

  // camera keys: [S, target, az, el, dist, offsetX]
  const keys = [
    [0.0, v3(0, 22, 0), 58, 20, 390, 0.16],
    [0.6, v3(0, 22, 0), 64, 26, 380, 0.16],
    [1.0, v3(0, 30, 0), 66, 32, 430, 0.15],
    [1.06, v3(0, 50, 0), 74, 40, 400, 0.15],
    [1.2, v3(0, 66, 10), 82, 36, 330, 0.15],
    [1.27, PRESENT, 82, 12, 225, 0.15],
    [1.3, PRESENT, 85, 11, 218, 0.15],
    [1.41, ASIDE.clone().lerp(STRAP_TOP, 0.55).setY(118), 86, 18, 640, 0.15],
    [1.47, podAtPopEnd.clone().add(v3(10, -42, 0)), 90, 18, 520, 0.15], // threading 1.45 to 1.65
    [1.63, podAtPopEnd.clone().add(v3(4, -42, 0)), 94, 20, 500, 0.15],
    [1.72, podAtPopEnd.clone().lerp(podShow, 0.4).add(v3(10, 0, 0)), 104, 19, 470, 0.15],
    [1.8, BAND, 116, 17, 390, 0.15], // wrap 1.65 to 1.79, pull to 1.87, fold to 1.95
    [1.95, BAND, 132, 14, 325, 0.15],
    [2.0, BAND, 132, 14, 315, 0.15],
    [2.34, BAND, 42, 10, 262, -0.17], // round to the inside of the pod, where the light is
    [2.75, BAND, 36, 12, 256, -0.17],
    [3.06, BAND, 46, 12, 300, 0.0], // detail: the sensor side first, then round to the front
    [3.26, BAND, 50, 12, 300, 0.0],
    [3.48, BAND, 136, 12, 300, 0.0],
    [3.66, BAND, 140, 10, 300, 0.0],
    [4.0, BAND, 146, 8, 335, -0.2],
    [4.9, BAND, 150, 9, 345, -0.2],
    [5.3, BAND, 150, 4, 285, -0.17], // the close: the finished band, face on
    [6.0, BAND, 156, 2, 278, -0.17],
  ]
  // one unbroken move through the keys: a cubic through each, its speed carried over from key to key (the harmonic mean
  // of the slopes either side, so it never overshoots a key or stops at one it is passing)
  const track = keys.map(([S, t, ...rest]) => [S, t.x, t.y, t.z, ...rest])
  const slope = (i, c) => (track[i + 1][c] - track[i][c]) / (track[i + 1][0] - track[i][0])
  const pace = track.map((k, i) => k.map((_, c) => {
    if (!c || !i || i === track.length - 1) return 0
    const a = slope(i - 1, c), b = slope(i, c)
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  }))
  function camAt(S) {
    let i = 0; while (i < track.length - 2 && S > track[i + 1][0]) i++
    const h = track[i + 1][0] - track[i][0], x = clamp((S - track[i][0]) / h), y = 1 - x
    const v = track[i].map((a, c) => a * y * y * (1 + 2 * x) + track[i + 1][c] * x * x * (1 + 2 * y) + h * x * y * (pace[i][c] * y - pace[i + 1][c] * x))
    return [v3(v[1], v[2], v[3]), v[4], v[5], v[6], v[7]]
  }

  function render(S, time, dt = 1 / 60) {
    const u = clamp(S - 1)                     // unboxing progress
    const lift = even(seg(u, 0, 0.085))
    const away = even(seg(u, 0.05, 0.16))
    const pull = ease(seg(u, 0.09, 0.2))      // carton out of the tray
    const podUp = ease(seg(u, 0.18, 0.27))    // pod out of the carton, to be shown
    const cartonGone = ease(seg(u, 0.24, 0.34))
    // no pause: the pod goes straight over the rising strap and threading starts as it arrives
    const pop = even(seg(u, 0.325, 0.45))     // strap rises out of its compartment, curled
    const sink = ease(seg(u, 0.42, 0.54))     // empty box leaves
    const over = even(seg(u, 0.355, 0.45))    // pod: one arc up and over the strap, down onto its end
    const thread = even(seg(u, 0.445, 0.63))  // strap slides through the still pod
    // phones: the box slides out sideways once the strap is clear of it (sinking, it would pass under the copy panel)
    const leave = narrow ? ease(seg(u, 0.36, 0.44)) : 0
    const wrap = even(seg(u, 0.6, 0.775))     // the two ends come together into one round loop, starting as the last of the strap slides home
    const cinch = even(seg(u, 0.775, 0.94))     // the end goes through the slot, round the rim and back up, lying on the strap; pulling it tightens the loop
    const fold = even(seg(u, 0.925, 0.965))      // and its tip is pressed flat
    const light = clamp(S - 2), rest = clamp(S - 4)

    // hero: the closed box turns slowly
    const idle = S < 1.2 ? 1 - seg(S, 0.9, 1.15) : 0
    box.rotation.y = idle * (0.1 * Math.sin(time * 0.3) - 0.35)
    box.position.set(300 * leave, -320 * sink, 0)

    // lid lifts, tilts and drifts away up and back
    lid.position.set(lerp(0, -70, away), lerp(0, 120, lift) + 260 * away, lerp(0, -160, away))
    lid.rotation.set(MathUtils.degToRad(-14 * away), 0, MathUtils.degToRad(6 * away))
    lid.visible = away < 0.999

    // carton lifts straight up by its tab until clear of the tray, then tilts away; later it leaves
    const side = ease(seg(pull, 0.45, 1))
    carton.position.copy(CARTON_HOME).add(v3(-40 * side - 260 * cartonGone, 64 * pull - 120 * cartonGone, 30 * cartonGone))
    carton.rotation.set(MathUtils.degToRad(8 * side), 0, MathUtils.degToRad(-8 * side))
    carton.visible = cartonGone < 0.999
    carton.updateMatrixWorld(true)

    // the pod rides in the carton, lifts out along the carton's own up, and is shown; once the strap is up it goes
    // over the strap and down onto its end
    const seatW = SEAT.clone().applyMatrix4(carton.matrixWorld)
    const upC = v3(0, 1, 0).applyQuaternion(carton.getWorldQuaternion(tmpQ))
    const lifted = seatW.clone().addScaledVector(upC, podSize.y + 6)
    const shown = new Quaternion().setFromEuler(new Euler(MathUtils.degToRad(24), 0, 0)).premultiply(Rflat) // face tipped to camera
    podFree.p.copy(seatW).lerp(lifted, ease(seg(podUp, 0, 0.45))).lerp(PRESENT, ease(seg(podUp, 0.35, 1)))
    if (over) podFree.p.copy(OVER.getPoint(over))
    podFree.q.copy(tmpQ).multiply(Rflat).slerp(shown, ease(seg(podUp, 0.35, 1))).slerp(Rflat, Math.min(1, over * 1.6))

    // strap: coiled below the carton, rises as it uncurls, then threads and closes
    const curlNow = pop <= 0 ? CURL_COIL : lerp(CURL_COIL, CURL_OPEN, pop)
    const threadNow = lerp(clear, 0, thread)
    band.setStrap(curlNow, threadNow, fold, wrap, cinch)
    // packed under the carton: it shows once the carton's floor has lifted above it, so lifting the carton reveals it
    band.strap.visible = band.buckle.visible = 64 * pull > ch - 1.3 || S >= 2
    if (thread === 0 && pop < 1) { // strap anchored by its centre over the hole, rising
      placeGroup(Rflat, band.strapCenter(tmpV), HOLE.clone().add(v3(0, lerp(POP_FROM, POP_TOP, pop), 0)))
      placePod(podFree.p, podFree.q, 0)
    } else { // anchored by the pod, which stays put while the strap slides through; then the closed band rises
      const q = Rflat.clone().slerp(new Quaternion(), wrap)
      placeGroup(q, band.podCenter, lerpV(podAtPopEnd, podShow, wrap))
      placePod(band.podCenter, q, 1)
    }

    // after the unboxing: the finished band, presented; turned for the light; draggable for detail
    if (S >= 2) {
      const spin = MathUtils.degToRad(12 * rest * Math.sin(time * 0.25))
      const q = new Quaternion().setFromEuler(new Euler(0, spin, 0))
      placeGroup(q, new Vector3(), SHOW)
      band.pod.position.set(0, 0, 0); band.pod.quaternion.identity()
    }
    // green light pulses while we look at it
    const pulse = light > 0.15 && light < 0.95 ? 0.75 + 0.25 * Math.sin(time * 1.6) : 0.35
    band.led.material.color.setRGB(0.02, 0.35 + 0.6 * pulse, 0.2)
    band.halo.material.opacity = pulse * 0.9
    box.visible = S < 1.9 && leave < 0.999
    floor.visible = box.visible && sink < 0.01 && leave < 0.01 // shadows only while the box is on the table: under parts floating mid-air they read as grey smudges

    // rib relief: full close up, faded from afar, where ribs are ~3 px apart and crawl as the strap slides
    const near = clamp((520 - camera.position.distanceTo(band.group.position)) / 300, 0.25, 1)
    for (const [m, n] of relief) m.normalScale.setScalar(n * near)

    const [tg, az, el, dist, off] = camAt(S)
    target.copy(tg)
    aim(target, az + drag.yaw, clamp(el + drag.pitch, -80, 85), dist, off, S, dt)
    renderer.render(scene, camera)
  }

  // the detail labels: where each part is on screen, and whether it faces the camera
  function marks() {
    band.group.updateMatrixWorld()
    const out = {}
    for (const k in band.marks) {
      const at = band.marks[k].p.clone().applyMatrix4(band.group.matrixWorld), n = band.marks[k].n.clone().transformDirection(band.group.matrixWorld)
      const facing = n.dot(tmpV.copy(camera.position).sub(at).normalize()) > 0.2
      at.project(camera)
      out[k] = { x: (at.x * 0.5 + 0.5) * W, y: (-at.y * 0.5 + 0.5) * H, facing }
    }
    return out
  }

  await renderer.compileAsync(scene, camera)

  return { resize, render, marks, drag, setExplore }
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
