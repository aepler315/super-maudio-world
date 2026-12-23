# SUPER MAUDIO WORLD: shared contract

## The idea
The world remembers. Each distinct musical passage is a PLACE: a floating island at fixed coordinates in one long world. When the music returns, the three performers travel back to it. What they did there has become terrain. After each passage their route peels off the ground and joins the body of THE REFRAIN, a sky-serpent that starts as a hand-sized ribbon and ends as the whole song. Endings are the Refrain's.

- PIP: small, quick, triangular silhouette with two huge ears, hot vermilion. Attacks and percussion. Wall kicks, spins, dashes, grinds.
- MOSS: wide, heavy, square silhouette, deep cobalt with mossy back. Weight and bass. Stomps, carries, throws partners, catches them.
- WREN: tall, thin, vertical silhouette, cream with a long magenta scarf and an umbrella-like wing-cape. Melody. Glides, swings, long arcs; altitude follows the tune.

## Units and conventions
- 1 world unit = 1 art pixel. Canvas-style axes: x right, y DOWN. Ground baseline of a place is y = 0; the sky is negative y.
- The normal view is 640x360 art pixels at zoom 1, with y = 0 about 72% down the screen. Zoom ranges from 0.3 (wide) to 1.8 (close). All layers share one pixel size.
- Key light comes from the upper RIGHT. Lit faces: top and right. Shadow: left and underneath, hue-shifted cool, never plain black.
- Everything is deterministic. No Math.random, no Date. Use rng(seed) / hash() from src/core/math.js.
- Everything shown is a pure function of song time t, because seeking must be exact. No accumulating state.
- ES modules, no dependencies, no network, no external images. Art is painted by code with src/art/px.js (integer pixels, hard edges, dithering through bayer/bands; never anti-aliased paths, blur, shadowBlur or canvas gradients).
- Performance: everything in a kit is painted once into canvases and cached by the engine. Characters are painted every frame, so they must be cheap (under 0.4 ms each).

## Art direction
Premium 16-bit-plus pixel art: crisp clusters, hue-shifted ramps, no noise-confetti, no banding "pillow" shading. Large readable shapes first, then medium, then detail in SELECTED areas. Value plan, always obeyed:
- sky and far layers: low contrast, light or hazy, narrow value range
- mid layers: a little more contrast, still clearly behind
- the PLAY BAND (y from 0 up to -190 near the ground plane) must stay calm behind the performers: no high-contrast verticals or tiny bright speckles there in layers with depth > 0.35
- play-plane objects (ground, platforms): strongest contrast, 1px dark outline in P.ink, bright top edge that says "you can stand here"
- foreground: near-black silhouettes, sparse, bottom 50px or top corners only
Each place must be identifiable from its black silhouette alone. A palette swap of another place is a failure.
