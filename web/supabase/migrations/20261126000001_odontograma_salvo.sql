-- Odontograma salvo por paciente.
-- Antes as marcações dos dentes viviam só na tela do plano e se perdiam ao sair.
-- Migration aditiva: cria uma tabela nova, não altera nem apaga nenhum dado existente.
-- O histórico ("Odontograma atualizado em ...") usa a tabela clinical_notes que já existe.

create table if not exists odontograms (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  -- { "16": ["decayed","restored"], "26": ["missing"] } — chave = dente (FDI), valor = condições
  teeth jsonb not null default '{}' check (jsonb_typeof(teeth) = 'object' and length(teeth::text) <= 20000),
  updated_by uuid references auth.users(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (patient_id)
);
create index if not exists odontograms_clinic_idx on odontograms (clinic_id);

alter table odontograms enable row level security;
drop policy if exists odontograms_read on odontograms;
create policy odontograms_read on odontograms for select using (
  is_member(clinic_id)
  and exists (select 1 from patients p where p.id = odontograms.patient_id and p.clinic_id = odontograms.clinic_id)
);
drop policy if exists odontograms_insert on odontograms;
create policy odontograms_insert on odontograms for insert with check (
  can_write(clinic_id)
  and exists (select 1 from patients p where p.id = odontograms.patient_id and p.clinic_id = odontograms.clinic_id)
);
drop policy if exists odontograms_update on odontograms;
create policy odontograms_update on odontograms for update
  using (can_write(clinic_id) and exists (select 1 from patients p where p.id = odontograms.patient_id and p.clinic_id = odontograms.clinic_id))
  with check (can_write(clinic_id) and exists (select 1 from patients p where p.id = odontograms.patient_id and p.clinic_id = odontograms.clinic_id));
drop policy if exists odontograms_delete on odontograms;
create policy odontograms_delete on odontograms for delete using (
  can_write(clinic_id)
  and exists (select 1 from patients p where p.id = odontograms.patient_id and p.clinic_id = odontograms.clinic_id)
);
