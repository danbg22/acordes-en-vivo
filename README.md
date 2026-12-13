# Acordes en vivo

App web para tocar cualquier canción. Detecta la tonalidad y los acordes y te muestra en tiempo real qué tocar en guitarra, piano, bajo o ukelele.

## Qué hace

- **Modo YouTube**: busca una canción (o pega un enlace) y se reproduce con el reproductor oficial de YouTube. Mientras suena, la app la *escucha* capturando el audio de la pestaña (Chrome/Edge de computadora) o por el micrófono, y saca los acordes en vivo. Los acordes se guardan en tu navegador: la próxima vez que pongas ese video verás también el acorde que viene.
- **Letra con acordes** (botón "Letra" o tecla L): busca la letra sincronizada en [LRCLIB](https://lrclib.net) (base comunitaria y gratuita de archivos .lrc) a partir del título del video, o la pegas tú. Los acordes que la app detecta se colocan encima de la palabra donde cambian, como en un cancionero, y la letra avanza sola con la canción. Si la letra no trae tiempos, se marcan tocando Enter al empezar cada línea. *Ojo:* LRCLIB no es una fuente licenciada; antes de cobrar por la app habría que usar un proveedor con licencia de las editoriales (p. ej. Musixmatch).
- **Modo archivo**: carga un MP3/WAV y se analiza completo: tonalidad, tempo, pulso, acordes, recursos musicales (cadencias, ii–V–I, progresiones pop, acordes prestados…) y rearmonizaciones (simplificada, con séptimas, dominantes secundarias, sustitución tritonal, relativos).
- Diagramas con digitación para guitarra (con sugerencia de cejilla), piano (dos manos), bajo y ukelele. Notas en C D E o Do Re Mi. Metrónomo y transposición.

La app **nunca descarga ni guarda el audio de YouTube**: sólo lo escucha mientras suena, igual que lo haría un músico, y guarda los acordes detectados.

## Cómo está hecha

Es una web estática, sin servidor ni paso de compilación. Todo el análisis corre en el navegador.

El reconocimiento combina dos "oídos":
- **Cromagrama clásico** (FFT): mide la energía de las 12 notas.
- **Red neuronal [Basic Pitch](https://github.com/spotify/basic-pitch-ts)** de Spotify (Apache 2.0): estima qué notas suenan. Se descarga sólo cuando hace falta (`vendor/`). En un banco de 8 canciones sintetizadas con instrumentos reales, la combinación acertó el 91 % del tiempo frente al 83 % del método clásico, y los cambios de acorde cayeron a menos de 0,25 s el 94 % de las veces (antes el 82 %).

| Archivo | Qué contiene |
| --- | --- |
| `index.html` | La página |
| `config.js` | Configuración pública (clave de la API de YouTube) |
| `src/ear.js` | Carga y uso de la red neuronal Basic Pitch |
| `vendor/` | TensorFlow.js + Basic Pitch empaquetados, modelo y licencias |
| `src/core.js` | Análisis de audio: FFT, cromagrama, pulso, tonalidad (Krumhansl), acordes (plantillas + Viterbi) |
| `src/instruments.js` | Dibujos de guitarra, piano, bajo y ukelele |
| `src/file-mode.js` | Modo archivo: reproductor, cinta de acordes, recursos, rearmonización |
| `src/live.js` | Modo YouTube y oído en vivo |
| `tests/demo.test.js` | Prueba automática con una canción sintetizada |

## Probarla en tu computadora

```bash
python3 -m http.server 8000
# abre http://localhost:8000
node tests/demo.test.js   # prueba del análisis
```

## Clave de YouTube (para el buscador)

Pegar un enlace funciona sin clave. Para buscar por nombre:

1. Entra en <https://console.cloud.google.com/>, crea un proyecto y activa **YouTube Data API v3**.
2. En *Credenciales*, crea una **clave de API**.
3. Restríngela: *Restricciones de aplicación → Sitios web* con `https://danbg22.github.io/*`, y *Restricciones de API → YouTube Data API v3*.
4. Pégala en `config.js`.

## Ensayar con la versión web

- En **YouTube**, pega un enlace, pulsa **Escuchar** y comparte el audio de
  esa pestaña o usa el micrófono. Si activas **Reconocer instrumentos y
  voces**, el clasificador escucha los mismos bloques de audio que el
  reconocedor de acordes. Muestra posibles voces, coro, bajo, guitarras,
  ukelele, piano, teclados, batería, percusión, cuerdas y vientos. La
  clasificación es aproximada y depende de la mezcla, del ruido y de si el
  instrumento se oye con claridad.
- El detector usa **YAMNet**, ejecutado localmente con MediaPipe en un
  Web Worker. El modelo y su motor se cargan solo al activar el botón.
  No requiere subir un archivo ni transmite el audio capturado. Estima
  qué fuentes están presentes. La separación en pistas y el control
  individual de volumen requieren otro tipo de modelo, como el que usa
  Moises Live.
- En **Ensayar, letra y exportar** puedes marcar A y B, elegir una velocidad
  disponible, iniciar una cuenta de entrada, practicar una transición,
  elegir digitaciones para la frase o esconder el cifrado para tocar de
  memoria. El botón **Ya me sale** amplía el fragmento y vuelve a la
  grabación. El modo MIDI opcional evalúa si el acorde que tocas llega a
  tiempo cuando conectas un teclado compatible. En Archivo, el reproductor
  conserva la altura al variar la velocidad.
- Puedes pegar tu letra con marcas LRC, por ejemplo
  `[00:12.50] Primera frase`. Para alinear acordes con palabras añade
  marcas internas como `[00:12.50]<00:12.50>Primera <00:13.20>frase`.
  También puedes exportar el cifrado en TXT, MIDI y JSON e importar el
  respaldo JSON en **Biblioteca local y comparación de versiones**.
- Al guardar un archivo explícitamente en la biblioteca se guarda una copia
  local del audio, si el navegador tiene espacio. Para YouTube se guarda el
  cifrado y el enlace del video, sin conservar su audio. La comparación
  local alinea sucesiones de acordes, sugiere una transposición y muestra
  discrepancias. En Archivo puedes generar un acompañamiento con bajo,
  piano, guitarra y percusión y exportar guías por instrumento para la banda.
- Las correcciones se pueden deshacer y se conservan por separado del
  análisis. La velocidad de YouTube depende de las opciones que expone
  cada video. El control **Transponer cifrado** modifica los acordes
  mostrados y las guías derivadas. La grabación se mantiene en su tono.

Pruebas automatizadas: `node --test tests/*.test.js`.

## Mezcla de ensayo

En **Archivo**, abre una grabación propia o autorizada, o pega su enlace
directo. El servidor del enlace debe permitir su lectura mediante CORS.
Activa **Mezcla de ensayo** para escuchar **Voz y Percusión**. Puedes activar
también Bajo y Otros instrumentos. Guitarras y teclados suelen quedar en
«Otros instrumentos». El acorde y la letra sincronizada siguen el tiempo
de la misma grabación, y los videos directos siguen visibles en el escenario.
Si llegas desde **Abrir mezcla de ensayo** en YouTube, puedes reusar la letra
sincronizada y marcar **Vincular mi grabación al video anterior** al cargar
la misma versión. Tras guardarla, **Abrir grabación vinculada** abre tu grabación
local y recupera la mezcla. Si publicaste el video, puedes obtener tu propia
copia con [YouTube Studio](https://support.google.com/youtube/answer/56100)
o [Google Takeout](https://takeout.google.com/).

La separación se hace con SCNet en un Web Worker, en tramos que se preparan
según avanzas. La primera activación carga el modelo y el motor, y la
reproducción puede esperar al llegar a un tramo sin procesar. La mezcla
se reproduce a velocidad normal. El audio se procesa en el navegador.

Pulsa **Guardar las cuatro pistas** para preparar la grabación completa, aunque
esté en pausa. Se conservan los tramos que ya se guardaron en este navegador
si interrumpes el trabajo. También se guardan los instrumentos probables por
tramo. Cuando termina, puedes reabrir la mezcla o descargar un WAV estéreo de
voz, percusión, bajo u otros instrumentos, cada uno por separado. Estas cuatro
pistas ocupan aproximadamente 40 MiB por minuto. **Borrar pistas guardadas**
elimina las pistas y sus etiquetas, y conserva la grabación de la biblioteca.

En **YouTube**, **Detectar instrumentos en vivo** guarda las etiquetas
aproximadas por tramo y **Letra** muestra el cancionero sincronizado. La separación y el control
de pistas se ofrecen en el reproductor de archivos y enlaces directos.
La [política de la API de YouTube](https://developers.google.com/youtube/terms/developer-policies)
restringe la separación de los componentes de su contenido incrustado.
