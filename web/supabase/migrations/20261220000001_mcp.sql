-- Servidor MCP (somente leitura): tokens de acesso por clínica + log de auditoria.
-- Segurança: o token em texto nunca é guardado (só SHA-256). Só o DONO da clínica gerencia.
-- O servidor MCP acessa o banco com a service role (ignora RLS) e filtra sempre pela clínica do token.
-- NÃO aplicado automaticamente: revise e rode no Supabase.

create table if not exists mcp_tokens (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  token_prefix text not null check (char_length(token_prefix) <= 16),
  scopes text[] not null default array['agenda:read','pacientes:read','procedimentos:read']
    check (scopes <@ array['agenda:read','pacientes:read','financeiro:read','procedimentos:read','clinico:read','sensivel:read'] and cardinality(scopes) >= 1),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (expires_at > created_at and expires_at <= created_at + interval '366 days')
);
create index if not exists mcp_tokens_clinic_idx on mcp_tokens (clinic_id, created_at desc);

create table if not exists mcp_audit_log (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  token_id uuid references mcp_tokens(id) on delete set null,
  method text not null check (char_length(method) <= 60),
  tool text check (tool is null or char_length(tool) <= 60),
  status text not null check (status in ('ok','error','denied','rate_limited')),
  error_code integer,
  duration_ms integer,
  arg_keys text[] not null default '{}',   -- só os NOMES dos argumentos, nunca os valores (evita dado de paciente no log)
  ip text check (ip is null or char_length(ip) <= 64),
  created_at timestamptz not null default now()
);
create index if not exists mcp_audit_token_idx on mcp_audit_log (token_id, created_at desc);
create index if not exists mcp_audit_clinic_idx on mcp_audit_log (clinic_id, created_at desc);

-- Sessão de usuário (dono) só pode REVOGAR; hash, escopos, clínica e validade são imutáveis.
-- A service role (auth.uid() nulo) atualiza last_used_at.
create or replace function mcp_tokens_guard() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and (
    new.clinic_id is distinct from old.clinic_id or new.token_hash is distinct from old.token_hash or new.token_prefix is distinct from old.token_prefix
    or new.scopes is distinct from old.scopes or new.expires_at is distinct from old.expires_at or new.name is distinct from old.name
    or new.created_at is distinct from old.created_at or new.created_by is distinct from old.created_by or new.last_used_at is distinct from old.last_used_at
    or (old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at)
  ) then
    raise exception 'Token MCP: só é permitido revogar.';
  end if;
  return new;
end $$;
drop trigger if exists mcp_tokens_guard on mcp_tokens;
create trigger mcp_tokens_guard before update on mcp_tokens for each row execute function mcp_tokens_guard();

alter table mcp_tokens enable row level security;
create policy mcp_tokens_owner_read on mcp_tokens for select using (has_role(clinic_id, array['owner']));
create policy mcp_tokens_owner_insert on mcp_tokens for insert with check (has_role(clinic_id, array['owner']) and clinic_active(clinic_id));
create policy mcp_tokens_owner_update on mcp_tokens for update using (has_role(clinic_id, array['owner'])) with check (has_role(clinic_id, array['owner']));
-- sem policy de delete: tokens ficam (revogados) para a trilha de auditoria

alter table mcp_audit_log enable row level security;
create policy mcp_audit_owner_read on mcp_audit_log for select using (has_role(clinic_id, array['owner']));
-- sem policy de insert/update/delete: só a service role grava; ninguém edita o log.
