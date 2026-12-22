-- Pareamento da TV da sala de espera (WP-13, parte nuvem). Idempotente. Não remove dados. NÃO FOI APLICADA em nenhum projeto: revise antes de rodar.
--
-- Modelo de segurança (a TV NÃO tem login):
--  * A TV pede um código curto (8 símbolos, vale 10 min) com tv_request(hash do segredo). O segredo (32 bytes) nasce e fica só na TV;
--    o banco guarda apenas o SHA-256 dele. Sem o segredo ninguém consulta aquela TV.
--  * A recepção (dono ou recepção, logada, acesso em vigor) digita o código em tv_claim e a TV passa a pertencer à clínica dela.
--    Código errado/vencido não diz qual dos dois; mais de 10 erros em 10 min bloqueiam novas tentativas daquele usuário.
--  * A TV consulta com tv_poll(id, segredo) e recebe SÓ as últimas chamadas públicas (primeiro nome + inicial, ou senha, e o local).
--    Nenhuma tabela é legível pela TV (anon não tem grant em tabela, só execute nas duas funções abaixo).
--  * tv_calls guarda só o que a TV mostra (rótulo até 60 caracteres). Chamadas somem em 2 h. Dono e recepção podem desconectar uma TV (tv_revoke).
--  * No máximo 5 TVs por clínica e 500 códigos pendentes no total (impede encher a tabela por quem não tem login).

