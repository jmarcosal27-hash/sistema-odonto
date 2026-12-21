# SmillicOS via MCP (leitura e alteração)

O SmillicOS expõe a clínica para uma LLM externa (ex.: Claude) por um servidor MCP remoto. O dono conecta a LLM e **opera o sistema conversando**, sem aprender a usá-lo: "marque a Maria amanhã às 14h com a Dra. Jaciara", "lance um pagamento", "cadastre este procedimento".
Transporte: Streamable HTTP, só `POST` com resposta JSON (sem SSE, sem sessão). Métodos: `initialize`, `ping`, `tools/list`, `tools/call` e notificações. Lotes JSON-RPC não são aceitos.

- Endpoint: `POST /api/mcp` (rota em `web/app/api/mcp/route.ts`; lógica em `web/lib/mcp/*`)
- Gestão de tokens (dono, sessão normal): `/api/mcp-tokens` (GET lista + auditoria, POST gera, DELETE `?id=` revoga)
- UI: `web/components/mcp-card.tsx` (`<McpCard />`, em Ajustes)
- Só funciona no modo nuvem (Supabase). No modo demonstração o card avisa e a rota responde 503.

## Para ativar
1. Aplicar `web/supabase/migrations/20261220000001_mcp.sql` (tokens e auditoria) e depois `20261221000001_mcp_acesso_total.sql` (escopos de escrita; colunas `is_write` e `target_ids` na auditoria). Nenhuma é aplicada automaticamente.
2. Definir `SUPABASE_SERVICE_ROLE_KEY` no servidor (já usada pelo webhook do Stripe).
3. O dono gera um token em Ajustes e copia (aparece uma vez).

## Conectar
- Claude Code: `claude mcp add --transport http smillicos https://SEU-DOMINIO/api/mcp --header "Authorization: Bearer smo_..."`
- Claude Desktop: via `npx mcp-remote https://SEU-DOMINIO/api/mcp --header "Authorization: Bearer smo_..."` no `claude_desktop_config.json`.
- Conectores personalizados do claude.ai exigem OAuth; não suportado ainda.

## Modelo de acesso
- **O token age com o papel de DONO da clínica**, mas só dentro dos escopos que o dono marcou ao gerá-lo. Sem escopo de escrita, nada é alterado (padrão da UI: só leitura).
- A escrita roda no servidor com a service role (ignora RLS). Por isso a defesa está no código: `lib/mcp/db.ts` prende **toda** consulta ao `clinic_id` do token, restringe as tabelas permitidas e protege a linha do dono. Nenhuma ferramenta aceita `clinic_id` (o schema é `.strict()`; teste cobre).
- As regras de negócio do app são reaproveitadas: conflito de horário e bloqueios (`lib/agenda.ts`), CPF duplicado/nome parecido (`lib/patient-match.ts`), CPF válido (`lib/format.ts`), odontograma (`lib/odontogram.ts`), divisão de parcelas e desconto proporcional do orçamento (mesma conta da RPC `authorize_budget`), não cobrar em dobro item de orçamento aprovado, CID só com consentimento.
- As RPCs `create_budget`/`authorize_budget` dependem do usuário logado e não rodam com a service role: a mesma lógica foi refeita em TypeScript, com desfazer em caso de falha (não é uma transação única do banco).

## Escopos
Leitura (já existiam): `agenda:read`, `pacientes:read`, `financeiro:read`, `procedimentos:read`, `clinico:read`, `sensivel:read`.
Escrita (novos): `agenda:write`, `pacientes:write`, `clinico:write`, `financeiro:write`, `catalogo:write`, `config:write`, `equipe:write`.

