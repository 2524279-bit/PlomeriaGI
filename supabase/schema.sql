-- Ejecuta este archivo completo en Supabase > SQL Editor > New query.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  phone text not null default '',
  role text not null default 'client' check (role in ('admin','client')),
  created_at timestamptz not null default now()
);

create table if not exists public.job_types (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.service_requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  job_type_id uuid not null references public.job_types(id),
  preferred_date date not null,
  scheduled_date date,
  address text not null,
  description text not null,
  status text not null default 'pending' check (status in ('pending','confirmed','in_progress','completed','cancelled')),
  created_at timestamptz not null default now()
);

create index if not exists service_requests_client_idx on public.service_requests(client_id);
create index if not exists service_requests_date_idx on public.service_requests(scheduled_date, preferred_date);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;

create or replace function public.create_profile_for_new_user() returns trigger
language plpgsql security definer set search_path = public
as $$ begin
  insert into public.profiles(id, full_name, email, phone)
  values(new.id, coalesce(new.raw_user_meta_data->>'full_name',''), new.email, coalesce(new.raw_user_meta_data->>'phone',''));
  return new;
end $$;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert on auth.users
for each row execute procedure public.create_profile_for_new_user();

-- Los clientes solo pueden cambiar su propia fecha propuesta o cancelar una solicitud pendiente.
create or replace function public.guard_client_request_update() returns trigger
language plpgsql security definer set search_path = public
as $$ begin
  if not public.is_admin() and auth.uid() is not null then
    if old.client_id <> auth.uid() or old.status <> 'pending'
      or new.client_id is distinct from old.client_id
      or new.job_type_id is distinct from old.job_type_id
      or new.address is distinct from old.address
      or new.description is distinct from old.description
      or new.scheduled_date is distinct from old.scheduled_date
      or new.created_at is distinct from old.created_at
      or new.status not in ('pending','cancelled') then
      raise exception 'Solo puedes cambiar la fecha o cancelar una solicitud pendiente.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_client_request_update on public.service_requests;
create trigger guard_client_request_update before update on public.service_requests
for each row execute procedure public.guard_client_request_update();

alter table public.profiles enable row level security;
alter table public.job_types enable row level security;
alter table public.service_requests enable row level security;

drop policy if exists "Profiles visible to self or admin" on public.profiles;
create policy "Profiles visible to self or admin" on public.profiles for select to authenticated
using (id = auth.uid() or public.is_admin());
drop policy if exists "Admin updates profiles" on public.profiles;
create policy "Admin updates profiles" on public.profiles for update to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Authenticated users view active jobs" on public.job_types;
create policy "Authenticated users view active jobs" on public.job_types for select to authenticated
using (active or public.is_admin());
drop policy if exists "Admin inserts jobs" on public.job_types;
create policy "Admin inserts jobs" on public.job_types for insert to authenticated
with check (public.is_admin());
drop policy if exists "Admin updates jobs" on public.job_types;
create policy "Admin updates jobs" on public.job_types for update to authenticated
using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admin deletes jobs" on public.job_types;
create policy "Admin deletes jobs" on public.job_types for delete to authenticated
using (public.is_admin());

drop policy if exists "Clients create own requests" on public.service_requests;
create policy "Clients create own requests" on public.service_requests for insert to authenticated
with check (client_id = auth.uid() and status = 'pending' and scheduled_date is null);
drop policy if exists "Clients and admins view requests" on public.service_requests;
create policy "Clients and admins view requests" on public.service_requests for select to authenticated
using (client_id = auth.uid() or public.is_admin());
drop policy if exists "Clients and admins update requests" on public.service_requests;
create policy "Clients and admins update requests" on public.service_requests for update to authenticated
using ((client_id = auth.uid() and status = 'pending') or public.is_admin())
with check ((client_id = auth.uid() and status in ('pending','cancelled')) or public.is_admin());
drop policy if exists "Admin deletes requests" on public.service_requests;
create policy "Admin deletes requests" on public.service_requests for delete to authenticated
using (public.is_admin());

-- Acceso de tabla para la Data API. RLS arriba limita qué filas y acciones puede usar cada usuario.
grant usage on schema public to authenticated;
grant select, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.job_types to authenticated;
grant select, insert, update, delete on table public.service_requests to authenticated;

insert into public.job_types(name) values
('Reparación de fuga'),('Destape de drenaje'),('Instalación de grifo'),('Instalación de sanitario'),('Mantenimiento general')
on conflict(name) do nothing;

-- Después de registrarte en la app, corre esta consulta para darte acceso de administrador:
-- update public.profiles set role = 'admin' where email = 'TU_CORREO';
