// Listens to the song and works out what it does to the ground, away from the page, so the page stays responsive.
import { analyse } from '../audio/analyse.js';
import { forcesOf } from '../ground/forces.js';

const breathe = () => new Promise(r => setTimeout(r, 0));
self.onmessage = async ({ data }) => {
  try {
    const analysis = await analyse(data.channels, data.rate, p => self.postMessage({ p }), breathe); data.channels = null;
    const forces = forcesOf(analysis); self.postMessage({ forces }, [forces.src.buffer, forces.tide.buffer, forces.hits.buffer, forces.ground.buffer]);
  } catch (e) { self.postMessage({ error: String((e && e.stack) || e) }); }
};