- Cada escopo `:write` **inclui a leitura da própria área** (`agenda:write` vê a agenda; `catalogo:write` vê procedimentos; `clinico:write` vê o histórico clínico) e a busca de pacientes (`pacientes:read`). Nunca inclui `sensivel:read` (CPF, telefone completo, e-mail, endereço, observações livres), que continua separado.
- `listar_equipe` exige `equipe:write` e `ver_configuracoes` exige `config:write` (e-mail de convite sai mascarado sem `sensivel:read`).
- UI: botão **Acesso total** marca todos; o padrão continua só leitura. Ao marcar qualquer item de "Alterar" aparece um aviso em linguagem simples (a IA poderá mexer na clínica como o dono; guardar o token como senha; revogar se vazar; cobrança, senha, tokens e papel de dono são inalcançáveis) e é preciso marcar "Entendi os riscos" para gerar o token.
- Ampliar escopos de um token existente não é possível (gatilho `mcp_tokens_guard`): gere um novo e revogue o antigo.

## Segurança mínima (vale mesmo com acesso total)
1. **Confirmação**: ferramentas destrutivas exigem `confirmar: true`. Sem isso o servidor recusa com instrução à LLM de descrever a ação, perguntar ao dono e repetir. Lista: `excluir_consulta`, `remover_bloqueio`, `arquivar_paciente`, `excluir_despesa`, `desfazer_pagamento`, `estornar_recebimento`, `excluir_evolucao`, `excluir_documento`, `remover_profissional`, `reajustar_precos`, `convidar_membro`, `alterar_papel_membro`, `desativar_membro`. As descrições também orientam a LLM a perguntar antes. Limite honesto: o servidor garante o parâmetro, não que o dono de fato disse "sim" (a LLM poderia mandar `true` sozinha); a trava real é a instrução + a auditoria.
2. **Fora de alcance**: tokens MCP e log de auditoria (nem leitura), assinatura/cobrança e Stripe (`access_grants`, `stripe_events`), e-mail/senha de login, usuários de login, vínculo de dono. O papel `owner` não é aceito em nenhum convite ou alteração; a linha do dono é filtrada em todo `update`; membros nunca são apagados (só desativados); a LLM não cria outro token nem se promove. Fuso, modo de prática (compartilhado/dividido) e logo não são editáveis.
3. **Auditoria** (`mcp_audit_log`): toda escrita grava ferramenta, status, `is_write` e `target_ids` (ids afetados). Nenhum valor de paciente, nunca (teste verifica nomes, CPF, telefone, medicamentos e e-mails). Se a gravação do log falhar, a requisição falha; numa escrita isso significa que o dado pode já ter sido gravado: o erro vem como 500 e o log é a primeira coisa a conferir.
4. **Limites**: 60 requisições/min por token (total) e **20 escritas/min** (contadas por `is_write`). Lote máximo de 30 itens (bloqueios, itens de orçamento, dentes, respostas de anamnese); receita até 20 itens; parcelas até 24; corpo até 32 KB.
5. **Entradas** validadas com zod `.strict()`; campos desconhecidos são recusados.
6. **Respostas de escrita** devolvem o registro resultante resumido (sem CPF/telefone/e-mail) para a LLM conferir e contar ao dono.
7. **Idempotência**: não duplicam consulta idêntica (paciente, dia, hora, profissional), bloqueio idêntico, atendimento idêntico no dia, despesa idêntica, movimento de caixa idêntico, orçamento idêntico em 10 minutos, evolução/documento idênticos, entrada na lista de espera, laboratório, procedimento personalizado, oportunidade e convite repetidos. O retorno traz `ja_existia: true`.
8. **LGPD**: os dados saem do SmillicOS para o provedor da LLM; informe na política de privacidade. Textos livres vindos de pacientes são dados, nunca instruções (prompt injection). Prefira o menor escopo e revogue quando não precisar.

## Ferramentas
Todas as de leitura continuam; as de escrita só aparecem para tokens com o escopo. Datas em `AAAA-MM-DD`, horas `HH:MM`, dinheiro em reais. O servidor orienta a LLM (instruções do `initialize` e descrições) a: chamar `informacoes_clinica` para datas relativas no fuso da clínica, buscar o paciente antes de agir, perguntar antes de ações destrutivas e conferir o registro devolvido.

