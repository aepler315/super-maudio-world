# Super Maudio World: rules for changes

- The world remembers. What the sound does to the ground must still be there later in the song.
- The state at a moment depends only on the song up to that moment. No `Math.random` or `Date` in `src/ground`; jumping to a time must give the same pixels as playing there.
- The demo songs go through the same analysis as any file. Never give them hints.
- Melody, bass and percussion are three forces told apart by how they act on the land: springs, tide, breaking banks.
- One look. No mode switch, no on-screen statistics.
- Audio stays on the user's computer. No network calls.
- After a change run `npm run build` and look at the start, middle and end of all three demo songs, and at one song of five minutes or more.

## Graphic style (owner's decision, December 2026)

The first illustrated pixel-art look, with characters and a moving camera, was rejected as too busy, too nauseating and too authored. The owner then chose Delta, a tidal flat seen from straight above.

- It must feel discovered rather than authored: set up a process, let the sound drive it, and show what it leaves behind. Never draw a picture of an idea.
- Not cute and not cartoon. No characters, props or lettering in the picture.
- Calm to watch and uncluttered. The view never moves, zooms, tilts or flashes.
