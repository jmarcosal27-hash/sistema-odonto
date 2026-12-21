# Recon: Clínica Experts (clinicaexperts.com.br) x SmillicOS, foco em Agenda e Design

Data: 21/12/2026. Plataforma: web (app em `app.clinicaexperts.com.br`). Para: melhorar a agenda e o design do SmillicOS (produto próprio, odontologia).

## Limites desta pesquisa (leia primeiro)

- Só **fontes públicas**: home, /planos, /solucoes/*, /demo (vídeo), blog. Não entrei em nenhuma conta e não criei conta.
- **A tela real da agenda não é pública.** O que vi dela é o **mockup da home** (screenshots 02 e 03). Ele é peça de marketing: serve para o layout e o vocabulário, não prova comportamento (arrastar, atalhos, estados de erro).
- A Central de Ajuda do produto aparece no topo do app (mockup), mas não achei link público para ela. A demo (/demo) é um vídeo que não assisti.
- Números do site (clínicas ativas, nota média) mudam a cada carregamento (vi 1,9 mil / 5,7 mil / 8,2 mil / 8,0 mil). Não usar como dado.
- Para ver a agenda de verdade: teste grátis de 7 dias (`app.clinicaexperts.com.br/signup`). Criar conta é com você; se quiser, você navega e eu leio a tela com você presente, só leitura. Atenção: os termos de uso podem restringir usar a conta para construir produto concorrente (não li; /termos-de-uso). Se restringir, ficamos só com o público.

## Fontes

| fonte | URL | o que deu |
| --- | --- | --- |
| Home | https://clinicaexperts.com.br/ | pitch, mockup da agenda, 3 frentes (vender, atender, gerir) |
| Planos | https://clinicaexperts.com.br/planos | preço e o que cada plano libera |
| Segmentos | /solucoes/dentistas, /medicos, /estetica | fluxo contato > agenda > atendimento > pagamento |
| Demonstração | /demo | vídeo (não assistido) |
| Blog | /blog | só títulos (financeiro, gestão, IA/CFM, reajuste 2027) |
| Seu site | https://smillicos.com.br/ | posicionamento e preço do SmillicOS |
| Seu código | `web/app/agenda/page.tsx`, `components/agenda-status.tsx` | agenda atual, lida por inteiro |

## O que o Clínica Experts faz (visão geral)

"+ de 20 módulos" em três frentes, tudo em um login, para medicina, odontologia e estética.

| frente | módulos |
| --- | --- |
| Vender mais | Anna IA no WhatsApp (atende 24h e marca na agenda), CliniChat (central de WhatsApp da equipe), lembretes e confirmação automática, CliniSite (site com agendamento online), CRM/funil/orçamentos, follow-up e retorno, marketing com Canva |
| Atender melhor | prontuário, anamnese e fichas, odontograma, prescrição via Memed, planejador de injetáveis, teleconsulta, transcrição de consulta por IA, termos e contratos com assinatura digital |
| Gerir melhor | agenda inteligente, financeiro/DRE/fluxo de caixa, comissões e repasse, estoque com lote e validade, nota fiscal, CliniPago (maquininha, link, Pix, boleto, com conciliação) |

Planos (anual, "12x de"): Basic R$ 99 (1 usuário, agenda básica), Essencial R$ 249 (3 usuários, agenda inteligente, financeiro, vendas), Avançado R$ 399 (10 usuários, estoque, comissões), Experts sob consulta (ilimitado, CRM, NF, Anna IA). Teste grátis 7 dias. Migração de outro sistema feita pela equipe. Detalhe útil: **agenda básica x inteligente é o que separa o plano de entrada do segundo**, ou seja, a agenda é o gancho de venda deles.

## Fluxo principal que eles vendem

F01 Paciente chega e é atendido (ordem das páginas de segmento):
`WhatsApp (Anna IA) ou CliniSite > agenda > lembrete automático > confirmação > anamnese antes da consulta > atendimento (odontograma, prontuário, transcrição) > cobrança (CliniPago) > financeiro, comissão, NF, baixa de estoque`

Ideia para o SmillicOS: o diferencial deles não é a grade, é **a agenda ligada a tudo que vem antes (WhatsApp) e depois (cobrança)**. Seu cartão já tem "Fechar e receber" (comanda), que é o equivalente do último elo.

## Inventário da tela de Agenda (do mockup público)

ID S-CE-01, Agenda, visão Semana. Prints: `replica/screens/clinicaexperts-02-agenda-mockup-semana-topo.jpg` e `clinicaexperts-03-agenda-mockup-filtros-fab.jpg`.

**Estrutura**
- Barra lateral estreita só de ícones (início, agenda, pacientes, funil, clínico, financeiro etc.), item ativo em roxo.
- Barra superior: menu, logo, ícones de WhatsApp, busca, caixa/ações, **Central de Ajuda**, sino com bolinha vermelha, avatar.
- Coluna esquerda: mini-calendário do mês (dia de hoje em roxo cheio) e **painel Filtros** com "Limpar filtros".
- Cabeçalho da grade: `Hoje`, setas, intervalo ("17 - 23 Ago 2025"), botão **Lista de espera**, seletor **Semana** (provável Dia/Semana/Mês).
- Grade: 7 colunas de dia, cabeçalho "17 Seg" com o dia de hoje em chip roxo cheio. Eixo de hora com marcas a cada 10 minutos (15:35, 15:45, 15:55...). Domingo hachurado (fechado).
- **Botão flutuante "+"** roxo no canto inferior direito para novo agendamento.

**Filtros (5):** Status, Profissional, Paciente, Convênio, Procedimento. Cada um é um select "Todos".

**Cartão de agendamento:** fundo pastel + barra lateral da mesma cor; linha 1 nome do paciente, linha 2 tipo (Avaliação, Consulta médica, Manutenção, Sessão 2 de 4, Mostrar exames, Proced. ambulatorial), linha 3 horário "16:20 - 16:40". Quatro cores (azul, lilás, verde-limão, laranja). **A regra das cores não aparece** (pode ser status, tipo ou profissional): confirmar na conta real.

**Outros detalhes:** "Horário bloqueado" em cinza hachurado com o mesmo formato do cartão. Presente de aniversário ao lado do "20 Qui" (marca de aniversariante no cabeçalho do dia). "Sessão 2 de 4" mostra **contador de pacote/tratamento no próprio cartão**.

**Estados não vistos:** vazio, carregando, erro, arrastar, menu de status, formulário de novo agendamento, visão por profissional, mobile.

## Comparação: Agenda do SmillicOS x Clínica Experts

Base do SmillicOS: código lido + prints `smillicos-app-agenda-dia.jpg`, `-semana.jpg`, `-novo-agendamento.jpg` (modo demonstração local, 1366x599).

| tema | Clínica Experts (mockup) | SmillicOS hoje | veredito |
| --- | --- | --- | --- |
| Visões | Semana (e seletor com outras) | Dia (colunas por dentista) e Semana | você já tem a mais útil para clínica com vários dentistas |
| Colunas por profissional | não visto | sim, com cor, filtro e "Sem profissional" | vantagem sua |
| Filtros | Status, Profissional, Paciente, Convênio, Procedimento | só profissionais (checkbox) e busca por nome/telefone | **lacuna** |
| Status do cartão | não explícito | 7 estados, menu rápido, fluxo confirmar > chegou > cadeira > atendido | vantagem sua |
| Fechar e receber no cartão | via CliniPago | comanda no cartão | equivalente |
| Bloqueio de horário | sim (hachurado) | sim (hachurado, por profissional) | igual |
| Lista de espera | botão no cabeçalho da agenda | aba separada "Espera" | CE mais à mão |
| Botão novo agendamento | FAB "+" sempre visível | botão "Adicionar" no cabeçalho + clique na grade + atalho N | você tem mais caminhos |
| Pacote / sessões | "Sessão 2 de 4" no cartão | não há | **lacuna** (útil em ortodontia, implante, prótese) |
| Aniversariante | ícone no dia | não há | lacuna pequena e barata |
| Agendar por WhatsApp / site / IA | Anna IA, CliniSite | não há | lacuna de produto, fora da grade |
| Confirmação automática | lembrete no WhatsApp | aba "Confirmar" manual | lacuna de produto |
| Linha da hora atual | não visto | vermelha (`border-danger`) | **conflita com o seu DESIGN.md**, ver abaixo |

## Onde o seu design está "precário" (achados nos prints e no código)

Estes pontos são observação minha sobre as telas, não opinião de cliente.

1. **A grade ocupa pouco da tela.** No viewport de 599 px de altura a grade começa em ~y=245 e mostra só ~5 horas. Quem rouba espaço: banner "Deixe o sistema com a sua cara", linha de abas, título da página, depois cabeçalho da grade e cabeçalho das colunas. No Clínica Experts a grade começa logo abaixo de uma barra única.
2. **Dia com 1 coluna fica vazio.** Sem profissionais cadastrados o dia mostra uma única coluna de 200 px num painel de ~900 px (ver print do dia). A coluna deveria **esticar** quando há poucas (`1fr` em vez de largura fixa).
3. **Semana corta o conteúdo.** Cartões da semana mostram "09:00…" e "Retorno" sem nome do paciente (coluna de 120 px com texto de 12 px e reserva de 56 px à direita para os ícones do cartão, `pr-14`). Em semana, esconder o ícone até passar o mouse, ou mostrar o nome em 2 linhas.
4. **Cartão sem hierarquia visual.** No modo "por profissional" todos os cartões são lilás pálido iguais; o status só aparece num ícone de 14 px. O Clínica Experts usa cor cheia de pastel + barra lateral forte; dá para ler a grade de longe. Sugestão: manter cor do profissional na barra lateral e **usar o fundo do cartão para o status** (você já tem `STATUS_CARD`).
5. **Linha de "agora" vermelha.** `DESIGN.md` diz "'Agora' é sempre violeta, nunca vermelho", mas `app/agenda/page.tsx:360` usa `border-danger` e `bg-danger`. Decida um dos dois; a regra do documento é a melhor.
6. **Rótulos de hora de 10 px** (`text-[10px]`): pequenos demais; subir para 11 ou 12 px.
7. **Painel lateral denso.** Mini-calendário + Configurações (largura, intervalo, cores) + Profissionais + Busca + Legenda empilhados em ~232 px. Configurações de uso raro (largura da coluna, cor por) poderiam ficar num menu de engrenagem, e filtros (que faltam) ocupar o lugar.
8. **Mês do mini-calendário quebra linha** ("Dezembro / de 2026") por falta de largura; usar "Dez 2026".

## Plano sugerido (adaptar, não copiar)

Prioridade pelo ganho visual por esforço:

1. Grade maior: compactar cabeçalho, esconder banner de onboarding depois de dispensado, altura total útil. (S)
2. Colunas elásticas (`minmax(200px, 1fr)`), semana com nome legível. (S)
3. Fundo do cartão por status + barra por profissional; legenda mais visível. (S)
4. Linha "agora" violeta, rótulos de hora maiores, mês abreviado. (S)
5. Filtros: status, procedimento, convênio, paciente + "Limpar filtros". (M)
6. Marca de aniversariante no dia e contador "Sessão x de y" no cartão (exige `treatmentSession` no agendamento). (M)
7. Lista de espera como botão no cabeçalho da agenda, abrindo painel lateral. (S)
8. Fora da grade, e maior: lembrete/confirmação automática por WhatsApp e agendamento online. (L)

Tamanho do pacote de 1 a 4: **S (um fim de semana)**. 5 a 7: **M**. 8: **L**.

## O que não dá para copiar

- Anna IA, CliniChat e a Meta API oficial de WhatsApp (precisam de contrato com a Meta e custo por janela de mensagem de R$ 0,08 a R$ 0,40).
- CliniPago (precisa de instituição de pagamento).
- Nota fiscal, Memed, assinatura digital com validade jurídica (integrações licenciadas).
- A base de clínicas e a marca.

## Próximo passo

Você decide: (a) eu aplico os itens 1 a 4 na agenda agora, ou (b) antes você abre um teste grátis do Clínica Experts, eu leio a agenda real com você presente, e refinamos a lista.

---

# Atualização 2: o que foi confirmado na conta real (teste grátis, somente leitura)

Conta de teste do próprio usuário, criada e logada por ele. Eu só naveguei e li; não salvei agendamento, paciente nem configuração. Respostas do questionário de entrada (dadas a pedido do usuário): maior dor "Agenda desorganizada", sem sistema atual, 3 a 5 pessoas, Odontologia, Ortodontia, faixa R$ 15 mil a R$ 50 mil. A conta vem com dados de exemplo (paciente "Lucas Mendes", procedimentos e fichas). Prints: `screens/clinicaexperts-real-01` a `08`.

## Mapa do produto (menu lateral)

Início, **Agenda**, Contatos, CRM, Atendimentos, Vendas, Financeiro, Comissões, Estoque, Comunicação, CliniDocs, Marketing, Configurações.
- Submenu **Agenda**: Agenda, Visão geral, **Regras de disponibilidade**, Relatório de agendamentos, Eventos.
- Submenu **Atendimentos**: Listagem, Fichas de atendimento, Atestados e prescrições, **Painel de chamada** (tela de TV/sala de espera).

## Agenda real (S-CE-02)

Rotas: `/agenda/{semana|dia|mes|profissional|programacao}/AAAA/MM/DD`. Visões no menu: **Dia, Semana, Mês, Profissional, Programação** (lista).
- **Semana:** 7 colunas, domingo e sábado hachurados (fora do expediente), horas passadas e fechadas hachuradas, coluna de hoje com fundo cinza e chip roxo, marca de presente no dia de aniversário de paciente. Linha de "agora" **vermelha**, com seta na margem. Eixo de 00:00 a 23:30 (dia inteiro), blocos de 30 min com linha tracejada. Há uma **faixa de dia inteiro** no topo para feriados ("Véspera de Natal (após às 14 horas)", "Natal") em rosa.
- **Passar o mouse numa célula** do dia mostra "+ Agende aqui" (tracejado), clique cria o agendamento naquele horário.
- **Mês:** células com chip de contagem (ícone de calendário + número) por dia, feriados e fim de semana hachurados.
- **Profissional:** uma coluna por profissional, com foto e nome no cabeçalho; **uma única coluna ocupa a largura toda** (não fica estreita como no SmillicOS).
- **Programação:** lista por dia, com data por extenso e os eventos de dia inteiro em barra rosa.
- **Cabeçalho:** Hoje, setas, intervalo, **ícone de monitor** (provável atalho do Painel de chamada), seletor de visão. Barra roxa de teste no topo ("Você tem 6 dias de uso restantes").
- **Filtros (painel esquerdo):** Status, Profissional, Paciente, **Procedimento, Sala de atendimento**, e "Opções avançadas". (Não há filtro de Convênio, que o mockup mostrava.) Botão "Limpar filtros". O painel recolhe com uma seta.
- **Botão "+" é um menu rápido** com 8 ações: Novo agendamento, Novo bloqueio de horário, Novo lembrete, Novo evento, Nova venda personalizada, Nova venda de crédito, Nova venda de pacote, Novo atendimento.
- **Assistente "Anna"** em bolhas sobre a agenda (fechável) e um tour guiado de 3 passos ("Escolha um horário").
- Bloco de sistema "Manutenção do sistema 23:30 - 01:00" aparece na grade.

## Formulário "Novo agendamento" (um só formulário para quatro tipos)

Abas de tipo: **Agendamento, Bloqueio de horário, Lembrete, Evento**. Campos do agendamento:
- Paciente (busca, com "+ Adicionar" ali mesmo), Profissional (com foto), **Status** (padrão "Agendado", com ícone), **Cor** (escolhida à mão por agendamento), Observações.
- **Procedimentos/Produtos**: nome e quantidade, vários, "Adicionar Procedimentos/Produtos".
- Data: Dia, Início, Fim.
- **Recorrência** (padrão "Não se repete").
- Aviso inline explicando por que o lembrete por e-mail não será enviado (tempo de antecedência maior que o disponível).
- **Financeiro: "Comanda desabilitada"** (a comanda liga ao agendamento).
- Um botão Salvar fixo no rodapé do modal, formulário rola por dentro. A URL guarda o estado (`?event_modal_type=consultation&event_modal_mode=new&event_form_variant=advanced`), então o modal tem link direto.

## Correções ao que eu tinha suposto pelo mockup

- A cor do cartão **não segue regra**: é um campo manual "Cor" por agendamento (além do status). No SmillicOS a cor é por profissional ou por status; a regra do mockup não se confirmou.
- O filtro "Convênio" do mockup **não existe** na versão real; existe "Sala de atendimento".
- O botão "Lista de espera" do mockup **não aparece** no cabeçalho real; a visão "Programação" e o monitor ocupam esse lugar. Lista de espera pode estar em outro módulo (não verificado).
- A linha de "agora" deles **também é vermelha**. Portanto o conflito do item 5 é só entre o seu código e o seu `DESIGN.md`, não uma diferença com o concorrente.
- Colunas elásticas: confirmado, a visão Profissional estica a coluna única na largura inteira.

## Ainda não visto (precisa de um agendamento de teste)

Cartão real (cores, texto, "Sessão x de y"), menu de status e quais são os status, arrastar para remarcar, painel de detalhes ao clicar, bloqueio de horário, painel de chamada, "Regras de disponibilidade", filtros com opções, versão celular.
