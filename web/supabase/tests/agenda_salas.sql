-- Teste manual da migration 20261222000002_agenda_salas.sql (WP-07). Rode DEPOIS da 20261222000001.
-- NÃO FOI EXECUTADO: não há banco local neste ambiente. Rode só num banco de TESTE, dentro da transação (termina em ROLLBACK):
--     psql -f supabase/tests/agenda_salas.sql
-- Roda como superusuário (ignora a RLS). Ajuste os inserts de clinics se o seu esquema exigir outras colunas obrigatórias.

begin;

do $$
declare
  c uuid := gen_random_uuid(); c2 uuid := gen_random_uuid();
  d1 uuid := gen_random_uuid(); d2 uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); r_off uuid := gen_random_uuid(); r_other uuid := gen_random_uuid();
  day date := date '2026-12-21';
begin
  insert into clinics (id, name) values (c, 'Clínica A'), (c2, 'Clínica B');
  insert into professionals (id, clinic_id, name) values (d1, c, 'Dra. Um'), (d2, c, 'Dr. Dois');
  insert into rooms (id, clinic_id, name, active) values (r1, c, 'Sala 1', true), (r2, c, 'Sala 2', true), (r_off, c, 'Sala antiga', false), (r_other, c2, 'Sala de B', true);

  -- nome repetido na mesma clínica (sem diferenciar caixa) é recusado; em outra clínica pode
  begin insert into rooms (clinic_id, name) values (c, 'sala 1'); raise exception 'esperava recusar nome repetido';
  exception when unique_violation then null; end;
  insert into rooms (clinic_id, name) values (c2, 'Sala 1');

  -- base: Dra. Um na sala 1, 09:00
  insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id, room_id) values (c, day, '09:00', 30, 'confirmed', 'consultation', d1, r1);

  -- outro profissional, mesma sala, mesmo horário: recusa
  begin insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id, room_id) values (c, day, '09:00', 30, 'confirmed', 'consultation', d2, r1);
    raise exception 'esperava recusar mesma sala';
  exception when others then if sqlerrm not like 'sala ocupada%' then raise; end if; end;

  -- mesmo profissional, sala diferente: recusa (o profissional continua sendo um recurso)
  begin insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id, room_id) values (c, day, '09:00', 30, 'confirmed', 'consultation', d1, r2);
    raise exception 'esperava recusar mesmo profissional';
  exception when others then if sqlerrm not like 'horário ocupado%' then raise; end if; end;

  -- profissional e sala diferentes: aceita
  insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id, room_id) values (c, day, '09:00', 30, 'confirmed', 'consultation', d2, r2);

  -- encaixe consciente na sala ocupada: aceita
  insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id, room_id, forced) values (c, day, '09:00', 30, 'confirmed', 'consultation', null, r1, true);

  -- sala inativa recusa; cancelado em sala inativa aceita
  begin insert into appointments (clinic_id, date, time, duration_minutes, status, kind, room_id) values (c, day, '15:00', 30, 'confirmed', 'consultation', r_off);
    raise exception 'esperava recusar sala inativa';
  exception when others then if sqlerrm not like 'sala inativa%' then raise; end if; end;
  insert into appointments (clinic_id, date, time, duration_minutes, status, kind, room_id) values (c, day, '15:00', 30, 'cancelled', 'consultation', r_off);

  -- sala de outra clínica recusa
  begin insert into appointments (clinic_id, date, time, duration_minutes, status, kind, room_id) values (c, day, '16:00', 30, 'confirmed', 'consultation', r_other);
    raise exception 'esperava recusar sala de outra clínica';
  exception when others then if sqlerrm not like 'sala de outra clínica%' then raise; end if; end;

  -- agendamento cancelado libera a sala (horário limpo: 11:00)
  insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id, room_id) values (c, day, '11:00', 30, 'confirmed', 'consultation', d1, r1);
  begin insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id, room_id) values (c, day, '11:00', 30, 'confirmed', 'consultation', d2, r1);
    raise exception 'esperava recusar enquanto a sala está ocupada';
  exception when others then if sqlerrm not like 'sala ocupada%' then raise; end if; end;
  update appointments set status = 'cancelled' where clinic_id = c and date = day and time = '11:00' and professional_id = d1;
  insert into appointments (clinic_id, date, time, duration_minutes, status, kind, professional_id, room_id) values (c, day, '11:00', 30, 'confirmed', 'consultation', d2, r1);

  -- excluir a sala não apaga o agendamento
  delete from rooms where id = r2;
  assert exists (select 1 from appointments where clinic_id = c and professional_id = d2 and room_id is null), 'agendamento fica sem sala';
end $$;

-- NÃO coberto (precisa de duas conexões): duas transações gravando a mesma sala/horário ao mesmo tempo. A segunda espera o lock e falha com 'sala ocupada neste horário'.

rollback;
