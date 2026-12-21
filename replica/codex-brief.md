# Briefing para o Codex: analisar e preparar as melhorias da agenda e do design do SmillicOS

Você é revisor e planejador. **Não edite nenhum arquivo do projeto.** Só leia, rode comandos de leitura/teste se precisar, e devolva o plano pedido no fim.

## Contexto

SmillicOS é um sistema de gestão para clínicas odontológicas (`web/`, Next.js 15, React 19, Tailwind 4, Supabase, componentes próprios em `web/components/ui.tsx`, ícones lucide-react). Leia antes: `web/PRODUCT.md`, `web/DESIGN.md`, `web/README.md`, `web/app/agenda/page.tsx`, `web/components/agenda-status.tsx`, `web/components/appointment-form.tsx`, `web/components/block-dialog.tsx`, `web/lib/types.ts`, `web/lib/agenda.ts`, `web/lib/agenda.test.mts`, e as migrations em `web/supabase/migrations/` (principalmente `20261116000004_agenda_profissionais.sql`).

Há duas camadas de dados que precisam andar juntas: `web/lib/store.ts` (modo demonstração, localStorage) e `web/lib/remote.ts` (nuvem, Supabase com RLS por clínica). Também há um servidor MCP em `web/lib/mcp/` que expõe a agenda. Testes: `npm test` em `web/`.

O dono do produto comparou a agenda com a de um concorrente (Clínica Experts) e quer melhorar **primeiro o design**, depois dados e telas novas. A comparação, os prints e a matriz de funcionalidades estão em `replica/recon-clinicaexperts.md`, `replica/features-clinicaexperts.csv` e `replica/screens/` (`smillicos-app-*.jpg` são do nosso app; `clinicaexperts-*.jpg` são do concorrente). **Regra clean-room:** reproduzimos comportamento e padrões de uso, nunca código, textos, marca, cores ou imagens do concorrente.

## O que o concorrente tem e nós não (a melhorar), por prioridade

### P1 Design (começar por aqui; sem mudar o banco)
1. A grade da agenda ocupa pouco da tela: banner de onboarding, abas, título e cabeçalhos empilhados deixam ~5 horas visíveis em 599 px de altura.
2. A coluna do dia com 1 profissional tem largura fixa (200 px) e sobra espaço vazio; o concorrente estica (`1fr`).
3. Na semana, o cartão corta o nome do paciente ("09:00…") por causa de `pr-14` reservado aos ícones; esconder os ícones até hover/foco ou usar 2 linhas.
4. Cartões sem hierarquia visual: no modo "por profissional" todos têm o mesmo lilás pálido e o status é só um ícone de 14 px. Proposta: fundo por status + barra lateral na cor do profissional.
5. Linha de "agora" usa `border-danger` (`page.tsx` ~linha 360), contradizendo `DESIGN.md` ("agora é sempre violeta, nunca vermelho").
6. Rótulos de hora em 10 px; mês do mini-calendário quebra linha ("Dezembro / de 2026").
7. Painel lateral denso (mini-calendário, configurações, profissionais, busca, legenda); configurações raras deveriam ir para um menu.
8. Falta dica "+ Agende aqui" ao passar o mouse num horário vazio; falta botão "+" com menu rápido (agendamento, bloqueio, atendimento, venda).
9. Faixa de dia inteiro no topo da grade (feriados), marca de aniversariante no dia, horário fora do expediente hachurado.

### P2 Dados e regras (exige migration + store + remote + MCP + testes)
- Expediente por profissional (`workingHours` por dia da semana) e "regras de disponibilidade".
- Sala/cadeira (`Room`, `roomId` no agendamento) e filtro por sala.
- Cor manual por agendamento (`color`), recorrência (`recurrence`) e contador de sessão ("Sessão 2 de 4", ligado ao plano de tratamento).
- Feriados (tabela ou lista nacional + da clínica) e aniversariantes (a partir da data de nascimento).

### P3 Telas novas
- Visões Mês e Programação (lista), além de Dia/Semana; URL por visão e data (`/agenda/[view]/[ano]/[mes]/[dia]` ou equivalente que preserve o que já existe).
- Filtros: status, profissional, paciente, procedimento, sala; "Limpar filtros".
- Formulário único com abas Agendamento / Bloqueio / Lembrete / Evento, com link direto para o modal.
- Painel de chamada (tela de TV da sala de espera) e relatório de agendamentos.

### P4 Módulos novos
- Estoque com lote e validade; relatório de agendamentos (faltas, remarcações, ocupação); agendamento online do paciente; confirmação automática por WhatsApp (API oficial da Meta; só preparar a abstração, não integrar).

### Fora de escopo (não planejar)
IA conversacional, transcrição de consulta, cobrança integrada, nota fiscal, Memed, teleconsulta, estética/medicina.

## O que você deve entregar

Responda em português, em Markdown, neste formato. Seja concreto: cite caminhos e funções que **você abriu e confirmou que existem**; quando algo for suposição, diga.

1. **Diagnóstico do código atual** (máx. 15 linhas): o que já está bom, dívida técnica e riscos que afetam o plano (ex.: `page.tsx` com 383 linhas, duplicação store/remote, pontos sem teste, acessibilidade, comportamento em celular).
2. **Pacotes de trabalho** numerados WP-01, WP-02… cobrindo P1 a P4, cada um com:
   - objetivo e critério de aceite verificável;
   - arquivos a criar e a alterar (caminhos reais);
   - mudanças de dados: tipos, migration (nome sugerido no padrão `YYYYMMDDNNNNNN_nome.sql`), RLS, e as duas camadas store/remote, MCP;
   - testes a escrever (nomes de arquivo e casos), incluindo casos de borda (fuso, virada de dia, conflito de horário, profissional inativo, agendamento sem horário, acesso vencido/somente leitura, papéis);
   - acessibilidade (alvo de toque de 44 px, foco, leitor de tela, contraste AA nos dois temas) e celular;
   - riscos e como reverter;
   - tamanho (S/M/L).
3. **Ordem de execução e dependências** entre pacotes, e quais podem rodar em paralelo **sem tocar nos mesmos arquivos** (para dividir entre subagentes). Indique conflitos prováveis de merge (ex.: `page.tsx`, `types.ts`, `store.ts`, `remote.ts`).
4. **Divisão sugerida em subagentes** (um por pacote ou grupo), com o prompt de cada um em 5 a 8 linhas, e o que cada um **não** pode tocar.
5. **Checklist de qualidade por pacote** antes de dar por pronto: comandos exatos (`npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`), verificação visual no modo demonstração (porta livre), e revisão de segurança da migration/RLS.
6. **Plano de revisão para o dono**: como organizar branches e commits para ele revisar cada alteração isolada (um commit por pacote, mensagens no padrão do repositório, antes/depois com prints em `replica/screens/`), e como desfazer um pacote.
7. **Perguntas em aberto** que só o dono pode responder (máx. 8), cada uma com a sua recomendação.

Não proponha reescrever o app. Prefira mudanças pequenas e reversíveis, reaproveitando `components/ui.tsx` e os tokens de `app/globals.css`.
