-- HOF: frascos abertos, geladeiras e temperaturas num único registro tipado. Idempotente. Não remove dados.
-- NÃO FOI APLICADA em produção. Depende de is_member/has_role/can_write.
create table if not exists hof_records (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  kind text not null check (kind in ('vial', 'fridge', 'temp')),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 2000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists hof_records_clinic_idx on hof_records (clinic_id, kind, created_at desc);

alter table hof_records enable row level security;
revoke all on hof_records from anon, authenticated;
grant select, insert, delete on hof_records to authenticated;
drop policy if exists hof_records_read on hof_records;
create policy hof_records_read on hof_records for select to authenticated using (is_member(clinic_id));
drop policy if exists hof_records_insert on hof_records;
create policy hof_records_insert on hof_records for insert to authenticated
  with check (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
drop policy if exists hof_records_delete on hof_records;
create policy hof_records_delete on hof_records for delete to authenticated
  using (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
