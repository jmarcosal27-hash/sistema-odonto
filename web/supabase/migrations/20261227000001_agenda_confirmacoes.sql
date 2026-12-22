-- Base da confirmação automática (WP-17). Idempotente. Não remove dados. NÃO FOI APLICADA em nenhum projeto: revise antes de rodar.
-- ATENÇÃO: nada aqui envia mensagem. Não há integração, credencial nem rede. A fila só guarda o que a simulação programou/registrou;
-- "simulated" NUNCA significa entregue. Quando existir provedor oficial, ele lê esta fila por uma função própria (fora deste pacote).

-- Preferência de contato do paciente: nulo = ninguém perguntou = não autorizado.
alter table patients add column if not exists contact_allowed boolean;

-- Configuração administrativa (só o dono grava), separada dos registros operacionais.
create table if not exists confirmation_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade,
  enabled boolean not null default false,
  lead_hours integer not null default 24 check (lead_hours between 1 and 168),
  updated_at timestamptz not null default now()
);

create table if not exists confirmation_jobs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  appointment_id uuid not null references appointments(id) on delete cascade,
  key text not null check (char_length(key) between 1 and 120), -- idempotência: agendamento|data|hora (remarcou = chave nova)
  due_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'simulated', 'failed', 'cancelled', 'superseded')),
  attempts integer not null default 0 check (attempts between 0 and 3),
  last_error text check (last_error is null or char_length(last_error) <= 120), -- só texto curto sanitizado, sem telefone nem nome
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, key)
);
create index if not exists confirmation_jobs_clinic_status_idx on confirmation_jobs (clinic_id, status, due_at);
create index if not exists confirmation_jobs_appointment_idx on confirmation_jobs (appointment_id);

alter table confirmation_settings enable row level security;
alter table confirmation_jobs enable row level security;
revoke all on confirmation_settings, confirmation_jobs from anon, authenticated;
grant select, insert, update on confirmation_settings to authenticated;
grant select, insert, update on confirmation_jobs to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'confirmation_settings' and policyname = 'confirmation_settings_read') then
    create policy confirmation_settings_read on confirmation_settings for select using (has_role(clinic_id, array['owner', 'receptionist']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'confirmation_settings' and policyname = 'confirmation_settings_write') then
    create policy confirmation_settings_write on confirmation_settings for insert with check (can_write(clinic_id) and has_role(clinic_id, array['owner']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'confirmation_settings' and policyname = 'confirmation_settings_update') then
    create policy confirmation_settings_update on confirmation_settings for update
      using (can_write(clinic_id) and has_role(clinic_id, array['owner'])) with check (can_write(clinic_id) and has_role(clinic_id, array['owner']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'confirmation_jobs' and policyname = 'confirmation_jobs_read') then
    create policy confirmation_jobs_read on confirmation_jobs for select using (has_role(clinic_id, array['owner', 'receptionist']));
  end if;
  -- Acesso vencido impede criar tentativas novas (can_write exige acesso em vigor). Invalidar (cancelar) o que ficou velho também passa por can_write: ao renovar, a próxima rodada limpa.
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'confirmation_jobs' and policyname = 'confirmation_jobs_insert') then
    create policy confirmation_jobs_insert on confirmation_jobs for insert with check (can_write(clinic_id) and has_role(clinic_id, array['owner', 'receptionist']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'confirmation_jobs' and policyname = 'confirmation_jobs_update') then
    create policy confirmation_jobs_update on confirmation_jobs for update
      using (can_write(clinic_id) and has_role(clinic_id, array['owner', 'receptionist'])) with check (can_write(clinic_id) and has_role(clinic_id, array['owner', 'receptionist']));
  end if;
end $$;

-- Integridade: o agendamento tem de ser da mesma clínica, não pode ser compromisso pessoal e o paciente tem de ter autorizado (nulo/false = recusa).
create or replace function confirmation_jobs_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare a appointments%rowtype; allowed boolean;
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    -- identidade imutável; só situação, tentativas, erro e horário previsto mudam
    if new.clinic_id <> old.clinic_id or new.appointment_id <> old.appointment_id or new.key <> old.key then raise exception 'tarefa imutável' using errcode = 'P0001'; end if;
    -- o que já terminou não volta a andar (cancelado/substituído/simulado/falhou definitivo)
    if old.status in ('cancelled', 'superseded', 'simulated') and new.status <> old.status then raise exception 'tarefa encerrada' using errcode = 'P0001'; end if;
    return new;
  end if;
  select * into a from appointments where id = new.appointment_id;
  if not found or a.clinic_id <> new.clinic_id then raise exception 'agendamento de outra clínica' using errcode = 'P0001'; end if;
  if a.kind = 'personal' or a.patient_id is null then raise exception 'compromisso pessoal não recebe confirmação' using errcode = 'P0001'; end if;
  select contact_allowed into allowed from patients where id = a.patient_id and clinic_id = new.clinic_id;
  if allowed is not true then raise exception 'paciente não autorizou contato' using errcode = 'P0001'; end if;
  return new;
end $$;
drop trigger if exists confirmation_jobs_guard on confirmation_jobs;
create trigger confirmation_jobs_guard before insert or update on confirmation_jobs for each row execute function confirmation_jobs_guard();

-- Remarcou ou cancelou: invalida a programação pendente (a regra de planejamento do app faz o mesmo, isto é a rede de segurança no banco).
create or replace function confirmation_jobs_invalidate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update confirmation_jobs set status = 'cancelled' where appointment_id = new.id and status = 'pending';
  elsif new.date is distinct from old.date or new.time is distinct from old.time then
    update confirmation_jobs set status = 'superseded' where appointment_id = new.id and status = 'pending' and key <> new.id::text || '|' || new.date::text || '|' || coalesce(to_char(new.time, 'HH24:MI'), '');
  end if;
  return new;
end $$;
drop trigger if exists appointments_confirmation_invalidate on appointments;
create trigger appointments_confirmation_invalidate after update on appointments for each row execute function confirmation_jobs_invalidate();
