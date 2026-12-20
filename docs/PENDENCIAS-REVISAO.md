# Pendências da revisão externa (não corrigidas nesta rodada)

Itens apontados pelo revisor e deliberadamente adiados. Cada um traz a correção sugerida.

1. **Financeiro por RLS** (`lib/mcp/supabase-store.ts`): o MCP usa service role e filtra por `clinic_id`, ignorando a RLS e o papel financeiro/dividido. Sugestão: token por membro (papel respeitado) ou views/RPCs `security invoker` que reproduzam as regras de `can_see_patient` e de papel; ao menos um teste de paridade.
2. **Transação atômica** (`lib/remote.ts`, salvar agendamento + evento + lista de espera + visita): hoje são várias escritas em sequência. Sugestão: RPC SQL (`security invoker`) que faça tudo em uma transação.
3. **Totais em SQL** (`finance`, `patientOpenBalance`): somas feitas no Node sobre até 2000 linhas. Sugestão: RPC com `sum()`/`count()` agrupados, sem limite de linhas.
4. **Paginação de tokens** (`GET /api/mcp-tokens`): limite fixo de 50 tokens e 15 eventos de auditoria. Sugestão: cursor por `created_at, id` e tela de auditoria paginada com filtros.
