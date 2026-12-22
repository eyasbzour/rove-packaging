// The strap's fabrics, as real surfaces: each is a height map in millimetres that the shader looks into (parallax
// occlusion mapping), so near threads hide the ones behind them, the key light throws their shadows into the gaps, and
// the weave shifts as the strap turns. One texture a fabric: red and green the slope, blue the square root of its tone, alpha the height.
import { DataTexture, RGBAFormat, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter, MeshPhysicalMaterial, ShaderChunk } from 'three'

export const CORD = 1.93, THREAD = 0.6214 // mm from cord to cord along the strap, and from thread to thread across it (off the factory's view)

function rand(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }

// at(u, v) in mm gives [height in mm below 0 .. depth, tone 0..1]; tile: the repeat, mm; depth: from the highest point to the lowest
function surface(w, h, tile, depth, aniso, at) {
  const hgt = new Float32Array(w * h), data = new Uint8Array(w * h * 4), du = tile[0] / w, dv = tile[1] / h
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const [z, tone] = at((x + 0.5) * du, (y + 0.5) * dv)
    hgt[i] = z; data[i * 4 + 2] = 255 * Math.sqrt(tone); data[i * 4 + 3] = 255 * Math.min(1, Math.max(0, z / depth))
  }
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const row = y * w, a = (hgt[row + ((x + w - 1) % w)] - hgt[row + ((x + 1) % w)]) / (2 * du), b = (hgt[((y + h - 1) % h) * w + x] - hgt[((y + 1) % h) * w + x]) / (2 * dv)
    const k = 127.5 / Math.sqrt(a * a + b * b + 1)
    data[i * 4] = 127.5 + a * k; data[i * 4 + 1] = 127.5 + b * k
  }
  const t = new DataTexture(data, w, h, RGBAFormat)
  t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true
  t.anisotropy = aniso; t.repeat.set(1 / tile[0], 1 / tile[1]); t.needsUpdate = true
  return { t, tile, depth }
}

// the outside: cords across the strap, half round, each wrapped in thread. The threads line up from cord to cord
function wovenSurface(aniso) {
  const cords = 6, threads = 14, R = rand(7), own = Array.from({ length: cords * threads }, () => [R() - 0.5, R(), R() - 0.5]), hair = Array.from({ length: threads * 9 }, () => R())
  return surface(768, 448, [cords * CORD, threads * THREAD], 0.63, aniso, (u, v) => {
    const c = Math.floor(u / CORD), n = Math.floor(v / THREAD), [shift, tone, high] = own[c * threads + n]
    const x = u - (c + 0.5) * CORD, b = Math.min(1, Math.abs((v / THREAD - n - 0.5) * 2 + shift * 0.16) / 0.98) // across the cord; across the thread
    const strand = hair[Math.floor((v / THREAD) * 9)] // the fibres run along the thread
    const r = 0.92 - 0.27 * Math.pow(b, 2.1) + 0.05 * high - 0.02 * strand // the cord's radius there
    const z = Math.sqrt(Math.max(0, r * r - x * x)) * 0.68
    return [z, (0.03 + 0.014 * tone + 0.024 * strand) * (1 - 0.85 * Math.pow(b, 3)) * (0.35 + 0.65 * z / 0.63)] // darker where two threads meet
  })
}
// the inside: soft loop fabric, a fine even nap
function loopSurface(aniso) {
  const n = 256, R = rand(3); let f = Float32Array.from({ length: n * n }, () => R())
  for (let k = 0; k < 2; k++) f = f.map((v, i) => { const y = (i / n) | 0, x = i % n; return (2 * v + f[y * n + ((x + 1) % n)] + f[y * n + ((x + n - 1) % n)] + f[((y + 1) % n) * n + x] + f[((y + n - 1) % n) * n + x]) / 6 })
  return surface(n, n, [10, 10], 0.2, aniso, (u, v) => { const h = Math.min(1, Math.max(0, (f[Math.floor((v / 10) * n) * n + Math.floor((u / 10) * n)] - 0.25) * 2)); return [0.2 * h, 0.012 + 0.022 * h] })
}
// the edges: grey tape in an open basket weave, upright strands over cross bars, eyes between
function tapeSurface(aniso) {
  const p = 0.475, round = (d) => Math.sqrt(Math.max(0, 1 - d * d))
  return surface(128, 128, [4 * p, 4 * p], 0.14, aniso, (u, v) => {
    const x = u / p, y = v / p, r = Math.floor(y)
    let z = 0.06 * round((y - r - 0.33) / 0.3), tone = z > 0 ? 0.13 : 0.015
    for (const q of [r, r - 1]) { // the strand of this row, and the one reaching down from the row above
      const s = x - ((((q % 2) + 2) % 2) * 0.5), dx = (s - Math.floor(s) - 0.5) / 0.3, dy = (y - q - 0.8) / 0.42, h = 0.14 * round(dx) * Math.pow(round(dy), 0.5)
      if (h > z) { z = h; tone = 0.2 }
    }
    return [z, tone]
  })
}

