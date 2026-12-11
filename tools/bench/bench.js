// Compara el método actual (cromagrama FFT) con notas de Basic Pitch (red neuronal) sobre canciones con acordes conocidos.
const fs = require('fs'), path = require('path');
const tf = require('@tensorflow/tfjs-node');
const { BasicPitch } = require('@spotify/basic-pitch');
const C = require('../../src/core.js');
const dir = process.argv[2] || 'bench', meta = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json')));
const NOTES = C.NOTES, QI = C.QI;
function readWav(p) {
  const b = fs.readFileSync(p); let o = 12, fmt, data;
  while (o < b.length) { const id = b.toString('ascii', o, o + 4), sz = b.readUInt32LE(o + 4);
    if (id === 'fmt ') fmt = { ch: b.readUInt16LE(o + 10), sr: b.readUInt32LE(o + 12), bits: b.readUInt16LE(o + 22) };
    if (id === 'data') data = b.subarray(o + 8, o + 8 + sz); o += 8 + sz + (sz & 1); }
  const n = data.length / 2 / fmt.ch, x = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let c = 0; c < fmt.ch; c++) s += data.readInt16LE((i * fmt.ch + c) * 2); x[i] = s / fmt.ch / 32768; }
  return { x, sr: fmt.sr };
}
const parse = c => { const m = c.match(/^([A-G][#b]?)(.*)$/); let r = NOTES.indexOf(m[1]); if (r < 0) r = ['C','Db','D','D#','E','F','Gb','G','G#','A','A#','B'].indexOf(m[1]); return { r, q: QI[m[2] || 'M'] }; };
const fam = q => q < 0 ? 'N' : C.QUAL[q].fam;
function score(segs, truth, dur) {
  let tot = 0, mm = 0, ex = 0;
  for (let t = 0.05; t < Math.min(dur, truth[truth.length - 1][1]); t += 0.05) {
    const g = truth.find(x => t >= x[0] && t < x[1]); if (!g) continue; const T = parse(g[2]);
    const s = segs.find(x => t >= x.start && t < x.end); tot++;
    if (s && s.root === T.r && fam(s.q) === fam(T.q)) { mm++; if (s.q === T.q) ex++; }
  }
  // error de frontera: para cada cambio real, distancia al cambio detectado más cercano
  const ch = segs.slice(1).map(s => s.start), errs = [];
  truth.slice(1).forEach((g, i) => { if (g[2] !== truth[i][2] && ch.length) errs.push(Math.min(...ch.map(c => Math.abs(c - g[0])))); });
  errs.sort((a, b) => a - b);
  return { mm: mm / tot, ex: ex / tot, bmed: errs[errs.length >> 1] || 0, bhit: errs.filter(e => e < 0.25).length / (errs.length || 1) };
}
const KEYS=['fft','m5','m5f86','m7','m5s','m6'];
(async () => {
  const model = tf.loadGraphModel('file://' + require.resolve('@spotify/basic-pitch/model/model.json'));
  const bp = new BasicPitch(model), res = {};
  for (const m of meta) {
    const { x, sr } = readWav(m.wav); if (sr !== 22050) throw new Error('sr');
    const y = new Float32Array(x.length >> 1); for (let i = 0; i < y.length; i++) y[i] = (x[2 * i] + x[2 * i + 1]) / 2;
    const frames = []; const t0 = Date.now();
    await bp.evaluateModel(x, (f) => frames.push(...f), () => {});
    const bpTime = (Date.now() - t0) / 1000, post = new Float32Array(frames.length * 88); frames.forEach((f, i) => post.set(f, i * 88));
    const N_ = (mix, fps, shift) => ({ notes: { post, fps, shift }, mix });
    const runs = { fft: {}, m5: N_(0.5, 22050/256, 0), m5f86: N_(0.5, 86, 0), m7: N_(0.7, 86, 0), m5s: N_(0.5, 86, -0.05), m6: N_(0.6, 86, 0) };
    const dur = x.length / sr; res[m.name] = { bpTime: bpTime.toFixed(1) + 's/' + dur.toFixed(0) + 's' };
    for (const [k, opt] of Object.entries(runs)) { const r = await C.analyze(y, 11025, () => {}, opt); res[m.name][k] = score(r.segs, m.truth, dur); res[m.name].bpm = r.bpm.toFixed(0) + '/' + m.bpm; }
  }
  const avg = {}; for (const k of KEYS) { avg[k] = {}; for (const f of ['mm', 'ex', 'bmed', 'bhit']) avg[k][f] = Object.values(res).reduce((a, r) => a + r[k][f], 0) / meta.length; }
  const pct = v => (v * 100).toFixed(0).padStart(3) + '%';
  console.log('variantes:',KEYS.join(' | '));
  for (const [n, r] of Object.entries(res)) console.log(n.padEnd(11), '|', r.bpm.padEnd(7), '|', KEYS.map(k => `${pct(r[k].mm)} ${pct(r[k].ex)} ${pct(r[k].bhit)} (${r[k].bmed.toFixed(2)}s)`).join(' | '), '|', r.bpTime);
  console.log('PROMEDIO    |         |', KEYS.map(k => `${pct(avg[k].mm)} ${pct(avg[k].ex)} ${pct(avg[k].bhit)} (${avg[k].bmed.toFixed(2)}s)`).join(' | '));
})();
