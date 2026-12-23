-- Orientações de pós-operatório (modelos + documentos entregues ao paciente) e revisão dos modelos de anamnese. Idempotente. Não remove dados.
-- NÃO FOI APLICADA em nenhum projeto: revise antes de rodar. Depende de clinics, patients, appointments, anamnesis_templates e das funções is_member/has_role/can_write.
-- ATENÇÃO: o sistema nunca sugere medicamento nem dose. O campo "medication" é texto transcrito pelo profissional em cada documento.

-- (a) Revisão profissional dos modelos de anamnese (quem revisou e quando). Nulo = ainda não revisado.
alter table anamnesis_templates add column if not exists reviewed_by text;
alter table anamnesis_templates add column if not exists reviewed_at timestamptz;

-- Dentes FDI válidos: permanentes 11-18, 21-28, 31-38, 41-48; decíduos 51-55, 61-65, 71-75, 81-85. Sem elementos nulos, no máximo 52 dentes.
-- Imutável e sem acesso a tabelas, por isso pode ser usada em CHECK.
create or replace function postop_valid_teeth(t integer[]) returns boolean
language sql immutable as $$
  select t is not null
    and cardinality(t) <= 52
    and not exists (
      select 1 from unnest(t) as x
      where x is null
        or not ((x / 10 between 1 and 4 and x % 10 between 1 and 8) or (x / 10 between 5 and 8 and x % 10 between 1 and 5))
    )
$$;

-- (b) Modelos de orientação. Os da casa têm "key" estável; os próprios da clínica têm key nula.
create table if not exists postop_templates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  key text check (key is null or char_length(key) between 1 and 60),
  name text not null check (char_length(name) between 1 and 120),
  area text not null default '' check (char_length(area) <= 120),
  intro text not null default '' check (char_length(intro) <= 2000),
  -- lista de blocos (jsonb array, no máximo 40 e 60 mil caracteres); CASE evita erro ao medir algo que não é array
  blocks jsonb not null default '[]'::jsonb check (
    case when jsonb_typeof(blocks) = 'array' then jsonb_array_length(blocks) <= 40 and octet_length(blocks::text) <= 60000 else false end
  ),
  reviewed_by text check (reviewed_by is null or char_length(reviewed_by) <= 120),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists postop_templates_clinic_key_uq on postop_templates (clinic_id, key) where key is not null;
create index if not exists postop_templates_clinic_idx on postop_templates (clinic_id);

-- (c) Documento entregue ao paciente. Guarda cópia do texto (nome, intro, blocos): mudar o modelo depois não altera o que já foi dado.
create table if not exists postop_records (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  template_id uuid references postop_templates(id) on delete set null,
  template_name text not null default '' check (char_length(template_name) <= 120),
  procedure_label text not null default '' check (char_length(procedure_label) <= 200),
  teeth integer[] not null default '{}' check (postop_valid_teeth(teeth)),
  arches text[] not null default '{}' check (cardinality(arches) <= 2 and arches <@ array['superior', 'inferior']::text[]),
  intro text not null default '' check (char_length(intro) <= 2000),
  blocks jsonb not null default '[]'::jsonb check (
    case when jsonb_typeof(blocks) = 'array' then jsonb_array_length(blocks) <= 40 and octet_length(blocks::text) <= 60000 else false end
  ),
  medication text check (medication is null or char_length(medication) <= 2000), -- transcrita pelo profissional; nunca sugerida
  return_on date,
  return_time time,
  appointment_id uuid references appointments(id) on delete set null,
  note text check (note is null or char_length(note) <= 1000),
  issued_on date not null,
  delivered_at timestamptz, -- preenchido = entregue = imutável
  professional_name text check (professional_name is null or char_length(professional_name) <= 120),
  created_at timestamptz not null default now()
);
create index if not exists postop_records_clinic_patient_idx on postop_records (clinic_id, patient_id, issued_on desc);
create index if not exists postop_records_patient_idx on postop_records (patient_id);
create index if not exists postop_records_template_idx on postop_records (template_id) where template_id is not null;
create index if not exists postop_records_appointment_idx on postop_records (appointment_id) where appointment_id is not null;

