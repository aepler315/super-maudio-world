# Super Maudio World

Give it a song. The sound moves water over bare ground, and the ground keeps what the water does. By the end you are looking at land the song made.

![The land left by Seventeen Hinges](preview/4-finished.jpg)

## Start

Double-click `dist/index.html`. It opens in your browser and works offline. Press **Choose a song**, drop a file anywhere on the page, or press one of the three demo songs.

Songs can be 4 seconds to 20 minutes long. The audio never leaves your computer. It needs a browser with WebGL 2 and graphics acceleration, such as a current Chrome or Edge on a computer.

## What the sound does

| In the song | On the ground |
| --- | --- |
| Melody | springs: pitch moves where the water rises, and each note is a surge |
| Bass | the level of the tide |
| Kick and snare | banks give way beside running water |
| Loudness | how much water runs |
| A passage that returns | water rises along the same line again and finds the channels it cut before |
| The key and its notes | which way the land falls, and its low relief |

## Keys

| Key | Does |
| --- | --- |
| Space | play or pause |
| Left / Right | skip 5 seconds |
| Home | start again |
| Up / Down, X | volume, mute |
| M | the finished land; click any part of it to hear the moment that shaped it |
| S | save the picture on screen |
| R | record a video from the start, with sound; R again to stop |
| F | full screen |
| O | open another song |

## Change it

`npm install`, then `npm run build` rebuilds `dist/`. `node serve.mjs` serves the source at http://localhost:5178.

| Folder | Holds |
| --- | --- |
| `src/audio` | listening: beats, notes, sections, returns, silences |
| `src/ground/forces.js` | what the song does to the ground, sixty times a second |
| `src/ground/water.js` | the water and silt simulation, and the view of it |
| `src/app` | page, player, recorder |
| `compose` | the scores of the three demo songs, written as code |
| `preview` | pictures made by the app |
