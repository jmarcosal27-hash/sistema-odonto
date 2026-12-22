-- Agendamento online do paciente (WP-16, parte nuvem). Idempotente. Não remove dados. NÃO FOI APLICADA em nenhum projeto: revise antes de rodar.
--
-- Modelo de segurança (o visitante NÃO tem login e NÃO lê tabela nenhuma):
--  * anon só tem EXECUTE em 3 funções: online_public (o que a clínica oferece), online_busy (faixas ocupadas, sem nome/motivo) e online_book (reservar).
--  * Nenhuma política anônima sobre appointments, patients, time_blocks, etc. As funções são security definer e devolvem só o necessário.
--  * online_book revalida TUDO no banco: clínica ativa e com acesso em vigor, profissional publicado e ativo, procedimento da lista, antecedência
--    mínima/máxima no fuso da clínica. Expediente, feriado, bloqueio e choque de horário são garantidos pelo gatilho agenda_availability_guard
--    (mesmo caminho da agenda interna, com trava por profissional e dia), então duas pessoas no mesmo horário: a segunda recebe "ocupado".
--  * Repetir o mesmo token devolve a reserva existente (não duplica). Limites: 3 pedidos futuros por telefone e 40 pedidos por hora por clínica.
--  * A resposta pública nunca contém ids de agenda/paciente, nomes de outros pacientes nem motivos de bloqueio.
--  * Paciente: vincula ao cadastro só quando telefone E nome batem com exatamente um paciente; caso contrário cria um cadastro novo marcado
--    "Cadastro online: conferir duplicidade" (a recepção decide). Nunca sobrescreve dados de paciente existente.
--  * A reserva nasce "a confirmar" e ocupa o horário; a recepção confirma ou cancela.

create table if not exists online_booking_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$'),
  enabled boolean not null default false,
  procedures jsonb not null default '[]'::jsonb,
  published_professional_ids uuid[] not null default '{}',
  min_notice_hours integer not null default 12 check (min_notice_hours between 0 and 720),
  max_days_ahead integer not null default 30 check (max_days_ahead between 1 and 180),
  step_minutes integer not null default 30 check (step_minutes between 5 and 120),
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(procedures) = 'array' and jsonb_array_length(procedures) <= 30)
);

create table if not exists online_requests (
  clinic_id uuid not null references clinics(id) on delete cascade,
  token text not null check (token ~ '^[A-Za-z0-9-]{16,64}$'),
  appointment_id uuid references appointments(id) on delete set null,
  phone_digits text not null,
  created_at timestamptz not null default now(),
  primary key (clinic_id, token)
);
create index if not exists online_requests_clinic_time_idx on online_requests (clinic_id, created_at);
create index if not exists online_requests_phone_idx on online_requests (clinic_id, phone_digits);