create table if not exists tv_devices (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid references clinics(id) on delete cascade, -- nulo = ainda não pareada
  name text not null default 'TV' check (char_length(btrim(name)) between 1 and 40),
  code text,
  code_expires_at timestamptz,
  secret_hash text not null check (secret_hash ~ '^[0-9a-f]{64}$'),
  claimed_at timestamptz,
  claimed_by uuid,
  last_seen_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists tv_devices_code_uq on tv_devices (code) where code is not null;
create index if not exists tv_devices_clinic_idx on tv_devices (clinic_id);

create table if not exists tv_calls (
  clinic_id uuid not null references clinics(id) on delete cascade,
  call_id text not null check (char_length(call_id) between 1 and 64),
  seq integer not null check (seq between 1 and 100000),
  label text not null check (char_length(btrim(label)) between 1 and 60),
  place text check (place is null or char_length(place) <= 60),
  at timestamptz not null default now(),
  primary key (clinic_id, call_id)
);

create table if not exists tv_claim_failures (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index if not exists tv_claim_failures_idx on tv_claim_failures (user_id, at);

alter table tv_devices enable row level security;
alter table tv_calls enable row level security;
alter table tv_claim_failures enable row level security; -- sem policy: só as funções (security definer) acessam

revoke all on tv_devices, tv_calls, tv_claim_failures from anon, authenticated;
grant select on tv_devices, tv_calls to authenticated;

do $$
declare t text;
begin
  foreach t in array array['tv_devices', 'tv_calls'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_read') then
      -- dono e recepção veem (a lista de TVs e as chamadas); o código pendente só existe com clinic_id nulo, que ninguém enxerga
      execute format('create policy %I on %I for select using (has_role(clinic_id, array[''owner'', ''receptionist'']))', t || '_read', t);
    end if;
  end loop;
end $$;

-- ---------- TV (anon) ----------

create or replace function tv_request(p_secret_hash text)
returns table (device_id uuid, code text, expires_at timestamptz)
language plpgsql security definer set search_path = public, extensions as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea; c text; i int; tries int := 0; new_id uuid; exp timestamptz := now() + interval '10 minutes';
begin
  if p_secret_hash is null or p_secret_hash !~ '^[0-9a-f]{64}$' then raise exception 'Pedido inválido.'; end if;
  delete from tv_devices where clinic_id is null and code_expires_at < now() - interval '1 hour';
  if (select count(*) from tv_devices where clinic_id is null and code_expires_at > now()) >= 500 then
    raise exception 'Muitas TVs aguardando pareamento. Tente em instantes.';
  end if;
  loop
    bytes := gen_random_bytes(8); c := '';
    for i in 0..7 loop c := c || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1); end loop;
    begin
      insert into tv_devices (code, code_expires_at, secret_hash) values (c, exp, p_secret_hash) returning id into new_id;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries >= 5 then raise exception 'Não foi possível gerar o código. Tente de novo.'; end if;
    end;
  end loop;
  return query select new_id, c, exp;
end $$;

create or replace function tv_poll(p_device uuid, p_secret text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare d tv_devices%rowtype;
begin
  if p_device is null or p_secret is null or char_length(p_secret) not between 16 and 200 then return jsonb_build_object('status', 'unknown'); end if;
  select * into d from tv_devices where id = p_device and secret_hash = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex');
  if not found then return jsonb_build_object('status', 'unknown'); end if;
  if d.revoked_at is not null then return jsonb_build_object('status', 'revoked'); end if;
  if d.clinic_id is null then
    if d.code_expires_at < now() then return jsonb_build_object('status', 'expired'); end if;
    return jsonb_build_object('status', 'pending', 'code', d.code, 'expires_at', d.code_expires_at);
  end if;
  if d.last_seen_at is null or d.last_seen_at < now() - interval '20 seconds' then
    update tv_devices set last_seen_at = now() where id = d.id;
  end if;
  delete from tv_calls where clinic_id = d.clinic_id and at < now() - interval '2 hours';
  return jsonb_build_object('status', 'paired', 'name', d.name, 'calls', coalesce((
    select jsonb_agg(jsonb_build_object('id', t.call_id, 'seq', t.seq, 'label', t.label, 'place', t.place, 'at', t.at) order by t.at desc)
    from (select * from tv_calls where clinic_id = d.clinic_id order by at desc limit 6) t), '[]'::jsonb));
end $$;

-- ---------- recepção (logada) ----------

-- Devolve o id da TV pareada, ou nulo se o código não vale (sem dizer o porquê).
create or replace function tv_claim(p_clinic uuid, p_code text, p_name text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare norm text; dev uuid;
begin
  if auth.uid() is null or not has_role(p_clinic, array['owner', 'receptionist']) or not can_write(p_clinic) then
    raise exception 'Sem permissão para parear TV.';
  end if;
  if (select count(*) from tv_claim_failures where user_id = auth.uid() and at > now() - interval '10 minutes') >= 10 then
    raise exception 'Muitas tentativas. Aguarde alguns minutos.';
  end if;
  if (select count(*) from tv_devices where clinic_id = p_clinic and revoked_at is null) >= 5 then
    raise exception 'Limite de 5 TVs pareadas. Desconecte uma antes.';
  end if;
  norm := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  update tv_devices set clinic_id = p_clinic, name = coalesce(nullif(btrim(left(p_name, 40)), ''), 'TV'), claimed_at = now(), claimed_by = auth.uid(), code = null, code_expires_at = null
   where code = norm and clinic_id is null and code_expires_at > now() and revoked_at is null
   returning id into dev;
  if dev is null then insert into tv_claim_failures (user_id) values (auth.uid()); delete from tv_claim_failures where at < now() - interval '1 day'; end if;
  return dev;
end $$;

create or replace function tv_revoke(p_device uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  select clinic_id into c from tv_devices where id = p_device;
  if c is null or not has_role(c, array['owner', 'receptionist']) then raise exception 'Sem permissão.'; end if;
  update tv_devices set revoked_at = now() where id = p_device;
end $$;

create or replace function tv_publish(p_clinic uuid, p_call_id text, p_seq integer, p_label text, p_place text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not has_role(p_clinic, array['owner', 'receptionist']) or not can_write(p_clinic) then
    raise exception 'Sem permissão para chamar pacientes.';
  end if;
  insert into tv_calls (clinic_id, call_id, seq, label, place, at)
  values (p_clinic, left(p_call_id, 64), p_seq, left(btrim(p_label), 60), nullif(left(btrim(coalesce(p_place, '')), 60), ''), now())
  on conflict (clinic_id, call_id) do update set seq = excluded.seq, label = excluded.label, place = excluded.place, at = now();
  delete from tv_calls where clinic_id = p_clinic and (clinic_id, call_id) not in (select clinic_id, call_id from tv_calls where clinic_id = p_clinic order by at desc limit 20);
end $$;

create or replace function tv_clear(p_clinic uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not has_role(p_clinic, array['owner', 'receptionist']) or not can_write(p_clinic) then raise exception 'Sem permissão.'; end if;
  delete from tv_calls where clinic_id = p_clinic;
end $$;

revoke all on function tv_request(text), tv_poll(uuid, text), tv_claim(uuid, text, text), tv_revoke(uuid), tv_publish(uuid, text, integer, text, text), tv_clear(uuid) from public;
grant execute on function tv_request(text), tv_poll(uuid, text) to anon, authenticated;
grant execute on function tv_claim(uuid, text, text), tv_revoke(uuid), tv_publish(uuid, text, integer, text, text), tv_clear(uuid) to authenticated;