// a material whose surface is one of the above
function cloth({ t, tile, depth }, options) {
  const m = new MeshPhysicalMaterial({ normalMap: t, roughness: 0.75, ...options })
  Object.assign(m.defines, { CLOTH_TILE: `vec2(${tile.map((v) => v.toFixed(4))})`, CLOTH_DEPTH: depth.toFixed(4) })
  m.onBeforeCompile = weave
  return m
}
// Shared by the three. Distances are in mm; clothNear: 1 up close, 0 where a thread is under a few pixels and the plain slope does
function weave(shader) {
  const swap = (chunk, glsl) => { shader.fragmentShader = shader.fragmentShader.replace(`#include <${chunk}>`, glsl) }
  swap('clipping_planes_pars_fragment', /* glsl */`#include <clipping_planes_pars_fragment>
    vec2 clothDx, clothDy, clothUv; float clothNear; mat3 clothFrame;
    float clothAt( vec2 uv ) { return textureGrad( normalMap, uv, clothDx, clothDy ).a; }
    float clothShade( vec3 L ) { // how much of the light the neighbouring threads let through
      vec3 l = vec3( dot( L, clothFrame[ 0 ] ), dot( L, clothFrame[ 1 ] ), dot( L, clothFrame[ 2 ] ) );
      if ( clothNear == 0.0 || l.z <= 0.0 ) return 1.0;
      float from = clothAt( clothUv ), shut = 0.0; vec2 run = l.xy / max( l.z, 0.25 ) * CLOTH_DEPTH / CLOTH_TILE;
      for ( int i = 1; i <= 7; i ++ ) { float up = ( 1.0 - from ) * float( i ) / 7.0; shut = max( shut, clothAt( clothUv + run * up ) - from - up ); }
      return 1.0 - clothNear * smoothstep( 0.02, 0.2, shut );
    }`)
  swap('map_fragment', /* glsl */`
    clothUv = vNormalMapUv; clothDx = dFdx( clothUv ); clothDy = dFdy( clothUv );
    clothNear = 1.0 - smoothstep( 0.1, 0.28, max( length( clothDx * CLOTH_TILE ), length( clothDy * CLOTH_TILE ) ) );
    clothFrame = getTangentFrame( - vViewPosition, normalize( vNormal ), clothUv * CLOTH_TILE );
    clothFrame[ 0 ] = normalize( clothFrame[ 0 ] ); clothFrame[ 1 ] = normalize( clothFrame[ 1 ] );
    if ( clothNear > 0.0 ) { // walk down the line of sight until it meets the surface
      vec3 eye = normalize( vViewPosition ), e = vec3( dot( eye, clothFrame[ 0 ] ), dot( eye, clothFrame[ 1 ] ), dot( eye, clothFrame[ 2 ] ) );
      vec2 run = - e.xy / max( e.z, 0.2 ) * CLOTH_DEPTH / CLOTH_TILE * clothNear;
      float n = mix( 22.0, 9.0, clamp( e.z, 0.0, 1.0 ) ), d = 0.0, gap = 1.0 - clothAt( clothUv ), last = gap;
      for ( int i = 0; i < 22 && gap > 0.0; i ++ ) { last = gap; d += 1.0 / n; gap = 1.0 - d - clothAt( clothUv + run * d ); }
      if ( d > 0.0 ) d -= gap / ( gap - last ) / n; // back to where it crossed
      clothUv += run * clamp( d, 0.0, 1.0 );
    }
    vec4 clothTexel = textureGrad( normalMap, clothUv, clothDx, clothDy );
    diffuseColor.rgb *= clothTexel.b * clothTexel.b;`)
  swap('roughnessmap_fragment', 'float roughnessFactor = mix( 1.0, roughness, clothTexel.a );')
  swap('normal_fragment_maps', /* glsl */`
    vec2 slope = ( clothTexel.rg * 2.0 - 1.0 ) * normalScale;
    normal = normalize( tbn * vec3( slope, sqrt( max( 0.06, 1.0 - dot( slope, slope ) ) ) ) );`)
  swap('lights_fragment_begin', ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight );
    #if UNROLLED_LOOP_INDEX == 0
      directLight.color *= clothShade( directLight.direction );
    #endif`))
  swap('aomap_fragment', /* glsl */`
    float open = mix( 0.12, 1.0, clothTexel.a ); // little of the room's light reaches down between the threads
    reflectedLight.indirectDiffuse *= open; reflectedLight.indirectSpecular *= open * open;`)
}

export function strapCloths(aniso) {
  return {
    woven: cloth(wovenSurface(aniso), { roughness: 0.46, specularIntensity: 1, envMapIntensity: 0.8 }),
    tape: cloth(tapeSurface(aniso), { roughness: 0.85, specularIntensity: 0.5, envMapIntensity: 0.5 }),
    loop: cloth(loopSurface(aniso), { roughness: 0.96, specularIntensity: 0.3, envMapIntensity: 0.45 }),
  }
}
