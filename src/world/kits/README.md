# Place kit interface
`src/world/kits/<id>.js` default-exports an object:

```js
export default {
  id: 'marsh', name: 'The Reed Organ',
  // how well this place suits a passage; f = {energy, density, bright, tonal, pulse, drum, bass, lead, mode(0 major,1 minor), meter, range} all 0..1 except meter
  fit(f) { return 0..1 },
  // v = {key 0..11, mode, bright, energy, seed}. Vary hue tastefully per song, keep identity.
  palette(v) { return { ink, sky:[6 colours top to horizon], fog, rim, light, shadow, abyss, accent, accent2, ...anything private } },
  gravityWell: false,                 // true if slabs here may flip gravity
  water: null | { y: 26, colour, glint },  // reflective plane at world y, or null
  weather: null | { kind:'rain'|'snow'|'ember'|'petal'|'bubble'|'dust'|'spark'|'leaf', density:0..1, colour, wind },
  sun: { x: 0.72, y: 0.3, r: 46 } | null, // position in screen fractions, for light direction and glow only; paint the disc in sky()

  sky(P, stage, seed) -> Px            // exactly 960x540. Static backdrop: gradient, sun/moon, stars, far haze. Horizon at y=389.
  layers(P, stage, seed) -> [{ c: Px, depth, y, drift? }]  // 4 to 6, sorted far to near. Each at least 1280 wide, seamlessly tileable in x.
      // depth: 0 = infinitely far, 1 = play plane; use about .06 .14 .26 .42 .62. y = world y of the canvas TOP edge as seen with the camera at rest.
      // The bottom of each layer must be opaque down to at least world y = +60 or fade behind the next layer: no visible cut edges.
      // drift = px/second for clouds.
  ground(p, o)                         // paint one chunk of island into p (Px). o = {x0, w, top, h(x), bottom(x), P, stage, seed}
      // world x = x0 + canvas x; world y = canvas y - top. h(x) is the walkable surface (world y, steps and slopes, varies -70..+10),
      // bottom(x) is the underside of the floating island (world y, about +90..+260). Fill between them. Must be seamless between chunks:
      // derive all detail from world x with hash(), never from canvas x. Leave a clean lit lip exactly at h(x): feet touch there.
      // Overhang decoration above h(x) at most 5px tall (grass, snow), nothing taller.
  platform(w, o) -> Px                 // canvas (w+32) x 96. Standing surface is y=16 from x=16 to 16+w. o = {kind:'ledge'|'bounce'|'perch'|'slab', stage, seed, P}
      // ledge 60..160 wide one-way platform; bounce 44 wide springy thing; perch 26 wide; slab 120..260 wide and flat on BOTH faces (y=16 and y=40)
  growth(stage, o) -> Px               // 72 x 176. What grows from a stomp crater. stage 0: fresh crack or crater, max 10px tall. stages 1,2,3: a stem/pillar/structure
      // with a flat standing top about 40px wide at EXACTLY 40, 80, 120 px above the base. Base centre is (36,160).
  tower(o) -> Px                       // 56 x 240, base at the bottom centre. A tall thing that can be toppled. After falling (rotated 90 degrees clockwise) its LEFT edge becomes the top surface, so keep x = 8 a straight walkable edge.
  landmark(state, o) -> Px             // 360 x 340, base at y=320. THE signature structure of the place. state 0 as first seen (dormant), 1 stirring, 2 awake and transformed.
  props(o) -> [{ c: Px, ax, ay, weight, layer:'back'|'front', sway:0..1, light?:{x,y,r,colour} }]  // 8 to 14 props of varied size, ax/ay anchor on ground
  hook(o) -> Px                        // 40x40, swing anchor. The rope attaches at (20,30).
  folk(o) -> [{ frames:[Px...], fps, kind:'walk'|'fly'|'swim'|'hop'|'sit', count, y:[min,max] world y, depth:.5...1, react:'scatter'|'look'|'dance' }]  // 3 to 5 species of inhabitants with 2 to 6 animation frames
}
```
`stage` 0, 1, 2 = first visit, a return, late or final return. Same seed, same large silhouettes and geography, but the place has GROWN: 0 is young or dormant, 1 is inhabited and richer, 2 is awakened and strange (a hill turns out to be a face, the moon opens, pipes bloom, gears lift the horizon). It should feel startling, and still be recognisable as the same location.
