-- Lembretes e eventos da agenda (WP-12). Idempotente. Não remove dados. NÃO FOI APLICADA em nenhum projeto: revise antes de rodar.
--
--  * Lembrete/evento NÃO ocupam horário de paciente e NÃO entram no gatilho de conflito (não reservam profissional nem sala).
--  * Leitura: qualquer membro. Escrita: quem pode escrever na clínica (mesma regra de time_blocks).
--  * professional_id, se informado, precisa ser da mesma clínica (gatilho abaixo).

create table if not exists agenda_entries (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  kind text not null check (kind in ('reminder', 'event')),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  date date not null,
  start_time time,
  end_time time,
  all_day boolean not null default false,
  professional_id uuid references professionals(id) on delete set null,
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  constraint agenda_entries_times_ok check (
    (all_day and start_time is null and end_time is null)
    or (not all_day and (end_time is null or (start_time is not null and end_time > start_time)))
  ),
  constraint agenda_entries_event_time check (kind <> 'event' or all_day or start_time is not null)
);
create index if not exists agenda_entries_clinic_date_idx on agenda_entries (clinic_id, date);

alter table agenda_entries enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'agenda_entries' and policyname = 'agenda_entries_read') then
    create policy agenda_entries_read on agenda_entries for select using (is_member(clinic_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'agenda_entries' and policyname = 'agenda_entries_insert') then
    create policy agenda_entries_insert on agenda_entries for insert with check (can_write(clinic_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'agenda_entries' and policyname = 'agenda_entries_update') then
    create policy agenda_entries_update on agenda_entries for update using (can_write(clinic_id)) with check (can_write(clinic_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'agenda_entries' and policyname = 'agenda_entries_delete') then
    create policy agenda_entries_delete on agenda_entries for delete using (can_write(clinic_id));
  end if;
end $$;

create or replace function agenda_entries_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.clinic_id <> old.clinic_id then raise exception 'não é possível mudar a clínica do lembrete'; end if;
  if new.professional_id is not null and not exists (select 1 from professionals p where p.id = new.professional_id and p.clinic_id = new.clinic_id) then
    raise exception 'profissional de outra clínica';
  end if;
  return new;
end $$;
create or replace trigger agenda_entries_guard before insert or update on agenda_entries for each row execute function agenda_entries_guard();
