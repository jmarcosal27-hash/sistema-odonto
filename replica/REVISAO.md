# Revisão das melhorias da agenda (branch `melhorias-agenda`)

Base: `05fd177` (master). **Nada foi enviado (`git push`), nada foi publicado e nenhuma migration foi aplicada no Supabase.**
Cada pacote (WP) é um commit; para desfazer um pacote use `git revert <hash>` (do mais novo para o mais antigo, pois alguns dependem dos anteriores).

Como revisar: `git log --oneline master..melhorias-agenda`, depois `git show <hash> --stat` e `git show <hash>`.
Como rodar: `cd web && npm install && npm run dev` (modo demonstração, sem login) e abra `/agenda`.

## Estado dos pacotes

| WP | Tema | Commit | Situação |
|---|---|---|---|
| 01+02 | Altura, barra única e grade elástica | `e4f2e8a` | feito |
| 03+04 | Cartões legíveis, painel enxuto, menu "Mais" | `e96293b` | feito |
| 05 | Faixa de dia inteiro (aniversários, sem horário) | `1ba4bfd` | feito |
| 06 | Expediente do profissional e disponibilidade | `ba67ac0` | feito (SQL não executado) |
| 07 | Salas e cadeiras | `f2a824e` | feito (SQL não executado) |
| 08 | Cor manual, série atômica, sessões | `781b351` | feito (SQL não executado; MCP não recebeu os campos novos) |
| 09 | Feriados e recessos | `749ef20` | feito (SQL não executado) |
| 10 | Visões Mês e Programação + URL | `b1324cc` | feito |
| 11 | Filtros avançados | `87bd34e` | feito (sem filtros no MCP) |
| 12 | Ponto de entrada único + lembrete e evento | `f5676a0` | feito (tela, local e nuvem; SQL não executado; sem MCP) |
| 13 | Painel de chamada (TV) | `930db2e` | **parcial**: só no mesmo navegador |
| 14 | Relatório de agendamentos | `85eca24` + `93c4a3f` | feito; remarcações contam a partir do início do registro (local e migration `20261224000001`) |
| 15 | Estoque | `66ca4fd` + `5aa3376` | feito (tela, local, nuvem, migration `20261224000002` não aplicada); acesso dono e dentista; sem MCP |
| 16 | Agendamento online | `0663059` | **só a regra** (sem rota pública, banco ou tela) |
| 17 | Confirmação automática | `d7fb3f2` + `fe945ba` | **só a base simulada** (sem tela, banco ou envio) |

**Como tratei os pacotes 13 a 17 (decisão minha, leia):** onde o pacote expõe dados na internet ou mexe em dinheiro/estoque real, entreguei **só a regra pura e testada** e deixei fora o que precisa de revisão de segurança ou de decisão sua. Isso evita uma tela "pela metade" que pareça funcionar sem garantia de banco.
- **13 Chamada:** a TV mostra "Maria S." (ou só a senha) e a sala; o conteúdo vem de um tipo que nem recebe CPF, telefone ou procedimento. Funciona na mesma instalação do navegador (abas conversam por `storage`). **Falta:** parear uma TV de outro aparelho (rota pública, token, migration, RLS). Isso exige revisão de segurança.
- **14 Relatório:** sem tabela de histórico, o sistema não sabe quantas vezes algo foi remarcado, então "Remarcações" mostra **indisponível** (nunca um número inventado). Para ter o número é preciso criar o histórico (migration + gatilho) e só vale daí em diante.
- **15 Estoque:** `lib/inventory.ts` (saldo por lote, validade, alertas, lote que vence primeiro, saída maior que saldo recusada). **Falta:** tela, tabelas, RLS, papel de acesso (você precisa dizer quem mexe no estoque) e trava no banco para duas retiradas ao mesmo tempo.
- **16 Online:** `lib/online-booking.ts` (horários livres, antecedência, expediente, feriado, conflito, validação do pedido, reenvio sem duplicar). **Falta:** rotas públicas, limite de requisições, reserva transacional no banco, tela de configuração. É o pacote de maior exposição: não ligue sem revisão.
- **17 Confirmação:** contrato + provedor **simulado** + planejamento testado. Nada de rede, nada de credencial. Sem tela nem fila gravada, para ninguém confundir simulação com mensagem real. Corrigi o comentário de `needsConfirmation` (dizia 2 dias; o padrão sempre foi 7, e mudei só o comentário para não alterar as contagens da tela).

