# Teste guiado da agenda (branch `melhorias-agenda`)

Tempo estimado: 40 a 60 minutos. Marque cada item. Se algo não bater com o "Esperado", anote o número do passo e me mande.

## 0. Preparação

1. Abra o terminal em `D:\PROJETOS IA\sistema-odonto\web` e rode `npm run dev` (ou use o servidor que eu deixei no ar em `http://localhost:3010`).
2. Abra `http://localhost:3010/agenda` no Chrome. É o **modo demonstração**: dados só no seu navegador, nada vai para o Supabase.
3. Para começar do zero, no Chrome aperte F12 → aba Application → Storage → "Clear site data". Reabra a agenda.
   - Se não limpar, ainda existem dados de teste meus: profissional "Dra. Teste Expediente", "Sala 1", o lembrete "Ligar para o laboratorio" e a Marina em "Aguardando".
4. Dica: use a janela do Chrome com pelo menos 1366 px de largura para o item 1 e reduza para ~390 px depois para o celular (F12 → ícone de celular).

## 1. Layout da agenda (WP-01 a 05)

| # | Faça | Esperado |
|---|---|---|
| 1.1 | Abra `/agenda` | A grade ocupa a largura toda e a altura útil; sem rolagem dupla; barra única com Dia / Semana / Mês / Programação, Bloquear, Adicionar e "Mais". |
| 1.2 | Passe o mouse num cartão | Mostra o nome do paciente primeiro; detalhes completos no tooltip ao passar o mouse. O ícone da **comanda** só aparece (ao passar o mouse) em consultas **Em atendimento** ou **Atendido** com procedimentos. Barra lateral colorida = profissional; fundo = situação. |
| 1.3 | Passe o mouse num horário vazio | Aparece "+ Adicionar às HH:mm". Clique: o formulário abre com aquele dia/hora. |
| 1.4 | Clique em "Mais" | Menu: Novo agendamento, Bloquear horário, Novo lembrete, Novo evento, Novo atendimento, Nova oportunidade de venda, Lista de espera. Esc fecha e devolve o foco. |
| 1.5 | No painel lateral, abra "Configurações da agenda" | Largura, intervalo e cores. Mude e recarregue: continua como você deixou. |
| 1.6 | Dia com aniversariante ou compromisso sem horário | Faixa no topo da coluna ("+N no dia" expande). Sem nada, a faixa não ocupa altura. |
| 1.7 | F12 → ícone de celular (modo dispositivo) → 390 px. **Não** estreite a janela do Chrome: ele tem largura mínima de ~500 px e parece cortar | Nada cortado nem rolagem lateral (conferido com 390 e 360 px); botões com tamanho de toque. |

## 2. Expediente, salas, feriados (WP-06, 07, 09)

| # | Faça | Esperado |
|---|---|---|
| 2.1 | Painel → Profissionais → Gerenciar → edite um profissional e defina expediente (ex.: segunda 08–12 e 14–18) | Salva. Na grade, segunda 12–14 fica hachurada. |
| 2.2 | Marque consulta na segunda às 12:30 para esse profissional | O formulário avisa "fora do expediente" e só salva com **Forçar encaixe**. |
| 2.3 | Salas e cadeiras → crie "Sala 1" e "Sala 2" | Aparecem na lista; nome repetido é recusado. |
| 2.4 | Marque duas consultas no mesmo horário na mesma sala, com profissionais diferentes | Conflito de sala avisado; encaixe consciente permite. |
| 2.5 | Feriados e recessos → cadastre um dia como "Fechado" | A faixa mostra o feriado; marcar nesse dia pede encaixe consciente. |
| 2.6 | Dia 25/12 | Natal aparece como aviso (feriado nacional só avisa, não fecha). |

## 3. Série, cor e sessão (WP-08)

| # | Faça | Esperado |
|---|---|---|
| 3.1 | Novo agendamento → aba "Mais" → escolha uma cor | O cartão fica com essa cor de fundo. |
| 3.2 | Marque "Sessão 2 de 4" | O cartão mostra "Sessão 2 de 4". Sessão 5 de 4 é recusada. |
| 3.3 | Crie uma série semanal de 4 | As 4 datas aparecem. Se uma tiver conflito, **nada** é salvo e a mensagem começa com a data do conflito (ex.: "28/12/2026: ..."). |