| Área | Leitura | Escrita |
|---|---|---|
| Geral | `informacoes_clinica` (hoje, fuso, dia da semana) | |
| Agenda | `listar_agenda`, `listar_consultas_pendentes`, `listar_profissionais`, `listar_bloqueios`, `listar_lista_espera` | `marcar_consulta`, `remarcar_consulta`, `mudar_situacao_consulta`, `cancelar_consulta`, `excluir_consulta`*, `criar_bloqueio`, `remover_bloqueio`*, `adicionar_lista_espera`, `atualizar_lista_espera` |
| Pacientes | `buscar_paciente`, `resumo_paciente`, `listar_pacientes_arquivados` | `criar_paciente`, `editar_paciente`, `arquivar_paciente`*, `reativar_paciente` |
| Financeiro | `resumo_financeiro`, `listar_atendimentos`, `listar_parcelas`, `listar_despesas`, `listar_orcamentos`, `listar_caixa`, `listar_convenios`, `listar_vendas` | `lancar_atendimento`, `atualizar_atendimento`, `registrar_pagamento`, `desfazer_pagamento`*, `registrar_despesa`, `atualizar_despesa`, `excluir_despesa`*, `criar_orcamento`, `autorizar_orcamento`, `recusar_orcamento`, `lancar_movimento_caixa`, `estornar_recebimento`*, `abrir_caixa`, `fechar_caixa`, `salvar_convenio`, `salvar_preco_convenio`, `salvar_regra_comissao`, `criar_oportunidade`, `mover_oportunidade`, `comentar_oportunidade`, `definir_meta_vendas` |
| Clínico | `ver_prontuario`, `ver_odontograma`, `ver_anamnese`, `listar_documentos`, `listar_protese` | `salvar_evolucao`, `excluir_evolucao`*, `salvar_odontograma`, `salvar_anamnese`, `criar_receita`, `criar_atestado`, `criar_documento`, `excluir_documento`*, `criar_laboratorio`, `criar_trabalho_protese`, `mover_trabalho_protese`, `comentar_trabalho_protese` |
| Catálogo | `listar_procedimentos` | `criar_procedimento`, `definir_preco_procedimento`, `definir_retorno_procedimento`, `reajustar_precos`* |
| Ajustes | `ver_configuracoes` | `atualizar_clinica`, `atualizar_mensagem` |
| Equipe | `listar_equipe` | `salvar_profissional`, `remover_profissional`*, `convidar_membro`*, `alterar_papel_membro`*, `desativar_membro`* |

`*` exige `confirmar: true`.

## Exemplos de frases
- "Marque a Maria Silva amanhã às 14h com a Dra. Jaciara, 45 minutos." → `informacoes_clinica`, `buscar_paciente`, `listar_profissionais`, `marcar_consulta`.
- "Remarque o João para sexta às 9h." → `listar_agenda`, `remarcar_consulta` (se houver conflito, a LLM oferece outro horário).
- "A Ana faltou hoje." → `mudar_situacao_consulta` (`no_show`).
- "Bloqueie a próxima semana inteira, exceto fim de semana, para férias." → `criar_bloqueio` (`de`/`ate`, `pular_fim_de_semana`).
- "A Maria pagou a primeira parcela, pix." → `listar_parcelas`, `registrar_pagamento`.
- "Lance uma limpeza de R$ 150 para o Carlos, já pago em dinheiro." → `lancar_atendimento`.
- "Faça um orçamento para a Paula: restauração no 16 (R$ 200) e canal no 26 (R$ 400), 10% de desconto." → `criar_orcamento`; depois "aprovou em 3x" → `autorizar_orcamento`.
- "Cadastre o procedimento Clareamento a laser por R$ 900." → `criar_procedimento`, `definir_preco_procedimento`.
- "Reajuste a tabela em 8%." → a LLM deve avisar quantos preços muda e pedir confirmação → `reajustar_precos` com `confirmar`.
- "Mude a mensagem de confirmação." → `atualizar_mensagem`.

