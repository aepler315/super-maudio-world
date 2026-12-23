# Performer interface
`src/cast/<pip|moss|wren>.js` default-exports:
```js
export default {
  id, size: { w, h },              // standing size in px
  colours: { main, light, dark, accent },
  draw(p, s)                       // paint into p (Px, 112x112, already cleared). Feet centre is (56,84). Draw facing RIGHT and upright; the engine mirrors and handles gravity flips.
}
```
`s` (pose state, all continuous unless noted):
- move: 'idle'|'run'|'jump'|'fall'|'land'|'glide'|'swing'|'grind'|'slide'|'stomp'|'spin'|'dash'|'bounce'|'ride'|'carry'|'carried'|'throw'|'thrown'|'catch'|'cling'|'hang'|'cheer'|'sit'|'look'|'bow'
- u: 0..1 progress through this move; a: seconds since it began; left: seconds until it ends
- next: the move that follows (anticipate it when left < 0.12)
- prev: the move before (recover from it when a < 0.12)
- vx, vy: px/s in facing space (vx >= 0 usually); stride: distance run in px (drive the leg cycle from this so feet never slide)
- power: 0..1 strength of the musical event that starts this move; land: 0..1 impact squash still ringing, already decayed by the engine
- rope: angle in radians of the rope from vertical (swing), else 0
- rot: extra whole-body rotation in radians that YOU must apply by rotating the pose skeleton before rasterising (never rotate pixels)
- look: {x,y} unit vector toward what it is watching, in facing space; t: song time (blinks, cloth); mood: 0 calm .. 1 ecstatic; tint: null
Compute a skeleton, then rasterise limbs with integer pixels, 1px ink outline via p.outline, 3 to 5 tone shading, lit from the upper right.
Hands on the rope: for swing/hang, the grip point is directly above the feet centre by size.h + 10 px, along the rope angle.
For ride/grind the feet stay flat on y=84.
