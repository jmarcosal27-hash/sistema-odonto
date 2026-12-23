-- Teste manual da migration 20261229000001_orientacoes_posoperatorio.sql. Rode DEPOIS dela. NÃO FOI EXECUTADO por quem escreveu: precisa de banco de TESTE.
-- Só em banco de TESTE, dentro da transação (termina em ROLLBACK):  psql -v ON_ERROR_STOP=1 -f supabase/tests/orientacoes.sql
-- Conecte como superusuário (postgres). A RLS é provada de verdade: "set local role authenticated/anon" + request.jwt.claims (o que auth.uid() lê).
-- Cada caso de recusa lança uma exceção sentinela depois da operação; o handler só engole o erro ESPERADO (código específico) e re-lança a sentinela.
-- Fim com sucesso: NOTICE 'ORIENTACOES_OK_TUDO_CERTO'.

begin;
do $$
declare
  c uuid := gen_random_uuid(); c2 uuid := gen_random_uuid();
  u_owner uuid := gen_random_uuid(); u_dent uuid := gen_random_uuid(); u_rec uuid := gen_random_uuid(); u_out uuid := gen_random_uuid();
  p1 uuid; p1b uuid; p2 uuid; a1 uuid; a2 uuid;
  t_own uuid; t_dent uuid; t_c2 uuid; r1 uuid; r2 uuid; r3 uuid;
  n integer; ok boolean; pol record;