Ordem sugerida agora: revisar tudo isto → aplicar e testar as migrations em banco de teste → decidir os acessos do estoque → só então pareamento da TV e agendamento online, cada um com revisão de segurança.

## Rodada extra (depois do pedido "segue com tudo")

- Histórico de remarcações (`93c4a3f`), estoque completo (`5aa3376`) e ferramenta MCP `relatorio_agenda` somente leitura (`f10b053`). Concluir lembrete na tela também entrou.
- **Decisão minha, estoque:** acesso só para dono e dentista (recepção e financeiro não). Mude em `web/lib/roles.ts` se preferir.
- `supabase/tests/estoque.sql` é só um **roteiro de cenários**, não um teste executável (não há Postgres aqui).
- **Continuam fora, de propósito:** pareamento da TV por outro aparelho, rotas e banco do agendamento online, tela e fila de confirmação por WhatsApp (exposição pública ou risco de confundir simulação com envio real; exigem revisão de segurança).
- **Continuam pendentes (menores):** vincular a sessão ao item do plano na tela, editar "só esta ocorrência" de uma série, MCP para lembretes/filtros, fuso da clínica.
- Roteiro de teste: `replica/TESTE-GUIADO.md`.

## Rodada Impeccable (crítica de design da /agenda)

Crítica salva em `web/.impeccable/critique/` (22/36, 30 achados, nenhum P0). Corrigido, um commit por pacote:

- `7cdbc62` pacote P1: contraste no tema escuro (F7) e dos dias do mini-calendário, estado vazio com orientação (F1), alvos de 44 px em toque (F4), uma data só no Dia em tela larga (F2).
- `dae4779` avançar situação em um toque na grade e na Programação + Desfazer em toda mudança de situação (F6, F13).
- `0eae85f` celular: seletor de data nativo, busca à mão, Bloquear só ícone (F5, F26, F28).
- `dc33041` faixa "agora na clínica" no Dia de hoje (F21), regra em `lib/agenda-now.ts` com teste.
- `9efc2a5` menu Mais sem itens repetidos, banner mais curto no celular (F23, F16).

- `a273997` barra em duas faixas, agrupar por sala, cancelados com botão, atalhos D/S/M/P, ordem do Tab, banner de uma linha.
- `11bdde1` polimento: eixo 09:00, vocabulário (Marcar chegada, Nova consulta, Fechar e receber), ícone na Programação, dicas nas abas, mini-calendário maior.
- Correção da reavaliação: data do cabeçalho errada ao navegar (regressão minha), "Marcar chegada" em compromisso pessoal, desfazer de 9 s.

Reavaliação: **26/36** (era 22/36). Abertos (ver snapshot em `web/.impeccable/critique/`): cromo do celular (grade começa ~620 px), avançar em cartão curto, pausa do desfazer, três buscas e painel misto, três rolagens aninhadas, atalhos só na legenda, Semana ainda corta texto, mini-calendário com 42 paradas de Tab, Mês sem situação, aba ativa só por fundo, somente leitura na grade. `npm run build` passou. A faixa "agora" só foi validada por teste unitário.

Rodada final (sem nova reavaliação): `f5d44a0` avançar em cartão curto, desfazer pausa ao passar o mouse, lista de atalhos; `a548849` contraste da data, aba ativa com contorno, "(N)" na Programação, ícone de calendário na data; `b04ce2e` abas numa linha no celular, painel lateral sem rolagem própria, situação no Mês; e o último commit: botão "+" no celular, modo somente leitura (acesso vencido), mini-calendário com uma parada de Tab, "Legenda e atalhos" recolhível, campos de 36 px. **Não resolvido:** Semana ainda corta texto em colunas estreitas (R10). Nenhuma verificação em aparelho de toque.

Terceira avaliação (26/36, igual): corrigidos depois dela F2 (grade abre na 1ª consulta do dia aberto), F1 parcial (banner de uma linha), abas do celular sem corte, F4 (Mês no celular com ícones de situação), F6 (botão "Cadastrar dentistas"), F9 (dica de rolagem da Semana), alvo de 44 px no "cancelado". Não feitos de propósito: F5 (painel já é recolhível e lembra a escolha), F8 (o formulário já avisa o conflito ao escolher o horário; a revisão não abriu o formulário). Commit `be8f595` e o seguinte.