## 4. Visões, URL e filtros (WP-10, 11)

| # | Faça | Esperado |
|---|---|---|
| 4.1 | Clique em Mês | Grade do mês com contagem e primeiros nomes; clicar num dia abre a visão Dia. |
| 4.2 | Clique em Programação | Lista dos próximos 14 dias por data; "Horário a definir" separado. |
| 4.3 | Veja a barra de endereço | `/agenda?view=month&date=AAAA-MM-DD`. Recarregue (F5): continua na mesma visão. |
| 4.4 | Botão Voltar do navegador | Volta para a visão anterior. |
| 4.5 | Digite na barra `/agenda?view=xyz&date=99` | Abre o Dia de hoje (valores inválidos são ignorados). |
| 4.6 | Painel → Filtros → marque "A confirmar" | Selo "1"; só esses aparecem em todas as visões. "Limpar filtros" volta tudo. |
| 4.7 | Filtro de paciente: digite o nome sem acento | Acha mesmo assim. Cancelados só com "Mostrar cancelados". |
| 4.8 | Recarregue | Filtros **não** ficam salvos (de propósito). |

## 5. Lembrete, evento e links diretos (WP-12)

| # | Faça | Esperado |
|---|---|---|
| 5.1 | Mais → Novo lembrete | Modal com 4 abas (Agendamento, Bloqueio, Lembrete, Evento). |
| 5.2 | Título vazio → Salvar | Erro "Dê um título.". |
| 5.3 | Marque "Dia inteiro" e salve | Aparece na faixa do dia. Clique nele: abre para editar; "Marcar como concluído" risca o texto. |
| 5.4 | Evento sem horário e sem "Dia inteiro" | Erro pedindo horário. Fim antes do início também é recusado. |
| 5.5 | Abra `/agenda?new=block` | Abre o bloqueio e o parâmetro some da barra. Valor desconhecido (`?new=abc`) não abre nada. |
| 5.6 | Aba Agendamento ou Bloqueio dentro do modal | Fecha este e abre o fluxo antigo, igual a antes. |

## 6. Chamada de pacientes (WP-13)

| # | Faça | Esperado |
|---|---|---|
| 6.1 | Abra um agendamento de hoje → aba Situação → "Aguardando" → Salvar | Situação muda. |
| 6.2 | Aba **Chamada** | Paciente na lista. Escolha "Primeiro nome + inicial" e clique em Chamar. |
| 6.3 | Pré-visualização embaixo | Mostra "Maria S." grande, e a sala/profissional. **Sem** telefone, CPF ou procedimento. |
| 6.4 | "Abrir painel da TV" (nova aba), depois Chamar outro | A aba do painel é tela cheia, **sem menu do sistema**, e atualiza sozinha em poucos segundos. |
| 6.5 | "Só senha" | Mostra "Senha A00X", sem nome. |
| 6.6 | Confira a situação do paciente | **Não** mudou ao chamar. |
| 6.7 | Limpar chamadas | Painel volta a "Aguardando chamadas". |

## 7. Relatório e remarcações (WP-14)

| # | Faça | Esperado |
|---|---|---|
| 7.1 | Aba **Relatório** | 8 cartões: Agendamentos, Atendidos, Faltas, Cancelamentos, Taxa de faltas, Ocupação, Horário livre, Remarcações. A tabela explica cada regra. |
| 7.2 | Período que começa antes de hoje | Remarcações: **indisponível** (o registro só começa quando o app é aberto pela primeira vez nesta versão). |
| 7.3 | Remarque uma consulta duas vezes (mude o dia, salve, mude de novo) | Com período a partir de hoje, Remarcações = **2**. |
| 7.4 | Cancele uma consulta | Cancelamentos +1; **não** conta como remarcação. |
| 7.5 | Data inicial depois da final | Mensagem de erro, sem números. |
| 7.6 | Dois encaixes no mesmo horário | A ocupação não passa de 100%. |

