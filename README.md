# Acordes en vivo

App web para tocar cualquier canción. Detecta la tonalidad y los acordes y te muestra en tiempo real qué tocar en guitarra, piano, bajo o ukelele.

## Qué hace

- **Modo YouTube**: busca una canción (o pega un enlace) y se reproduce con el reproductor oficial de YouTube. Mientras suena, la app la *escucha* capturando el audio de la pestaña (Chrome/Edge de computadora) o por el micrófono, y saca los acordes en vivo. Los acordes se guardan en tu navegador: la próxima vez que pongas ese video verás también el acorde que viene.
- **Modo archivo**: carga un MP3/WAV y se analiza completo: tonalidad, tempo, pulso, acordes, recursos musicales (cadencias, ii–V–I, progresiones pop, acordes prestados…) y rearmonizaciones (simplificada, con séptimas, dominantes secundarias, sustitución tritonal, relativos).
- Diagramas con digitación para guitarra (con sugerencia de cejilla), piano (dos manos), bajo y ukelele. Notas en C D E o Do Re Mi. Metrónomo y transposición.

La app **nunca descarga ni guarda el audio de YouTube**: sólo lo escucha mientras suena, igual que lo haría un músico, y guarda los acordes detectados.

## Cómo está hecha

Es una web estática, sin servidor ni paso de compilación. Todo el análisis corre en el navegador.

| Archivo | Qué contiene |
| --- | --- |
| `index.html` | La página |
| `config.js` | Configuración pública (clave de la API de YouTube) |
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
