# Banco de pruebas y empaquetado del oído neuronal

- `gen.py`: genera 8 canciones (MIDI + soundfont FluidR3 con fluidsynth) con acordes conocidos. `python3 gen.py bench`
- `bench.js`: compara el cromagrama clásico con la red neuronal sobre esas canciones (`npm i @spotify/basic-pitch @tensorflow/tfjs-node`). `node bench.js bench`
- `bp-entry.js` + `tf-shim.js`: empaquetan TensorFlow.js + Basic Pitch para el navegador:
  `npx esbuild bp-entry.js --bundle --minify --format=iife --alias:@tensorflow/tfjs=./tf-shim.js --outfile=../../vendor/basic-pitch.bundle.js`
