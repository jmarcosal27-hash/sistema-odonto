-- Cor manual, série e sessão de tratamento nos agendamentos (WP-08). Idempotente. Não remove dados.
-- NÃO FOI APLICADA em nenhum projeto: revise antes de rodar.
--
--  * color: uma das cores da lista do app (validação por lista fechada, para não aceitar valores arbitrários).
--  * series_id: agrupa os agendamentos criados juntos. Cada ocorrência continua independente (editar uma não muda as outras).
--    A gravação atômica da série é uma única inserção em lote feita pelo app (uma requisição = tudo ou nada).
--  * treatment_session: { number, total, planItemId? } com 1 <= number <= total <= 60.
--  * LIMITE CONHECIDO: o banco valida só a estrutura da sessão. Ele NÃO confere se planItemId pertence ao paciente/clínica
--    do agendamento (o app guarda o id, mas nenhum fluxo do app exibe ou usa esse vínculo ainda).

alter table appointments add column if not exists color text;
alter table appointments add column if not exists series_id uuid;
alter table appointments add column if not exists treatment_session jsonb;
create index if not exists appointments_series_idx on appointments (clinic_id, series_id) where series_id is not null;

create or replace function appointment_color_ok(c text) returns boolean
language sql immutable as $$
  select c is null or lower(c) in ('#dbeafe','#dcfce7','#fef3c7','#fce7f3','#ede9fe','#ffedd5','#cffafe','#e5e7eb')
$$;

create or replace function appointment_session_ok(s jsonb) returns boolean
language plpgsql immutable as $$
declare n numeric; t numeric;
begin
  if s is null then return true; end if;
  if jsonb_typeof(s) is distinct from 'object' then return false; end if;
  if jsonb_typeof(s->'number') is distinct from 'number' or jsonb_typeof(s->'total') is distinct from 'number' then return false; end if;
  n := (s->>'number')::numeric; t := (s->>'total')::numeric;
  if n <> trunc(n) or t <> trunc(t) then return false; end if;
  if n < 1 or t < 1 or t > 60 or n > t then return false; end if;
  if s ? 'planItemId' and jsonb_typeof(s->'planItemId') is distinct from 'string' then return false; end if;
  return true;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'appointments_color_ok') then
    alter table appointments add constraint appointments_color_ok check (appointment_color_ok(color));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'appointments_session_ok') then
    alter table appointments add constraint appointments_session_ok check (appointment_session_ok(treatment_session));
  end if;
end $$;
