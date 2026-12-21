-- Teste manual da migration 20261222000001_agenda_disponibilidade.sql (WP-06).
-- NÃO FOI EXECUTADO: não há banco local neste ambiente. Rode num banco de TESTE (nunca em produção), dentro de uma transação:
--     psql -f supabase/tests/agenda_disponibilidade.sql
-- Tudo termina em ROLLBACK. Cada bloco levanta exceção se o comportamento esperado não acontecer.
-- Isto roda como superusuário (ignora a RLS); o isolamento entre clínicas segue nas políticas já existentes, que esta migration não altera.

begin;

-- ---------- estrutura ----------
do $$ begin
  assert working_hours_ok(null), 'null é válido (não configurado)';
  assert working_hours_ok('{}'::jsonb), 'vazio é válido';
  assert working_hours_ok('{"1":[{"start":"08:00","end":"12:00"},{"start":"14:00","end":"18:00"}],"6":[]}'::jsonb), 'manhã+tarde e sábado fechado';
  assert working_hours_ok('{"1":[{"start":"08:00","end":"12:00"},{"start":"12:00","end":"15:00"}]}'::jsonb), 'encostar é permitido';
  assert not working_hours_ok('{"1":[{"start":"12:00","end":"08:00"}]}'::jsonb), 'invertido';
  assert not working_hours_ok('{"1":[{"start":"08:00","end":"12:00"},{"start":"11:00","end":"15:00"}]}'::jsonb), 'sobreposto';
  assert not working_hours_ok('{"7":[]}'::jsonb), 'dia 7 não existe';
  assert not working_hours_ok('{"1":[{"start":"8:00","end":"9:00"}]}'::jsonb), 'formato HH:mm';
  assert not working_hours_ok('[]'::jsonb), 'array não é objeto';
  assert not working_hours_ok('{"1":"x"}'::jsonb), 'dia precisa ser lista';
  assert not working_hours_ok('{"1":[1,2,3,4,5]}'::jsonb), 'mais de 4 períodos';
end $$;

-- ---------- cenário ----------
-- Monta uma clínica, um dono e um profissional com expediente 08–12 e 14–18 na segunda (dow 1). Ajuste os inserts
-- se o esquema de clinics/auth.users do seu banco de teste exigir outras colunas obrigatórias.
do $$
declare
  c uuid := gen_random_uuid(); p uuid := gen_random_uuid(); mon date := date '2026-12-21'; n int;
begin
  insert into clinics (id, name) values (c, 'Clínica de teste');
  insert into professionals (id, clinic_id, name, working_hours)
    values (p, c, 'Dra. Teste', '{"1":[{"start":"08:00","end":"12:00"},{"start":"14:00","end":"18:00"}],"6":[]}');

  -- dentro do expediente: aceita
  insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id) values (c, mon, '09:00', 30, 'confirmed', 'consultation', p);

  -- almoço: recusa
  begin
    insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id) values (c, mon, '13:00', 30, 'confirmed', 'consultation', p);
    raise exception 'esperava recusar 13:00 (almoço)';
  exception when others then if sqlerrm not like 'fora do expediente%' then raise; end if; end;

  -- 60 min às 11:30 ultrapassa 12:00: recusa
  begin
    insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id) values (c, mon, '11:30', 60, 'confirmed', 'consultation', p);
    raise exception 'esperava recusar 11:30+60';
  exception when others then if sqlerrm not like 'fora do expediente%' then raise; end if; end;

  -- sábado fechado: recusa; domingo (sem chave): aceita
  begin
    insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id) values (c, date '2026-12-26', '09:00', 30, 'confirmed', 'consultation', p);
    raise exception 'esperava recusar sábado fechado';
  exception when others then if sqlerrm not like 'fora do expediente%' then raise; end if; end;
  insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id) values (c, date '2026-12-27', '03:00', 30, 'confirmed', 'consultation', p);

  -- mesmo horário do primeiro: recusa; encaixe (forced) aceita
  begin
    insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id) values (c, mon, '09:15', 30, 'confirmed', 'consultation', p);
    raise exception 'esperava recusar sobreposição';
  exception when others then if sqlerrm not like 'horário ocupado%' then raise; end if; end;
  insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id, forced) values (c, mon, '09:15', 30, 'confirmed', 'consultation', p, true);

  -- bloqueio geral recusa
  insert into time_blocks (clinic_id, date, start_time, end_time, reason) values (c, mon, '16:00', '17:00', 'Reunião');
  begin
    insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id) values (c, mon, '16:30', 30, 'confirmed', 'consultation', p);
    raise exception 'esperava recusar horário bloqueado';
  exception when others then if sqlerrm not like 'horário bloqueado%' then raise; end if; end;

  -- editar observação de agendamento antigo nunca falha (não muda horário)
  update appointments set notes = 'ok' where clinic_id = c and time = '09:00' and date = mon;
  get diagnostics n = row_count; assert n = 1, 'update de observação';

  -- profissional sem expediente configurado: nada bloqueia por horário
  update professionals set working_hours = null where id = p;
  insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id) values (c, mon, '23:00', 30, 'confirmed', 'consultation', p);
end $$;

-- ---------- NÃO coberto por este arquivo (precisa de duas conexões) ----------
-- Duas transações simultâneas inserindo o mesmo horário: abra duas sessões, rode "begin; insert ...;" nas duas sem commit;
-- a segunda deve ficar esperando o lock e, ao liberar, falhar com 'horário ocupado por outro agendamento'.
-- Usuário de outra clínica / acesso vencido: cobertos pelas políticas e funções já existentes (is_member, can_write), não alteradas aqui.

rollback;
