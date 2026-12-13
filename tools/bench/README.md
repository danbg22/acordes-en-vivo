# Banco de pruebas y empaquetado del oído neuronal

- `gen.py`: genera 8 canciones (MIDI + soundfont FluidR3 con fluidsynth) con acordes conocidos. `python3 gen.py bench`
- `bench.js`: compara el cromagrama clásico con la red neuronal sobre esas canciones (`npm i @spotify/basic-pitch @tensorflow/tfjs-node`). `node bench.js bench`
- `bp-entry.js` + `tf-shim.js`: empaquetan TensorFlow.js + Basic Pitch para el navegador:
  `npx esbuild bp-entry.js --bundle --minify --format=iife --alias:@tensorflow/tfjs=./tf-shim.js --outfile=../../vendor/basic-pitch.bundle.js`

## Set difícil y simulación del modo en vivo (2026-12-11)
- `python3 gen_hard.py hard` — canciones con tempo que se mueve ±6 %, acordes anticipados medio pulso, intro sin batería.
- `node cache.js hard` — guarda la salida de Basic Pitch (notas y ataques) en `cache/`.
- `node ev.js [core.js] nombre hard` — pulso (F ±70 ms), acordes, cambios a <0,1 s y <0,25 s.
- `HM=25 node livesim.js ../../src/core.js hard` — simula el modo en vivo (análisis cada 8 s + re-decisión global).
Resultado histórico (set difícil, simulación en vivo, asociación anterior por frontera más cercana): cambios a <0,1 s 77,6 → 82,5 %, <0,25 s 80,7 → 86,4 %, acordes 89,5 → 90,0 %.

La métrica actual de cambios se empareja uno a uno. Los cambios omitidos
reducen la recuperación y los cambios sobrantes se cuentan como extras.


## Consumo (2026-12-13)
- `node tools/bench/consumo-navegador.js 90` (con el repo servido en :8000; `SAVER=on` para el modo ahorro): CPU de la pestaña en Chromium
  escuchando la demo larga (~4 min). Lo que más gastaba: las barritas de notas con transición CSS de altura (50 relayouts/s).
- `LEN=200 python3 gen_hard.py long` genera versiones de ~3,5 min de las canciones del set difícil.
