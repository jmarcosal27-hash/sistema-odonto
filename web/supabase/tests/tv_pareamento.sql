-- Teste manual da migration 20261225000001_tv_pareamento.sql (pareamento da TV). Rode DEPOIS dela.
-- NÃO FOI EXECUTADO: não há banco local neste ambiente. Rode só num banco de TESTE, dentro da transação (termina em ROLLBACK):
--     psql -f supabase/tests/tv_pareamento.sql
-- Roda como superusuário (ignora a RLS); a identidade do usuário é simulada com request.jwt.claim.sub (o que auth.uid() lê).
-- Ajuste os inserts de clinics/clinic_members se o seu esquema exigir outras colunas obrigatórias. O hash abaixo é de um segredo de teste.

begin;

do $$
declare
  c uuid := gen_random_uuid(); c2 uuid := gen_random_uuid();
  u_owner uuid := gen_random_uuid(); u_dent uuid := gen_random_uuid();
  secret text := 'segredo-de-teste-0123456789abcdef';
  other_secret text := 'outro-segredo-0123456789abcdef-xx';
  hash text; dev uuid; code text; r jsonb; claimed uuid;
begin
  hash := encode(sha256(convert_to(secret, 'UTF8')), 'hex');
  insert into auth.users (id, email) values (u_owner, 'dono-teste@example.invalid'), (u_dent, 'dent-teste@example.invalid');
  insert into clinics (id, name) values (c, 'Clínica A'), (c2, 'Clínica B');
  insert into access_grants (clinic_id, plan, starts_at, expires_at) values (c, 'Teste', now() - interval '1 day', now() + interval '30 days'), (c2, 'Teste', now() - interval '1 day', now() + interval '30 days');
  insert into clinic_members (clinic_id, user_id, role, status) values (c, u_owner, 'owner', 'active'), (c, u_dent, 'dentist', 'active');

  -- TV pede código: 8 símbolos do alfabeto, sem ambíguos
  select device_id, tv_request.code into dev, code from tv_request(hash);
  if code !~ '^[A-HJ-NP-Z2-9]{8}$' then raise exception 'código fora do formato: %', code; end if;
  begin perform tv_request('curto'); raise exception 'esperava recusar hash inválido'; exception when others then if sqlerrm not like 'Pedido inválido%' then raise; end if; end;

  -- antes de parear: só a TV com o segredo certo vê o código; segredo errado ou id errado = unknown
  r := tv_poll(dev, secret);
  if r->>'status' <> 'pending' or r->>'code' <> code then raise exception 'esperava pending com o código: %', r; end if;
  if tv_poll(dev, other_secret)->>'status' <> 'unknown' then raise exception 'segredo errado não pode passar'; end if;
  if tv_poll(gen_random_uuid(), secret)->>'status' <> 'unknown' then raise exception 'id errado não pode passar'; end if;

  -- dentista não pareia; usuário de outra clínica também não
  perform set_config('request.jwt.claim.sub', u_dent::text, true);
  begin perform tv_claim(c, code, 'TV'); raise exception 'dentista não deveria parear'; exception when others then if sqlerrm not like 'Sem permissão%' then raise; end if; end;
  perform set_config('request.jwt.claim.sub', u_owner::text, true);
  begin perform tv_claim(c2, code, 'TV'); raise exception 'dono de A não pareia na clínica B'; exception when others then if sqlerrm not like 'Sem permissão%' then raise; end if; end;

  -- código errado devolve nulo e conta como tentativa
  if tv_claim(c, 'AAAAAAAA', 'TV') is not null then raise exception 'código errado não pareia'; end if;
  if (select count(*) from tv_claim_failures where user_id = u_owner) <> 1 then raise exception 'esperava 1 falha registrada'; end if;

  -- dono pareia (aceita minúsculas e hífen); o mesmo código não vale duas vezes
  claimed := tv_claim(c, lower(substr(code, 1, 4) || '-' || substr(code, 5)), 'TV da sala');
  if claimed is distinct from dev then raise exception 'esperava parear a TV %', dev; end if;
  if tv_claim(c, code, 'TV') is not null then raise exception 'código só vale uma vez'; end if;

  -- TV pareada recebe só as chamadas da própria clínica, com os campos públicos
  perform tv_publish(c, 'a1', 1, 'Maria S.', 'Sala 1');
  insert into tv_calls (clinic_id, call_id, seq, label) values (c2, 'x1', 1, 'Paciente da outra clínica');
  r := tv_poll(dev, secret);
  if r->>'status' <> 'paired' or jsonb_array_length(r->'calls') <> 1 or r->'calls'->0->>'label' <> 'Maria S.' then raise exception 'esperava 1 chamada pública da clínica A: %', r; end if;
  if exists (select 1 from jsonb_object_keys(r->'calls'->0) k where k not in ('id', 'seq', 'label', 'place', 'at')) then raise exception 'campo extra na chamada'; end if;

  -- repetir a chamada não duplica
  perform tv_publish(c, 'a1', 1, 'Maria S.', 'Sala 2');
  if (select count(*) from tv_calls where clinic_id = c) <> 1 then raise exception 'chamada repetida não pode duplicar'; end if;
  -- rótulo maior que 60 é truncado em 60 (nunca guarda texto longo)
  perform tv_publish(c, 'a2', 2, repeat('x', 61), null);
  if (select char_length(label) from tv_calls where call_id = 'a2') <> 60 then raise exception 'rótulo deveria ser truncado em 60'; end if;
  delete from tv_calls where call_id = 'a2';

  -- chamadas com mais de 2 h somem na consulta
  update tv_calls set at = now() - interval '3 hours' where clinic_id = c;
  if jsonb_array_length(tv_poll(dev, secret)->'calls') <> 0 then raise exception 'chamada antiga deveria sumir'; end if;

  -- desconectar: a TV passa a receber revoked e o limite de 5 TVs vale
  perform tv_revoke(dev);
  if tv_poll(dev, secret)->>'status' <> 'revoked' then raise exception 'esperava revoked'; end if;

  -- 10 erros em 10 minutos bloqueiam (já houve 2 acima: 1 código errado + 1 reuso)
  for i in 1..8 loop perform tv_claim(c, 'AAAAAAAA', 'TV'); end loop;
  begin perform tv_claim(c, 'AAAAAAAA', 'TV'); raise exception 'esperava bloqueio por tentativas'; exception when others then if sqlerrm not like 'Muitas tentativas%' then raise; end if; end;

  raise notice 'tv_pareamento: tudo certo';
end $$;

rollback;