-- (d) RLS: leitura para membros; escrita só owner/dentist com acesso em vigor (can_write). Nada para anon.
alter table postop_templates enable row level security;
alter table postop_records enable row level security;
revoke all on postop_templates, postop_records from anon, authenticated;
grant select, insert, update, delete on postop_templates to authenticated;
grant select, insert, update, delete on postop_records to authenticated; -- apagar só rascunho: o gatilho bloqueia o entregue

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_templates' and policyname = 'postop_templates_read') then
    create policy postop_templates_read on postop_templates for select to authenticated using (is_member(clinic_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_templates' and policyname = 'postop_templates_insert') then
    create policy postop_templates_insert on postop_templates for insert to authenticated with check (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_templates' and policyname = 'postop_templates_update') then
    create policy postop_templates_update on postop_templates for update to authenticated
      using (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist'])) with check (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_templates' and policyname = 'postop_templates_delete') then
    create policy postop_templates_delete on postop_templates for delete to authenticated using (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_records' and policyname = 'postop_records_read') then
    create policy postop_records_read on postop_records for select to authenticated using (is_member(clinic_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_records' and policyname = 'postop_records_insert') then
    create policy postop_records_insert on postop_records for insert to authenticated with check (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_records' and policyname = 'postop_records_update') then
    create policy postop_records_update on postop_records for update to authenticated
      using (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist'])) with check (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_records' and policyname = 'postop_records_delete') then
    create policy postop_records_delete on postop_records for delete to authenticated using (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
end $$;

-- (e) Guard do documento: integridade entre clínicas + imutabilidade depois de entregue.
create or replace function postop_records_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare n postop_records%rowtype;
begin
  if tg_op = 'DELETE' then
    -- Entregue não se apaga (correção = novo registro). Exceção: remoção em cascata (paciente/clínica excluídos), que roda em gatilho aninhado.
    if old.delivered_at is not null and pg_trigger_depth() = 1 then
      raise exception 'Orientação já entregue ao paciente não pode ser apagada: crie uma nova.' using errcode = 'P0001';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if old.delivered_at is not null then
      -- Única alteração tolerada num entregue: o banco zerar template_id/appointment_id quando o modelo ou o agendamento é excluído (ON DELETE SET NULL, gatilho aninhado).
      if pg_trigger_depth() > 1 then
        n := new; n.template_id := old.template_id; n.appointment_id := old.appointment_id;
        if n is not distinct from old and (new.template_id is null or new.template_id = old.template_id) and (new.appointment_id is null or new.appointment_id = old.appointment_id) then
          return new;
        end if;
      end if;
      raise exception 'Orientação já entregue ao paciente não pode ser alterada: crie uma nova.' using errcode = 'P0001';
    end if;
    -- Rascunho: identidade fixa. Pode preencher delivered_at (uma vez; depois disso vale o bloco acima).
    if new.clinic_id <> old.clinic_id or new.patient_id <> old.patient_id then
      raise exception 'Clínica e paciente da orientação não podem ser trocados.' using errcode = 'P0001';
    end if;
  end if;

  -- Vínculos têm de ser da mesma clínica (a RLS não vê isso; o FK sozinho aceitaria outra clínica).
  if tg_op = 'INSERT' or new.patient_id is distinct from old.patient_id then
    if not exists (select 1 from patients p where p.id = new.patient_id and p.clinic_id = new.clinic_id) then
      raise exception 'Paciente de outra clínica.' using errcode = 'P0001';
    end if;
  end if;
  if new.template_id is not null and (tg_op = 'INSERT' or new.template_id is distinct from old.template_id) then
    if not exists (select 1 from postop_templates t where t.id = new.template_id and t.clinic_id = new.clinic_id) then
      raise exception 'Modelo de outra clínica.' using errcode = 'P0001';
    end if;
  end if;
  if new.appointment_id is not null and (tg_op = 'INSERT' or new.appointment_id is distinct from old.appointment_id) then
    if not exists (select 1 from appointments a where a.id = new.appointment_id and a.clinic_id = new.clinic_id) then
      raise exception 'Agendamento de outra clínica.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists postop_records_guard on postop_records;
create trigger postop_records_guard before insert or update or delete on postop_records for each row execute function postop_records_guard();

-- Funções de gatilho não são para chamar pela API: "revoke ... from public" não tira o EXECUTE do anon/authenticated no Supabase, por isso o revoke explícito.
revoke execute on function postop_records_guard() from public, anon, authenticated;
