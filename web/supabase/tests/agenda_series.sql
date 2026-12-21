-- Teste manual da migration 20261222000003_agenda_series_sessoes.sql (WP-08).
-- NÃO FOI EXECUTADO (sem Postgres local). Rode só em banco de TESTE; termina em ROLLBACK.
begin;

do $$ begin
  assert appointment_color_ok(null), 'sem cor';
  assert appointment_color_ok('#DBEAFE'), 'cor da lista, caixa diferente';
  assert not appointment_color_ok('#ff0000'), 'cor fora da lista';
  assert not appointment_color_ok('red'), 'texto livre';

  assert appointment_session_ok(null), 'sem sessão';
  assert appointment_session_ok('{"number":2,"total":4}'::jsonb), 'sessão 2 de 4';
  assert appointment_session_ok('{"number":4,"total":4,"planItemId":"abc"}'::jsonb), 'última sessão';
  assert not appointment_session_ok('{"number":5,"total":4}'::jsonb), 'maior que o total';
  assert not appointment_session_ok('{"number":0,"total":4}'::jsonb), 'zero';
  assert not appointment_session_ok('{"number":1.5,"total":4}'::jsonb), 'fracionária';
  assert not appointment_session_ok('{"number":1,"total":61}'::jsonb), 'acima de 60';
  assert not appointment_session_ok('{"number":"1","total":4}'::jsonb), 'texto no lugar de número';
  assert not appointment_session_ok('[]'::jsonb), 'não é objeto';
  assert not appointment_session_ok('{"number":1,"total":4,"planItemId":7}'::jsonb), 'planItemId precisa ser texto';
end $$;

-- Gravação em lote: se UMA linha viola a restrição, NENHUMA é gravada (uma instrução = atômica).
do $$
declare c uuid := gen_random_uuid(); n int;
begin
  insert into clinics (id, name) values (c, 'Clínica de teste');
  begin
    insert into appointments (clinic_id, date, time, duration_minutes, status, kind, series_id, color) values
      (c, date '2026-12-21', '09:00', 30, 'confirmed', 'consultation', gen_random_uuid(), '#dbeafe'),
      (c, date '2026-12-28', '09:00', 30, 'confirmed', 'consultation', gen_random_uuid(), '#ff0000');
    raise exception 'esperava recusar o lote';
  exception when check_violation then null; end;
  select count(*) into n from appointments where clinic_id = c;
  assert n = 0, 'lote com uma linha inválida não grava nenhuma';
end $$;

rollback;