alter table online_booking_settings enable row level security;
alter table online_requests enable row level security;
revoke all on online_booking_settings, online_requests from anon, authenticated;
grant select, insert, update on online_booking_settings to authenticated;
grant select on online_requests to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'online_booking_settings' and policyname = 'online_settings_read') then
    create policy online_settings_read on online_booking_settings for select using (has_role(clinic_id, array['owner', 'receptionist']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'online_booking_settings' and policyname = 'online_settings_insert') then
    create policy online_settings_insert on online_booking_settings for insert with check (can_write(clinic_id) and has_role(clinic_id, array['owner']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'online_booking_settings' and policyname = 'online_settings_update') then
    create policy online_settings_update on online_booking_settings for update
      using (can_write(clinic_id) and has_role(clinic_id, array['owner'])) with check (can_write(clinic_id) and has_role(clinic_id, array['owner']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'online_requests' and policyname = 'online_requests_read') then
    create policy online_requests_read on online_requests for select using (has_role(clinic_id, array['owner', 'receptionist']));
  end if;
end $$;

-- Só profissionais da própria clínica e ativos podem ser publicados (a checagem também roda a cada leitura pública).
create or replace function online_settings_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if exists (
    select 1 from unnest(new.published_professional_ids) pid
    where not exists (select 1 from professionals p where p.id = pid and p.clinic_id = new.clinic_id)
  ) then
    raise exception 'profissional de outra clínica' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists online_settings_guard on online_booking_settings;
create trigger online_settings_guard before insert or update on online_booking_settings for each row execute function online_settings_guard();

-- ========== Leitura pública ==========

-- O que a clínica oferece. Null = não existe, está desligada ou sem acesso em vigor (indistinguíveis de propósito).
create or replace function online_public(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s online_booking_settings%rowtype; c clinics%rowtype; pros jsonb; hol jsonb;
begin
  if p_slug is null or p_slug !~ '^[a-z0-9-]{3,40}$' then return null; end if;
  select * into s from online_booking_settings where slug = p_slug and enabled;
  if not found or not clinic_active(s.clinic_id) then return null; end if;
  select * into c from clinics where id = s.clinic_id;
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'workingHours', p.working_hours) order by p.name), '[]'::jsonb) into pros
    from professionals p where p.clinic_id = s.clinic_id and p.active and p.id = any(s.published_professional_ids);
  select coalesce(jsonb_agg(jsonb_build_object('date', h.date, 'name', h.name, 'closed', h.closed)), '[]'::jsonb) into hol
    from clinic_holidays h where h.clinic_id = s.clinic_id
      and h.date between (now() at time zone c.timezone)::date and (now() at time zone c.timezone)::date + s.max_days_ahead;
  return jsonb_build_object(
    'clinicName', c.name, 'timezone', c.timezone, 'professionals', pros, 'procedures', s.procedures, 'holidays', hol,
    'minNoticeHours', s.min_notice_hours, 'maxDaysAhead', s.max_days_ahead, 'stepMinutes', s.step_minutes,
    'now', to_char(now() at time zone c.timezone, 'YYYY-MM-DD"T"HH24:MI:SS')
  );
end $$;

-- Faixas ocupadas (consultas e bloqueios) dos profissionais publicados. Sem paciente, sem motivo, sem id.
create or replace function online_busy(p_slug text, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s online_booking_settings%rowtype; c clinics%rowtype; a jsonb; b jsonb; today date;
begin
  if p_slug is null or p_slug !~ '^[a-z0-9-]{3,40}$' or p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then return null; end if;
  select * into s from online_booking_settings where slug = p_slug and enabled;
  if not found or not clinic_active(s.clinic_id) then return null; end if;
  select * into c from clinics where id = s.clinic_id;
  today := (now() at time zone c.timezone)::date;
  if p_from < today then p_from := today; end if;
  if p_to > today + s.max_days_ahead then p_to := today + s.max_days_ahead; end if;
  if p_to < p_from then return jsonb_build_object('appointments', '[]'::jsonb, 'blocks', '[]'::jsonb); end if;
  select coalesce(jsonb_agg(jsonb_build_object('professionalId', x.professional_id, 'date', x.date, 'time', to_char(x.time, 'HH24:MI'), 'durationMinutes', x.duration_minutes)), '[]'::jsonb) into a
    from appointments x
    where x.clinic_id = s.clinic_id and x.date between p_from and p_to and x.time is not null and x.status <> 'cancelled'
      and x.professional_id = any(s.published_professional_ids);
  -- bloqueio da clínica inteira (professional_id nulo) vale para todos os publicados
  select coalesce(jsonb_agg(jsonb_build_object('professionalId', t.professional_id, 'date', t.date, 'start', to_char(t.start_time, 'HH24:MI'), 'end', to_char(t.end_time, 'HH24:MI'))), '[]'::jsonb) into b
    from time_blocks t
    where t.clinic_id = s.clinic_id and t.date between p_from and p_to
      and (t.professional_id is null or t.professional_id = any(s.published_professional_ids));
  return jsonb_build_object('appointments', a, 'blocks', b);
end $$;

-- ========== Reserva ==========

-- Devolve {ok, duplicate, message}. Nunca devolve ids internos. Erros esperados viram ok=false com texto seguro.
create or replace function online_book(
  p_slug text, p_token text, p_name text, p_phone text, p_procedure text, p_professional uuid, p_date date, p_time text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s online_booking_settings%rowtype; c clinics%rowtype; proc jsonb; dur int; digits text; nm text;
  start_ts timestamp; now_local timestamp; pat uuid; appt uuid; prior online_requests%rowtype; n int;
begin
  if p_slug is null or p_slug !~ '^[a-z0-9-]{3,40}$' then return jsonb_build_object('ok', false, 'message', 'Agendamento online indisponível.'); end if;
  select * into s from online_booking_settings where slug = p_slug and enabled;
  if not found or not clinic_active(s.clinic_id) then return jsonb_build_object('ok', false, 'message', 'Agendamento online indisponível.'); end if;
  select * into c from clinics where id = s.clinic_id;

  if p_token is null or p_token !~ '^[A-Za-z0-9-]{16,64}$' then return jsonb_build_object('ok', false, 'message', 'Pedido inválido. Atualize a página e tente de novo.'); end if;
  select * into prior from online_requests where clinic_id = s.clinic_id and token = p_token;
  if found then return jsonb_build_object('ok', true, 'duplicate', true); end if;

  nm := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  if char_length(nm) < 2 or char_length(nm) > 80 then return jsonb_build_object('ok', false, 'message', 'Informe seu nome.'); end if;
  digits := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if char_length(digits) < 10 or char_length(digits) > 13 then return jsonb_build_object('ok', false, 'message', 'Informe um telefone com DDD.'); end if;

  select e into proc from jsonb_array_elements(s.procedures) e where e->>'name' = p_procedure limit 1;
  if proc is null then return jsonb_build_object('ok', false, 'message', 'Escolha um procedimento.'); end if;
  dur := (proc->>'durationMinutes')::int;
  if dur is null or dur < 5 or dur > 240 then return jsonb_build_object('ok', false, 'message', 'Procedimento indisponível.'); end if;

  if p_professional is null or not (p_professional = any(s.published_professional_ids))
     or not exists (select 1 from professionals p where p.id = p_professional and p.clinic_id = s.clinic_id and p.active) then
    return jsonb_build_object('ok', false, 'message', 'Profissional indisponível.');
  end if;
  if p_date is null or p_time is null or p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then return jsonb_build_object('ok', false, 'message', 'Escolha data e horário.'); end if;

  start_ts := p_date + p_time::time;
  now_local := now() at time zone c.timezone;
  if start_ts < now_local + make_interval(hours => s.min_notice_hours) then return jsonb_build_object('ok', false, 'message', 'Horário com antecedência insuficiente.'); end if;
  if start_ts > now_local + make_interval(days => s.max_days_ahead) then return jsonb_build_object('ok', false, 'message', 'Data além do período disponível.'); end if;

  -- feriado/recesso fechado: o gatilho da agenda não bloqueia feriado (é regra do app), então o público é barrado aqui
  if exists (select 1 from clinic_holidays h where h.clinic_id = s.clinic_id and h.date = p_date and h.closed) then
    return jsonb_build_object('ok', false, 'message', 'Horário indisponível. Escolha outro dia.');
  end if;

  -- limites contra abuso (por clínica; o PostgREST não dá IP confiável aqui)
  select count(*) into n from online_requests where clinic_id = s.clinic_id and created_at > now() - interval '1 hour';
  if n >= 40 then return jsonb_build_object('ok', false, 'message', 'Muitos pedidos agora. Tente mais tarde ou ligue para a clínica.'); end if;
  select count(*) into n from online_requests r join appointments a on a.id = r.appointment_id
    where r.clinic_id = s.clinic_id and r.phone_digits = digits and a.status = 'to_confirm' and a.date >= (now_local)::date;
  if n >= 3 then return jsonb_build_object('ok', false, 'message', 'Você já tem pedidos aguardando confirmação. Ligue para a clínica para alterar.'); end if;

  -- paciente: só vincula quando telefone e nome batem com exatamente um cadastro
  select count(*) into n from patients
    where clinic_id = s.clinic_id and archived_at is null and right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10) = right(digits, 10)
      and lower(btrim(full_name)) = lower(nm);
  if n = 1 then
    select id into pat from patients
      where clinic_id = s.clinic_id and archived_at is null and right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10) = right(digits, 10)
        and lower(btrim(full_name)) = lower(nm);
  else
    insert into patients (clinic_id, full_name, phone, notes, recall_enabled)
      values (s.clinic_id, nm, digits, 'Cadastro online: conferir duplicidade antes de confirmar.', false) returning id into pat;
  end if;

  begin
    insert into appointments (clinic_id, patient_id, kind, date, time, duration_minutes, status, notes, professional_id, procedures)
      values (s.clinic_id, pat, 'consultation', p_date, p_time::time, dur, 'to_confirm', 'Solicitado pelo agendamento online', p_professional,
              jsonb_build_array(jsonb_build_object('name', p_procedure, 'price_cents', 0, 'duration_minutes', dur)))
      returning id into appt;
  exception when sqlstate 'P0001' then
    -- gatilho de disponibilidade: expediente, feriado, bloqueio ou horário ocupado. O cadastro novo criado acima é desfeito junto (mesma transação).
    raise exception 'online_slot_unavailable' using errcode = 'P0002';
  end;

  insert into online_requests (clinic_id, token, appointment_id, phone_digits) values (s.clinic_id, p_token, appt, digits);
  return jsonb_build_object('ok', true, 'duplicate', false);
exception
  when sqlstate 'P0002' then
    return jsonb_build_object('ok', false, 'message', 'Esse horário acabou de ser ocupado. Escolha outro.');
  when unique_violation then
    -- duas chamadas simultâneas com o mesmo token: a segunda só confirma que já existe
    return jsonb_build_object('ok', true, 'duplicate', true);
end $$;

revoke all on function online_public(text), online_busy(text, date, date), online_book(text, text, text, text, text, uuid, date, text) from public;
grant execute on function online_public(text), online_busy(text, date, date), online_book(text, text, text, text, text, uuid, date, text) to anon, authenticated;
