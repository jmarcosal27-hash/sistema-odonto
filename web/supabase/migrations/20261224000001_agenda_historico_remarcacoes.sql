-- Histórico de remarcações (WP-14). Idempotente. Não remove dados. NÃO FOI APLICADA em nenhum projeto: revise antes de rodar.
--
--  * Um gatilho em appointments registra TODA mudança de data/hora (tela, MCP, SQL), nunca por código do app.
--  * Cancelamento não conta como remarcação. O histórico só começa quando esta migration roda: a linha 'start' marca o começo
--    e o relatório mostra "indisponível" para períodos anteriores.
--  * Usuários comuns só leem. Ninguém escreve direto (só o gatilho, que é security definer).

create table if not exists appointment_changes (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  appointment_id uuid,           -- sem FK: o histórico sobrevive à exclusão do agendamento
  kind text not null check (kind in ('start', 'reschedule')),
  from_date date, from_time time,
  to_date date, to_time time,
  professional_id uuid, room_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists appointment_changes_clinic_idx on appointment_changes (clinic_id, created_at);

alter table appointment_changes enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'appointment_changes' and policyname = 'appointment_changes_read') then
    create policy appointment_changes_read on appointment_changes for select using (is_member(clinic_id));
  end if;
end $$;
-- sem policies de insert/update/delete: nenhum papel comum escreve.

create or replace function log_appointment_reschedule() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status <> 'cancelled' and old.status <> 'cancelled'
     and (new.date is distinct from old.date or new.time is distinct from old.time) then
    insert into appointment_changes (clinic_id, appointment_id, kind, from_date, from_time, to_date, to_time, professional_id, room_id)
    values (old.clinic_id, old.id, 'reschedule', old.date, old.time, new.date, new.time, old.professional_id, old.room_id);
  end if;
  return new;
end $$;
create or replace trigger appointment_reschedule_log after update on appointments for each row execute function log_appointment_reschedule();

-- marca o início do registro, uma vez por clínica
insert into appointment_changes (clinic_id, kind)
select c.id, 'start' from clinics c
where not exists (select 1 from appointment_changes x where x.clinic_id = c.id and x.kind = 'start');
