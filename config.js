// Configuración pública de la app.
// youtubeApiKey: clave de la API de YouTube Data v3 para el buscador.
// Es normal que esta clave sea visible (la usa el navegador), pero en Google Cloud
// hay que RESTRINGIRLA a la dirección de esta web y sólo a "YouTube Data API v3".
window.APP_CONFIG = {
  youtubeApiKey: 'AIzaSyCgNhh0daw47wrB3nsReE-628xUOT_rXeY',
  // Acordes compartidos (Supabase). La URL y la "publishable key" son públicas por diseño:
  // la seguridad la ponen las reglas de supabase/esquema.sql. NUNCA pongas aquí la "secret key".
  supabaseUrl: '',
  supabaseKey: ''
};
