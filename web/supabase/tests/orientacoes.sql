-- Teste manual da migration 20261229000001_orientacoes_posoperatorio.sql. Rode DEPOIS dela. NÃO FOI EXECUTADO por quem escreveu: precisa de banco de TESTE.
-- Só em banco de TESTE, dentro da transação (termina em ROLLBACK):  psql -v ON_ERROR_STOP=1 -f supabase/tests/orientacoes.sql
-- Conecte como superusuário (postgres). A RLS é provada de verdade: "set local role authenticated/anon" + request.jwt.claims (o que auth.uid() lê).
-- Cada caso de recusa lança uma exceção sentinela depois da operação; o handler só engole o erro ESPERADO (código específico) e re-lança a sentinela.
-- Limpeza: tudo acontece numa única transação que termina em ROLLBACK; além disso, o teste apaga as clínicas com DELETE FROM clinics (cascata) para provar a cascata.
-- Lembrete: now() é fixo dentro da transação; por isso "data forçada" é provada comparando com uma data antiga enviada pelo cliente.
-- Fim com sucesso: NOTICE 'ORIENTACOES_OK_TUDO_CERTO' (qualquer falha aborta com EXCEPTION antes disso, e o psql sai com erro por causa de ON_ERROR_STOP).

begin;
do $$
declare
  c uuid := gen_random_uuid(); c2 uuid := gen_random_uuid();
  u_owner uuid := gen_random_uuid(); u_dent uuid := gen_random_uuid(); u_rec uuid := gen_random_uuid(); u_out uuid := gen_random_uuid();
  p1 uuid; p1b uuid; p2 uuid; a1 uuid; a2 uuid; at1 uuid;
  t_own uuid; t_dent uuid; t_c2 uuid; r1 uuid; r2 uuid; r3 uuid; r4 uuid; r5 uuid;
  n integer; ok boolean; pol record;
  rb text; ra timestamptz; ru uuid; ub uuid;
  vb jsonb := '[{"id":"b1","period":"primeiras_24h","kind":"fazer","text":"Descanse e evite esforço."}]'::jsonb;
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
  insert into anamnesis_templates (clinic_id, name, questions) values (c, 'Anamnese de teste', '[{"id":"q1","text":"Tem alergia?","kind":"yesno"}]'::jsonb) returning id into at1;

  -- postop_valid_blocks direto (função pura)
  if not postop_valid_blocks('[]'::jsonb) or not postop_valid_blocks(vb) then raise exception 'blocos válidos recusados'; end if;
  if postop_valid_blocks('{"a":1}'::jsonb) or postop_valid_blocks('"x"'::jsonb) or postop_valid_blocks(null) then raise exception 'blocos inválidos aceitos pela função'; end if;

  -- ===== owner: cria modelo (com carimbo) e registro =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_owner::text, true);
  set local role authenticated;
  insert into postop_templates (clinic_id, key, name, area, intro, blocks, reviewed_by, reviewed_at)
    values (c, 'extracao_simples', 'Extração simples', 'Cirurgia', 'Cuide bem.', vb, 'Dra. Teste', '2000-01-01') returning id into t_own;
  -- carimbo vindo de fora: data forçada para now() e usuário gravado = quem carimbou
  select reviewed_by, reviewed_at, reviewed_by_user into rb, ra, ru from postop_templates where id = t_own;
  if rb <> 'Dra. Teste' or ra <> now() or ru <> u_owner then raise exception 'carimbo do INSERT não foi forçado: %, %, %', rb, ra, ru; end if;
  insert into postop_records (clinic_id, patient_id, template_id, template_name, procedure_label, teeth, arches, intro, blocks, medication, return_on, return_time, appointment_id, note, issued_on, professional_name)
    values (c, p1, t_own, 'Extração simples', 'Extração do 18', '{18,28}', '{superior}', 'Cuide bem.', vb, 'transcrito pelo profissional', current_date + 7, '10:00', a1, 'obs', current_date, 'Dra. Teste') returning id into r1;
  -- autoria: created_by = quem criou, mesmo que o cliente tente outro
  select created_by into ub from postop_records where id = r1; if ub is distinct from u_owner then raise exception 'created_by deveria ser o dono, veio %', ub; end if;
  insert into postop_records (clinic_id, patient_id, created_by, issued_on) values (c, p1, u_dent, current_date) returning id into r5;
  select created_by into ub from postop_records where id = r5; if ub is distinct from u_owner then raise exception 'created_by forjado foi aceito: %', ub; end if;
  delete from postop_records where id = r5;
  -- chave repetida na mesma clínica: recusada; sem chave (nula) pode repetir
  begin insert into postop_templates (clinic_id, key, name) values (c, 'extracao_simples', 'Duplicado'); raise exception 'chave duplicada aceita';
  exception when unique_violation then null; end;
  insert into postop_templates (clinic_id, name) values (c, 'Próprio 1'), (c, 'Próprio 2');
  -- anamnese: chave 'padrao_v2' única por clínica (installV2 não duplica); chave nula repete; outra clínica pode usar a mesma chave
  insert into anamnesis_templates (clinic_id, key, name, questions) values (c, 'padrao_v2', 'Anamnese padrão', '[]'::jsonb);
  begin insert into anamnesis_templates (clinic_id, key, name, questions) values (c, 'padrao_v2', 'Anamnese padrão 2', '[]'::jsonb); raise exception 'chave padrao_v2 duplicada aceita';
  exception when unique_violation then null; end;
  insert into anamnesis_templates (clinic_id, name, questions) values (c, 'Sem chave 1', '[]'::jsonb), (c, 'Sem chave 2', '[]'::jsonb);

  -- ===== dentist: cria modelo e registro =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_dent, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_dent::text, true);
  insert into postop_templates (clinic_id, name) values (c, 'Do dentista') returning id into t_dent;
  insert into postop_records (clinic_id, patient_id, template_id, issued_on) values (c, p1b, t_dent, current_date) returning id into r2;
  select count(*) into n from postop_records; if n <> 2 then raise exception 'dentista deveria ver 2 registros, viu %', n; end if;

  -- ===== selo de revisão: dentista carimba (postop) =====
  update postop_templates set reviewed_by = '  Dr. Dentista ', reviewed_at = '2000-01-01' where id = t_dent;
  select reviewed_by, reviewed_at, reviewed_by_user into rb, ra, ru from postop_templates where id = t_dent;
  if rb <> 'Dr. Dentista' or ra <> now() or ru <> u_dent then raise exception 'carimbo do dentista não foi forçado: %, %, %', rb, ra, ru; end if;
  -- trocar o rastro (reviewed_by_user) à mão não funciona
  update postop_templates set reviewed_by_user = u_owner where id = t_dent;
  select reviewed_by_user into ru from postop_templates where id = t_dent; if ru is distinct from u_dent then raise exception 'rastro reviewed_by_user foi trocado'; end if;
  -- salvar sem mudar conteúdo mantém o selo
  update postop_templates set area = area where id = t_dent;
  select reviewed_by into rb from postop_templates where id = t_dent; if rb is null then raise exception 'selo perdido sem mudança de conteúdo'; end if;
  -- mudar o conteúdo ZERA o selo no banco (sem depender do cliente) e grava quem editou
  update postop_templates set name = 'Do dentista v2' where id = t_dent;
  select reviewed_by, reviewed_at, reviewed_by_user, updated_by into rb, ra, ru, ub from postop_templates where id = t_dent;
  if rb is not null or ra is not null or ru is not null then raise exception 'editar o conteúdo deveria zerar o selo'; end if;
  if ub is distinct from u_dent then raise exception 'updated_by deveria ser o dentista'; end if;
  -- mudar blocos/abertura também zera
  update postop_templates set reviewed_by = 'Dr. Dentista', reviewed_at = now() where id = t_dent;
  update postop_templates set blocks = vb where id = t_dent;
  select reviewed_by into rb from postop_templates where id = t_dent; if rb is not null then raise exception 'editar blocos deveria zerar o selo'; end if;
  update postop_templates set reviewed_by = 'Dr. Dentista', reviewed_at = now() where id = t_dent;
  update postop_templates set intro = 'Nova abertura' where id = t_dent;
  select reviewed_by into rb from postop_templates where id = t_dent; if rb is not null then raise exception 'editar a abertura deveria zerar o selo'; end if;
  -- cliente manda carimbo nulo: zera; meio carimbo (só a data nula): zera
  update postop_templates set reviewed_by = 'Dr. Dentista', reviewed_at = now() where id = t_dent;
  update postop_templates set reviewed_at = null where id = t_dent;
  select reviewed_by, reviewed_by_user into rb, ru from postop_templates where id = t_dent; if rb is not null or ru is not null then raise exception 'meio carimbo deveria zerar tudo'; end if;
  -- nome do revisor em branco: recusado
  begin update postop_templates set reviewed_by = '   ', reviewed_at = now() where id = t_dent; raise exception 'revisor em branco aceito';
  exception when sqlstate 'P0001' then if sqlerrm = 'revisor em branco aceito' then raise; end if; end;
  -- INSERT já carimbado pelo dentista: permitido, passa pelas mesmas regras (data forçada)
  insert into postop_templates (clinic_id, name, reviewed_by, reviewed_at) values (c, 'Carimbado no insert', 'Dr. Dentista', '1999-01-01');
  select reviewed_at, reviewed_by_user into ra, ru from postop_templates where name = 'Carimbado no insert' and clinic_id = c;
  if ra <> now() or ru <> u_dent then raise exception 'INSERT carimbado não passou pelas regras'; end if;
  delete from postop_templates where name = 'Carimbado no insert' and clinic_id = c;
  -- anamnese: dentista carimba; editar perguntas zera; renomear zera
  update anamnesis_templates set reviewed_by = 'Dr. Dentista', reviewed_at = '2000-01-01' where id = at1;
  select reviewed_by, reviewed_at, reviewed_by_user into rb, ra, ru from anamnesis_templates where id = at1;
  if rb <> 'Dr. Dentista' or ra <> now() or ru <> u_dent then raise exception 'carimbo da anamnese não foi forçado: %, %, %', rb, ra, ru; end if;
  update anamnesis_templates set questions = '[{"id":"q1","text":"Tem alergia a medicamento?","kind":"yesno"}]'::jsonb where id = at1;
  select reviewed_by, reviewed_at, reviewed_by_user into rb, ra, ru from anamnesis_templates where id = at1;
  if rb is not null or ra is not null or ru is not null then raise exception 'editar perguntas deveria zerar o selo da anamnese'; end if;
  update anamnesis_templates set reviewed_by = 'Dr. Dentista', reviewed_at = now() where id = at1;
  update anamnesis_templates set reviewed_by_user = u_owner where id = at1;
  select reviewed_by_user into ru from anamnesis_templates where id = at1; if ru is distinct from u_dent then raise exception 'rastro da anamnese foi trocado'; end if;

  -- ===== recepcionista: lê, não escreve, NÃO carimba =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_rec, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_rec::text, true);
  -- t_own, Próprio 1, Próprio 2 e t_dent (a Modelo da B é de outra clínica): exatamente 4
  select count(*) into n from postop_templates; if n <> 4 then raise exception 'recepcionista deveria ler exatamente 4 modelos, viu %', n; end if;
  select count(*) into n from postop_records; if n <> 2 then raise exception 'recepcionista deveria ler os registros, viu %', n; end if;
  begin insert into postop_templates (clinic_id, name) values (c, 'Recepção'); raise exception 'recepção criou modelo';
  exception when insufficient_privilege then null; end;
  begin insert into postop_records (clinic_id, patient_id, issued_on) values (c, p1, current_date); raise exception 'recepção criou registro';
  exception when insufficient_privilege then null; end;
  update postop_records set note = 'x' where id = r2; get diagnostics n = row_count; if n <> 0 then raise exception 'recepção alterou registro'; end if;
  delete from postop_records where id = r2; get diagnostics n = row_count; if n <> 0 then raise exception 'recepção apagou registro'; end if;
  update postop_templates set name = 'x' where id = t_dent; get diagnostics n = row_count; if n <> 0 then raise exception 'recepção alterou modelo'; end if;
  -- carimbar modelo de orientação: nem por INSERT (recusado pelo gatilho ou pela RLS) nem por UPDATE (a RLS nem enxerga a linha)
  begin insert into postop_templates (clinic_id, name, reviewed_by, reviewed_at) values (c, 'Carimbo da recepção', 'Recepção', now()); raise exception 'recepção carimbou modelo (insert)';
  exception when sqlstate '42501' or sqlstate 'P0001' then if sqlerrm = 'recepção carimbou modelo (insert)' then raise; end if; end;
  update postop_templates set reviewed_by = 'Recepção', reviewed_at = now() where id = t_dent; get diagnostics n = row_count; if n <> 0 then raise exception 'recepção carimbou modelo (update)'; end if;
  -- carimbar modelo de ANAMNESE: a RLS deixa a recepção editar (can_write), então quem barra é o gatilho
  begin update anamnesis_templates set reviewed_by = 'Recepção', reviewed_at = now() where id = at1; raise exception 'recepção carimbou anamnese';
  exception when sqlstate 'P0001' then if sqlerrm = 'recepção carimbou anamnese' then raise; end if; end;
  begin insert into anamnesis_templates (clinic_id, name, questions, reviewed_by, reviewed_at) values (c, 'Anamnese carimbada pela recepção', '[]'::jsonb, 'Recepção', now()); raise exception 'recepção inseriu anamnese carimbada';
  exception when sqlstate 'P0001' then if sqlerrm = 'recepção inseriu anamnese carimbada' then raise; end if; end;
  -- recepção editando o conteúdo de um modelo carimbado: o selo cai (não dá para mexer no texto e manter o "revisado")
  select reviewed_by into rb from anamnesis_templates where id = at1; if rb is null then raise exception 'preparo: anamnese deveria estar carimbada'; end if;
  update anamnesis_templates set name = 'Anamnese de teste (editada)' where id = at1;
  select reviewed_by, reviewed_by_user into rb, ru from anamnesis_templates where id = at1; if rb is not null or ru is not null then raise exception 'edição pela recepção deveria zerar o selo'; end if;

  -- ===== membro de OUTRA clínica: não lê nem escreve =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_out, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_out::text, true);
  -- contagem SEM filtro: só enxerga o que é da própria clínica (1 modelo da B, nenhum registro, nenhuma anamnese da A)
  select count(*) into n from postop_templates; if n <> 1 then raise exception 'membro de fora deveria ver só o modelo da própria clínica, viu %', n; end if;
  select count(*) into n from postop_records; if n <> 0 then raise exception 'membro de fora viu % registros', n; end if;
  select count(*) into n from anamnesis_templates; if n <> 0 then raise exception 'membro de fora viu % modelos de anamnese', n; end if;
  begin insert into postop_templates (clinic_id, name) values (c, 'Invasor'); raise exception 'outra clínica criou modelo';
  exception when insufficient_privilege then null; end;
  begin insert into postop_records (clinic_id, patient_id, issued_on) values (c, p1, current_date); raise exception 'outra clínica criou registro';
  exception when insufficient_privilege then null; end;
  update postop_records set note = 'x' where id = r2; get diagnostics n = row_count; if n <> 0 then raise exception 'outra clínica alterou registro'; end if;
  delete from postop_templates where id = t_dent; get diagnostics n = row_count; if n <> 0 then raise exception 'outra clínica apagou modelo'; end if;
  update anamnesis_templates set reviewed_by = 'Invasor', reviewed_at = now() where id = at1; get diagnostics n = row_count; if n <> 0 then raise exception 'outra clínica carimbou anamnese'; end if;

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
  -- blocks: tipo errado, tamanho e item malformado
  begin insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, '{"a":1}'::jsonb, current_date); raise exception 'blocks objeto aceito';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, '"texto"'::jsonb, current_date); raise exception 'blocks texto aceito';
  exception when check_violation then null; end;
  begin insert into postop_templates (clinic_id, name, blocks) values (c, 'Ruim', '{"a":1}'::jsonb); raise exception 'blocks de modelo objeto aceito';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1,
      (select jsonb_agg(jsonb_build_object('id', 'b' || g, 'period', 'depois', 'kind', 'fazer', 'text', 't' || g)) from generate_series(1, 41) g), current_date); raise exception '41 blocos aceitos';
  exception when check_violation then null; end;
  insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1,
    (select jsonb_agg(jsonb_build_object('id', 'b' || g, 'period', 'depois', 'kind', 'fazer', 'text', 't' || g)) from generate_series(1, 40) g), current_date);
  begin insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, '[{"id":"b1","period":"depois","kind":"fazer"}]'::jsonb, current_date); raise exception 'bloco sem text aceito';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, jsonb_build_array(jsonb_build_object('id', 'b1', 'period', 'depois', 'kind', 'fazer', 'text', repeat('x', 401))), current_date); raise exception 'text com 401 letras aceito';
  exception when check_violation then null; end;
  insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, jsonb_build_array(jsonb_build_object('id', 'b1', 'period', 'depois', 'kind', 'fazer', 'text', repeat('x', 400))), current_date);
  begin insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, '[{"id":"b1","period":"depois","kind":"inventado","text":"x"}]'::jsonb, current_date); raise exception 'kind inválido aceito';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, '[{"id":"b1","period":"nunca","kind":"fazer","text":"x"}]'::jsonb, current_date); raise exception 'period inválido aceito';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, '[{"id":"b1","period":"depois","kind":"fazer","text":"   "}]'::jsonb, current_date); raise exception 'text só com espaços aceito';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, '[{"id":"","period":"depois","kind":"fazer","text":"x"}]'::jsonb, current_date); raise exception 'id vazio aceito';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, jsonb_build_array(jsonb_build_object('id', repeat('i', 65), 'period', 'depois', 'kind', 'fazer', 'text', 'x')), current_date); raise exception 'id com 65 letras aceito';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, '[{"id":"b1","period":"depois","kind":"fazer","text":5}]'::jsonb, current_date); raise exception 'text não-string aceito';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, blocks, issued_on) values (c, p1, '["texto solto"]'::jsonb, current_date); raise exception 'item que não é objeto aceito';
  exception when check_violation then null; end;
  begin insert into postop_templates (clinic_id, name, blocks) values (c, 'Ruim 2', '[{"title":"sem campos"}]'::jsonb); raise exception 'bloco de modelo malformado aceito';
  exception when check_violation then null; end;
  -- tamanhos de texto
  begin insert into postop_records (clinic_id, patient_id, medication, issued_on) values (c, p1, repeat('m', 2001), current_date); raise exception 'medicação longa aceita';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, note, issued_on) values (c, p1, repeat('n', 1001), current_date); raise exception 'nota longa aceita';
  exception when check_violation then null; end;
  begin insert into postop_records (clinic_id, patient_id, issued_on) values (c, p1, null); raise exception 'issued_on nulo aceito';
  exception when not_null_violation then null; end;

  -- ===== entrega: regras na transição, depois imutável =====
  update postop_records set note = 'rascunho editável' where id = r2;  -- rascunho edita à vontade
  -- sem blocos: recusada
  begin update postop_records set delivered_at = now() where id = r2; raise exception 'entrega sem blocos aceita';
  exception when sqlstate 'P0001' then if sqlerrm = 'entrega sem blocos aceita' then raise; end if; end;
  -- sem procedimento: recusada
  update postop_records set blocks = vb where id = r2;
  begin update postop_records set delivered_at = now() where id = r2; raise exception 'entrega sem procedimento aceita';
  exception when sqlstate 'P0001' then if sqlerrm = 'entrega sem procedimento aceita' then raise; end if; end;
  -- retorno antes da data da orientação: recusada
  update postop_records set procedure_label = 'Extração do 38', issued_on = current_date, return_on = current_date - 1 where id = r2;
  begin update postop_records set delivered_at = now() where id = r2; raise exception 'entrega com retorno anterior aceita';
  exception when sqlstate 'P0001' then if sqlerrm = 'entrega com retorno anterior aceita' then raise; end if; end;
  -- ainda é rascunho: nada gravado de entrega
  select delivered_at is null and delivered_by is null into ok from postop_records where id = r2; if not ok then raise exception 'entrega recusada deixou rastro'; end if;
  -- entrega válida; a data que o cliente manda (30 dias atrás) é IGNORADA: vale now() do servidor, e delivered_by = quem entregou
  update postop_records set return_on = current_date + 7, delivered_at = now() - interval '30 days' where id = r2;
  select delivered_at, delivered_by into ra, ru from postop_records where id = r2;
  if ra <> now() or ru is distinct from u_owner then raise exception 'delivered_at/by não foram forçados: %, %', ra, ru; end if;
  -- modelo da r2 (t_dent) não estava revisado na entrega: sem selo copiado
  select template_reviewed_by is null and template_reviewed_at is null into ok from postop_records where id = r2; if not ok then raise exception 'selo deveria estar vazio (modelo não revisado)'; end if;
  begin update postop_records set delivered_at = now() + interval '1 hour' where id = r2; raise exception 'delivered_at mudou de novo';
  exception when sqlstate 'P0001' then if sqlerrm = 'delivered_at mudou de novo' then raise; end if; end;
  begin update postop_records set delivered_at = null where id = r2; raise exception 'delivered_at foi zerado';
  exception when sqlstate 'P0001' then if sqlerrm = 'delivered_at foi zerado' then raise; end if; end;
  begin update postop_records set note = 'alterado depois de entregue' where id = r2; raise exception 'entregue foi alterado';
  exception when sqlstate 'P0001' then if sqlerrm = 'entregue foi alterado' then raise; end if; end;
  begin update postop_records set blocks = '[]'::jsonb, teeth = '{11}' where id = r2; raise exception 'conteúdo do entregue foi alterado';
  exception when sqlstate 'P0001' then if sqlerrm = 'conteúdo do entregue foi alterado' then raise; end if; end;
  begin update postop_records set template_reviewed_by = 'Forjado', template_reviewed_at = now() where id = r2; raise exception 'selo do entregue foi forjado';
  exception when sqlstate 'P0001' then if sqlerrm = 'selo do entregue foi forjado' then raise; end if; end;
  begin delete from postop_records where id = r2; raise exception 'entregue foi apagado';
  exception when sqlstate 'P0001' then if sqlerrm = 'entregue foi apagado' then raise; end if; end;
  -- INSERT já entregue: passa pelas mesmas regras (sem blocos é recusado; com blocos a data retroativa é ignorada)
  begin insert into postop_records (clinic_id, patient_id, procedure_label, issued_on, delivered_at) values (c, p1, 'Algo', current_date, now()); raise exception 'insert entregue sem blocos aceito';
  exception when sqlstate 'P0001' then if sqlerrm = 'insert entregue sem blocos aceito' then raise; end if; end;
  insert into postop_records (clinic_id, patient_id, procedure_label, blocks, issued_on, delivered_at) values (c, p1, 'Algo', vb, current_date, now() - interval '30 days') returning id into r5;
  select delivered_at, delivered_by into ra, ru from postop_records where id = r5;
  if ra <> now() or ru is distinct from u_owner then raise exception 'INSERT entregue com data retroativa não foi forçado: %, %', ra, ru; end if;
  -- snapshot do selo: modelo t_own está carimbado ("Dra. Teste") quando o documento é entregue
  insert into postop_records (clinic_id, patient_id, template_id, template_name, procedure_label, blocks, issued_on, template_reviewed_by, template_reviewed_at)
    values (c, p1, t_own, 'Extração simples', 'Extração do 18', vb, current_date, 'FORJADO', now()) returning id into r4;
  select template_reviewed_by is null and template_reviewed_at is null into ok from postop_records where id = r4; if not ok then raise exception 'rascunho aceitou selo enviado pelo cliente'; end if;
  update postop_records set delivered_at = now() where id = r4;
  select template_reviewed_by, template_reviewed_at into rb, ra from postop_records where id = r4;
  if rb <> 'Dra. Teste' or ra is distinct from (select reviewed_at from postop_templates where id = t_own) then raise exception 'snapshot do selo não foi gravado: %, %', rb, ra; end if;
  -- editar o modelo depois zera o selo do MODELO, mas o documento entregue mantém o seu
  update postop_templates set intro = 'Texto novo depois da entrega' where id = t_own;
  select reviewed_by into rb from postop_templates where id = t_own; if rb is not null then raise exception 'editar o modelo deveria zerar o selo do modelo'; end if;
  select template_reviewed_by into rb from postop_records where id = r4; if rb is distinct from 'Dra. Teste' then raise exception 'selo do documento entregue mudou com a edição do modelo'; end if;
  -- apagar o modelo depois: template_id vira nulo, o snapshot permanece
  delete from postop_templates where id = t_own; get diagnostics n = row_count; if n <> 1 then raise exception 'dono deveria poder apagar o modelo'; end if;
  select template_id is null and template_reviewed_by = 'Dra. Teste' and template_reviewed_at is not null into ok from postop_records where id = r4;
  if not ok then raise exception 'apagar o modelo deveria manter o snapshot e zerar template_id'; end if;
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
  -- funções de gatilho não são chamáveis por anon nem authenticated
  if has_function_privilege('anon', 'postop_records_guard()', 'execute') or has_function_privilege('authenticated', 'postop_records_guard()', 'execute') then raise exception 'guard executável pela API'; end if;
  if has_function_privilege('anon', 'postop_templates_review_guard()', 'execute') or has_function_privilege('authenticated', 'postop_templates_review_guard()', 'execute') then raise exception 'guard de revisão (orientações) executável pela API'; end if;
  if has_function_privilege('anon', 'anamnesis_templates_review_guard()', 'execute') or has_function_privilege('authenticated', 'anamnesis_templates_review_guard()', 'execute') then raise exception 'guard de revisão (anamnese) executável pela API'; end if;
  -- as funções de gatilho têm search_path fixo
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('postop_records_guard', 'postop_templates_review_guard', 'anamnesis_templates_review_guard', 'postop_valid_teeth', 'postop_valid_blocks')
             and (proconfig is null or not exists (select 1 from unnest(proconfig) x where x like 'search_path=%'))) then raise exception 'função sem search_path fixo'; end if;
  -- restrições novas existem
  if (select count(*) from pg_constraint where conname in ('postop_templates_blocks_ck', 'postop_records_blocks_ck', 'postop_templates_review_ck', 'anamnesis_templates_review_ck', 'postop_records_snapshot_ck')) <> 5 then raise exception 'restrições de blocos/selo ausentes'; end if;

  -- ===== RLS ligada nas duas tabelas e nenhuma política aberta/pública =====
  if (select count(*) from pg_class where relname in ('postop_templates', 'postop_records') and relnamespace = 'public'::regnamespace and relrowsecurity) <> 2 then raise exception 'RLS desligada'; end if;
  for pol in select tablename, policyname, roles, qual, with_check, cmd from pg_policies where schemaname = 'public' and tablename in ('postop_templates', 'postop_records') loop
    if 'anon' = any (pol.roles) or 'public' = any (pol.roles) then raise exception 'política % vale para anon/public', pol.policyname; end if;
    if coalesce(pol.qual, pol.with_check) is null or pol.qual = 'true' or pol.with_check = 'true' then raise exception 'política aberta: %', pol.policyname; end if;
  end loop;
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'postop_records') <> 4 or (select count(*) from pg_policies where schemaname = 'public' and tablename = 'postop_templates') <> 4 then raise exception 'esperava 4 políticas por tabela'; end if;

  -- ===== cascatas legítimas não são bloqueadas pela imutabilidade (superusuário) =====
  -- apagar o modelo zera template_id do entregue sem alterá-lo
  insert into postop_records (clinic_id, patient_id, template_id, procedure_label, blocks, issued_on, delivered_at) values (c, p1, t_dent, 'Procedimento', vb, current_date, now()) returning id into r3;
  delete from postop_templates where id = t_dent;
  select template_id is null into ok from postop_records where id = r3; if not ok then raise exception 'template_id deveria virar nulo'; end if;
  -- apagar o paciente leva os documentos entregues junto
  delete from appointments where id = a1; -- agendamento sem paciente viola appointments_check; a cascata em si não depende disso
  delete from patients where id = p1;
  select count(*) into n from postop_records where patient_id = p1; if n <> 0 then raise exception 'cascata do paciente falhou'; end if;
  select count(*) into n from postop_records where id in (r3, r4, r5); if n <> 0 then raise exception 'cascata do paciente deixou documentos entregues'; end if;
  -- apagar a clínica leva tudo (limpeza por DELETE de clinics)
  delete from clinics where id = c;
  select count(*) into n from postop_records where clinic_id = c; if n <> 0 then raise exception 'cascata da clínica falhou (registros)'; end if;
  select count(*) into n from postop_templates where clinic_id = c; if n <> 0 then raise exception 'cascata da clínica falhou (modelos)'; end if;
  select count(*) into n from anamnesis_templates where clinic_id = c; if n <> 0 then raise exception 'cascata da clínica falhou (anamnese)'; end if;
  delete from appointments where id = a2; -- mesmo motivo do a1
  delete from clinics where id = c2;
  select count(*) into n from postop_templates where clinic_id = c2; if n <> 0 then raise exception 'cascata da clínica B falhou'; end if;

  -- ===== colunas novas existem =====
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'anamnesis_templates' and column_name in ('reviewed_by', 'reviewed_at', 'reviewed_by_user', 'updated_by', 'updated_at', 'key')) <> 6 then raise exception 'colunas de revisão/chave ausentes em anamnesis_templates'; end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'postop_records' and column_name in ('created_by', 'delivered_by', 'template_reviewed_by', 'template_reviewed_at', 'updated_at')) <> 5 then raise exception 'colunas de autoria/selo ausentes em postop_records'; end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'postop_templates' and column_name in ('reviewed_by_user', 'updated_by', 'updated_at')) <> 3 then raise exception 'colunas de rastro ausentes em postop_templates'; end if;

  raise notice 'ORIENTACOES_OK_TUDO_CERTO';
end $$;
rollback;
