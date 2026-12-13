-- Acordes en vivo: base de datos compartida de acordes por video de YouTube.
-- Pégalo entero en Supabase > SQL Editor > New query > Run. Se puede ejecutar más de una vez.
-- Sólo se guardan acordes, tiempos y pulsos (nunca audio).

-- 1) Tabla: una versión por persona (usuario anónimo) y por video
create table if not exists public.acordes (
  video_id    text        not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  autor       uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  datos       jsonb       not null check (pg_column_size(datos) < 120000 and coalesce(jsonb_typeof(datos->'segs'), '') = 'array'),
  n_user      int         not null default 0 check (n_user between 0 and 2000),  -- acordes corregidos a mano
  cubre       real        not null default 0 check (cubre between 0 and 7200),   -- segundos de canción analizados
  actualizado timestamptz not null default now(),
  primary key (video_id, autor)
);
create index if not exists acordes_video on public.acordes (video_id);

-- 2) Lista negra: si alguien hace vandalismo, pon aquí su "autor" (desde el panel de Supabase)
create table if not exists public.bloqueados (autor uuid primary key, motivo text, fecha timestamptz default now());
alter table public.bloqueados enable row level security; -- sin políticas: nadie la ve ni la toca desde la web

create or replace function public.esta_bloqueado(u uuid) returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.bloqueados b where b.autor = u) $$;

-- 3) Reglas de acceso (Row Level Security)
alter table public.acordes enable row level security;
drop policy if exists "leer"       on public.acordes;
drop policy if exists "crear"      on public.acordes;
drop policy if exists "actualizar" on public.acordes;
-- Cualquiera puede leer (menos lo de autores bloqueados)
create policy "leer" on public.acordes for select to anon, authenticated
  using (not public.esta_bloqueado(autor));
-- Sólo puedes crear o cambiar TU versión; nadie puede borrar ni tocar la de otro
create policy "crear" on public.acordes for insert to authenticated
  with check (autor = auth.uid() and not public.esta_bloqueado(auth.uid()));
create policy "actualizar" on public.acordes for update to authenticated
  using (autor = auth.uid()) with check (autor = auth.uid() and not public.esta_bloqueado(auth.uid()));

grant select on public.acordes to anon, authenticated;
grant insert, update on public.acordes to authenticated;
revoke delete on public.acordes from anon, authenticated;

-- 4) Frenos contra el abuso: máximo 300 videos por persona y como mucho una escritura cada 5 s por video
create or replace function public.acordes_frenos() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.acordes where video_id = new.video_id and autor = new.autor)
       and (select count(*) from public.acordes where autor = new.autor) >= 300 then
      raise exception 'Demasiados videos para un solo usuario';
    end if;
  elsif old.actualizado > now() - interval '5 seconds' then
    raise exception 'Demasiado rápido; espera unos segundos';
  end if;
  new.actualizado := now();
  return new;
end $$;
drop trigger if exists acordes_frenos on public.acordes;
create trigger acordes_frenos before insert or update on public.acordes
  for each row execute function public.acordes_frenos();