begin
  -- ===== preparo (superusuário) =====
  insert into auth.users (id, email) values
    (u_owner, 'dono-or@example.invalid'), (u_dent, 'dent-or@example.invalid'), (u_rec, 'rec-or@example.invalid'), (u_out, 'fora-or@example.invalid');
  insert into clinics (id, name) values (c, 'Clínica A'), (c2, 'Clínica B');
  insert into access_grants (clinic_id, plan, starts_at, expires_at) values
    (c, 'Teste', now() - interval '1 day', now() + interval '30 days'), (c2, 'Teste', now() - interval '1 day', now() + interval '30 days');
  insert into clinic_members (clinic_id, user_id, role, status) values
    (c, u_owner, 'owner', 'active'), (c, u_dent, 'dentist', 'active'), (c, u_rec, 'receptionist', 'active'), (c2, u_out, 'owner', 'active');
  insert into patients (clinic_id, full_name, phone) values (c, 'Paciente A1', '11911110001') returning id into p1;
  insert into patients (clinic_id, full_name, phone) values (c, 'Paciente A1b', '11911110002') returning id into p1b;
  insert into patients (clinic_id, full_name, phone) values (c2, 'Paciente B', '11911110003') returning id into p2;
  insert into appointments (clinic_id, patient_id, kind, date, time, duration_minutes, status) values (c, p1, 'consultation', current_date + 3, '09:00', 30, 'to_confirm') returning id into a1;
  insert into appointments (clinic_id, patient_id, kind, date, time, duration_minutes, status) values (c2, p2, 'consultation', current_date + 3, '09:00', 30, 'to_confirm') returning id into a2;
  insert into postop_templates (clinic_id, name) values (c2, 'Modelo da B') returning id into t_c2;

  -- ===== owner: cria modelo e registro =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_owner::text, true);
  set local role authenticated;
  insert into postop_templates (clinic_id, key, name, area, intro, blocks, reviewed_by, reviewed_at)
    values (c, 'extracao_simples', 'Extração simples', 'Cirurgia', 'Cuide bem.', '[{"title":"Primeiras 24 h"}]'::jsonb, 'Dra. Teste', now()) returning id into t_own;
  insert into postop_records (clinic_id, patient_id, template_id, template_name, procedure_label, teeth, arches, intro, blocks, medication, return_on, return_time, appointment_id, note, issued_on, professional_name)
    values (c, p1, t_own, 'Extração simples', 'Extração do 18', '{18,28}', '{superior}', 'Cuide bem.', '[{"title":"x"}]'::jsonb, 'transcrito pelo profissional', current_date + 7, '10:00', a1, 'obs', current_date, 'Dra. Teste') returning id into r1;
  -- chave repetida na mesma clínica: recusada; sem chave (nula) pode repetir
  begin insert into postop_templates (clinic_id, key, name) values (c, 'extracao_simples', 'Duplicado'); raise exception 'chave duplicada aceita';
  exception when unique_violation then null; end;
  insert into postop_templates (clinic_id, name) values (c, 'Próprio 1'), (c, 'Próprio 2');

  -- ===== dentist: cria modelo e registro =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_dent, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_dent::text, true);
  insert into postop_templates (clinic_id, name) values (c, 'Do dentista') returning id into t_dent;
  insert into postop_records (clinic_id, patient_id, template_id, issued_on) values (c, p1b, t_dent, current_date) returning id into r2;
  select count(*) into n from postop_records; if n <> 2 then raise exception 'dentista deveria ver 2 registros, viu %', n; end if;

  -- ===== recepcionista: lê, não escreve =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_rec, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_rec::text, true);
  select count(*) into n from postop_templates; if n < 4 then raise exception 'recepcionista deveria ler os modelos, viu %', n; end if;
  select count(*) into n from postop_records; if n <> 2 then raise exception 'recepcionista deveria ler os registros, viu %', n; end if;
  begin insert into postop_templates (clinic_id, name) values (c, 'Recepção'); raise exception 'recepção criou modelo';
  exception when insufficient_privilege then null; end;
  begin insert into postop_records (clinic_id, patient_id, issued_on) values (c, p1, current_date); raise exception 'recepção criou registro';
  exception when insufficient_privilege then null; end;
  update postop_records set note = 'x' where id = r2; get diagnostics n = row_count; if n <> 0 then raise exception 'recepção alterou registro'; end if;
  delete from postop_records where id = r2; get diagnostics n = row_count; if n <> 0 then raise exception 'recepção apagou registro'; end if;
  update postop_templates set name = 'x' where id = t_dent; get diagnostics n = row_count; if n <> 0 then raise exception 'recepção alterou modelo'; end if;

  -- ===== membro de OUTRA clínica: não lê nem escreve =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_out, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_out::text, true);
  select count(*) into n from postop_records where clinic_id = c; if n <> 0 then raise exception 'outra clínica leu registros'; end if;
  select count(*) into n from postop_templates where clinic_id = c; if n <> 0 then raise exception 'outra clínica leu modelos'; end if;
  begin insert into postop_templates (clinic_id, name) values (c, 'Invasor'); raise exception 'outra clínica criou modelo';
  exception when insufficient_privilege then null; end;
  begin insert into postop_records (clinic_id, patient_id, issued_on) values (c, p1, current_date); raise exception 'outra clínica criou registro';
  exception when insufficient_privilege then null; end;
  update postop_records set note = 'x' where id = r2; get diagnostics n = row_count; if n <> 0 then raise exception 'outra clínica alterou registro'; end if;
  delete from postop_templates where id = t_dent; get diagnostics n = row_count; if n <> 0 then raise exception 'outra clínica apagou modelo'; end if;

  -- ===== owner: regras de dados =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_owner::text, true);
  -- paciente, modelo e agendamento de outra clínica: recusados pelo guard
  begin insert into postop_records (clinic_id, patient_id, issued_on) values (c, p2, current_date); raise exception 'paciente de outra clínica aceito';
  exception when sqlstate 'P0001' then if sqlerrm = 'paciente de outra clínica aceito' then raise; end if; end;
  begin insert into postop_records (clinic_id, patient_id, template_id, issued_on) values (c, p1, t_c2, current_date); raise exception 'modelo de outra clínica aceito';
  exception when sqlstate 'P0001' then if sqlerrm = 'modelo de outra clínica aceito' then raise; end if; end;
  begin insert into postop_records (clinic_id, patient_id, appointment_id, issued_on) values (c, p1, a2, current_date); raise exception 'agendamento de outra clínica aceito';
  exception when sqlstate 'P0001' then if sqlerrm = 'agendamento de outra clínica aceito' then raise; end if; end;
  -- trocar clínica/paciente de um rascunho: recusado
  begin update postop_records set patient_id = p1 where id = r2; raise exception 'trocou paciente';
  exception when sqlstate 'P0001' then if sqlerrm = 'trocou paciente' then raise; end if; end;
  begin update postop_records set patient_id = p2 where id = r2; raise exception 'trocou para paciente de outra clínica';
  exception when sqlstate 'P0001' then if sqlerrm = 'trocou para paciente de outra clínica' then raise; end if; end;
  -- dentes: 99, 19, 56, nulo e 0 inválidos; 11, 48, 55, 85 válidos
  begin insert into postop_records (clinic_id, patient_id, teeth, issued_on) values (c, p1, '{99}', current_date); raise exception 'dente 99 aceito';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, teeth, issued_on) values (c, p1, '{19}', current_date); raise exception 'dente 19 aceito';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, teeth, issued_on) values (c, p1, '{56}', current_date); raise exception 'dente 56 aceito';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, teeth, issued_on) values (c, p1, '{11,NULL}', current_date); raise exception 'dente nulo aceito';
  exception when check_violation then null; end;
  insert into postop_records (clinic_id, patient_id, teeth, issued_on) values (c, p1, '{11,48,55,85}', current_date);
  -- arco inválido
  begin insert into postop_records (clinic_id, patient_id, arches, issued_on) values (c, p1, '{lateral}', current_date); raise exception 'arco inválido aceito';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, arches, issued_on) values (c, p1, '{superior,inferior,superior}', current_date); raise exception 'arcos demais aceitos';
  exception when check_violation then null; end;
  insert into postop_records (clinic_id, patient_id, arches, issued_on) values (c, p1, '{superior,inferior}', current_date);
  -- blocks: objeto, texto e array grande demais recusados; 40 blocos aceitos
  begin insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, '{"a":1}'::jsonb, current_date); raise exception 'blocks objeto aceito';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, '"texto"'::jsonb, current_date); raise exception 'blocks texto aceito';
  exception when check_violation then null; end;
  begin insert into postop_templates (clinic_id, name, blocks) values (c, 'Ruim', '{"a":1}'::jsonb); raise exception 'blocks de modelo objeto aceito';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, (select jsonb_agg(jsonb_build_object('i', g)) from generate_series(1, 41) g), current_date); raise exception '41 blocos aceitos';
  exception when check_violation then null; end;
  insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, (select jsonb_agg(jsonb_build_object('i', g)) from generate_series(1, 40) g), current_date);
  -- tamanhos de texto
  begin insert into postop_records (clinic_id, patient_id, medication, issued_on) values (c, p1, repeat('m', 2001), current_date); raise exception 'medicação longa aceita';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, note, issued_on) values (c, p1, repeat('n', 1001), current_date); raise exception 'nota longa aceita';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, issued_on) values (c, p1, null); raise exception 'issued_on nulo aceito';
  exception when not_null_violation then null; end;

  -- ===== entrega: delivered_at preenche uma vez; depois é imutável =====
  update postop_records set note = 'rascunho editável' where id = r2;  -- rascunho edita à vontade
  update postop_records set delivered_at = now() where id = r2;         -- entrega
  begin update postop_records set delivered_at = now() + interval '1 hour' where id = r2; raise exception 'delivered_at mudou de novo';
  exception when sqlstate 'P0001' then if sqlerrm = 'delivered_at mudou de novo' then raise; end if; end;
  begin update postop_records set delivered_at = null where id = r2; raise exception 'delivered_at foi zerado';
  exception when sqlstate 'P0001' then if sqlerrm = 'delivered_at foi zerado' then raise; end if; end;
  begin update postop_records set note = 'alterado depois de entregue' where id = r2; raise exception 'entregue foi alterado';
  exception when sqlstate 'P0001' then if sqlerrm = 'entregue foi alterado' then raise; end if; end;
  begin update postop_records set blocks = '[]'::jsonb, teeth = '{11}' where id = r2; raise exception 'conteúdo do entregue foi alterado';
  exception when sqlstate 'P0001' then if sqlerrm = 'conteúdo do entregue foi alterado' then raise; end if; end;
  begin delete from postop_records where id = r2; raise exception 'entregue foi apagado';
  exception when sqlstate 'P0001' then if sqlerrm = 'entregue foi apagado' then raise; end if; end;
  -- rascunho pode ser apagado pelo dono
  delete from postop_records where id = r1; get diagnostics n = row_count; if n <> 1 then raise exception 'rascunho deveria poder ser apagado'; end if;
  -- dentista (com acesso) também não apaga nem altera o entregue
  perform set_config('request.jwt.claims', json_build_object('sub', u_dent, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_dent::text, true);
  begin delete from postop_records where id = r2; raise exception 'dentista apagou entregue';
  exception when sqlstate 'P0001' then if sqlerrm = 'dentista apagou entregue' then raise; end if; end;
  select count(*) into n from postop_records where id = r2; if n <> 1 then raise exception 'entregue sumiu'; end if;

  -- ===== anônimo: sem privilégio e sem política =====
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
  begin perform 1 from postop_records limit 1; raise exception 'anon leu registros';
  exception when insufficient_privilege then null; end;
  begin perform 1 from postop_templates limit 1; raise exception 'anon leu modelos';
  exception when insufficient_privilege then null; end;
  begin insert into postop_templates (clinic_id, name) values (c, 'anon'); raise exception 'anon criou modelo';
  exception when insufficient_privilege then null; end;
  reset role;
  if has_table_privilege('anon', 'postop_records', 'select, insert, update, delete') or has_table_privilege('anon', 'postop_templates', 'select, insert, update, delete') then raise exception 'anon tem privilégio'; end if;
  -- função de gatilho não é chamável por anon nem authenticated
  if has_function_privilege('anon', 'postop_records_guard()', 'execute') or has_function_privilege('authenticated', 'postop_records_guard()', 'execute') then raise exception 'guard executável pela API'; end if;

  -- ===== RLS ligada nas duas tabelas e nenhuma política aberta/pública =====
  if (select count(*) from pg_class where relname in ('postop_templates', 'postop_records') and relnamespace = 'public'::regnamespace and relrowsecurity) <> 2 then raise exception 'RLS desligada'; end if;
  for pol in select tablename, policyname, roles, qual, with_check, cmd from pg_policies where schemaname = 'public' and tablename in ('postop_templates', 'postop_records') loop
    if 'anon' = any (pol.roles) or 'public' = any (pol.roles) then raise exception 'política % vale para anon/public', pol.policyname; end if;
    if coalesce(pol.qual, pol.with_check) is null or pol.qual = 'true' or pol.with_check = 'true' then raise exception 'política aberta: %', pol.policyname; end if;
  end loop;
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'postop_records') <> 4 or (select count(*) from pg_policies where schemaname = 'public' and tablename = 'postop_templates') <> 4 then raise exception 'esperava 4 políticas por tabela'; end if;

  -- ===== cascatas legítimas não são bloqueadas pela imutabilidade (superusuário) =====
  -- apagar o modelo zera template_id do entregue sem alterá-lo
  insert into postop_records (clinic_id, patient_id, template_id, issued_on, delivered_at) values (c, p1, t_dent, current_date, now()) returning id into r3;
  delete from postop_templates where id = t_dent;
  select template_id is null into ok from postop_records where id = r3; if not ok then raise exception 'template_id deveria virar nulo'; end if;
  -- apagar o paciente leva os documentos entregues junto
  delete from appointments where id = a1; -- agendamento sem paciente viola appointments_check; a cascata em si não depende disso
  delete from patients where id = p1;
  select count(*) into n from postop_records where patient_id = p1; if n <> 0 then raise exception 'cascata do paciente falhou'; end if;
  -- apagar a clínica leva tudo
  delete from clinics where id = c;
  select count(*) into n from postop_records where clinic_id = c; if n <> 0 then raise exception 'cascata da clínica falhou'; end if;

  -- ===== revisão dos modelos de anamnese =====
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'anamnesis_templates' and column_name in ('reviewed_by', 'reviewed_at')) <> 2 then raise exception 'colunas de revisão ausentes'; end if;

  raise notice 'ORIENTACOES_OK_TUDO_CERTO';
end $$;
rollback;
