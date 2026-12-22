-- Reforço: no Supabase o papel anon recebe EXECUTE por padrão, e "revoke ... from public" não o tira.
-- Estas funções só servem a quem está logado (e já recusam o anônimo por dentro); aqui o anônimo nem consegue chamá-las.
-- Fica de fora de propósito: tv_request, tv_poll, online_public, online_busy, online_book (as únicas públicas).
-- JÁ APLICADA em produção em 2026-12-22 (junto com as migrations 20261222000001 a 20261227000001).
revoke execute on function tv_claim(uuid, text, text), tv_revoke(uuid), tv_publish(uuid, text, integer, text, text), tv_clear(uuid), inventory_move(uuid, text, integer, text) from anon;
revoke execute on function confirmation_jobs_guard(), confirmation_jobs_invalidate(), log_appointment_reschedule(), online_settings_guard() from anon, authenticated;
