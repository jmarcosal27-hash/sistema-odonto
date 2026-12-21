-- Teste manual da migration 20261222000004_agenda_feriados.sql (WP-09). NÃO EXECUTADO (sem Postgres local). Só em banco de TESTE; termina em ROLLBACK.
-- Roda como superusuário (ignora a RLS). O isolamento entre clínicas e o "só o dono escreve" dependem das políticas, que precisam
-- ser testadas com um usuário autenticado de verdade (set role / request.jwt.claims), não neste arquivo.
begin;
do $$
declare c uuid := gen_random_uuid(); c2 uuid := gen_random_uuid();
begin
  insert into clinics (id, name) values (c, 'A'), (c2, 'B');
  insert into clinic_holidays (clinic_id, date, name, closed) values (c, date '2026-12-24', 'Recesso', true);
  -- mesmo dia e nome (sem diferenciar caixa) na mesma clínica: recusa; em outra clínica: ok
  begin insert into clinic_holidays (clinic_id, date, name) values (c, date '2026-12-24', ' recesso ');
    raise exception 'esperava recusar duplicado';
  exception when unique_violation then null; end;
  insert into clinic_holidays (clinic_id, date, name) values (c2, date '2026-12-24', 'Recesso');
  -- nome vazio recusa
  begin insert into clinic_holidays (clinic_id, date, name) values (c, date '2026-12-26', '   ');
    raise exception 'esperava recusar nome vazio';
  exception when check_violation then null; end;
  -- não troca de clínica
  begin update clinic_holidays set clinic_id = c2 where clinic_id = c;
    raise exception 'esperava recusar troca de clínica';
  exception when others then if sqlerrm not like 'não é possível mudar a clínica%' then raise; end if; end;
end $$;
rollback;
