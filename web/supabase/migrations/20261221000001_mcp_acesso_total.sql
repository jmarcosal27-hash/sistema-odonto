-- MCP com acesso total: escopos de ESCRITA por área e auditoria de alterações.
-- Idempotente (pode rodar de novo). Não apaga dados. NÃO aplicado automaticamente: revise e rode no Supabase.
--
-- 1) mcp_tokens.scopes passa a aceitar também os escopos de escrita
--    (agenda:write, pacientes:write, clinico:write, financeiro:write, catalogo:write, config:write, equipe:write).
--    A check inline original não tem nome fixo garantido: procura qualquer check de mcp_tokens que cite escopos e a recria com nome estável.
-- 2) mcp_audit_log ganha is_write (limite de taxa menor para escritas) e target_ids (ids afetados, NUNCA valores de pacientes).
-- Tokens já criados continuam válidos (só tinham escopos de leitura). A trigger mcp_tokens_guard segue impedindo
-- que sessão de usuário mude escopos de um token existente: ampliar acesso exige gerar um token novo.

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'mcp_tokens'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%agenda:read%'
  loop
    execute format('alter table mcp_tokens drop constraint %I', c.conname);
  end loop;
end $$;

alter table mcp_tokens drop constraint if exists mcp_tokens_scopes_check;
alter table mcp_tokens add constraint mcp_tokens_scopes_check check (
  cardinality(scopes) >= 1 and scopes <@ array[
    'agenda:read','pacientes:read','financeiro:read','procedimentos:read','clinico:read','sensivel:read',
    'agenda:write','pacientes:write','clinico:write','financeiro:write','catalogo:write','config:write','equipe:write'
  ]
);

alter table mcp_audit_log add column if not exists is_write boolean not null default false;
alter table mcp_audit_log add column if not exists target_ids text[] not null default '{}';
create index if not exists mcp_audit_writes_idx on mcp_audit_log (token_id, created_at desc) where is_write;
