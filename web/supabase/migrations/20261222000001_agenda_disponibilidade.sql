-- Expediente do profissional e validação de disponibilidade no banco (WP-06).
-- Idempotente (pode rodar de novo). Não remove dados. NÃO FOI APLICADA em nenhum projeto: revise antes de rodar.
--
-- Regras:
--  * professionals.working_hours: jsonb opcional. Ausente (null) = não configurado = comportamento antigo (nada bloqueia).
--    Formato: { "0": [{"start":"08:00","end":"12:00"}, ...], ... "6": [] } (0 = domingo; lista vazia = dia fechado; chave ausente = não configurado).
--  * Só o dono edita (a política de professionals já existente continua valendo; esta migration não mexe em política).
--  * Gatilho de disponibilidade em appointments: fora do expediente ou em cima de outro compromisso/bloqueio é recusado,
--    exceto encaixe (forced = true) e compromissos cancelados. Roda só quando algo que muda o horário é gravado
--    (inserção ou troca de data/hora/duração/profissional/status), então editar observação de um agendamento antigo nunca falha.
--  * Duas gravações simultâneas para o mesmo profissional e data são serializadas por lock consultivo
--    (pg_advisory_xact_lock), então a segunda enxerga a primeira e é recusada em vez de passar em silêncio.

-- ========== 1. Coluna e validação da estrutura ==========

alter table professionals add column if not exists working_hours jsonb;

create or replace function working_hours_ok(w jsonb) returns boolean
language plpgsql immutable as $$
declare
  k text; arr jsonb; it jsonb; s text; e text; prev_end text;
begin
  if w is null then return true; end if;
  if jsonb_typeof(w) is distinct from 'object' then return false; end if;
  for k, arr in select * from jsonb_each(w) loop
    if k !~ '^[0-6]$' then return false; end if;
    if jsonb_typeof(arr) is distinct from 'array' or jsonb_array_length(arr) > 4 then return false; end if;
    prev_end := null;
    -- ordena por início para checar sobreposição na sequência
    for it in select x from jsonb_array_elements(arr) x order by x->>'start' loop
      if jsonb_typeof(it) is distinct from 'object' then return false; end if;
      s := it->>'start'; e := it->>'end';
      if s is null or e is null or s !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or e !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then return false; end if;
      if s >= e then return false; end if;                      -- texto HH:mm compara certo como horário
      if prev_end is not null and s < prev_end then return false; end if;  -- sobreposto (encostar é permitido)
      prev_end := e;
    end loop;
  end loop;
  return true;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'professionals_working_hours_ok') then
    alter table professionals add constraint professionals_working_hours_ok check (working_hours_ok(working_hours));
  end if;
end $$;

-- ========== 2. Disponibilidade e conflito no banco ==========

create or replace function agenda_availability_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  p professionals%rowtype;
  s_min int; e_min int; dow int; day_list jsonb; fits boolean := false; it jsonb;
begin
  if new.forced or new.status = 'cancelled' or new.time is null then return new; end if;
  -- só valida quando algo que muda o horário foi gravado
  if tg_op = 'UPDATE'
     and new.date = old.date and new.time is not distinct from old.time and new.duration_minutes = old.duration_minutes
     and new.professional_id is not distinct from old.professional_id and old.status <> 'cancelled' then
    return new;
  end if;

  s_min := (extract(hour from new.time) * 60 + extract(minute from new.time))::int;
  e_min := s_min + new.duration_minutes;

  -- serializa gravações do mesmo recurso e data (ordem de aquisição: um único lock por chamada, sem deadlock entre pares)
  perform pg_advisory_xact_lock(hashtextextended(new.clinic_id::text || ':' || coalesce(new.professional_id::text, '-') || ':' || new.date::text, 0));

  if new.professional_id is not null then
    select * into p from professionals where id = new.professional_id;
    if found and p.working_hours is not null then
      dow := extract(dow from new.date)::int;
      day_list := p.working_hours -> dow::text;
      if day_list is not null then            -- dia configurado (lista vazia = fechado)
        for it in select * from jsonb_array_elements(day_list) loop
          if s_min >= (split_part(it->>'start', ':', 1)::int * 60 + split_part(it->>'start', ':', 2)::int)
             and e_min <= (split_part(it->>'end', ':', 1)::int * 60 + split_part(it->>'end', ':', 2)::int) then
            fits := true; exit;
          end if;
        end loop;
        if not fits then
          raise exception 'fora do expediente do profissional' using errcode = 'P0001';
        end if;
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

create or replace trigger appointments_availability_guard
  before insert or update on appointments for each row execute function agenda_availability_guard();
