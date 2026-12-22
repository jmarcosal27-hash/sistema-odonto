-- Teste manual da migration 20261227000001_agenda_confirmacoes.sql. Rode DEPOIS dela. NÃO FOI EXECUTADO: não há banco local neste ambiente.
-- Só em banco de TESTE, dentro da transação (termina em ROLLBACK):  psql -f supabase/tests/agenda_confirmacoes.sql
-- Roda como superusuário (ignora a RLS): cobre os gatilhos de integridade. A RLS por papel deve ser conferida com dois usuários reais.

begin;
do $$
declare
  c uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); p_ok uuid; p_no uuid; p_unk uuid; p_other uuid;
  a_ok uuid; a_pers uuid; a_other uuid; j uuid; st text; d date := current_date + 3;
begin
  insert into clinics (id, name) values (c, 'Clínica A'), (c2, 'Clínica B');
  insert into patients (clinic_id, full_name, phone, contact_allowed) values (c, 'Autorizou', '11911112222', true) returning id into p_ok;
  insert into patients (clinic_id, full_name, phone, contact_allowed) values (c, 'Recusou', '11911113333', false) returning id into p_no;
  insert into patients (clinic_id, full_name, phone) values (c, 'Sem registro', '11911114444') returning id into p_unk;
  insert into patients (clinic_id, full_name, phone, contact_allowed) values (c2, 'Outra clínica', '11911115555', true) returning id into p_other;
  insert into appointments (clinic_id, patient_id, kind, date, time, duration_minutes, status) values (c, p_ok, 'consultation', d, '09:00', 30, 'to_confirm') returning id into a_ok;
  insert into appointments (clinic_id, kind, date, time, duration_minutes, status, title) values (c, 'personal', d, '14:00', 30, 'to_confirm', 'Pessoal') returning id into a_pers;
  insert into appointments (clinic_id, patient_id, kind, date, time, duration_minutes, status) values (c2, p_other, 'consultation', d, '09:00', 30, 'to_confirm') returning id into a_other;

  -- autorizado: cria
  insert into confirmation_jobs (clinic_id, appointment_id, key, due_at) values (c, a_ok, a_ok::text || '|' || d::text || '|09:00', now() + interval '1 day') returning id into j;
  -- repetição da mesma chave: recusada (não duplica)
  begin insert into confirmation_jobs (clinic_id, appointment_id, key, due_at) values (c, a_ok, a_ok::text || '|' || d::text || '|09:00', now()); raise exception 'duplicou';
  exception when unique_violation then null; end;
  -- pessoal, agendamento de outra clínica: recusados
  begin insert into confirmation_jobs (clinic_id, appointment_id, key, due_at) values (c, a_pers, 'x1', now()); raise exception 'pessoal aceito';
  exception when sqlstate 'P0001' then if sqlerrm = 'pessoal aceito' then raise; end if; end;
  begin insert into confirmation_jobs (clinic_id, appointment_id, key, due_at) values (c, a_other, 'x2', now()); raise exception 'outra clínica aceita';
  exception when sqlstate 'P0001' then if sqlerrm = 'outra clínica aceita' then raise; end if; end;
  -- recusou / sem registro: recusados
  update appointments set patient_id = p_no where id = a_ok;
  begin insert into confirmation_jobs (clinic_id, appointment_id, key, due_at) values (c, a_ok, 'x3', now()); raise exception 'recusou e foi aceito';
  exception when sqlstate 'P0001' then if sqlerrm = 'recusou e foi aceito' then raise; end if; end;
  update appointments set patient_id = p_unk where id = a_ok;
  begin insert into confirmation_jobs (clinic_id, appointment_id, key, due_at) values (c, a_ok, 'x4', now()); raise exception 'sem registro foi aceito';
  exception when sqlstate 'P0001' then if sqlerrm = 'sem registro foi aceito' then raise; end if; end;
  update appointments set patient_id = p_ok where id = a_ok;

  -- remarcou: a pendente vira superseded
  update appointments set time = '10:00' where id = a_ok;
  select status into st from confirmation_jobs where id = j;
  if st <> 'superseded' then raise exception 'remarcar deveria substituir, ficou %', st; end if;
  -- encerrada não volta a andar
  begin update confirmation_jobs set status = 'pending' where id = j; raise exception 'tarefa encerrada reviveu';
  exception when sqlstate 'P0001' then if sqlerrm = 'tarefa encerrada reviveu' then raise; end if; end;
  -- identidade imutável
  insert into confirmation_jobs (clinic_id, appointment_id, key, due_at) values (c, a_ok, a_ok::text || '|' || d::text || '|10:00', now()) returning id into j;
  begin update confirmation_jobs set key = 'outra' where id = j; raise exception 'chave mudou';
  exception when sqlstate 'P0001' then if sqlerrm = 'chave mudou' then raise; end if; end;
  -- cancelou a consulta: a pendente vira cancelled
  update appointments set status = 'cancelled' where id = a_ok;
  select status into st from confirmation_jobs where id = j;
  if st <> 'cancelled' then raise exception 'cancelar deveria cancelar a tarefa, ficou %', st; end if;

  -- anon não toca nada
  if has_table_privilege('anon', 'confirmation_jobs', 'select') or has_table_privilege('anon', 'confirmation_settings', 'select') then raise exception 'anon não pode ler'; end if;
  raise notice 'ok agenda_confirmacoes';
end $$;
rollback;
