-- Ejecuta esta consulta en Supabase > SQL Editor > New query.
-- Da acceso a la Data API; las políticas RLS existentes siguen limitando cada operación.
grant usage on schema public to authenticated;
grant select, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.job_types to authenticated;
grant select, insert, update, delete on table public.service_requests to authenticated;
