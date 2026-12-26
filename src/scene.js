// The ROVE stage: one three.js scene behind the whole landing page, driven by a story position
// and lit by the page's mood: dusk (0 lit, 1 dark), beam (the light from above), glow (the band's own light)
//   S 0..1 hero (closed box)   1..2 unboxing   2..3 the light   3..4 detail   4..5 what it tracks   5..6 the close
// drag.yaw / drag.pitch (degrees, set by the page) turn whatever is on screen: the camera goes round it and the lights go
// along, so its shadows and shine move over it. drag.from: the view it starts from, which is not a turn
// With `alone`, drag.zoom brings it closer and drag.x / drag.y move the frame over it (parts of the canvas)
// Unboxing: lid lifts, the tray comes out with the pod in it, the pod leaves the tray, the strap rises from the
// compartment underneath, the pod meets it, the strap threads through and curls shut.
// Units are millimetres. The box is the box maker's drawing, its print the box artwork (src/boxart.js).
import {
  WebGLRenderer, WebGLRenderTarget, Scene, PerspectiveCamera, Group, Mesh, Vector3, Quaternion, Matrix4, Euler,
  BoxGeometry, Box3, CubicBezierCurve3, PlaneGeometry, ShapeGeometry, Shape, Path, MeshStandardMaterial, ShadowMaterial,
  MeshBasicMaterial, DirectionalLight, HemisphereLight, PMREMGenerator, CanvasTexture,
  SRGBColorSpace, ACESFilmicToneMapping, PCFShadowMap, BackSide, DoubleSide, MathUtils,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildBand } from './band.js'
import { artFiles, boxArt, BOX } from './boxart.js'

const WALL = 1.9                        // the box's board
const WELL = { w: 95.9, h: 30 }         // the strap's compartment: its opening, and its rim, which the tray rests on
const TRAY_H = 13.5                     // the tray: card over 12 mm foam. Its top stays 5 mm under the base's rim
const CURL_COIL = 1.8, CURL_OPEN = 0.62 // relaxed curl, as it comes out of the box; it keeps this curl while it threads, open enough that the buckle end misses the pod

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const lerp = MathUtils.lerp
const seg = (q, a, b) => clamp((q - a) / (b - a))
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const even = (t) => t * t * (3 - 2 * t) // for the strapping: close to the scroll's own pace, only the ends softened
const v3 = (x, y, z) => new Vector3(x, y, z)
const lerpV = (a, b, t) => a.clone().lerp(b, t)

