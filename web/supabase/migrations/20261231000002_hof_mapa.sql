-- HOF: mapa de aplicação (pontos com dose sobre a foto ou o rosto ilustrado). Idempotente. Não remove dados.
-- NÃO FOI APLICADA em produção. Depende de 20261116000001 (hof_marks_valid) e de is_member/has_role/can_write/can_see_patient.
create table if not exists hof_maps (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  applied_on date not null,
  brand text not null check (char_length(brand) between 1 and 60),
  vial_units numeric(8,2) not null check (vial_units > 0),
  recon text not null check (recon in ('seca', 'molhada')),
  syringe_ml numeric(4,2) not null check (syringe_ml > 0),
  syringe_marks integer not null check (syringe_marks between 1 and 1000),
  face text not null default 'female' check (face in ('female', 'male')),
  photo_id uuid, -- patient_files; sem FK: se a foto for excluída, a tela avisa em vez de desenhar em outro rosto
  points jsonb not null check (hof_marks_valid(points) and points <> '[]'::jsonb),
  note text check (note is null or char_length(note) <= 1000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists hof_maps_patient_idx on hof_maps (clinic_id, patient_id, applied_on desc);

alter table hof_maps enable row level security;
revoke all on hof_maps from anon, authenticated;
grant select, insert, delete on hof_maps to authenticated;
drop policy if exists hof_maps_read on hof_maps;
create policy hof_maps_read on hof_maps for select to authenticated using (is_member(clinic_id) and can_see_patient(clinic_id, patient_id));
drop policy if exists hof_maps_insert on hof_maps;
create policy hof_maps_insert on hof_maps for insert to authenticated
  with check (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']) and can_see_patient(clinic_id, patient_id));
drop policy if exists hof_maps_delete on hof_maps;
create policy hof_maps_delete on hof_maps for delete to authenticated
  using (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']) and can_see_patient(clinic_id, patient_id));
