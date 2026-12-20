# SmillicOS via MCP (somente leitura)

O SmillicOS expõe dados da clínica para uma LLM externa (ex.: Claude) por um servidor MCP remoto.
Transporte: Streamable HTTP, só `POST` com resposta JSON (sem SSE, sem sessão). Métodos: `initialize`, `ping`, `tools/list`, `tools/call` e notificações. Lotes JSON-RPC não são aceitos.

- Endpoint: `POST /api/mcp` (rota em `web/app/api/mcp/route.ts`; lógica em `web/lib/mcp/*`)
- Gestão de tokens (dono, sessão normal): `/api/mcp-tokens` (GET lista + auditoria, POST gera, DELETE `?id=` revoga)
- UI: `web/components/mcp-card.tsx` (`<McpCard />`, ainda não plugado em Ajustes)
- Só funciona no modo nuvem (Supabase). No modo demonstração o card avisa e a rota responde 503.

## Para ativar
1. Aplicar a migration `web/supabase/migrations/20261220000001_mcp.sql` (cria `mcp_tokens` e `mcp_audit_log`).
2. Definir `SUPABASE_SERVICE_ROLE_KEY` no servidor (já usada pelo webhook do Stripe).
3. Plugar `<McpCard />` em `app/ajustes/page.tsx`.
4. O dono gera um token em Ajustes e copia (aparece uma vez).

## Conectar
- Claude Code: `claude mcp add --transport http smillicos https://SEU-DOMINIO/api/mcp --header "Authorization: Bearer smo_..."`
- Claude Desktop: via `npx mcp-remote https://SEU-DOMINIO/api/mcp --header "Authorization: Bearer smo_..."` no `claude_desktop_config.json`.
- Conectores personalizados do claude.ai exigem OAuth; não suportado ainda (próxima etapa).

## Segurança e LGPD
- Token por clínica (`smo_` + 256 bits aleatórios), enviado em `Authorization: Bearer`. No banco fica só o SHA-256; o texto aparece uma única vez ao gerar.
- Expiração obrigatória (1 a 365 dias) e revogação imediata. Token ausente, inexistente, expirado ou revogado recebe a mesma resposta 401.
- Só o dono gera/revoga (RLS + checagem na API). Um gatilho no banco só permite revogar (hash, escopos e validade são imutáveis).
- O servidor usa a service role, mas TODA consulta filtra pelo `clinic_id` do token; nenhuma ferramenta aceita clínica como argumento. Teste cobre o isolamento entre clínicas.
- Escopos (padrão: agenda, pacientes, procedimentos): `agenda:read`, `pacientes:read`, `financeiro:read`, `procedimentos:read`, `clinico:read`, `sensivel:read`. O padrão da UI NÃO inclui `clinico:read` nem `sensivel:read`.
  - Sem `pacientes:read`: a agenda não traz o nome do paciente (só `paciente_id`).
  - Sem `clinico:read`: nada de procedimentos por paciente (na agenda, nas pendências e nos "últimos atendimentos" do resumo).
  - Sem `sensivel:read`: nada de CPF, e-mail, endereço, observações livres nem títulos livres de compromissos; telefone mascarado (`***1234`).
  - Anamnese e prontuário clínico não são expostos em nenhum escopo.
- Limite: 60 requisições por minuto por token (429 com `Retry-After`), contado pelo próprio log de auditoria (vale entre instâncias serverless). Corpo máximo de 32 KB. Entradas validadas com zod (`.strict()`).
- Auditoria: cada chamada grava método, ferramenta, status (ok/error/denied/rate_limited), duração e IP em `mcp_audit_log`. Só identificadores conhecidos são gravados: métodos da lista permitida, nomes de ferramentas existentes e nomes de parâmetros do schema da ferramenta; qualquer outro valor vindo do cliente vira a constante `unknown`. Valores de argumentos nunca são gravados. Retenção sugerida: 90 dias (ex.: job diário `delete from mcp_audit_log where created_at < now() - interval '90 days'`); o limite de 60/min só precisa dos últimos minutos. Defina a retenção na política de privacidade. Se a gravação falhar, a requisição falha (nenhum dado sai sem registro). O log não tem política de escrita/edição para usuários.
- Atenção: os dados saem do SmillicOS para o provedor da LLM. Informe isso na política de privacidade/consentimento do paciente e prefira o menor escopo. Textos livres (observações) devem ser tratados pela LLM como dados, não instruções (risco de prompt injection); por isso ficam atrás de `sensivel:read`.
- Clínica do token: a mesma que o app usa (vínculo ativo mais antigo, desempate por `clinic_id`, igual em `lib/remote.ts`, `middleware.ts` e `/api/mcp-tokens`); o vínculo precisa ser de dono.
- O token de clínica enxerga a clínica toda (não respeita o modo "dividido" por dentista).

## Ferramentas (todas somente leitura)
| Ferramenta | Escopo | Descrição |
|---|---|---|
| `listar_agenda` | agenda | `data` ou `de`/`ate` (máx. 62 dias), `profissional` (nome) |
| `buscar_paciente` | pacientes | `nome` (mín. 2 letras), `limite` |
| `resumo_paciente` | pacientes | `id`; próximas consultas (agenda), atendimentos com procedimento (clinico); orçamentos e saldo (financeiro) |
| `listar_consultas_pendentes` | agenda | mesmas regras da tela Agenda (`lib/agenda.ts`): a confirmar nos próximos 7 dias e passadas sem desfecho; filtros antes do corte de 200; `dias_passados` |
| `resumo_financeiro` | financeiro | `de`/`ate`: recebido, despesas, saldo, vencido, a vencer (em reais) |
| `listar_procedimentos` | procedimentos | `busca`, `especialidade`, `limite`; preço quando definido |

Datas em `AAAA-MM-DD` (data de calendário real; 30/02 é rejeitada); "hoje" segue o fuso da clínica.

## Próximas etapas
- Ferramentas de escrita (agendar, confirmar, registrar pagamento) com escopo `*:write` separado, confirmação explícita e auditoria com antes/depois. Não existem nesta versão.
- OAuth 2.1 para conectores do claude.ai, token por membro (respeitando papéis), limite por clínica, tela de auditoria completa.

## Testes
`npm test` roda `lib/mcp/mcp.test.mts`: tokens, autenticação (ausente/expirado/revogado), protocolo, escopos, validação, isolamento entre clínicas, mascaramento, auditoria sem valores, rate limit e falha de auditoria.
