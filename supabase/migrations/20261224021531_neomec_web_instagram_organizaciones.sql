create table if not exists public.neomec_web_instagram_config (
 id uuid primary key default gen_random_uuid(),
 organizacion_id uuid not null unique references public.neomec_web_organizaciones(id) on delete cascade,
 cuenta_instagram text not null default 'fede.hofalabella',
 mostrar_carrusel boolean not null default true,
 publicaciones_manuales_activas boolean not null default true,
 publicaciones_automaticas_activas boolean not null default false,
 limite_automaticas integer not null default 6 check (limite_automaticas between 1 and 20),
 creado_por uuid references auth.users(id) on delete set null,
 actualizado_por uuid references auth.users(id) on delete set null,
 creado_en timestamptz not null default now(),
 actualizado_en timestamptz not null default now()
);
create table if not exists public.neomec_web_instagram_publicaciones (
 id uuid primary key default gen_random_uuid(),
 organizacion_id uuid not null references public.neomec_web_organizaciones(id) on delete cascade,
 url text not null,
 orden integer not null default 0,
 activa boolean not null default true,
 creado_por uuid references auth.users(id) on delete set null,
 creado_en timestamptz not null default now(),
 constraint neomec_web_instagram_publicaciones_url_check
 check (url ~* '^https://(www\.)?instagram\.com/(p|reel|tv)/[A-Za-z0-9_-]+/?(\?.*)?$')
);
create index if not exists neomec_web_instagram_publicaciones_org_orden_idx
 on public.neomec_web_instagram_publicaciones (organizacion_id, orden, creado_en);
alter table public.neomec_web_instagram_config enable row level security;
alter table public.neomec_web_instagram_publicaciones enable row level security;
grant select on public.neomec_web_instagram_config to anon, authenticated;
grant insert, update, delete, select on public.neomec_web_instagram_config to authenticated;
grant select on public.neomec_web_instagram_publicaciones to anon, authenticated;
grant insert, update, delete, select on public.neomec_web_instagram_publicaciones to authenticated;
create policy neomec_web_instagram_config_public_visible on public.neomec_web_instagram_config for select to anon, authenticated using (mostrar_carrusel = true);
create policy neomec_web_instagram_config_admin_all on public.neomec_web_instagram_config for all to authenticated using (private.neomec_web_es_administrador()) with check (private.neomec_web_es_administrador());
create policy neomec_web_instagram_posts_public_active on public.neomec_web_instagram_publicaciones for select to anon, authenticated using (activa = true and exists (select 1 from public.neomec_web_instagram_config c where c.organizacion_id = neomec_web_instagram_publicaciones.organizacion_id and c.mostrar_carrusel = true and c.publicaciones_manuales_activas = true));
create policy neomec_web_instagram_posts_admin_select on public.neomec_web_instagram_publicaciones for select to authenticated using (private.neomec_web_es_administrador());
create policy neomec_web_instagram_posts_admin_insert on public.neomec_web_instagram_publicaciones for insert to authenticated with check (private.neomec_web_es_administrador());
create policy neomec_web_instagram_posts_admin_update on public.neomec_web_instagram_publicaciones for update to authenticated using (private.neomec_web_es_administrador()) with check (private.neomec_web_es_administrador());
create policy neomec_web_instagram_posts_admin_delete on public.neomec_web_instagram_publicaciones for delete to authenticated using (private.neomec_web_es_administrador());
insert into public.neomec_web_instagram_config (organizacion_id, cuenta_instagram, mostrar_carrusel, publicaciones_manuales_activas, publicaciones_automaticas_activas)
select id, 'fede.hofalabella', true, true, false from public.neomec_web_organizaciones where slug = 'federacion-usuaria'
on conflict (organizacion_id) do update set cuenta_instagram = excluded.cuenta_instagram, mostrar_carrusel = true, publicaciones_manuales_activas = true;
insert into public.neomec_web_instagram_publicaciones (organizacion_id, url, orden, activa)
select o.id, p.url, p.orden, true from public.neomec_web_organizaciones o cross join (values
 ('https://www.instagram.com/p/Df8HI1hSkWP/',1),
 ('https://www.instagram.com/p/DfFe-4JGzJr/',2),
 ('https://www.instagram.com/p/DersJgrDpre/',3),
 ('https://www.instagram.com/p/DebyQRbG8Hr/',4),
 ('https://www.instagram.com/p/Dd1aeNNFuqD/',5),
 ('https://www.instagram.com/p/DdHlKKeG4Gl/',6),
 ('https://www.instagram.com/p/DdjnifaG-Yz/',7),
 ('https://www.instagram.com/p/DYf-ZbuDaUB/',8)
) p(url,orden) where o.slug = 'federacion-usuaria'
on conflict do nothing;
