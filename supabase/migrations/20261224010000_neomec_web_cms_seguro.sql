create schema if not exists private;
create table if not exists public.neomec_web_admins (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check (role in ('owner','editor')),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 created_by uuid references auth.users(id) on delete set null
);
create table if not exists public.neomec_web_contenidos (
 id uuid primary key default gen_random_uuid(),
 tipo text not null check (tipo in ('informacion','educacion','actualidad')),
 slug text not null unique,
 categoria text not null default '', titulo text not null, resumen text not null default '',
 contenido jsonb not null default '[]'::jsonb check (jsonb_typeof(contenido) = 'array'),
 lectura text not null default '', fuente_nombre text not null default '', fuente_url text not null default '',
 fecha_fuente date, imagen_url text not null default '',
 estado text not null default 'borrador' check (estado in ('borrador','publicado','archivado')),
 publicado_en timestamptz, creado_por uuid references auth.users(id) on delete set null,
 actualizado_por uuid references auth.users(id) on delete set null,
 creado_en timestamptz not null default now(), actualizado_en timestamptz not null default now()
);
create table if not exists public.neomec_web_organizaciones (
 id uuid primary key default gen_random_uuid(), slug text not null unique, nombre text not null,
 tipo text not null default '', descripcion text not null default '', sitio_web text not null default '',
 imagen_url text not null default '', visible boolean not null default false,
 creado_por uuid references auth.users(id) on delete set null,
 actualizado_por uuid references auth.users(id) on delete set null,
 creado_en timestamptz not null default now(), actualizado_en timestamptz not null default now()
);
alter table public.neomec_web_admins enable row level security;
alter table public.neomec_web_contenidos enable row level security;
alter table public.neomec_web_organizaciones enable row level security;
create or replace function private.neomec_web_es_administrador() returns boolean language sql stable security definer set search_path = '' as $$ select exists(select 1 from public.neomec_web_admins a where a.user_id=(select auth.uid()) and a.active=true); $$;
create or replace function private.neomec_web_es_propietario() returns boolean language sql stable security definer set search_path = '' as $$ select exists(select 1 from public.neomec_web_admins a where a.user_id=(select auth.uid()) and a.active=true and a.role='owner'); $$;
revoke all on function private.neomec_web_es_administrador() from public;
revoke all on function private.neomec_web_es_propietario() from public;
grant usage on schema private to authenticated;
grant execute on function private.neomec_web_es_administrador() to authenticated;
grant execute on function private.neomec_web_es_propietario() to authenticated;
drop policy if exists neomec_web_admins_select_self on public.neomec_web_admins;
create policy neomec_web_admins_select_self on public.neomec_web_admins for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists neomec_web_contenidos_publicados on public.neomec_web_contenidos;
create policy neomec_web_contenidos_publicados on public.neomec_web_contenidos for select to anon,authenticated using(estado='publicado');
drop policy if exists neomec_web_contenidos_admin_select on public.neomec_web_contenidos;
create policy neomec_web_contenidos_admin_select on public.neomec_web_contenidos for select to authenticated using(private.neomec_web_es_administrador());
drop policy if exists neomec_web_contenidos_admin_insert on public.neomec_web_contenidos;
create policy neomec_web_contenidos_admin_insert on public.neomec_web_contenidos for insert to authenticated with check(private.neomec_web_es_administrador());
drop policy if exists neomec_web_contenidos_admin_update on public.neomec_web_contenidos;
create policy neomec_web_contenidos_admin_update on public.neomec_web_contenidos for update to authenticated using(private.neomec_web_es_administrador()) with check(private.neomec_web_es_administrador());
drop policy if exists neomec_web_contenidos_admin_delete on public.neomec_web_contenidos;
create policy neomec_web_contenidos_admin_delete on public.neomec_web_contenidos for delete to authenticated using(private.neomec_web_es_administrador());
drop policy if exists neomec_web_organizaciones_publicadas on public.neomec_web_organizaciones;
create policy neomec_web_organizaciones_publicadas on public.neomec_web_organizaciones for select to anon,authenticated using(visible=true);
drop policy if exists neomec_web_organizaciones_admin_select on public.neomec_web_organizaciones;
create policy neomec_web_organizaciones_admin_select on public.neomec_web_organizaciones for select to authenticated using(private.neomec_web_es_administrador());
drop policy if exists neomec_web_organizaciones_admin_insert on public.neomec_web_organizaciones;
create policy neomec_web_organizaciones_admin_insert on public.neomec_web_organizaciones for insert to authenticated with check(private.neomec_web_es_administrador());
drop policy if exists neomec_web_organizaciones_admin_update on public.neomec_web_organizaciones;
create policy neomec_web_organizaciones_admin_update on public.neomec_web_organizaciones for update to authenticated using(private.neomec_web_es_administrador()) with check(private.neomec_web_es_administrador());
drop policy if exists neomec_web_organizaciones_admin_delete on public.neomec_web_organizaciones;
create policy neomec_web_organizaciones_admin_delete on public.neomec_web_organizaciones for delete to authenticated using(private.neomec_web_es_administrador());
grant select on public.neomec_web_contenidos to anon,authenticated;
grant insert,update,delete,select on public.neomec_web_contenidos to authenticated;
grant select on public.neomec_web_organizaciones to anon,authenticated;
grant insert,update,delete on public.neomec_web_organizaciones to authenticated;
grant select on public.neomec_web_admins to authenticated;
insert into public.neomec_web_admins(user_id,role,active,created_by) values('dd2de297-77a0-4335-9bb8-3aa75d8312d4','owner',true,'dd2de297-77a0-4335-9bb8-3aa75d8312d4') on conflict(user_id) do update set role='owner',active=true;
