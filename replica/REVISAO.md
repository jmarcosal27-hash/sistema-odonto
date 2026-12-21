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
| 12 | Formulário unificado (bloqueio, lembrete, evento) | | **não feito** |
| 13 | Painel de chamada (TV) | | **não feito** |
| 14 | Relatório de agendamentos | | **não feito** |
| 15 | Estoque | | **não feito** |
| 16 | Agendamento online | | **não feito** |
| 17 | Abstração de confirmação | | **não feito** |

**Por que parei no WP-11:** os pacotes 12 a 17 são funcionalidades novas inteiras (estoque e agendamento online criam módulos de banco e uma página pública, que exigem uma revisão de segurança própria). Prefiro que você revise o que já está pronto (design + regras da agenda) antes de eu empilhar mais por cima. Ordem sugerida para a próxima rodada: 14 (relatório, sem risco) → 13 (painel de chamada) → 12 → 17 → 16 → 15.

## Decisões que eu tomei (as 8 perguntas abertas do Codex, respostas recomendadas)

1. **Cor do cartão:** fundo pela situação + barra lateral do profissional; a cor manual (WP-08) substitui só o fundo; o ícone de situação continua. ✔ feito.
2. **Marcar fora do expediente, em dia fechado ou sobre bloqueio/sala ocupada:** permitido como **encaixe consciente** ("Forçar encaixe"), nunca em silêncio. ✔ feito (WP-06/07/09, na tela, na demonstração, na nuvem e no MCP).
3. **Sala:** opcional (clínica sem salas não vê nada novo no formulário). A opção "obrigatória" ficou fora.
4. **Série com conflito:** não salva parcialmente; explica a data com problema e nada é gravado. ✔ feito (WP-08).
5. **Sessões:** número e total explícitos (1 ≤ sessão ≤ total ≤ 60), não a quantidade comercial. O vínculo com o item do plano de tratamento existe no dado (`planItemId`) mas **não há tela para escolhê-lo ainda**.
6. **"Nova venda" no menu:** abre a criação de oportunidade que já existe em Vendas, rotulada "Nova oportunidade de venda" (WP-04). Escondida para papéis sem acesso a Vendas.
7. **Painel de TV (primeiro nome + inicial; opção só senha):** pendente (WP-13).
8. **Agendamento online (entra "a confirmar" reservando o horário):** pendente (WP-16).

Outras escolhas minhas:
- **Sem expediente configurado, nada bloqueia.** Só profissionais com expediente cadastrado passam a ter a regra; clínicas atuais não são afetadas.
- Feriado nacional **só avisa** (faixa do dia); só fecha se a clínica cadastrar o dia como fechado. Carnaval e Corpus Christi entram como "ponto facultativo". Calculado por regra (Páscoa), versão `BR-2024`. Feriados estaduais/municipais não vêm prontos.
- Aniversário de 29/02 aparece em 28/02 nos anos não bissextos.
- Profissional **inativo** não recebe agendamento novo (antes recebia); quem já estava marcado com ele continua editável.
- Filtros **não são salvos** e não vão para a URL (evita agenda "vazia" sem motivo e dado pessoal em endereço).
- Preferências visuais (largura, intervalo, cor por situação/profissional, painel aberto) ficam só no navegador (localStorage).
- Linha de "agora" mudou de vermelho para violeta (regra do `DESIGN.md`); o `DESIGN.md` foi atualizado.
- Dados locais do modo demonstração sobem para a versão 15 ao abrir (cria salas e feriados vazios); nada é apagado.

## Testes e verificação

Rodados ao final de **cada** pacote, e de novo no fim:
- `npx tsc --noEmit`: limpo. `npx eslint` nos arquivos tocados: limpo.
- `npm test`: tudo passando — formatação, odontograma, papéis, mensagens, MCP, agenda, e os novos `agenda-layout`, `agenda-card`, `agenda-actions`, `agenda-prefs`, `agenda-day-markers`, `availability`, `rooms`, `appointment-series`, `holidays`, `agenda-navigation`, `agenda-filters`. Casos novos também em `agenda` e `mcp`. (As linhas "falha ao gravar auditoria" no teste do MCP são simulações esperadas.)
- **`npm run build` (produção): compilou com sucesso** (rodado depois do WP-11); `/agenda` e as abas `/agenda/confirmar|espera|retornos` geradas. Apareceu um aviso do Node `localStorage is not available` durante a geração; não consegui confirmar se já existia antes (não comparei com a `master`).
- Conferência visual no navegador (demonstração, 1366×633) de cada pacote, com capturas em `replica/screens/depois/`. Na verificação do WP-07 achei e corrigi um erro meu: o app quebrava para quem já tinha dados salvos no navegador (faltava subir a versão dos dados locais).

**NÃO rodei:** testes Playwright (não existem para a agenda), os arquivos `web/supabase/tests/*.sql` (não há Postgres neste computador) e nenhum teste com celular real/leitor de tela (só reviso as marcações de acessibilidade pelo código: rótulos, `aria-expanded`, alvos de 44 px).

## O que NÃO foi aplicado/testado e você precisa saber

- **Migrations** (`web/supabase/migrations/20261222000001…04`) estão só como arquivo. **Nunca foram executadas, nem em banco de teste.** Leia e teste num banco de teste antes de aplicar. O gatilho de disponibilidade (000001/000002) **recusa gravação** em horário ocupado, fora do expediente, em sala ocupada ou bloqueado, então vale testar com cuidado antes de produção. As ordens são: 01 → 02 → 03 → 04.
- A nuvem (`remote.ts`) só grava `working_hours`, `room_id`, `color` e `treatment_session` quando esses campos são usados, para o app continuar funcionando **antes** das migrations; depois de aplicá-las tudo passa a ser gravado. As listas de salas e feriados vêm vazias se a tabela ainda não existe.
- Limites conhecidos do banco: não confere se `planItemId` da sessão pertence ao paciente; não bloqueia por feriado (regra só do app).
- **Não feito dentro dos pacotes entregues:** fuso horário da clínica (o app ainda usa o do navegador); bloqueio por sala (`time_blocks.room_id`); editar "só esta / esta e as futuras" numa série; prevenção de reenvio duplicado da mesma série; campos novos (cor, série, sessão, filtros) nas ferramentas do MCP; extração `components/agenda-grid.tsx`; seletor de data maior para celular; teste Playwright visual; "sala obrigatória".
- Layout: com 4 visões, a barra de ferramentas quebra em duas linhas em telas estreitas (visto em ~1366 px com o banner de configuração visível). Funciona, mas gasta uma linha.
- Dados de teste que criei no Chrome (localhost, só no navegador, modo demonstração): profissional "Dra. Teste Expediente" e "Sala 1". Apague em Gerenciar / Salas e cadeiras, ou limpe os dados do site `localhost:3010`.
- Os documentos de análise (`replica/recon-clinicaexperts.md`, `codex-brief.md`, `codex-plano.md`, `features-clinicaexperts.csv` e as capturas da Clínica Experts) **continuam fora do git** (não commitados, de propósito: as capturas vêm de uma conta de teste de terceiros e servem só como referência local).

## Segurança do trabalho

- Nada de `.mcp.json` ou chaves foi enviado ao Codex nem commitado. Nada foi copiado do código, textos, marca, cores ou imagens da Clínica Experts (clean-room: só comportamento observado).
- Nenhum dado real do seu Supabase foi lido ou alterado.
- Autor dos commits: `jmarcosal27-hash` (passado por comando, sem alterar a configuração global do git).
- O servidor de desenvolvimento que eu iniciei (porta 3010) foi encerrado.