**Confirmação automática (WP-17):** só base, **nada é enviado** (sem rede, sem credencial). Ajustes mostra uma prévia "Confirmação automática (simulação)" do que seria programado (consultas a confirmar, com telefone e autorização) e por que o resto ficaria de fora. Novo campo `contactAllowed` na ficha do paciente ("Autorizou confirmação por mensagem"; ausente = não autorizado). Migration `20261227000001_agenda_confirmacoes.sql` (NÃO aplicada): coluna `patients.contact_allowed`, `confirmation_settings` (só dono grava), `confirmation_jobs` (RLS dono/recepção, acesso vencido não cria, chave única de idempotência, gatilho recusa pessoal/outra clínica/sem autorização, remarcar → "superseded", cancelar → "cancelled"). Teste `web/supabase/tests/agenda_confirmacoes.sql` (NÃO executado). Não feito: gravar a fila no store/nuvem e rodar o planejamento (a prévia calcula na hora; sem fila gravada ninguém confunde simulação com envio).
**Agendamento online (WP-16):** página pública `/agendar/<endereço>` sem login. O visitante não lê tabela nenhuma: só 3 funções do banco (`online_public`, `online_busy`, `online_book`) que devolvem a oferta publicada, faixas ocupadas sem nome nem motivo, e reservam. A reserva é revalidada no banco (clínica ativa com acesso em vigor, profissional publicado, procedimento da lista, antecedência no fuso da clínica); expediente, feriado, bloqueio e choque de horário vêm do gatilho da agenda interna, com trava por profissional e dia (duas pessoas no mesmo horário: a segunda recebe "ocupado"). Mesmo token não duplica. Limites: 3 pedidos a confirmar por telefone e 40 pedidos/hora por clínica. Paciente: vincula só se telefone e nome batem com um único cadastro; senão cria cadastro marcado "conferir duplicidade". Migration `20261226000001_agendamento_online.sql` (NÃO aplicada) e teste `web/supabase/tests/agendamento_online.sql` (NÃO executado). Desvio do plano: sem rotas `/api/agendamento-online/*` (as funções do banco fazem o papel, sem chave privilegiada no servidor). Riscos conhecidos: o limite é por clínica e telefone, não por IP (alguém pode esgotar os 40/hora da clínica por uma hora); falta teste Playwright; WhatsApp/confirmação automática continua no WP-17.
**Pareamento da TV (outro aparelho):** `/painel-tv` pública (sem login) mostra um código de 8 símbolos; a recepção digita em Chamada → "TV em outro aparelho"; a TV consulta a cada 3 s e recebe só as chamadas públicas. Segurança: segredo só na TV (o banco guarda o SHA-256), código vale 10 min e uma vez, 10 erros bloqueiam o usuário por 10 min, máx. 5 TVs por clínica, TV não lê tabela nenhuma (só 2 funções), chamadas somem em 2 h. Migration `20261225000001_tv_pareamento.sql` (NÃO aplicada) e teste `web/supabase/tests/tv_pareamento.sql` (NÃO executado). Risco conhecido: quem não tem login pode pedir códigos e encher a fila de 500 pendentes por até 10 min (nega pareamento, não vaza dado).

## Decisões que eu tomei (as 8 perguntas abertas do Codex, respostas recomendadas)

1. **Cor do cartão:** fundo pela situação + barra lateral do profissional; a cor manual (WP-08) substitui só o fundo; o ícone de situação continua. ✔ feito.
2. **Marcar fora do expediente, em dia fechado ou sobre bloqueio/sala ocupada:** permitido como **encaixe consciente** ("Forçar encaixe"), nunca em silêncio. ✔ feito (WP-06/07/09, na tela, na demonstração, na nuvem e no MCP).
3. **Sala:** opcional (clínica sem salas não vê nada novo no formulário). A opção "obrigatória" ficou fora.
4. **Série com conflito:** não salva parcialmente; explica a data com problema e nada é gravado. ✔ feito (WP-08).
5. **Sessões:** número e total explícitos (1 ≤ sessão ≤ total ≤ 60), não a quantidade comercial. O vínculo com o item do plano de tratamento existe no dado (`planItemId`) mas **não há tela para escolhê-lo ainda**.
6. **"Nova venda" no menu:** abre a criação de oportunidade que já existe em Vendas, rotulada "Nova oportunidade de venda" (WP-04). Escondida para papéis sem acesso a Vendas.
7. **Painel de TV (primeiro nome + inicial; opção só senha):** ✔ feito no painel local (WP-13); pareamento de outro aparelho pendente.
8. **Agendamento online (entra "a confirmar" reservando o horário):** ✔ regra testada e agora com página pública `/agendar/<endereço>`, cartão em Ajustes e migration (NÃO aplicada; teste SQL NÃO executado).