// mirror: the page's words are on the other side (Arabic). alone: there are none, so the model has the canvas to itself
export async function createScene(canvas, { reduce = false, mirror = false, alone = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.outputColorSpace = SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap

  const files = artFiles() // asked for now: they arrive while the band is built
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

  const lights = new Group(); scene.add(lights)
  const sky = new HemisphereLight(0xdfe4ea, 0x0c0d0f, 0.35)
  const key = new DirectionalLight(0xffffff, 3.1)
  key.position.set(-50, 560, 100); key.target.position.set(0, 100, 0)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -300, right: 300, top: 300, bottom: -300, near: 100, far: 1200 })
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.6; key.shadow.radius = 5
  const rim = new DirectionalLight(0xd8e2ff, 1.3); rim.position.set(260, 160, -260)
  lights.add(sky, key, key.target, rim)

  const floor = new Mesh(new PlaneGeometry(1400, 1400), new ShadowMaterial({ opacity: 0.32 }))
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true
  scene.add(floor)

  // ---- the band, built first: the lid's picture of it is a render of this model
  const aniso = renderer.capabilities.getMaxAnisotropy()
  const band = await buildBand(aniso)
  const artSize = Math.min(renderer.capabilities.maxTextureSize, innerWidth <= 760 ? 1024 : 2048)

  // ---- box art, drawn as vectors (src/boxart.js)
  const drawn = await boxArt({ size: artSize, files, shot: await shootBand(Math.round(artSize * 0.66)) })
  const tex = (c) => { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = aniso; return t }
  const [frontTex, sideTex, insideTex, backTex] = [drawn.front, drawn.side, drawn.inside, drawn.back].map(tex)
  // black card with the print pressed on in silver foil: where the art is light it is metal, and stands a little proud
  // The card between it is matte: with the foil's shine, a black box looks grey from above
  const matte = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>', '$&\nroughnessFactor = mix( 0.8, roughnessFactor, texelMetalness.b );') }
  const art = (map, foil = 0.75) => Object.assign(new MeshStandardMaterial({ map, metalnessMap: map, metalness: foil, bumpMap: map, bumpScale: 1.2, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.14, roughness: 0.4, shadowSide: DoubleSide }), { onBeforeCompile: matte })
  const hidden = new MeshBasicMaterial({ visible: false })
  const board = new MeshStandardMaterial({ color: 0x131315, roughness: 0.6 })
  const felt = new MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.95, side: BackSide })
  const card = new MeshStandardMaterial({ color: 0x17171a, roughness: 0.7 })
  const edge = new MeshStandardMaterial({ color: 0x3a3a3e, roughness: 0.45 }) // the base's rim, which catches the light
  // the box parts are open shells: cast from both sides, or only the walls facing away throw a shadow
  for (const m of [board, felt, card, edge]) m.shadowSide = DoubleSide

  // ---- box: base, the tray in it and the lid, grouped so the hero can turn them together
  const box = new Group(); scene.add(box)
  const mesh = (group, geo, mat, x, y, z) => { const m = new Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; group.add(m); return m }
  const square = (w, d) => new Shape().moveTo(-w / 2, -d / 2).lineTo(w / 2, -d / 2).lineTo(w / 2, d / 2).lineTo(-w / 2, d / 2).lineTo(-w / 2, -d / 2)
  const frame = (group, w, open, y, mat, up = 1) => { // a flat rim, w outside and open inside
    const f = square(w, w); f.holes.push(roundedRect(new Path(), 0, 0, open, open, 0.01))
    mesh(group, new ShapeGeometry(f), mat, 0, y, 0).rotation.x = -up * Math.PI / 2
  }
  const shell = (group, w, h, d, y, floor = felt) => mesh(group, new BoxGeometry(w, h, d), [felt, felt, hidden, floor, felt, felt], 0, y + h / 2, 0) // the inside of an open box
  const base = new Group(); box.add(base)
  const { w: bw, h: bh } = BOX.base, inside = bw - 2 * WALL
  mesh(base, new BoxGeometry(bw, bh, bw), [board, board, hidden, art(backTex, 0), board, board], 0, bh / 2, 0)
  frame(base, bw, inside, bh, edge)
  shell(base, inside, bh - WELL.h, inside, WELL.h, hidden)
  frame(base, inside, WELL.w, WELL.h, board)
  shell(base, WELL.w, WELL.h - WALL, WELL.w, WALL)

  const tray = new Group(); box.add(tray)
  const { w: tw, d: td } = BOX.tray, { w: cw, d: cd } = BOX.cut
  mesh(tray, new BoxGeometry(tw, TRAY_H, td), [card, card, hidden, card, card, card], 0, TRAY_H / 2, 0)
  const top = square(tw, td); top.holes.push(roundedRect(new Path(), 0, 0, cw, cd, 1.6))
  const topGeo = new ShapeGeometry(top, 12), tp = topGeo.attributes.position, tuv = topGeo.attributes.uv
  for (let i = 0; i < tp.count; i++) tuv.setXY(i, tp.getX(i) / tw + 0.5, tp.getY(i) / td + 0.5)
  mesh(tray, topGeo, art(insideTex), 0, TRAY_H + 0.02, 0).rotation.x = -Math.PI / 2
  shell(tray, cw, TRAY_H - 1, cd, 1)

  const lid = new Group(); box.add(lid)
  const side = art(sideTex), { w: lw, h: lh } = BOX.lid, inW = lw - 2 * WALL
  mesh(lid, new BoxGeometry(lw, lh, lw), [side, side, art(frontTex), hidden, side, side], 0, lh / 2, 0)
  mesh(lid, new BoxGeometry(inW, lh - WALL, inW), [felt, felt, felt, hidden, felt, felt], 0, (lh - WALL) / 2, 0)
  frame(lid, lw, inW, 0, board, -1)
  // only the base throws the box's shadow: the lid's and the tray's would slide off across the floor as they leave
  for (const g of [tray, lid]) for (const m of g.children) m.castShadow = false

  // ---- the band
  scene.add(band.group)
  const clear = band.threadClear
  const relief = band.strap.material.filter((m) => m.normalMap).map((m) => [m, m.normalScale.x])
  const Rflat = new Quaternion().setFromEuler(new Euler(0, 0, -Math.PI / 2)) // strap along +X, pod face up
  const Rlay = new Quaternion().setFromEuler(new Euler(-Math.PI / 2, 0, 0)).multiply(Rflat) // packed: the coil on its edge
  // where the pod sits when the strap has opened: worked out once from the strap's own shape
  band.setStrap(CURL_OPEN, clear, 0, 0)
  const popAnchor = band.strapCenter(new Vector3())
  const POP_FROM = WALL + 13.9, POP_TOP = 130 // the buckle, 27.4 mm across, stands on the compartment's floor
  const popPos = (rise, anchor) => v3(0, rise, 0).sub(anchor.clone().applyQuaternion(Rflat))
  const podAtPopEnd = band.podCenter.clone().applyQuaternion(Rflat).add(popPos(POP_TOP, popAnchor))
  const SHOW = v3(0, 150, 0)                    // where the finished band is presented
  const BAND = v3(-6, 150, 0)                   // its middle
  const ringAtPopEnd = podAtPopEnd.clone().sub(band.podCenter.clone().applyQuaternion(Rflat)) // the band frame is centred on its loop

  // ---- the pod's place in the tray: in the middle of the cut-out, the top of its curve just under the tray's face
  band.setStrap(1, 0, 1); band.group.quaternion.copy(Rflat); band.group.position.set(0, 0, 0); band.group.updateMatrixWorld(true)
  const podBox = new Box3().setFromObject(band.pod), podSize = podBox.getSize(new Vector3()), podMid = podBox.getCenter(new Vector3())
  const SEAT = v3(0, TRAY_H - 1.2 - podSize.y / 2, 0).add(band.podCenter.clone().applyQuaternion(Rflat)).sub(podMid) // pod centre in the tray's frame
  // pod stations: shown front and centre (forward of the strap in z) while the strap rises, then over the strap and
  // down onto its end. podAtPopEnd is the pod's place on the risen strap, where its face points straight up, so
  // coming down onto it from above meets nothing. ASIDE is only a framing point for the camera
  const PRESENT = v3(0, 122, 40), ASIDE = v3(60, 105, 40)
  const OVER = new CubicBezierCurve3(PRESENT, v3(PRESENT.x, podAtPopEnd.y + 40, PRESENT.z), podAtPopEnd.clone().add(v3(0, 60, 10)), podAtPopEnd)
  const TRAY_UP = 46, TRAY_OUT = WELL.h + TRAY_UP
  const LEAVE = new CubicBezierCurve3(v3(0, TRAY_OUT, 0), v3(0, TRAY_OUT, -90), v3(-10, TRAY_OUT + 60, -200), v3(-70, 400, -260))
  const STRAP_TOP = v3(0, POP_TOP, 0)

  const drag = { yaw: 0, pitch: 0, zoom: 1, x: 0, y: 0, from: { yaw: 0, pitch: 0 } }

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
    renderer.setDrawingBufferSize(w, h, Math.min(devicePixelRatio, narrow || w <= 760 ? 2 : 1.5, Math.max(1, Math.sqrt(5e6 / (w * h)))))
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
  // scroll.html holds a still of the box in this framing at S = 0 (assets/box-*.webp): change one and the other has to follow
  function aim(tgt, az, el, dist, offsetX, S, dt) {
    explore += (exploreTo - explore) * (reduce ? 1 : 1 - Math.exp(-7.7 * dt))
    if (Math.abs(exploreTo - explore) < 1e-3) explore = exploreTo
    // phones: the model lives in the top ~55% of the screen; the copy has the bottom to itself
    // phones: the open box needs the room; once it is gone the band is framed closer
    const story = narrow ? Math.max(1.7, lerp(1.06, 0.86, clamp((S - 1.42) / 0.23)) / camera.aspect) : 1 + 1.3 * Math.max(0, 1.6 - camera.aspect) // squarer screens: further back, clear of the words beside it
    const done = even(clamp((S - 1.7) / 0.25)) // the band by itself: closer
    const whole = Math.max(lerp(1, 0.78, done), lerp(lerp(1.06, 0.86, clamp((S - 1.42) / 0.23)), 0.72, done) / camera.aspect)
    const fit = alone ? whole : lerp(story, Math.max(1.1, 0.62 / camera.aspect), explore)
    const a = MathUtils.degToRad(az), e = MathUtils.degToRad(el), d = dist * fit / drag.zoom
    camera.position.set(tgt.x + d * Math.cos(e) * Math.cos(a), tgt.y + d * Math.sin(e), tgt.z + d * Math.cos(e) * Math.sin(a))
    camera.lookAt(tgt)
    // shift the subject off-centre: sideways on wide screens, upward on phones
    if (alone) camera.setViewOffset(W, SEEN, W * drag.x, SEEN * drag.y, W, H)
    else if (narrow) camera.setViewOffset(W, SEEN, 0, SEEN * 0.2 * (1 - explore), W, H)
    else camera.setViewOffset(W, SEEN, -W * offsetX * (mirror ? -1 : 1) * (1 - explore), 0, W, H)
  }

  // camera keys: [S, target, az, el, dist, offsetX]
  const keys = [
    [0.0, v3(0, 26, 0), 58, 20, 405, 0.185],
    [0.6, v3(0, 26, 0), 64, 26, 395, 0.185],
    [1.0, v3(0, 36, 0), 66, 32, 440, 0.15],
    [1.06, v3(0, 56, 0), 74, 38, 420, 0.15],
    [1.2, v3(0, 80, 6), 82, 34, 360, 0.15],
    [1.27, v3(0, 113, 28), 84, 27, 250, 0.15], // the pod, close
    [1.3, v3(0, 110, 26), 85, 27, 255, 0.15],
    [1.36, v3(0, 74, 4), 87, 29, 450, 0.15],   // over it to the strap in the box
    [1.42, ASIDE.clone().lerp(STRAP_TOP, 0.55).setY(134), 88, 21, 640, 0.15],
    [1.47, podAtPopEnd.clone().add(v3(10, -42, 0)), 90, 18, 520, 0.15], // threading 1.45 to 1.68, the ring rising to where it is shown
    [1.67, BAND.clone().add(v3(4, -3, 0)), 103, 18, 425, 0.15],
    [1.8, BAND, 118, 17, 372, 0.15], // the ends meet by 1.76, pull to 1.93, fold to 1.96
    [1.95, BAND, 132, 14, 325, 0.15],
    [2.0, BAND, 132, 14, 315, 0.15],
    [2.34, BAND, 42, 10, 262, -0.17], // round to the inside of the pod, where the light is
    [2.75, BAND, 36, 12, 256, -0.17],
    [3.06, BAND, 46, 12, 300, 0.0], // detail: the sensor side first, then round to the front
    [3.22, BAND, 50, 12, 300, 0.0],
    [3.44, BAND, 136, 12, 300, 0.0],
    [3.54, BAND, 140, 10, 300, 0.0], // then aside, out of the way before the list comes up
    [3.84, BAND, 146, 8, 335, -0.2],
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

  function render(S, time, dt = 1 / 60, { dusk, beam, glow } = { dusk: 0, beam: 0, glow: 0 }) {
    // the studio dims with the page, leaving an outline; then the light from above comes back alone, as the beam
    const room = 1 - 0.62 * dusk
    scene.environmentIntensity = 0.5 * room; sky.intensity = 0.35 * room; rim.intensity = 1.3 * (1 - 0.35 * dusk)
    key.intensity = 3.1 * (1 - 0.85 * dusk * (1 - beam))
    const u = clamp(S - 1)                     // unboxing progress
    const lift = even(seg(u, 0, 0.085))
    const away = even(seg(u, 0.05, 0.16))
    const pull = even(seg(u, 0.09, 0.2))      // tray out of the base, the pod in it
    const podUp = ease(seg(u, 0.17, 0.27))    // pod out of the tray, to be shown
    const gone = even(seg(u, 0.21, 0.34))     // the tray leaves
    // no pause: the pod goes straight over the rising strap and threading starts as it arrives
    const pop = even(seg(u, 0.325, 0.45))     // strap rises out of its compartment, curled
    const sink = ease(seg(u, 0.42, 0.54))     // empty box leaves
    const over = even(seg(u, 0.355, 0.45))    // pod: one arc up and over the strap, down onto its end
    // the strap slides through the pod while the pod turns from the top of the ring to its side, against the slide and
    // slower than it: so the strap only ever travels one way round, and the band is upright when the ends meet
    const thread = even(seg(u, 0.445, 0.68))
    // phones: the box slides out sideways once the strap is clear of it (sinking, it would pass under the copy panel)
    const leave = narrow ? ease(seg(u, 0.38, 0.46)) : 0
    const wrap = even(seg(u, 0.56, 0.757))    // the two ends come together into one round loop, starting while the strap still slides
    const cinch = even(seg(u, 0.727, 0.93))     // the end goes through the slot, round the rim and back up, lying on the strap; pulling it tightens the loop
    const fold = even(seg(u, 0.912, 0.96))      // and its tip is pressed flat
    const rest = clamp(S - 4)

    // hero: the closed box turns slowly
    const idle = S < 1.2 ? 1 - seg(S, 0.9, 1.15) : 0
    box.rotation.y = idle * (0.1 * Math.sin(time * 0.3) - 0.35)
    box.position.set(300 * leave, -320 * sink, 0)

    // lid lifts, tilts and drifts away up and back
    lid.position.set(lerp(0, -70, away), lerp(0, 120, lift) + 260 * away, lerp(0, -160, away))
    lid.rotation.set(MathUtils.degToRad(-14 * away), 0, MathUtils.degToRad(6 * away))
    lid.visible = away < 0.999

    // the tray rises straight up until it is clear of the base; empty, it draws back from under the pod and leaves the way the lid did
    tray.position.copy(gone ? LEAVE.getPoint(gone) : v3(0, WELL.h + TRAY_UP * pull, 0))
    tray.rotation.set(MathUtils.degToRad(-14 * gone), 0, MathUtils.degToRad(6 * gone))
    tray.visible = gone < 0.999
    tray.updateMatrixWorld(true)

    // the pod rides in the tray, lifts straight out of it, and is shown; once the strap is up it goes
    // over the strap and down onto its end
    box.getWorldQuaternion(tmpQ)
    const seatW = SEAT.clone().add(v3(0, WELL.h + TRAY_UP * pull, 0)).applyMatrix4(box.matrixWorld)
    const lifted = seatW.clone().add(v3(0, podSize.y + 6, 0))
    const shown = new Quaternion().setFromEuler(new Euler(MathUtils.degToRad(24), 0, 0)).premultiply(Rflat) // face tipped to camera
    podFree.p.copy(seatW).lerp(lifted, ease(seg(podUp, 0, 0.45))).lerp(PRESENT, ease(seg(podUp, 0.35, 1)))
    if (over) podFree.p.copy(OVER.getPoint(over))
    podFree.q.copy(tmpQ).multiply(Rflat).slerp(shown, ease(seg(podUp, 0.35, 1))).slerp(Rflat, Math.min(1, over * 1.6))

    // strap: coiled on its edge below the tray; it turns to face out as it rises and uncurls, then threads and closes
    const curlNow = pop <= 0 ? CURL_COIL : lerp(CURL_COIL, CURL_OPEN, pop)
    const threadNow = lerp(clear, 0, thread)
    band.setStrap(curlNow, threadNow, fold, wrap, cinch)
    band.strap.visible = band.buckle.visible = pull > 0 // packed, the tray hides it
    if (thread === 0 && pop < 1) { // strap anchored by its centre, rising
      placeGroup(Rlay.clone().slerp(Rflat, even(seg(pop, 0.05, 0.6))), band.strapCenter(tmpV), v3(0, lerp(POP_FROM, POP_TOP, pop), 0))
      placePod(podFree.p, podFree.q, 0)
    } else { // turning about the ring's middle, which rises to where the band is shown
      const q = Rflat.clone().slerp(new Quaternion(), thread)
      placeGroup(q, new Vector3(), lerpV(ringAtPopEnd, SHOW, thread))
      placePod(band.podCenter, q, 1)
    }

    // after the unboxing: the finished band, presented; turned for the light; draggable for detail
    if (S >= 2) {
      const spin = MathUtils.degToRad(12 * rest * Math.sin(time * 0.25))
      const q = new Quaternion().setFromEuler(new Euler(0, spin, 0))
      placeGroup(q, new Vector3(), SHOW)
      band.pod.position.set(0, 0, 0); band.pod.quaternion.identity()
    }
    // its green light: faint until it comes on, then breathing slowly
    const pulse = lerp(0.3, 0.8 + 0.2 * Math.sin(time * 1.6), glow)
    band.led.material.color.setRGB(0.02, 0.35 + 0.6 * pulse, 0.2)
    band.halo.material.opacity = pulse * 0.9
    box.visible = S < 1.9 && leave < 0.999
    floor.visible = box.visible && sink < 0.01 && leave < 0.01 // shadows only while the box is on the table: under parts floating mid-air they read as grey smudges

    // rib relief: full close up, faded from afar, where ribs are ~3 px apart and crawl as the strap slides
    const near = clamp((680 - camera.position.distanceTo(band.group.position)) / 300, 0.35, 1)
    for (const [m, n] of relief) m.normalScale.setScalar(n * near)

    const [tg, az, el, dist, off] = camAt(S)
    target.copy(tg)
    const tilt = (pitch) => clamp(el + pitch, -80, 85)
    aim(target, az + drag.yaw, tilt(drag.pitch), dist, off, S, dt)
    // the lights go where the camera went. On the table only round it: tilted, that is looked at from higher up
    const a = MathUtils.degToRad(az + drag.from.yaw), up = MathUtils.degToRad(tilt(drag.pitch) - tilt(drag.from.pitch)) * Math.max(sink, leave)
    lights.quaternion.setFromAxisAngle(v3(0, 1, 0), MathUtils.degToRad(drag.from.yaw - drag.yaw)).multiply(tmpQ.setFromAxisAngle(v3(-Math.sin(a), 0, Math.cos(a)), up))
    scene.environmentRotation.setFromQuaternion(lights.quaternion)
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

  const dispose = () => { renderer.dispose(); renderer.forceContextLoss() }

  return { resize, render, marks, drag, setExplore, dispose }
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
