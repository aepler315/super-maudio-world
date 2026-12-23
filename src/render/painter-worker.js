import { paintPlace } from './paint.js';
self.onmessage = async ({ data }) => {
  try {
    await paintPlace(data.pl, data.stage, async (k, d) => {
      if (!d) return self.postMessage({ k, d });
      if (d instanceof OffscreenCanvas) d = { c: d };
      if (d.c instanceof OffscreenCanvas) { const c = d.c.transferToImageBitmap(); self.postMessage({ k, d: { ...d, c } }, [c]); } else self.postMessage({ k, d });
    });
  } catch (e) { self.postMessage({ error: String((e && e.stack) || e) }); }
};
self.postMessage({ ready: 1 });