Outras escolhas minhas:
- **Sem expediente configurado, nada bloqueia.** Só profissionais com expediente cadastrado passam a ter a regra; clínicas atuais não são afetadas.
- Feriado nacional **só avisa** (faixa do dia); só fecha se a clínica cadastrar o dia como fechado. Carnaval e Corpus Christi entram como "ponto facultativo". Calculado por regra (Páscoa), versão `BR-2024`. Feriados estaduais/municipais não vêm prontos.
- Aniversário de 29/02 aparece em 28/02 nos anos não bissextos.
- Profissional **inativo** não recebe agendamento novo (antes recebia); quem já estava marcado com ele continua editável.
- Filtros **não são salvos** e não vão para a URL (evita agenda "vazia" sem motivo e dado pessoal em endereço).
- Preferências visuais (largura, intervalo, cor por situação/profissional, painel aberto) ficam só no navegador (localStorage).
- Linha de "agora" mudou de vermelho para violeta (regra do `DESIGN.md`); o `DESIGN.md` foi atualizado.
- Dados locais do modo demonstração sobem para a versão 18 ao abrir (cria salas e feriados vazios); nada é apagado.

## Testes e verificação

Rodados ao final de **cada** pacote, e de novo no fim:
- `npx tsc --noEmit`: limpo. `npx eslint` nos arquivos tocados: limpo.
- `npm test`: tudo passando — formatação, odontograma, papéis, mensagens, MCP, agenda, e os novos `agenda-report`, `agenda-calls`, `agenda-entries`, `notifications/confirmation`, `online-booking`, `inventory`, `agenda-layout`, `agenda-card`, `agenda-actions`, `agenda-prefs`, `agenda-day-markers`, `availability`, `rooms`, `appointment-series`, `holidays`, `agenda-navigation`, `agenda-filters`. Casos novos também em `agenda` e `mcp`. (As linhas "falha ao gravar auditoria" no teste do MCP são simulações esperadas.)
- **`npm run build` (produção): compilou com sucesso** (rodado depois do último pacote; inclui `/agenda/chamada`, `/agenda/chamada/painel` e `/agenda/relatorio`); `/agenda` e as abas `/agenda/confirmar|espera|retornos` geradas. Apareceu um aviso do Node `localStorage is not available` durante a geração; não consegui confirmar se já existia antes (não comparei com a `master`).
- Conferência visual no navegador (demonstração, 1366×633) de cada pacote, com capturas em `replica/screens/depois/`. Na verificação do WP-07 achei e corrigi um erro meu: o app quebrava para quem já tinha dados salvos no navegador (faltava subir a versão dos dados locais).

**NÃO rodei:** testes Playwright (não existem para a agenda), os arquivos `web/supabase/tests/*.sql` (não há Postgres neste computador) e nenhum teste com celular real/leitor de tela (só reviso as marcações de acessibilidade pelo código: rótulos, `aria-expanded`, alvos de 44 px).

## O que NÃO foi aplicado/testado e você precisa saber

