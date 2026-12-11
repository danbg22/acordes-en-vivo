// Prueba: analiza la canción de demostración sintetizada y comprueba tonalidad, tempo y acordes.
// Ejecutar con:  node tests/demo.test.js
const C = require('../src/core.js');
(async () => {
  const { x, prog, bpm } = C.demoSong(22050);
  const y = new Float32Array(x.length >> 1);
  for (let i = 0; i < y.length; i++) y[i] = (x[2 * i] + x[2 * i + 1]) / 2; // 22050 -> 11025 Hz
  const r = await C.analyze(y, 11025);
  const spb = 60 / bpm, got = prog.map((_, i) => {
    const t = (i * 4 + 2) * spb, s = r.segs.find(g => t >= g.start && t < g.end);
    return s ? C.chordName(s.root, s.q) : '?';
  });
  const ok = got.filter((g, i) => g === prog[i]).length;
  console.log('Tonalidad:', C.NOTES[r.key.tonic], r.key.mode, '| Tempo:', r.bpm.toFixed(1), 'BPM');
  console.log('Esperado:', prog.join(' '));
  console.log('Detectado:', got.join(' '));
  console.log(`Acordes correctos: ${ok}/${prog.length}`);
  const pass = ok === prog.length && C.NOTES[r.key.tonic] === 'C' && Math.abs(r.bpm - bpm) < 2;
  console.log(pass ? 'OK' : 'FALLO'); process.exit(pass ? 0 : 1);
})();
