// Records the stage canvas and the song into one video file.
const KINDS = [
  ['video/mp4;codecs=avc1.640033,mp4a.40.2', 'mp4'], ['video/mp4;codecs=avc1.64002A,mp4a.40.2', 'mp4'], ['video/mp4;codecs=avc1.4D402A,mp4a.40.2', 'mp4'],
  ['video/webm;codecs=vp9,opus', 'webm'], ['video/webm;codecs=vp8,opus', 'webm'], ['video/webm', 'webm'], ['video/mp4', 'mp4'],
];
const can = m => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } };

export const fileName = (title, tail) => `${(title || 'Song').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'Song'} - ${tail}`;
export function download(blob, name) { const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }

export class Recorder {
  constructor() { this.rec = null; this.chunks = []; }
  get active() { return !!this.rec; }
  static kinds() { return typeof MediaRecorder !== 'undefined' && HTMLCanvasElement.prototype.captureStream ? KINDS.filter(k => can(k[0])) : []; }
  /** Throws when no format works. onBreak(error) fires if the encoder gives up on the way. */
  start(canvas, audio, onBreak) {
    let last;
    for (const [mimeType, ext] of Recorder.kinds()) {
      const film = canvas.captureStream(60), stream = new MediaStream([...film.getVideoTracks(), ...audio.getAudioTracks()]);
      try {
        const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 18e6, audioBitsPerSecond: 256000 });
        this.chunks = []; this.ext = ext; this.type = mimeType.split(';')[0]; this.film = film;
        rec.ondataavailable = e => { if (e.data && e.data.size) this.chunks.push(e.data); };
        rec.onerror = e => { if (this.rec === rec) onBreak(e.error || e); };
        rec.start(1000); this.rec = rec; return mimeType;
      } catch (e) { last = e; film.getTracks().forEach(t => t.stop()); }
    }
    throw last || new Error('MediaRecorder is missing');
  }
  pause() { if (this.rec && this.rec.state === 'recording') this.rec.pause(); }
  resume() { if (this.rec && this.rec.state === 'paused') this.rec.resume(); }
  /** Resolves to { blob, ext }, or null when nothing was captured. */
  async stop() {
    const rec = this.rec, film = this.film, chunks = this.chunks, type = this.type, ext = this.ext; if (!rec) return null; this.rec = null;
    await new Promise(done => { const id = setTimeout(done, 8000); rec.onstop = () => { clearTimeout(id); done(); }; try { if (rec.state === 'inactive') { clearTimeout(id); done(); } else rec.stop(); } catch { done(); } });
    film.getTracks().forEach(t => t.stop()); const blob = new Blob(chunks, { type }); return blob.size ? { blob, ext } : null;
  }
}
