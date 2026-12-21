-- Feriados e recessos da clínica (WP-09). Idempotente. Não remove dados. NÃO FOI APLICADA em nenhum projeto: revise antes de rodar.
--
--  * Só guarda o que a clínica cadastra (municipal, estadual, recesso, ou um nacional em que ela trabalha/fecha).
--    Os feriados nacionais NÃO são gravados: o app calcula por regra (lib/holidays.ts, versão BR-2024).
--  * Aniversários NÃO têm tabela: saem de patients.birth_date.
--  * Leitura: qualquer membro da clínica. Escrita: só o dono com acesso em vigor.
--  * closed = true: o app não sugere horário nesse dia e pede encaixe consciente para marcar. O banco NÃO bloqueia por feriado
--    (o fechamento é regra do app; o gatilho de disponibilidade só conhece expediente, conflito, bloqueio e sala).

create table if not exists clinic_holidays (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  date date not null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  closed boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists clinic_holidays_uq on clinic_holidays (clinic_id, date, lower(btrim(name)));
create index if not exists clinic_holidays_clinic_date_idx on clinic_holidays (clinic_id, date);

alter table clinic_holidays enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'clinic_holidays' and policyname = 'clinic_holidays_read') then
    create policy clinic_holidays_read on clinic_holidays for select using (is_member(clinic_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'clinic_holidays' and policyname = 'clinic_holidays_insert') then
    create policy clinic_holidays_insert on clinic_holidays for insert with check (can_write(clinic_id) and has_role(clinic_id, array['owner']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'clinic_holidays' and policyname = 'clinic_holidays_update') then
    create policy clinic_holidays_update on clinic_holidays for update
      using (can_write(clinic_id) and has_role(clinic_id, array['owner'])) with check (can_write(clinic_id) and has_role(clinic_id, array['owner']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'clinic_holidays' and policyname = 'clinic_holidays_delete') then
    create policy clinic_holidays_delete on clinic_holidays for delete using (can_write(clinic_id) and has_role(clinic_id, array['owner']));
  end if;
end $$;

create or replace function clinic_holidays_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.clinic_id <> old.clinic_id then raise exception 'não é possível mudar a clínica do feriado'; end if;
  return new;
end $$;
create or replace trigger clinic_holidays_guard before update on clinic_holidays for each row execute function clinic_holidays_guard();
