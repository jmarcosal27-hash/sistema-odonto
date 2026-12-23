-- Teste manual da migration 20261230000001_toxinas.sql. Rode DEPOIS dela. NÃO FOI EXECUTADO por quem escreveu: precisa de banco de TESTE.
-- Só em banco de TESTE, dentro da transação (termina em ROLLBACK):  psql -v ON_ERROR_STOP=1 -f supabase/tests/toxinas.sql
-- Conecte como superusuário (postgres). A RLS é provada de verdade: "set local role authenticated/anon" + request.jwt.claims (o que auth.uid() lê).
-- Cada caso de recusa lança uma exceção sentinela depois da operação; o handler só engole o erro ESPERADO (código específico) e re-lança a sentinela.
-- Lembrete: now() é fixo dentro da transação; por isso "data forçada" é provada comparando com uma data antiga enviada pelo cliente.
-- Os números usados aqui são FICTÍCIOS (não são doses nem dados de bula).
-- Fim com sucesso: a transação termina com a exceção sentinela 'TOXINAS_OK_TUDO_CERTO' (qualquer outra falha aborta com outra mensagem; ON_ERROR_STOP faz o psql sair com erro nos dois casos,
-- então o que vale é a MENSAGEM: TOXINAS_OK_TUDO_CERTO = passou). Nada fica gravado (a exceção desfaz a transação).

begin;
do $$
declare
  c uuid := gen_random_uuid(); c2 uuid := gen_random_uuid();
  u_owner uuid := gen_random_uuid(); u_dent uuid := gen_random_uuid(); u_rec uuid := gen_random_uuid(); u_out uuid := gen_random_uuid();
  p1 uuid; plan1 uuid;
  b_own uuid; b_dent uuid; b_c2 uuid; b_tmp uuid;
  n integer; ok boolean; pol record;
  vb text; ra timestamptz; ru uuid; ub uuid; ca timestamptz; ua timestamptz;
  u_dis uuid := gen_random_uuid();
  vd jsonb := '[{"label":"Diluição A","ml":1}]'::jsonb;