- **Migrations** (`web/supabase/migrations/20261222000001…04` `20261223000001`, `20261224000001` e `20261224000002`) estão só como arquivo. **Nunca foram executadas, nem em banco de teste.** Leia e teste num banco de teste antes de aplicar. O gatilho de disponibilidade (000001/000002) **recusa gravação** em horário ocupado, fora do expediente, em sala ocupada ou bloqueado, então vale testar com cuidado antes de produção. A ordem é: 20261222000001 → 02 → 03 → 04 → 20261223000001 → 20261224000001 → 20261224000002.
- A nuvem (`remote.ts`) só grava `working_hours`, `room_id`, `color` e `treatment_session` quando esses campos são usados, para o app continuar funcionando **antes** das migrations; depois de aplicá-las tudo passa a ser gravado. As listas de salas e feriados vêm vazias se a tabela ainda não existe.
- Limites conhecidos do banco: não confere se `planItemId` da sessão pertence ao paciente; não bloqueia por feriado (regra só do app).
- **Não feito dentro dos pacotes entregues:** fuso horário da clínica (o app ainda usa o do navegador); bloqueio por sala (`time_blocks.room_id`); editar "só esta / esta e as futuras" numa série; prevenção de reenvio duplicado da mesma série; campos novos (cor, série, sessão, filtros) nas ferramentas do MCP; extração `components/agenda-grid.tsx`; seletor de data maior para celular; teste Playwright visual; "sala obrigatória".
- Layout: com 4 visões, a barra de ferramentas quebra em duas linhas em telas estreitas (visto em ~1366 px com o banner de configuração visível). Funciona, mas gasta uma linha.
- Dados de teste que criei no Chrome (localhost, só no navegador, modo demonstração): profissional "Dra. Teste Expediente", "Sala 1", o lembrete "Ligar para o laboratorio", uma chamada "Marina A." e a Marina Albuquerque em "Aguardando" (eu alterei essa situação para testar a chamada). Apague em Gerenciar / Salas e cadeiras, ou limpe os dados do site `localhost:3010`.
- Os documentos de análise (`replica/recon-clinicaexperts.md`, `codex-brief.md`, `codex-plano.md`, `features-clinicaexperts.csv` e as capturas da Clínica Experts) **continuam fora do git** (não commitados, de propósito: as capturas vêm de uma conta de teste de terceiros e servem só como referência local).

## Segurança do trabalho

- Nada de `.mcp.json` ou chaves foi enviado ao Codex nem commitado. Nada foi copiado do código, textos, marca, cores ou imagens da Clínica Experts (clean-room: só comportamento observado).
- Nenhum dado real do seu Supabase foi lido ou alterado.
- Autor dos commits: `jmarcosal27-hash` (passado por comando, sem alterar a configuração global do git).
- O servidor de desenvolvimento que eu iniciei (porta 3010) foi encerrado.
- Falha minha, já corrigida: o commit do WP-17 saiu com um erro de tipo (a verificação rodou, mas a cadeia de comandos continuou); o commit seguinte `fe945ba` corrige e `tsc` está limpo.
- Itens de MCP (listar filtros, lembrete/evento, relatório) não foram feitos em nenhum pacote.


## Publicação (2026-12-22)

As 11 migrations 20261222000001 a 20261227000002 foram testadas num projeto Supabase de teste vazio (os 3 testes SQL de TV, agendamento online e confirmações passaram) e depois aplicadas em produção, uma por vez. O teste achou 3 erros que foram corrigidos antes: (1) o banco não bloqueia feriado, então `online_book` passou a recusar dia fechado por conta própria; (2) `appointments.procedures` exige `price_cents`/`duration_minutes` (a reserva online gravava em camelCase e falharia em produção); (3) o papel `anon` recebe EXECUTE por padrão, então as funções só-de-recepção tiveram o acesso anônimo revogado. Não testado: telas contra o banco real, celular físico, Playwright. O projeto de teste (SmillicOS-teste-migrations) pode ser apagado no painel do Supabase.

## Sem cobrança por enquanto (2026-12-22)

A pedido do dono: cobrança e bloqueio por vencimento ficam escondidos. `web/lib/billing.ts` (`BILLING_ENABLED = false`) faz `isReadOnly` devolver sempre false, some a aba "Assinatura" em Ajustes e `/ajustes/conta` só explica. No banco (migration `20261228000001`, já aplicada em produção): as 12 clínicas vencidas ganharam "Cortesia" até 2028-12-31 e `create_clinic` dá 2 anos de "Cortesia". Nada foi apagado (Stripe, planos e a lógica seguem no código). Para voltar a cobrar: `BILLING_ENABLED = true`, apagar as concessões `plan = 'Cortesia'` e restaurar o prazo de 14 dias em `create_clinic`. A pergunta da ajuda sobre vencimento também fica escondida enquanto `BILLING_ENABLED` for false.
