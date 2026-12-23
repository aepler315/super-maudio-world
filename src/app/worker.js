// Listens to the song and plans the whole run away from the page, so the page stays responsive.
import { analyse } from '../audio/analyse.js';
import { planShow } from '../plan/plan.js';

const breathe = () => new Promise(r => setTimeout(r, 0));
self.onmessage = async ({ data }) => {
  try {
    const tell = stage => (p, label) => self.postMessage({ stage, p, label });
    tell('listen')(0, 'Listening');
    const analysis = await analyse(data.channels, data.rate, tell('listen'), breathe);
    data.channels = null;
    self.postMessage({ show: await planShow(analysis, tell('plan'), breathe) });
  } catch (e) { self.postMessage({ error: String((e && e.stack) || e) }); }
};
