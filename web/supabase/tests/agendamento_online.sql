-- Teste manual da migration 20261226000001_agendamento_online.sql. Rode DEPOIS dela (e das migrations de agenda: expediente, salas, feriados).
-- NÃO FOI EXECUTADO: não há banco local neste ambiente. Rode só num banco de TESTE, dentro da transação (termina em ROLLBACK):
--     psql -f supabase/tests/agendamento_online.sql
-- Ajuste os inserts de clinics/access_grants se o seu esquema exigir outras colunas obrigatórias.

begin;

do $$
declare
  c uuid := gen_random_uuid(); c2 uuid := gen_random_uuid();
  pro uuid := gen_random_uuid(); pro_hidden uuid := gen_random_uuid(); pro_other uuid := gen_random_uuid();
  d date; r jsonb; busy jsonb; n int; pat_before int;
  tok1 text := 'token-de-teste-0001'; tok2 text := 'token-de-teste-0002'; tok3 text := 'token-de-teste-0003';
begin
  -- próxima segunda-feira daqui a pelo menos 3 dias (ficam dentro da antecedência e do período)
  d := current_date + 3; while extract(dow from d) <> 1 loop d := d + 1; end loop;

  insert into clinics (id, name) values (c, 'Clínica A'), (c2, 'Clínica B');
  insert into access_grants (clinic_id, plan, starts_at, expires_at) values
    (c, 'Teste', now() - interval '1 day', now() + interval '30 days'), (c2, 'Teste', now() - interval '10 days', now() - interval '1 day');
  insert into professionals (id, clinic_id, name, working_hours) values
    (pro, c, 'Dra. Ana', '{"1":[{"start":"09:00","end":"12:00"}]}'::jsonb),
    (pro_hidden, c, 'Dr. Oculto', null),
    (pro_other, c2, 'Dr. Outra Clínica', null);
  insert into online_booking_settings (clinic_id, slug, enabled, procedures, published_professional_ids, min_notice_hours, max_days_ahead)
    values (c, 'clinica-a', false, '[{"name":"Limpeza","durationMinutes":30}]'::jsonb, array[pro], 12, 30);

  -- desligada: nada aparece e nada reserva (a mesma resposta de "não existe")
  if online_public('clinica-a') is not null then raise exception 'desligada não pode expor a oferta'; end if;
  if online_busy('clinica-a', d, d) is not null then raise exception 'desligada não pode expor faixas'; end if;
  r := online_book('clinica-a', tok1, 'Maria Souza', '(11) 91234-5678', 'Limpeza', pro, d, '09:00');
  if (r->>'ok')::boolean then raise exception 'desligada não pode reservar'; end if;
  if online_public('nao-existe') is not null then raise exception 'slug inexistente deve dar null'; end if;

  update online_booking_settings set enabled = true where clinic_id = c;
  r := online_public('clinica-a');
  if r is null or jsonb_array_length(r->'professionals') <> 1 then raise exception 'esperava 1 profissional publicado: %', r; end if;
  if r::text like '%Oculto%' or r::text like '%Outra Clínica%' then raise exception 'profissional não publicado vazou'; end if;
  if r ? 'clinic_id' or r::text like '%' || c::text || '%' then raise exception 'id da clínica vazou'; end if;

  -- clínica com acesso vencido: não oferece nem reserva
  insert into online_booking_settings (clinic_id, slug, enabled, procedures, published_professional_ids)
    values (c2, 'clinica-b', true, '[{"name":"Limpeza","durationMinutes":30}]'::jsonb, array[pro_other]);
  if online_public('clinica-b') is not null then raise exception 'acesso vencido não pode oferecer'; end if;
  if (online_book('clinica-b', tok1, 'Maria Souza', '11912345678', 'Limpeza', pro_other, d, '09:00')->>'ok')::boolean then raise exception 'acesso vencido não pode reservar'; end if;

  -- reserva válida
  select count(*) into pat_before from patients where clinic_id = c;
  r := online_book('clinica-a', tok1, 'Maria  Souza', '(11) 91234-5678', 'Limpeza', pro, d, '09:00');
  if not (r->>'ok')::boolean or (r->>'duplicate')::boolean then raise exception 'reserva válida falhou: %', r; end if;
  if r::text like '%-%-%-%-%' then raise exception 'a resposta pública não pode trazer ids'; end if;
  select count(*) into n from appointments where clinic_id = c and status = 'to_confirm' and professional_id = pro and date = d and time = '09:00';
  if n <> 1 then raise exception 'esperava 1 consulta a confirmar, achei %', n; end if;
  if (select count(*) from patients where clinic_id = c) <> pat_before + 1 then raise exception 'esperava 1 paciente novo (cadastro online)'; end if;

  -- repetir o mesmo token não duplica nem cria outro paciente
  r := online_book('clinica-a', tok1, 'Maria Souza', '(11) 91234-5678', 'Limpeza', pro, d, '09:00');
  if not (r->>'duplicate')::boolean then raise exception 'repetição deveria voltar duplicate: %', r; end if;
  select count(*) into n from appointments where clinic_id = c and date = d and time = '09:00';
  if n <> 1 then raise exception 'repetição duplicou a consulta'; end if;

  -- o horário ocupado some das faixas livres (aparece só como faixa, sem nome) e uma segunda pessoa não consegue o mesmo horário
  busy := online_busy('clinica-a', d, d);
  if jsonb_array_length(busy->'appointments') <> 1 or busy::text like '%Maria%' or busy::text like '%patient%' then raise exception 'faixas ocupadas erradas ou com dado pessoal: %', busy; end if;
  pat_before := (select count(*) from patients where clinic_id = c);
  r := online_book('clinica-a', tok2, 'João Lima', '(11) 98888-7777', 'Limpeza', pro, d, '09:00');
  if (r->>'ok')::boolean then raise exception 'mesmo horário não pode ser reservado duas vezes'; end if;
  if (select count(*) from patients where clinic_id = c) <> pat_before then raise exception 'reserva recusada deixou paciente criado'; end if;
  -- sobreposição parcial também
  r := online_book('clinica-a', tok2, 'João Lima', '(11) 98888-7777', 'Limpeza', pro, d, '09:00');
  if (r->>'ok')::boolean then raise exception 'sobreposição aceita'; end if;

  -- fora do expediente, profissional não publicado, de outra clínica, procedimento fora da lista, antecedência, passado
  if (online_book('clinica-a', tok3, 'João Lima', '11988887777', 'Limpeza', pro, d, '14:00')->>'ok')::boolean then raise exception 'fora do expediente aceito'; end if;
  if (online_book('clinica-a', tok3, 'João Lima', '11988887777', 'Limpeza', pro_hidden, d, '10:00')->>'ok')::boolean then raise exception 'profissional não publicado aceito'; end if;
  if (online_book('clinica-a', tok3, 'João Lima', '11988887777', 'Limpeza', pro_other, d, '10:00')->>'ok')::boolean then raise exception 'profissional de outra clínica aceito'; end if;
  if (online_book('clinica-a', tok3, 'João Lima', '11988887777', 'Canal', pro, d, '10:00')->>'ok')::boolean then raise exception 'procedimento fora da lista aceito'; end if;
  if (online_book('clinica-a', tok3, 'João Lima', '11988887777', 'Limpeza', pro, current_date - 1, '10:00')->>'ok')::boolean then raise exception 'data passada aceita'; end if;
  if (online_book('clinica-a', tok3, 'João Lima', '11988887777', 'Limpeza', pro, current_date + 90, '10:00')->>'ok')::boolean then raise exception 'além do período aceito'; end if;
  if (online_book('clinica-a', 'curto', 'João Lima', '11988887777', 'Limpeza', pro, d, '10:00')->>'ok')::boolean then raise exception 'token inválido aceito'; end if;
  if (online_book('clinica-a', tok3, 'J', '11988887777', 'Limpeza', pro, d, '10:00')->>'ok')::boolean then raise exception 'nome curto aceito'; end if;
  if (online_book('clinica-a', tok3, 'João Lima', '123', 'Limpeza', pro, d, '10:00')->>'ok')::boolean then raise exception 'telefone curto aceito'; end if;

  -- feriado fechado e bloqueio: horário some
  insert into clinic_holidays (clinic_id, date, name, closed) values (c, d + 7, 'Feriado teste', true);
  if (online_book('clinica-a', tok3, 'João Lima', '11988887777', 'Limpeza', pro, d + 7, '10:00')->>'ok')::boolean then raise exception 'feriado aceito'; end if;
  insert into time_blocks (clinic_id, professional_id, date, start_time, end_time, reason) values (c, pro, d, '10:00', '11:00', 'motivo secreto');
  if (online_book('clinica-a', tok3, 'João Lima', '11988887777', 'Limpeza', pro, d, '10:30')->>'ok')::boolean then raise exception 'bloqueio aceito'; end if;
  if online_busy('clinica-a', d, d)::text like '%secreto%' then raise exception 'motivo do bloqueio vazou'; end if;

  -- paciente: mesmo telefone e mesmo nome = vincula ao cadastro existente (não cria outro)
  insert into patients (clinic_id, full_name, phone) values (c, 'Pedro Alves', '11977776666');
  pat_before := (select count(*) from patients where clinic_id = c);
  r := online_book('clinica-a', 'token-de-teste-0010', 'pedro alves', '(11) 97777-6666', 'Limpeza', pro, d, '11:00');
  if not (r->>'ok')::boolean then raise exception 'reserva de paciente existente falhou: %', r; end if;
  if (select count(*) from patients where clinic_id = c) <> pat_before then raise exception 'criou paciente duplicado em vez de vincular'; end if;
  -- mesmo telefone, nome diferente = ambíguo: cadastro novo marcado para conferência, sem mexer no existente
  r := online_book('clinica-a', 'token-de-teste-0011', 'Paulo Alves', '(11) 97777-6666', 'Limpeza', pro, d, '11:30');
  if not (r->>'ok')::boolean then raise exception 'reserva ambígua falhou: %', r; end if;
  if (select count(*) from patients where clinic_id = c and notes like 'Cadastro online%' and full_name = 'Paulo Alves') <> 1 then raise exception 'esperava cadastro novo marcado'; end if;

  -- limite de 3 pedidos a confirmar por telefone (o 1º telefone já tem 1)
  perform online_book('clinica-a', 'token-de-teste-0020', 'Maria Souza', '11912345678', 'Limpeza', pro, d + 14, '09:00');
  perform online_book('clinica-a', 'token-de-teste-0021', 'Maria Souza', '11912345678', 'Limpeza', pro, d + 14, '09:30');
  if (online_book('clinica-a', 'token-de-teste-0022', 'Maria Souza', '11912345678', 'Limpeza', pro, d + 14, '10:00')->>'ok')::boolean then raise exception 'passou do limite por telefone'; end if;

  -- configuração: profissional de outra clínica não pode ser publicado
  begin
    update online_booking_settings set published_professional_ids = array[pro_other] where clinic_id = c;
    raise exception 'esperava recusar profissional de outra clínica';
  exception when sqlstate 'P0001' then if sqlerrm = 'esperava recusar profissional de outra clínica' then raise; end if; end;

  -- anon não tem acesso às tabelas, só às três funções
  if has_table_privilege('anon', 'online_booking_settings', 'select') or has_table_privilege('anon', 'online_requests', 'select') then
    raise exception 'anon não pode ler as tabelas do agendamento online';
  end if;
  -- tabelas internas: o anônimo pode ter o privilégio padrão do Supabase, mas a RLS tem de estar ligada e nenhuma política pode servir a ele
  if exists (select 1 from pg_class where relname in ('appointments', 'patients', 'time_blocks') and relnamespace = 'public'::regnamespace and not relrowsecurity) then raise exception 'RLS desligada em tabela interna'; end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('appointments', 'patients', 'time_blocks') and ('anon' = any(roles) or 'public' = any(roles)) and qual is not null and qual !~* 'is_member|has_role|can_write') then raise exception 'política aberta em tabela interna'; end if;
  if not has_function_privilege('anon', 'online_book(text,text,text,text,text,uuid,date,text)', 'execute') then raise exception 'anon precisa executar online_book'; end if;

  raise notice 'ok agendamento_online';
end $$;

rollback;