begin
  -- ===== preparo (superusuário) =====
  insert into auth.users (id, email) values
    (u_owner, 'dono-tx@example.invalid'), (u_dent, 'dent-tx@example.invalid'), (u_rec, 'rec-tx@example.invalid'), (u_out, 'fora-tx@example.invalid'), (u_dis, 'inativo-tx@example.invalid');
  insert into clinics (id, name) values (c, 'Clínica A'), (c2, 'Clínica B');
  insert into access_grants (clinic_id, plan, starts_at, expires_at) values
    (c, 'Teste', now() - interval '1 day', now() + interval '30 days'), (c2, 'Teste', now() - interval '1 day', now() + interval '30 days');
  insert into clinic_members (clinic_id, user_id, role, status) values
    (c, u_owner, 'owner', 'active'), (c, u_dent, 'dentist', 'active'), (c, u_rec, 'receptionist', 'active'), (c2, u_out, 'owner', 'active'), (c, u_dis, 'dentist', 'disabled');
  insert into patients (clinic_id, full_name, phone) values (c, 'Paciente A1', '11911110001') returning id into p1;
  insert into treatment_plans (clinic_id, patient_id) values (c, p1) returning id into plan1;
  insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c2, 'Marca da B', 10, vd) returning id into b_c2;

  -- ===== toxin_valid_dilutions direto (função pura) =====
  if not toxin_valid_dilutions(vd) then raise exception 'diluição válida recusada'; end if;
  if not toxin_valid_dilutions('[{"label":"a","ml":0.5},{"label":"b","ml":100},{"label":"c","ml":2},{"label":"d","ml":3}]'::jsonb) then raise exception '4 diluições válidas recusadas'; end if;
  if not toxin_valid_dilutions(jsonb_build_array(jsonb_build_object('label', repeat('x', 40), 'ml', 1))) then raise exception 'rótulo de 40 letras recusado'; end if;
  if toxin_valid_dilutions('[]'::jsonb) then raise exception 'array vazio aceito'; end if;
  if toxin_valid_dilutions(null) then raise exception 'nulo aceito'; end if;
  if toxin_valid_dilutions('{"label":"a","ml":1}'::jsonb) or toxin_valid_dilutions('"x"'::jsonb) or toxin_valid_dilutions('5'::jsonb) then raise exception 'não-array aceito'; end if;
  if toxin_valid_dilutions('[{"label":"a","ml":1},{"label":"b","ml":1},{"label":"c","ml":1},{"label":"d","ml":1},{"label":"e","ml":1}]'::jsonb) then raise exception '5 itens aceitos'; end if;
  if toxin_valid_dilutions('[{"label":"a","ml":0}]'::jsonb) or toxin_valid_dilutions('[{"label":"a","ml":-1}]'::jsonb) then raise exception 'ml zero/negativo aceito'; end if;
  if toxin_valid_dilutions('[{"label":"a","ml":100.01}]'::jsonb) then raise exception 'ml acima de 100 aceito'; end if;
  if toxin_valid_dilutions('[{"label":"a","ml":"1"}]'::jsonb) or toxin_valid_dilutions('[{"label":"a","ml":null}]'::jsonb) or toxin_valid_dilutions('[{"label":"a"}]'::jsonb) then raise exception 'ml que não é número aceito'; end if;
  if toxin_valid_dilutions('[{"label":"","ml":1}]'::jsonb) or toxin_valid_dilutions('[{"label":"   ","ml":1}]'::jsonb) then raise exception 'rótulo vazio aceito'; end if;
  if toxin_valid_dilutions(jsonb_build_array(jsonb_build_object('label', repeat('x', 41), 'ml', 1))) then raise exception 'rótulo de 41 letras aceito'; end if;
  if toxin_valid_dilutions('[{"label":5,"ml":1}]'::jsonb) or toxin_valid_dilutions('[{"ml":1}]'::jsonb) then raise exception 'rótulo que não é texto aceito'; end if;
  if toxin_valid_dilutions('["texto solto"]'::jsonb) or toxin_valid_dilutions('[5]'::jsonb) or toxin_valid_dilutions('[null]'::jsonb) or toxin_valid_dilutions('[[1,2]]'::jsonb) then raise exception 'item que não é objeto aceito'; end if;

  -- ===== L2/L3 nas funções puras: tamanho, caracteres de controle, rótulos repetidos, ml mínimo e 2 casas =====
  -- tamanho: item com chave extra gigante estoura 2000 bytes
  if toxin_valid_dilutions(jsonb_build_array(jsonb_build_object('label', 'a', 'ml', 1, 'extra', repeat('x', 2000)))) then raise exception 'dilutions acima de 2000 bytes aceito'; end if;
  if not toxin_valid_dilutions(jsonb_build_array(jsonb_build_object('label', 'a', 'ml', 1, 'extra', repeat('x', 100)))) then raise exception 'dilutions pequeno com chave extra recusado'; end if;
  -- caracteres de controle no rótulo (tab, quebra de linha, \u0001 vindos do JSON)
  if toxin_valid_dilutions('[{"label":"a\tb","ml":1}]'::jsonb) then raise exception 'rótulo com tab aceito'; end if;
  if toxin_valid_dilutions('[{"label":"a\nb","ml":1}]'::jsonb) then raise exception 'rótulo com quebra de linha aceito'; end if;
  if toxin_valid_dilutions('[{"label":"a\u0001b","ml":1}]'::jsonb) then raise exception 'rótulo com controle aceito'; end if;
  -- rótulos repetidos (minúsculas, aparado)
  if toxin_valid_dilutions('[{"label":"Dil","ml":1},{"label":"dil","ml":2}]'::jsonb) then raise exception 'rótulos repetidos (minúsculas) aceitos'; end if;
  if toxin_valid_dilutions('[{"label":"Dil","ml":1},{"label":" Dil ","ml":2}]'::jsonb) then raise exception 'rótulos repetidos (espaços) aceitos'; end if;
  if not toxin_valid_dilutions('[{"label":"Dil","ml":1},{"label":"Dil 2","ml":1}]'::jsonb) then raise exception 'rótulos diferentes recusados'; end if;
  -- ml: mínimo 0,01 e até 2 casas
  if toxin_valid_dilutions('[{"label":"a","ml":0.009}]'::jsonb) or toxin_valid_dilutions('[{"label":"a","ml":1e-320}]'::jsonb) then raise exception 'ml abaixo de 0,01 aceito'; end if;
  if toxin_valid_dilutions('[{"label":"a","ml":1.234}]'::jsonb) then raise exception 'ml com 3 casas aceito'; end if;
  if not toxin_valid_dilutions('[{"label":"a","ml":0.01},{"label":"b","ml":1.25},{"label":"c","ml":100}]'::jsonb) then raise exception 'ml 0.01 / 1.25 / 100 recusado'; end if;
  -- hof_marks_valid: texto total de no máximo 60000 bytes
  if hof_marks_valid(jsonb_build_array(jsonb_build_object('id', 'a', 'kind', 'point', 'points', '[[1,1]]'::jsonb, 'pad', repeat('x', 60000)))) then raise exception 'marcas acima de 60000 bytes aceitas'; end if;
  if not hof_marks_valid(jsonb_build_array(jsonb_build_object('id', 'a', 'kind', 'point', 'points', '[[1,1]]'::jsonb, 'pad', repeat('x', 1000)))) then raise exception 'marcas de 1000 bytes recusadas'; end if;

  -- ===== hof_marks_valid direto (dose opcional por marca) =====
  if not hof_marks_valid('[]'::jsonb) then raise exception 'lista vazia recusada'; end if;
  -- marcas antigas, sem dose, continuam válidas
  if not hof_marks_valid('[{"id":"a","kind":"point","points":[[10,20]]},{"id":"b","kind":"line","points":[[0,0],[300,400]],"color":"#aabbcc"}]'::jsonb) then raise exception 'marca antiga sem dose recusada'; end if;
  -- dose válida
  if not hof_marks_valid('[{"id":"a","kind":"point","points":[[10,20]],"dose":4}]'::jsonb) then raise exception 'dose 4 recusada'; end if;
  if not hof_marks_valid('[{"id":"a","kind":"point","points":[[10,20]],"dose":0.01}]'::jsonb) then raise exception 'dose 0.01 recusada'; end if;
  if not hof_marks_valid('[{"id":"a","kind":"point","points":[[10,20]],"dose":2.5},{"id":"b","kind":"point","points":[[1,1]],"dose":9999}]'::jsonb) then raise exception 'dose 2.5 / 9999 recusada'; end if;
  if not hof_marks_valid('[{"id":"a","kind":"point","points":[[10,20]],"dose":12.30}]'::jsonb) then raise exception 'dose 12.30 recusada'; end if;
  if not hof_marks_valid('[{"id":"a","kind":"point","points":[[10,20]],"dose":null}]'::jsonb) then raise exception 'dose null (ausente) recusada'; end if;
  -- dose inválida
  if hof_marks_valid('[{"id":"a","kind":"point","points":[[10,20]],"dose":0}]'::jsonb) then raise exception 'dose 0 aceita'; end if;
  if hof_marks_valid('[{"id":"a","kind":"point","points":[[10,20]],"dose":-1}]'::jsonb) then raise exception 'dose negativa aceita'; end if;
  if hof_marks_valid('[{"id":"a","kind":"point","points":[[10,20]],"dose":10000}]'::jsonb) then raise exception 'dose 10000 aceita'; end if;
  if hof_marks_valid('[{"id":"a","kind":"point","points":[[10,20]],"dose":9999.01}]'::jsonb) then raise exception 'dose 9999.01 aceita'; end if;
  if hof_marks_valid('[{"id":"a","kind":"point","points":[[10,20]],"dose":1.005}]'::jsonb) then raise exception 'dose com 3 casas aceita'; end if;
  if hof_marks_valid('[{"id":"a","kind":"point","points":[[10,20]],"dose":"4"}]'::jsonb) then raise exception 'dose texto aceita'; end if;
  if hof_marks_valid('[{"id":"a","kind":"point","points":[[10,20]],"dose":true}]'::jsonb) then raise exception 'dose booleana aceita'; end if;
  if hof_marks_valid('[{"id":"a","kind":"point","points":[[10,20]],"dose":[4]}]'::jsonb) or hof_marks_valid('[{"id":"a","kind":"point","points":[[10,20]],"dose":{"u":4}}]'::jsonb) then raise exception 'dose array/objeto aceita'; end if;
  -- as regras antigas continuam valendo (junto com dose válida)
  if hof_marks_valid('[{"id":"a","kind":"point","points":[[301,20]],"dose":4}]'::jsonb) then raise exception 'x fora da faixa aceito'; end if;
  if hof_marks_valid('[{"id":"a","kind":"star","points":[[1,1]],"dose":4}]'::jsonb) then raise exception 'kind inválido aceito'; end if;
  if hof_marks_valid('[{"id":"a","kind":"arrow","points":[[1,1]],"dose":4}]'::jsonb) then raise exception 'seta com 1 ponto aceita'; end if;
  if hof_marks_valid('{"a":1}'::jsonb) or hof_marks_valid(null) then raise exception 'não-array aceito'; end if;
  -- a função continua imutável e com search_path fixo incluindo pg_temp
  if (select provolatile from pg_proc where proname = 'hof_marks_valid' and pronamespace = 'public'::regnamespace) <> 'i' then raise exception 'hof_marks_valid deixou de ser imutável'; end if;
  if not exists (select 1 from pg_proc where proname = 'hof_marks_valid' and pronamespace = 'public'::regnamespace and proconfig::text like '%pg_temp%') then raise exception 'hof_marks_valid sem pg_temp no search_path'; end if;
  -- e a restrição de plan_items (que usa a função) aceita dose e recusa dose ruim
  insert into plan_items (clinic_id, plan_id, phase, hof, hof_regions, hof_marks) values (c, plan1, 'esthetic', true, '{testa}', '[{"id":"a","kind":"point","points":[[10,20]],"dose":4}]'::jsonb);
  insert into plan_items (clinic_id, plan_id, phase, hof, hof_regions, hof_marks) values (c, plan1, 'esthetic', true, '{testa}', '[{"id":"a","kind":"point","points":[[10,20]]}]'::jsonb);
  begin insert into plan_items (clinic_id, plan_id, phase, hof, hof_regions, hof_marks) values (c, plan1, 'esthetic', true, '{testa}', '[{"id":"a","kind":"point","points":[[10,20]],"dose":0}]'::jsonb); raise exception 'plan_items aceitou dose 0';
  exception when check_violation then null; end;
  begin insert into plan_items (clinic_id, plan_id, phase, hof, hof_regions, hof_marks) values (c, plan1, 'esthetic', true, '{testa}', '[{"id":"a","kind":"point","points":[[10,20]],"dose":10000}]'::jsonb); raise exception 'plan_items aceitou dose 10000';
  exception when check_violation then null; end;

  -- ===== owner: cria marca (com carimbo vindo de fora: data e usuário forçados) =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_owner::text, true);
  set local role authenticated;
  insert into toxin_brands (clinic_id, name, vial_units, dilutions, unit_factor, notes, verified_by, verified_at, verified_by_user)
    values (c, '  Marca Um  ', 10, vd, 1.5, 'obs', '  Dra. Teste ', '2000-01-01', u_dent) returning id into b_own;
  select verified_by, verified_at, verified_by_user into vb, ra, ru from toxin_brands where id = b_own;
  if vb <> 'Dra. Teste' or ra <> now() or ru is distinct from u_owner then raise exception 'carimbo do INSERT não foi forçado: %, %, %', vb, ra, ru; end if;
  select name into vb from toxin_brands where id = b_own; if vb <> 'Marca Um' then raise exception 'nome não foi aparado: [%]', vb; end if;
  select updated_by into ub from toxin_brands where id = b_own; if ub is distinct from u_owner then raise exception 'updated_by do insert deveria ser o dono'; end if;
  -- valores padrão: fator 1 e sem carimbo quando não enviado
  insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'Marca Padrão', 5, vd) returning id into b_tmp;
  select unit_factor, verified_by into n, vb from toxin_brands where id = b_tmp; if n <> 1 or vb is not null then raise exception 'defaults errados (fator %, selo %)', n, vb; end if;
  delete from toxin_brands where id = b_tmp; get diagnostics n = row_count; if n <> 1 then raise exception 'dono deveria poder apagar a marca'; end if;

  -- ===== dentista: cria marca, confere, e o selo cai ao mudar números =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_dent, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_dent::text, true);
  insert into toxin_brands (clinic_id, name, vial_units, dilutions, unit_factor) values (c, 'Marca Dois', 20, vd, 1) returning id into b_dent;
  select verified_by is null and verified_at is null and verified_by_user is null into ok from toxin_brands where id = b_dent; if not ok then raise exception 'marca nova deveria nascer sem selo'; end if;
  select count(*) into n from toxin_brands; if n <> 2 then raise exception 'dentista deveria ver 2 marcas da clínica, viu %', n; end if;
  -- conferir: nome aparado, data forçada para now() (cliente manda 2000), usuário = dentista
  update toxin_brands set verified_by = '  Dr. Dentista ', verified_at = '2000-01-01' where id = b_dent;
  select verified_by, verified_at, verified_by_user into vb, ra, ru from toxin_brands where id = b_dent;
  if vb <> 'Dr. Dentista' or ra <> now() or ru <> u_dent then raise exception 'carimbo do dentista não foi forçado: %, %, %', vb, ra, ru; end if;
  -- trocar o rastro (verified_by_user) à mão não funciona
  update toxin_brands set verified_by_user = u_owner where id = b_dent;
  select verified_by_user into ru from toxin_brands where id = b_dent; if ru is distinct from u_dent then raise exception 'rastro verified_by_user foi trocado'; end if;
  -- salvar sem mudar nada mantém o selo
  update toxin_brands set name = name where id = b_dent;
  select verified_by into vb from toxin_brands where id = b_dent; if vb is null then raise exception 'selo perdido sem mudança'; end if;
  -- editar SÓ as observações NÃO zera a conferência (e registra quem editou)
  update toxin_brands set notes = 'observação nova' where id = b_dent;
  select verified_by, verified_at, verified_by_user, updated_by into vb, ra, ru, ub from toxin_brands where id = b_dent;
  if vb is null or ra is null or ru is distinct from u_dent then raise exception 'editar só as observações não deveria zerar a conferência'; end if;
  if ub is distinct from u_dent then raise exception 'updated_by deveria ser o dentista'; end if;
  -- apagar as observações (nulo) também não zera
  update toxin_brands set notes = null where id = b_dent;
  select verified_by into vb from toxin_brands where id = b_dent; if vb is null then raise exception 'limpar observações zerou a conferência'; end if;
  -- editar CADA número zera a conferência (no banco, sem depender do cliente)
  update toxin_brands set vial_units = 21 where id = b_dent;
  select verified_by, verified_at, verified_by_user into vb, ra, ru from toxin_brands where id = b_dent;
  if vb is not null or ra is not null or ru is not null then raise exception 'editar o frasco deveria zerar a conferência'; end if;
  update toxin_brands set verified_by = 'Dr. Dentista', verified_at = now() where id = b_dent;
  update toxin_brands set unit_factor = 2 where id = b_dent;
  select verified_by into vb from toxin_brands where id = b_dent; if vb is not null then raise exception 'editar o fator deveria zerar a conferência'; end if;
  update toxin_brands set verified_by = 'Dr. Dentista', verified_at = now() where id = b_dent;
  update toxin_brands set dilutions = '[{"label":"Diluição A","ml":2}]'::jsonb where id = b_dent;
  select verified_by into vb from toxin_brands where id = b_dent; if vb is not null then raise exception 'editar as diluições deveria zerar a conferência'; end if;
  update toxin_brands set verified_by = 'Dr. Dentista', verified_at = now() where id = b_dent;
  update toxin_brands set name = 'Marca Dois B' where id = b_dent;
  select verified_by into vb from toxin_brands where id = b_dent; if vb is not null then raise exception 'editar o nome deveria zerar a conferência'; end if;
  -- editar os números E mandar conferência no mesmo UPDATE: vale a conferência nova (gesto explícito de conferir)
  update toxin_brands set vial_units = 22, verified_by = 'Dr. Dentista', verified_at = '1999-01-01' where id = b_dent;
  select verified_by, verified_at into vb, ra from toxin_brands where id = b_dent; if vb is null or ra <> now() then raise exception 'conferência junto com edição deveria valer, com data do servidor'; end if;
  -- cliente manda carimbo nulo (retirar o selo): zera; meio carimbo (só a data nula): zera
  update toxin_brands set verified_at = null where id = b_dent;
  select verified_by, verified_by_user into vb, ru from toxin_brands where id = b_dent; if vb is not null or ru is not null then raise exception 'meio carimbo deveria zerar tudo'; end if;
  -- nome de quem conferiu em branco (ou nulo) com data presente: recusado (não vira "conferida sem nome")
  update toxin_brands set verified_by = 'Dr. Dentista', verified_at = now() where id = b_dent;
  begin update toxin_brands set verified_by = '   ', verified_at = now() where id = b_dent; raise exception 'quem conferiu em branco aceito';
  exception when sqlstate 'P0001' then if sqlerrm = 'quem conferiu em branco aceito' then raise; end if; end;
  begin update toxin_brands set verified_by = null where id = b_dent; raise exception 'carimbo sem nome aceito';
  exception when sqlstate 'P0001' then if sqlerrm = 'carimbo sem nome aceito' then raise; end if; end;
  select verified_by into vb from toxin_brands where id = b_dent; if vb is distinct from 'Dr. Dentista' then raise exception 'recusa não deveria mexer no selo'; end if;
  -- INSERT já conferido pelo dentista: permitido, passa pelas mesmas regras (data forçada)
  insert into toxin_brands (clinic_id, name, vial_units, dilutions, verified_by, verified_at) values (c, 'Conferida no insert', 5, vd, 'Dr. Dentista', '1999-01-01') returning id into b_tmp;
  select verified_at, verified_by_user into ra, ru from toxin_brands where id = b_tmp;
  if ra <> now() or ru <> u_dent then raise exception 'INSERT conferido não passou pelas regras'; end if;
  delete from toxin_brands where id = b_tmp;
  -- a clínica de uma marca não troca (o gatilho recusa antes da RLS; a RLS também recusaria)
  begin update toxin_brands set clinic_id = c2 where id = b_dent; raise exception 'trocou a clínica da marca';
  exception when sqlstate 'P0001' or sqlstate '42501' then if sqlerrm = 'trocou a clínica da marca' then raise; end if; end;

  -- ===== L1: created_at/updated_by/updated_at não são forjáveis =====
  -- INSERT com created_at/updated_at/updated_by forjados: tudo vem do servidor
  insert into toxin_brands (clinic_id, name, vial_units, dilutions, created_at, updated_at, updated_by)
    values (c, 'Forjada', 5, vd, '2000-01-01', '2000-01-01', u_owner) returning id into b_tmp;
  select created_at, updated_at, updated_by into ca, ua, ub from toxin_brands where id = b_tmp;
  if ca <> now() or ua <> now() or ub is distinct from u_dent then raise exception 'INSERT aceitou created_at/updated_* forjados: %, %, %', ca, ua, ub; end if;
  -- UPDATE sem mudar conteúdo: created_at, updated_by e updated_at enviados pelo cliente são ignorados
  update toxin_brands set created_at = '2000-01-01', updated_at = '2000-01-01', updated_by = u_owner where id = b_dent;
  select created_at, updated_at, updated_by into ca, ua, ub from toxin_brands where id = b_dent;
  if ca = '2000-01-01' then raise exception 'created_at foi forjado no UPDATE'; end if;
  if ua = '2000-01-01' or ub is distinct from u_dent then raise exception 'updated_at/updated_by forjados sem mudar conteúdo: %, %', ua, ub; end if;
  -- conferir (sem mudar conteúdo) também não mexe em updated_at/updated_by (base da conferência otimista do app)
  update toxin_brands set verified_by = 'Dr. Outro', verified_at = now(), updated_at = '2000-01-01', updated_by = u_owner where id = b_dent;
  select updated_at, updated_by into ua, ub from toxin_brands where id = b_dent;
  if ua = '2000-01-01' or ub is distinct from u_dent then raise exception 'conferir alterou/aceitou forjar updated_*: %, %', ua, ub; end if;
  -- UPDATE que muda conteúdo: updated_by = quem editou, updated_at = servidor, mesmo que o cliente envie outros valores; created_at segue intocado
  update toxin_brands set notes = 'obs forjada', updated_at = '2000-01-01', updated_by = u_owner, created_at = '2001-01-01' where id = b_dent;
  select created_at, updated_at, updated_by into ca, ua, ub from toxin_brands where id = b_dent;
  if ca = '2001-01-01' or ua = '2000-01-01' or ub is distinct from u_dent then raise exception 'edição de conteúdo aceitou valores forjados: %, %, %', ca, ua, ub; end if;
  delete from toxin_brands where id = b_tmp;

  -- ===== nome duplicado (sem diferenciar maiúsculas) =====
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'MARCA UM', 5, vd); raise exception 'nome duplicado (maiúsculas) aceito';
  exception when unique_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, ' marca um ', 5, vd); raise exception 'nome duplicado (espaços) aceito';
  exception when unique_violation then null; end;
  begin update toxin_brands set name = 'marca UM' where id = b_dent; raise exception 'renomear para nome existente aceito';
  exception when unique_violation then null; end;
  -- outra clínica pode usar o mesmo nome (a Marca da B existe na B; aqui só prova que o índice é por clínica via superusuário, abaixo)

  -- ===== dilutions malformado, limites de frasco e fator =====
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'D vazio', 5, '[]'::jsonb); raise exception 'dilutions vazio aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'D cinco', 5, '[{"label":"a","ml":1},{"label":"b","ml":1},{"label":"c","ml":1},{"label":"d","ml":1},{"label":"e","ml":1}]'::jsonb); raise exception '5 diluições aceitas';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'D ml zero', 5, '[{"label":"a","ml":0}]'::jsonb); raise exception 'ml 0 aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'D ml grande', 5, '[{"label":"a","ml":101}]'::jsonb); raise exception 'ml 101 aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'D rótulo vazio', 5, '[{"label":"","ml":1}]'::jsonb); raise exception 'rótulo vazio aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'D objeto', 5, '{"label":"a","ml":1}'::jsonb); raise exception 'dilutions objeto aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'D texto', 5, '"x"'::jsonb); raise exception 'dilutions texto aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'D ml texto', 5, '[{"label":"a","ml":"1"}]'::jsonb); raise exception 'ml texto aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'D nulo', 5, null); raise exception 'dilutions nulo aceito';
  exception when not_null_violation then null; end;
  begin update toxin_brands set dilutions = '[]'::jsonb where id = b_dent; raise exception 'UPDATE com dilutions vazio aceito';
  exception when check_violation then null; end;
  -- L3 na tabela: nome e rótulos sem caracteres de controle, rótulos únicos, ml mínimo e 2 casas
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'Nome' || chr(10) || 'quebrado', 5, vd); raise exception 'nome com quebra de linha aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'Nome' || chr(9) || 'tab', 5, vd); raise exception 'nome com tab aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'Rótulo controle', 5, '[{"label":"a\tb","ml":1}]'::jsonb); raise exception 'rótulo com tab aceito na tabela';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'Rótulo repetido', 5, '[{"label":"Dil","ml":1},{"label":" dil","ml":2}]'::jsonb); raise exception 'rótulos repetidos aceitos na tabela';
  exception when check_violation then null; end;
  begin update toxin_brands set dilutions = '[{"label":"Dil","ml":1},{"label":"DIL","ml":2}]'::jsonb where id = b_dent; raise exception 'UPDATE com rótulos repetidos aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'ml minúsculo', 5, '[{"label":"a","ml":0.001}]'::jsonb); raise exception 'ml 0.001 aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'ml 3 casas', 5, '[{"label":"a","ml":1.005}]'::jsonb); raise exception 'ml com 3 casas aceito';
  exception when check_violation then null; end;
  -- L2 na tabela: dilutions acima de 2000 bytes
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'Dilutions enorme', 5, jsonb_build_array(jsonb_build_object('label', 'a', 'ml', 1, 'extra', repeat('x', 2000)))); raise exception 'dilutions gigante aceito na tabela';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'V zero', 0, vd); raise exception 'frasco 0 aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'V negativo', -5, vd); raise exception 'frasco negativo aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'V grande', 100000.01, vd); raise exception 'frasco acima de 100000 aceito';
  exception when check_violation then null; end;
  insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'V limite', 100000, vd) returning id into b_tmp;
  delete from toxin_brands where id = b_tmp;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions, unit_factor) values (c, 'F baixo', 5, vd, 0.0099); raise exception 'fator 0.0099 aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions, unit_factor) values (c, 'F zero', 5, vd, 0); raise exception 'fator 0 aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions, unit_factor) values (c, 'F alto', 5, vd, 100.01); raise exception 'fator 100.01 aceito';
  exception when check_violation then null; end;
  insert into toxin_brands (clinic_id, name, vial_units, dilutions, unit_factor) values (c, 'F limites', 5, vd, 0.01), (c, 'F limites 2', 5, vd, 100);
  delete from toxin_brands where name in ('F limites', 'F limites 2') and clinic_id = c;
  -- tamanhos de texto
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, repeat('n', 81), 5, vd); raise exception 'nome de 81 letras aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, '', 5, vd); raise exception 'nome vazio aceito';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions, notes) values (c, 'Notas longas', 5, vd, repeat('o', 501)); raise exception 'observações de 501 letras aceitas';
  exception when check_violation then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions, verified_by, verified_at) values (c, 'Revisor longo', 5, vd, repeat('r', 121), now()); raise exception 'verified_by de 121 letras aceito';
  exception when check_violation then null; end;

  -- ===== recepcionista: lê, não escreve, NÃO confere =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_rec, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_rec::text, true);
  select count(*) into n from toxin_brands; if n <> 2 then raise exception 'recepcionista deveria ler exatamente 2 marcas, viu %', n; end if;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'Recepção', 5, vd); raise exception 'recepção criou marca';
  exception when insufficient_privilege then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions, verified_by, verified_at) values (c, 'Recepção conferida', 5, vd, 'Recepção', now()); raise exception 'recepção criou marca já conferida';
  exception when sqlstate 'P0001' or insufficient_privilege then if sqlerrm = 'recepção criou marca já conferida' then raise; end if; end; -- o gatilho BEFORE recusa (P0001) antes da RLS
  update toxin_brands set notes = 'x' where id = b_dent; get diagnostics n = row_count; if n <> 0 then raise exception 'recepção alterou marca'; end if;
  update toxin_brands set vial_units = 1 where id = b_dent; get diagnostics n = row_count; if n <> 0 then raise exception 'recepção alterou números'; end if;
  update toxin_brands set verified_by = 'Recepção', verified_at = now() where id = b_own; get diagnostics n = row_count; if n <> 0 then raise exception 'recepção conferiu marca'; end if;
  delete from toxin_brands where id = b_dent; get diagnostics n = row_count; if n <> 0 then raise exception 'recepção apagou marca'; end if;
  -- a recepção também não consegue mexer na dose do faceograma? (plan_items segue as regras já existentes; aqui só garantimos que a marca do dono segue conferida)
  select verified_by into vb from toxin_brands where id = b_own; if vb is distinct from 'Dra. Teste' then raise exception 'conferência da marca do dono mudou: %', vb; end if;

  -- ===== dentista INATIVO (disabled): não lê, não escreve, não confere =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_dis, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_dis::text, true);
  select count(*) into n from toxin_brands; if n <> 0 then raise exception 'dentista inativo deveria ver 0 marcas, viu %', n; end if;
  update toxin_brands set verified_by = 'Inativo', verified_at = now() where id = b_own; get diagnostics n = row_count; if n <> 0 then raise exception 'dentista inativo conferiu marca'; end if;
  update toxin_brands set notes = 'x' where id = b_own; get diagnostics n = row_count; if n <> 0 then raise exception 'dentista inativo alterou marca'; end if;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions, verified_by, verified_at) values (c, 'Inativo conferiu', 5, vd, 'Inativo', now()); raise exception 'dentista inativo criou marca conferida';
  exception when sqlstate 'P0001' or insufficient_privilege then if sqlerrm = 'dentista inativo criou marca conferida' then raise; end if; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'Inativo criou', 5, vd); raise exception 'dentista inativo criou marca';
  exception when insufficient_privilege then null; end;

  -- ===== membro de OUTRA clínica: não lê nem escreve =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_out, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_out::text, true);
  select count(*) into n from toxin_brands; if n <> 1 then raise exception 'membro de fora deveria ver só a marca da própria clínica, viu %', n; end if;
  select count(*) into n from toxin_brands where clinic_id = c; if n <> 0 then raise exception 'membro de fora viu marcas da clínica A'; end if;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'Invasor', 5, vd); raise exception 'outra clínica criou marca';
  exception when insufficient_privilege then null; end;
  update toxin_brands set notes = 'x' where id = b_dent; get diagnostics n = row_count; if n <> 0 then raise exception 'outra clínica alterou marca'; end if;
  update toxin_brands set verified_by = 'Invasor', verified_at = now() where id = b_own; get diagnostics n = row_count; if n <> 0 then raise exception 'outra clínica conferiu marca'; end if;
  delete from toxin_brands where id = b_dent; get diagnostics n = row_count; if n <> 0 then raise exception 'outra clínica apagou marca'; end if;
  -- o dono da B pode usar o mesmo nome que existe na A (índice único é por clínica)
  insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c2, 'Marca Um', 5, vd);
  -- e não consegue mover a própria marca para a clínica A
  begin update toxin_brands set clinic_id = c where id = b_c2; raise exception 'moveu marca para outra clínica';
  exception when sqlstate 'P0001' or sqlstate '42501' then if sqlerrm = 'moveu marca para outra clínica' then raise; end if; end;

  -- ===== dono apaga (com acesso em vigor) =====
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_owner::text, true);
  delete from toxin_brands where id = b_dent; get diagnostics n = row_count; if n <> 1 then raise exception 'dono deveria poder apagar marca do dentista'; end if;

  -- ===== acesso vencido: leitura continua, escrita não (can_write) =====
  reset role;
  update access_grants set expires_at = now() - interval '1 hour' where clinic_id = c;
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_owner::text, true);
  set local role authenticated;
  select count(*) into n from toxin_brands; if n <> 1 then raise exception 'com acesso vencido a leitura deveria continuar (1 marca), viu %', n; end if;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'Vencida', 5, vd); raise exception 'criou marca com acesso vencido';
  exception when insufficient_privilege then null; end;
  update toxin_brands set notes = 'x' where id = b_own; get diagnostics n = row_count; if n <> 0 then raise exception 'alterou marca com acesso vencido'; end if;
  reset role;
  update access_grants set expires_at = now() + interval '30 days' where clinic_id = c;

  -- ===== anônimo: sem privilégio e sem política =====
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
  begin perform 1 from toxin_brands limit 1; raise exception 'anon leu marcas';
  exception when insufficient_privilege then null; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions) values (c, 'anon', 5, vd); raise exception 'anon criou marca';
  exception when insufficient_privilege then null; end;
  begin update toxin_brands set notes = 'x'; raise exception 'anon alterou marcas';
  exception when insufficient_privilege then null; end;
  begin delete from toxin_brands; raise exception 'anon apagou marcas';
  exception when insufficient_privilege then null; end;
  reset role;
  -- conferir sem usuário autenticado (auth.uid() nulo), mesmo como superusuário: o gatilho recusa (has_role falso)
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  begin update toxin_brands set verified_by = 'Fantasma', verified_at = now() where id = b_own; raise exception 'conferiu com auth.uid() nulo';
  exception when sqlstate 'P0001' then if sqlerrm = 'conferiu com auth.uid() nulo' then raise; end if; end;
  begin insert into toxin_brands (clinic_id, name, vial_units, dilutions, verified_by, verified_at) values (c, 'Fantasma', 5, vd, 'Fantasma', now()); raise exception 'INSERT conferido com auth.uid() nulo';
  exception when sqlstate 'P0001' then if sqlerrm = 'INSERT conferido com auth.uid() nulo' then raise; end if; end;
  if has_table_privilege('anon', 'toxin_brands', 'select, insert, update, delete') or has_table_privilege('anon', 'toxin_brands', 'select') then raise exception 'anon tem privilégio'; end if;
  -- função de gatilho não é chamável por anon nem authenticated
  if has_function_privilege('anon', 'toxin_brands_guard()', 'execute') or has_function_privilege('authenticated', 'toxin_brands_guard()', 'execute') then raise exception 'guard de marcas executável pela API'; end if;
  -- gatilho e funções têm search_path fixo (com pg_temp)
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('toxin_brands_guard', 'toxin_valid_dilutions', 'hof_marks_valid')
             and (proconfig is null or not exists (select 1 from unnest(proconfig) x where x like 'search_path=%pg_temp%'))) then raise exception 'função sem search_path fixo com pg_temp'; end if;
  -- gatilho é security definer; a função de validação é imutável
  if not (select prosecdef from pg_proc where proname = 'toxin_brands_guard' and pronamespace = 'public'::regnamespace) then raise exception 'toxin_brands_guard deveria ser security definer'; end if;
  if (select provolatile from pg_proc where proname = 'toxin_valid_dilutions' and pronamespace = 'public'::regnamespace) <> 'i' then raise exception 'toxin_valid_dilutions deveria ser imutável'; end if;

  -- ===== RLS ligada e nenhuma política aberta/pública =====
  if not (select relrowsecurity from pg_class where relname = 'toxin_brands' and relnamespace = 'public'::regnamespace) then raise exception 'RLS desligada'; end if;
  for pol in select policyname, roles, qual, with_check from pg_policies where schemaname = 'public' and tablename = 'toxin_brands' loop
    if 'anon' = any (pol.roles) or 'public' = any (pol.roles) then raise exception 'política % vale para anon/public', pol.policyname; end if;
    if coalesce(pol.qual, pol.with_check) is null or pol.qual = 'true' or pol.with_check = 'true' then raise exception 'política aberta: %', pol.policyname; end if;
  end loop;
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'toxin_brands') <> 4 then raise exception 'esperava 4 políticas em toxin_brands'; end if;
  -- restrições e índice existem
  if (select count(*) from pg_indexes where schemaname = 'public' and tablename = 'toxin_brands' and indexname = 'toxin_brands_clinic_name_uq') <> 1 then raise exception 'índice único de nome ausente'; end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'toxin_brands'
        and column_name in ('verified_by', 'verified_at', 'verified_by_user', 'updated_by', 'updated_at', 'created_at', 'unit_factor', 'vial_units', 'dilutions', 'notes')) <> 10 then raise exception 'colunas de toxin_brands ausentes'; end if;

  -- ===== cascata: apagar a clínica leva as marcas =====
  select count(*) into n from toxin_brands where clinic_id = c; if n < 1 then raise exception 'preparo da cascata: esperava marcas na clínica A'; end if;
  delete from clinics where id = c;
  select count(*) into n from toxin_brands where clinic_id = c; if n <> 0 then raise exception 'cascata da clínica falhou (marcas A)'; end if;
  delete from clinics where id = c2;
  select count(*) into n from toxin_brands where clinic_id = c2; if n <> 0 then raise exception 'cascata da clínica B falhou'; end if;

  raise exception 'TOXINAS_OK_TUDO_CERTO';
end $$;
rollback;
