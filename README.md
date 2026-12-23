# Super Maudio World

Give it a song. It listens to the whole recording, grows a pixel world from it, and three performers run that world once, in time with the music.

## Start

Double-click `dist/index.html`. It opens in your browser and works offline. Press **Choose a song**, drop a file anywhere on the page, or press one of the three demo songs.

Songs can be 4 seconds to 20 minutes long. The audio never leaves your computer.

## Keys

| Key | Does |
| --- | --- |
| Space | play or pause |
| Left / Right | skip 5 seconds |
| Home | start again |
| Up / Down, X | volume, mute |
| M | the whole song as one creature; click any part of it to go there |
| S | save that picture |
| R | film the song from the start, with sound; R again to stop |
| F | full screen |
| O | open another song |

## Change it

`npm install`, then `npm run build` rebuilds `dist/`. `node serve.mjs` serves the source at http://localhost:5178.

| Folder | Holds |
| --- | --- |
| `src/audio` | listening: beats, notes, sections, returns, silences |
| `src/plan` | places, the route of each performer, the Refrain, the camera |
| `src/world/kits` | the eight places |
| `src/cast` | Pip, Moss and Wren |
| `src/render` | drawing |
| `src/app` | page, player, recorder |
| `compose` | the scores of the three demo songs, written as code |
| `preview` | pictures and a film made by the app |
