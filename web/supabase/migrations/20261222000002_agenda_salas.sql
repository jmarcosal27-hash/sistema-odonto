-- Salas e cadeiras (WP-07). Idempotente. Não remove dados. NÃO FOI APLICADA em nenhum projeto: revise antes de rodar.
-- Depende da migration 20261222000001 (substitui a função de disponibilidade para incluir a sala).
--
-- Regras:
--  * Sala: cadastro da clínica. Todo membro lê; só o dono (com acesso em vigor) cria, edita e exclui. Preferir inativar (preserva o histórico).
--    Excluir uma sala NÃO apaga agendamentos: ficam sem sala (room_id = null).
--  * appointments.room_id é opcional: registros antigos e clínicas sem salas seguem sem sala.
--  * A sala do agendamento precisa ser da mesma clínica; sala inativa não recebe reserva nova (quem já estava nela continua editável).
--  * Conflito: mesmo profissional OU mesma sala no mesmo horário, exceto encaixe (forced) e cancelados.
--    A regra e o lock por profissional/data são os do WP-06; para a sala há um lock próprio, adquirido numa ordem fixa
--    (primeiro profissional, depois sala) para duas gravações cruzadas nunca travarem uma à outra.
--  * Não converte profissionais existentes em salas automaticamente.

-- ========== 1. Tabela ==========

create table if not exists rooms (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists rooms_name_uq on rooms (clinic_id, lower(btrim(name)));
create index if not exists rooms_clinic_idx on rooms (clinic_id);

alter table appointments add column if not exists room_id uuid references rooms(id) on delete set null;
create index if not exists appointments_room_date_idx on appointments (clinic_id, room_id, date);

-- ========== 2. Validação entre clínicas ==========

create or replace function rooms_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.clinic_id <> old.clinic_id then raise exception 'não é possível mudar a clínica da sala'; end if;
  return new;
end $$;
create or replace trigger rooms_guard before update on rooms for each row execute function rooms_guard();

create or replace function appointment_room_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare r rooms%rowtype;
begin
  if new.room_id is null then return new; end if;
  select * into r from rooms where id = new.room_id;
  if not found or r.clinic_id is distinct from new.clinic_id then raise exception 'sala de outra clínica'; end if;
  -- sala inativa: só vale para quem já estava nela, ou para cancelado
  if not r.active and new.status <> 'cancelled' and (tg_op = 'INSERT' or old.room_id is distinct from new.room_id) then
    raise exception 'sala inativa';
  end if;
  return new;
end $$;
create or replace trigger appointments_room_guard before insert or update on appointments for each row execute function appointment_room_guard();

-- ========== 3. RLS ==========

alter table rooms enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'rooms' and policyname = 'rooms_read') then
    create policy rooms_read on rooms for select using (is_member(clinic_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'rooms' and policyname = 'rooms_insert') then
    create policy rooms_insert on rooms for insert with check (can_write(clinic_id) and has_role(clinic_id, array['owner']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'rooms' and policyname = 'rooms_update') then
    create policy rooms_update on rooms for update
      using (can_write(clinic_id) and has_role(clinic_id, array['owner'])) with check (can_write(clinic_id) and has_role(clinic_id, array['owner']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'rooms' and policyname = 'rooms_delete') then
    create policy rooms_delete on rooms for delete using (can_write(clinic_id) and has_role(clinic_id, array['owner']));
  end if;
end $$;

-- ========== 4. Disponibilidade e conflito, agora com a sala ==========
-- Substitui a função do WP-06 (mesmo corpo) e acrescenta o conflito por sala.

create or replace function agenda_availability_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  p professionals%rowtype;
  s_min int; e_min int; dow int; day_list jsonb; fits boolean := false; it jsonb;
begin
  if new.forced or new.status = 'cancelled' or new.time is null then return new; end if;
  if tg_op = 'UPDATE'
     and new.date = old.date and new.time is not distinct from old.time and new.duration_minutes = old.duration_minutes
     and new.professional_id is not distinct from old.professional_id and new.room_id is not distinct from old.room_id
     and old.status <> 'cancelled' then
    return new;
  end if;

  s_min := (extract(hour from new.time) * 60 + extract(minute from new.time))::int;
  e_min := s_min + new.duration_minutes;

  -- ordem fixa de locks: profissional, depois sala
  perform pg_advisory_xact_lock(hashtextextended(new.clinic_id::text || ':' || coalesce(new.professional_id::text, '-') || ':' || new.date::text, 0));
  if new.room_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(new.clinic_id::text || ':room:' || new.room_id::text || ':' || new.date::text, 0));
  end if;

  if new.professional_id is not null then
    select * into p from professionals where id = new.professional_id;
    if found and p.working_hours is not null then
      dow := extract(dow from new.date)::int;
      day_list := p.working_hours -> dow::text;
      if day_list is not null then
        for it in select * from jsonb_array_elements(day_list) loop
          if s_min >= (split_part(it->>'start', ':', 1)::int * 60 + split_part(it->>'start', ':', 2)::int)
             and e_min <= (split_part(it->>'end', ':', 1)::int * 60 + split_part(it->>'end', ':', 2)::int) then
            fits := true; exit;
          end if;
        end loop;
        if not fits then raise exception 'fora do expediente do profissional' using errcode = 'P0001'; end if;
      end if;
    end if;
  end if;

  if exists (
    select 1 from appointments x
    where x.clinic_id = new.clinic_id and x.id <> new.id and x.date = new.date and x.time is not null and x.status <> 'cancelled'
      and x.professional_id is not distinct from new.professional_id
      and (extract(hour from x.time) * 60 + extract(minute from x.time)) < e_min
      and s_min < (extract(hour from x.time) * 60 + extract(minute from x.time) + x.duration_minutes)
  ) then
    raise exception 'horário ocupado por outro agendamento' using errcode = 'P0001';
  end if;

  if new.room_id is not null and exists (
    select 1 from appointments x
    where x.clinic_id = new.clinic_id and x.id <> new.id and x.date = new.date and x.time is not null and x.status <> 'cancelled'
      and x.room_id = new.room_id
      and (extract(hour from x.time) * 60 + extract(minute from x.time)) < e_min
      and s_min < (extract(hour from x.time) * 60 + extract(minute from x.time) + x.duration_minutes)
  ) then
    raise exception 'sala ocupada neste horário' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from time_blocks b
    where b.clinic_id = new.clinic_id and b.date = new.date
      and (b.professional_id is null or b.professional_id is not distinct from new.professional_id)
      and (extract(hour from b.start_time) * 60 + extract(minute from b.start_time)) < e_min
      and s_min < (extract(hour from b.end_time) * 60 + extract(minute from b.end_time))
  ) then
    raise exception 'horário bloqueado' using errcode = 'P0001';
  end if;

  return new;
end $$;
