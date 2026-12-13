# Prueba local de la base de datos compartida

Simula Supabase sin cuenta: Postgres 16 + PostgREST 13 + un mini servidor de identidades anónimas.
1. `psql -f stub.sql` (crea roles `anon`/`authenticated` y un `auth.uid()` como el de Supabase) y luego `psql -f ../esquema.sql`.
2. PostgREST con `jwt-secret` igual al de `simulador.js`, `db-anon-role = "anon"`, puerto 3010.
3. `npm i pg jsonwebtoken && node simulador.js` (puerto 8001: `/auth/v1/signup`, `/auth/v1/token`, `/rest/v1/*`).
4. Sirve el repo en :8000 y ejecuta `node e2e.js` (Playwright): A comparte una canción y B, en otro navegador, la recibe sin escuchar.

Probado (2026-12-13): leer sin identidad sí; escribir sin identidad no; B no puede pisar, editar ni borrar la versión de A;
id de video inválido y datos sin `segs` rechazados; dos escrituras en menos de 5 s rechazadas; autor en `bloqueados` desaparece y no puede escribir.
