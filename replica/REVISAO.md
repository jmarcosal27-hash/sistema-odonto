# Revisão das melhorias da agenda (branch `melhorias-agenda`)

Base: `05fd177` (master). Nada foi enviado (`git push`), nada foi publicado e **nenhuma migration foi aplicada no Supabase**.
Cada pacote (WP) é um commit; para desfazer um pacote use `git revert <hash>`.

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
| 08 | Cor manual, série atômica, sessões | | pendente |
| 09 | Feriados e aniversários (cadastro) | | pendente |
| 10 | Visões Mês e Programação + URL | | pendente |
| 11 | Filtros avançados | | pendente |
| 12 | Formulário unificado | | pendente |
| 13 | Painel de chamada | | pendente |
| 14 | Relatório de agendamentos | | pendente |
| 15 | Estoque | | pendente |
| 16 | Agendamento online | | pendente |
| 17 | Abstração de confirmação | | pendente |

## Decisões que eu tomei (as 8 perguntas abertas do Codex, respostas recomendadas)

1. **Cor do cartão:** fundo pela situação + barra lateral do profissional; a cor manual (WP-08) substitui só o fundo; o ícone de situação continua.
2. **Marcar fora do expediente ou sobre bloqueio:** permitido como **encaixe consciente** ("Forçar encaixe"), nunca em silêncio. Já implementado no WP-06/07 (formulário avisa antes de salvar).
3. **Sala:** opcional por padrão (clínica sem salas não vê nada novo). Configurar como obrigatória ficou fora.
4. **Série com conflito:** não salvar parcialmente; mostrar os conflitos e deixar corrigir antes (WP-08).
5. **Sessões:** total de sessões explícito, ligado ao item do plano, não a quantidade comercial (WP-08).
6. **"Nova venda" no menu:** abre a criação de oportunidade que já existe em Vendas, com o rótulo "Nova oportunidade de venda" (feito no WP-04).
7. **Painel de TV:** primeiro nome + inicial do sobrenome, com opção só senha (WP-13).
8. **Agendamento online:** entra como "a confirmar" reservando o horário; a recepção confirma (WP-16).

Outras escolhas minhas (não estavam nas 8):
- **Sem expediente configurado, nada bloqueia.** Só profissionais com expediente cadastrado passam a ter a regra. Clínicas atuais não são afetadas.
- Aniversário de 29/02 aparece em 28/02 nos anos não bissextos. Feriados: nenhum é inventado; a faixa só mostra o que vier de cadastro (WP-09).
- Profissional **inativo** não recebe agendamento novo (antes recebia); quem já estava marcado com ele continua editável.
- Preferências visuais (largura, intervalo, cor por situação/profissional, painel aberto) ficam só no navegador (localStorage).
- Linha de "agora" mudou de vermelho para violeta (a regra do `DESIGN.md`); o `DESIGN.md` foi atualizado (antes dizia "sem faixa lateral").
- Dados locais do modo demonstração passam para a versão 14 ao abrir (cria a lista de salas vazia); nada é apagado.

## Testes e verificação (rodados em cada pacote)

- `npx tsc --noEmit`: limpo. `npx eslint` nos arquivos tocados: limpo.
- `npm test` (inclui `agenda-layout`, `agenda-card`, `agenda-actions`, `agenda-prefs`, `agenda-day-markers`, `availability`, `rooms`, e casos novos em `agenda` e `mcp`): tudo passando. As linhas "falha ao gravar auditoria" no teste do MCP são simulações esperadas.
- Conferência visual no navegador (demo, 1366×633) de cada pacote; capturas em `replica/screens/depois/`.
- **NÃO rodei:** `npm run build`, testes Playwright (não existem para a agenda), e os arquivos `web/supabase/tests/*.sql` (não há Postgres local neste computador).

## O que NÃO foi aplicado/testado e você precisa saber

- Migrations novas (`20261222000001_agenda_disponibilidade.sql`, `20261222000002_agenda_salas.sql`) estão só como arquivo. **Nunca foram executadas, nem em banco de teste.** Leia e teste num banco de teste antes de aplicar. O gatilho de disponibilidade recusa gravação em horário ocupado/fora do expediente, então vale testar com cuidado.
- A nuvem (`remote.ts`) só grava `working_hours` e `room_id` quando você mexe nesses campos, para o app continuar funcionando antes das migrations; depois de aplicá-las, tudo passa a ser gravado.
- Fuso horário da clínica (usar o fuso da clínica em vez do navegador) **não foi feito**.
- Não foi feita a extração `components/agenda-grid.tsx`, o seletor de data maior para celular, o teste Playwright visual, nem bloqueio por sala.
- Dados de teste que criei no Chrome (localhost, só no navegador): profissional "Dra. Teste Expediente" e "Sala 1" no modo demonstração. Pode apagar em Gerenciar / Salas e cadeiras.

## Segurança do trabalho

- Nada de `.mcp.json` ou chaves foi enviado ao Codex nem commitado. Nada foi copiado do código, textos, marca, cores ou imagens da Clínica Experts (clean-room: só comportamento observado).
- Autor dos commits: `jmarcosal27-hash` (passado por comando, sem alterar a configuração global do git).