## 8. Estoque (WP-15)

| # | Faça | Esperado |
|---|---|---|
| 8.1 | Menu Clínico → **Estoque** | Tela vazia com "Novo material". |
| 8.2 | Novo material "Luva M", unidade "un", mínimo 100 | Aparece com saldo 0 e alerta de estoque baixo. |
| 8.2b | Observe o texto de saldo | "Saldo utilizável": lote vencido **não** entra no total e aparece como "+N vencido, não usar". |
| 8.3 | Entrada de lote: código A1, validade amanhã, quantidade 40 | Saldo 40. Selo "Vence em 1 d" e alerta "A vencer". |
| 8.4 | Movimentar lote → Saída de 50 | Erro "Saldo insuficiente: o lote tem 40." e o diálogo **continua aberto** para corrigir. |
| 8.5 | Saída de 15 | Saldo 25. |
| 8.6 | Ajuste sem justificativa | Erro pedindo justificativa. Com justificativa, ajusta. |
| 8.7 | Segundo lote B2 com validade longe | "Usar primeiro: lote A1" (vence antes). |
| 8.8 | Lote com validade ontem | "Vencido"; saída é recusada, descarte só como ajuste. |
| 8.9 | Quantidade 1,5 ou texto | Recusado (só inteiros). |

## 9. O que NÃO deve existir ainda (confirme que está ausente)

- Página pública de agendamento online: **existe só no código** (migration `20261226000001_agendamento_online.sql`, não aplicada). No modo demonstração, `/agendar/qualquer-nome` mostra que precisa da conta na nuvem, e em Ajustes aparece o cartão "Agendamento online" avisando o mesmo. Teste real só em banco de TESTE: passo 11.
- Envio automático de confirmação por WhatsApp: não existe (só base simulada, sem tela). Atenção: a aba **Confirmar** (`/agenda/confirmar`) já tinha, desde antes, o botão manual que abre o WhatsApp; isso não é novidade nem automação.
- Pareamento da TV em outro aparelho: **existe só no código** (precisa da migration `20261225000001_tv_pareamento.sql`, não aplicada). No modo demonstração, `/agenda/chamada` mostra o cartão "TV em outro aparelho" avisando que precisa da conta na nuvem, e `/painel-tv` mostra a mesma explicação. Teste real só em banco de TESTE: ver `web/supabase/tests/tv_pareamento.sql` e o passo 11.

## 9b. Rodada de design (Impeccable): passos novos na /agenda

Faça no computador (largura grande) e repita o que for marcado "celular" com a janela estreita (390 px) ou no telefone.

1. **Avançar em um toque.** Num cartão "A confirmar", clique no `›` do canto. A situação anda um passo ("Confirmar" → "Marcar chegada" → ...). Deve aparecer um aviso com **Desfazer**; clique e a situação volta. O aviso não some enquanto o mouse estiver em cima.
2. **Cartão curto.** Marque uma consulta de 15 min. O cartão de uma linha também tem o `›`, afastado do ícone de situação.
3. **Faixa "Agora na clínica".** Com consultas de hoje (uma "chegou", uma "em atendimento"), a faixa no topo do Dia de hoje mostra quem está na cadeira, quem espera, o próximo e atrasos. Em outro dia ela não aparece.
4. **Data no cabeçalho.** Em hoje, a data aparece só no cabeçalho da página. Navegue para outro dia: a data passa a aparecer na barra da agenda.
5. **Atalhos.** Com o foco fora de campos: `N` nova consulta, `T` hoje, `←`/`→` período, `D` dia, `S` semana, `M` mês, `P` programação. A lista está em "Legenda e atalhos" no painel lateral (só em tela grande).
6. **Agrupar por sala.** Com salas ativas (Ajustes da agenda → Salas), o Dia ganha "Agrupar colunas por: Profissional / Sala". Em Sala há uma coluna por sala e "Sem sala".
7. **Cancelados.** Cancele uma consulta: ela some da grade e a barra mostra "1 cancelado: mostrar". Clique para ver.
8. **Mini-calendário.** Um Tab entra no calendário; as setas andam entre os dias (cima/baixo = semana).
9. **Mês.** Cada compromisso da célula tem o ícone da situação.
10. **Celular.** (a) As abas ficam numa linha que rola. (b) O rótulo da data tem um ícone de calendário e abre o seletor. (c) Busca e filtros na mesma linha. (d) Botão redondo "+" no canto abre Nova consulta. (e) Bloquear mostra o texto.
11. **Acesso vencido** (se der para simular): Nova consulta, Bloquear e os horários da grade ficam desligados.

