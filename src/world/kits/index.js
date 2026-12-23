import marsh from './marsh.js'; import foundry from './foundry.js'; import rooftops from './rooftops.js'; import deep from './deep.js';
import meadow from './meadow.js'; import tundra from './tundra.js'; import ember from './ember.js'; import orrery from './orrery.js';
export const KITS = [marsh, foundry, rooftops, deep, meadow, tundra, ember, orrery];
export const kitById = Object.fromEntries(KITS.map(k => [k.id, k]));