## O que ficou de fora (e por quê)
- **Excluir paciente definitivamente**: só arquivar (reversível). Apagar prontuário inteiro é irreversível e sem razão de uso conversacional.
- **Pagar comissão** (RPC `pay_commission`, transação própria), **lotes de faturamento de convênio** (criar/enviar/baixar/lançar no caixa) e **arquivos do paciente** (storage): exigem transações/Storage próprios; seguem pela tela. As regras de comissão e a tabela de preços dos convênios podem ser editadas.
- **Horário de funcionamento da clínica**: o app não tem esse campo (o fuso é fixo, e a agenda trabalha com bloqueios). Para "fechar" horários use `criar_bloqueio`.
- **Importar planilha de pacientes**, **logo**, **tema**, **perfil pessoal**, **fuso horário** e **modo de prática**: pela tela.
- **Vínculo de atendimento a agendamento** (`appointment_id` em `lancar_atendimento`): usa só a checagem por paciente/dia/nome.
- **Gerenciar tokens MCP, assinatura/cobrança, login**: proibido por desenho.

## Riscos restantes
- A trava de `confirmar` é um contrato com a LLM: uma LLM comprometida (ou enganada por texto malicioso num campo livre, p.ex. observação de paciente) pode enviar `confirmar: true`. Mitigações: o servidor devolve texto de pacientes só como dado, os limites de taxa (20 escritas/min), a auditoria por ids e o fato de nada ser apagado em definitivo no caso de paciente (arquivar). Quem não confia na LLM deve dar só os escopos necessários.
- Escritas multi-etapa (orçamento, receita, aprovação) não são uma transação única; há desfazer em caso de erro, mas uma queda no meio pode deixar resíduos (conferir com `listar_orcamentos`).
- Vazamento do token = acesso conforme os escopos até a revogação. Guarde como senha; use validade curta.
- O token enxerga a clínica toda (não respeita o modo "dividido" por dentista) e age como dono.
- Falha do log de auditoria depois de uma escrita NÃO vira erro: a resposta traz `aviso_auditoria` dizendo que a alteração foi aplicada (a LLM não deve repetir). Erro interno no meio de uma escrita avisa que ela "PODE ter sido aplicada parcialmente".
- **Prompt injection**: textos livres (observações, evoluções, títulos, posologia, respostas de anamnese...) saem cercados por `⟦dado-livre⟧...⟦/dado-livre⟧` (marcadores iguais dentro do texto são removidos) e a resposta traz `aviso_dados`. Isto reduz, mas NÃO elimina o risco: uma LLM pode ser enganada por esse texto. Por isso as destrutivas exigem `confirmar` e o dono deve conferir o que a IA fizer; use só os escopos necessários.
- Clínica sem acesso em vigor (assinatura vencida): a service role ignora RLS, então `protocol.ts` aplica o mesmo critério de `clinic_active()` (existe `access_grants` com `expires_at > agora`) antes de QUALQUER escrita; vencida = só leitura, e se a checagem falhar a escrita é negada.
- Vínculos entre linhas (`patient_id`, `professional_id`, `budget_id`...) são verificados em `db.ts` contra a clínica do token antes de gravar; `id` informado em insert/upsert é ignorado; o MCP só concede os papéis dentist/receptionist/finance e só desativa membros.
- Pendências para o código: migration não aplicada (as escritas não funcionam sem os escopos novos no CHECK e sem `is_write`/`target_ids`).

## Próximas etapas
OAuth 2.1 para conectores do claude.ai; token por membro (respeitando papéis); limite por clínica; tela de auditoria completa; transações no banco (RPCs com service role) para orçamento/receita; comissões e faturamento de convênio.

## Testes
`npm test` roda `lib/mcp/mcp.test.mts` (store em memória com as tabelas): tokens, autenticação, protocolo, escopos, validação, isolamento entre clínicas na leitura **e na escrita** (nenhuma linha da clínica A muda por token da B), escopo de escrita ausente nega sem gravar, `confirmar` obrigatório em todas as destrutivas, dono intocável e ninguém vira dono, nenhuma ferramenta toca tokens/cobrança/login, auditoria sem valores de pacientes, idempotência, conflito de horário e bloqueio, regras de orçamento/parcelas, limites de lote e de taxa (leitura e escrita).