## 10. Testes automáticos e build (no terminal, em `web`)

```
npx tsc --noEmit        # sem erros
npm test                # todas as linhas terminam em "ok"
npm run build           # "Compiled successfully"
```

## 11. Nuvem (só depois, em banco de TESTE)

As migrations nunca foram executadas. Ordem: `20261222000001` → `02` → `03` → `04` → `20261223000001` → `20261224000001` → `20261224000002` → `20261225000001` (TV) → `20261226000001` (agendamento online) → `20261227000001` (confirmações; antes rode `web/supabase/tests/agenda_confirmacoes.sql`). Depois, repita 2, 5, 7 e 8 logado numa clínica de teste e confira, com dois usuários, que uma clínica não enxerga a outra e que recepção/financeiro não entram em `/estoque`.

Pareamento da TV (depois da migration `20261225000001`, em banco de TESTE; antes rode `web/supabase/tests/tv_pareamento.sql`):
1. Num segundo aparelho (ou aba anônima), abra `/painel-tv` sem entrar na conta: deve mostrar um código `ABCD-EFGH` grande.
2. Na recepção (dono ou recepção): Agenda → Chamada → "TV em outro aparelho": digite o código e dê nome. A TV passa a mostrar "Aguardando chamadas".
3. Marque um paciente como "Aguardando" e clique em Chamar: em até 3 segundos a TV mostra só o nome reduzido (ou a senha) e o local.
4. Digite um código errado: "Código inválido ou vencido". Depois de 10 erros seguidos, bloqueia por alguns minutos.
5. Dentista e financeiro não veem o cartão. "Desconectar": a TV volta a mostrar um código novo.
6. Confira que a TV nunca mostra telefone, CPF, procedimento ou observação.

Agendamento online (depois da migration `20261226000001`, em banco de TESTE; antes rode `web/supabase/tests/agendamento_online.sql`):
1. Como dono: Ajustes → "Agendamento online". Escolha um endereço (ex.: `clinica-teste`), liste atendimentos ("Avaliação; 30"), marque um dentista com expediente cadastrado, ligue e salve.
2. Numa aba anônima (sem login), abra `/agendar/clinica-teste`: escolha atendimento → dia → horário → nome e telefone. Só devem aparecer horários dentro do expediente, sem feriado, sem bloqueio e sem consulta marcada.
3. Envie. A tela diz "ainda não está confirmado". Na agenda, a consulta aparece como **a confirmar**, com a observação "Solicitado pelo agendamento online", e o paciente novo traz a nota "Cadastro online: conferir duplicidade". Se nome e telefone batem com um paciente existente, ele é vinculado sem duplicar.
4. Reenvie (F5 não reenvia o mesmo pedido): o horário não duplica. Abra o mesmo horário em duas abas e envie nas duas: uma recebe "acabou de ser ocupado".
5. Desligue em Ajustes: a página passa a dizer que não recebe pedidos. Com o acesso da clínica vencido, o mesmo.
6. Confira que a página pública nunca mostra nome de paciente, motivo de bloqueio ou dentista não marcado.

Confirmação automática (simulada, já visível na demonstração): em Ajustes, o cartão "Confirmação automática (simulação)" diz "Nada é enviado" e mostra 3 contagens. Abra um paciente, ligue "Autorizou confirmação por mensagem" e volte: com telefone e consulta a confirmar nos próximos dias, a contagem "seriam programadas" sobe e a de "falta de autorização" desce.

## Relatando problemas

Anote: passo (ex.: 4.3), o que aconteceu, o que esperava, e uma captura se possível.
