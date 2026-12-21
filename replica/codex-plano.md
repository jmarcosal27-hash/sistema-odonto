# Plano de melhorias da agenda e do design do SmillicOS

**Data da análise:** 21/12/2026  
**Repositório:** `sistema-odonto`  
**Revisão de referência:** `05fd177`  
**Estratégia:** melhorar primeiro a experiência visual, depois consolidar as regras de negócio e, por último, ampliar os módulos.

A análise foi feita em modo somente leitura. Nenhum arquivo foi alterado, nenhuma migration foi aplicada e nenhum comando de compilação foi executado.

A proposta respeita a regra *clean-room*. A referência externa serve para identificar comportamentos e necessidades de uso. A identidade visual, os componentes e a implementação continuam próprios do SmillicOS.

---

# 1. Diagnóstico do código atual

1. A agenda já possui uma boa base funcional, com consultas, encaixes, bloqueios, profissionais, busca, pendências e comanda.
2. `web/app/agenda/page.tsx` tem 383 linhas e concentra estado, layout, filtros, calendário, cartões e modais.
3. `web/lib/agenda.ts` centraliza corretamente regras puras como `findConflict`, `prepareAppointment`, `layoutLanes` e `nextFreeSlot`.
4. A largura fixa em `gridCols` impede que uma coluna única aproveite a tela inteira.
5. O `pr-14` dos cartões reserva espaço excessivo para ações e prejudica a identificação do paciente.
6. O cabeçalho, o onboarding e as abas consomem altura excessiva, especialmente em notebooks.
7. A linha de horário atual usa vermelho, contrariando a identidade definida em `DESIGN.md`.
8. O sistema já permite repetição de consultas, mas grava cada ocorrência individualmente, com possibilidade de sucesso parcial.
9. O modelo atual não separa sala física de profissional nem representa expediente individual.
10. `prepareAppointment` verifica a existência do profissional, mas não impede diretamente novas marcações para profissionais inativos.
11. A agenda usa o relógio local do navegador, enquanto o MCP possui funções próprias de fuso horário.
12. `store.ts` e `remote.ts` exigem manutenção coordenada para evitar diferenças entre demonstração e nuvem.
13. O MCP utiliza `service role`, portanto depende de verificações explícitas de clínica, escopo e acesso.
14. Os testes atuais cobrem parte das regras, mas faltam cenários de concorrência, recorrência, layout, acessibilidade e integração com RLS.
15. No celular, a grade horizontal, os controles pequenos e as ações dependentes de hover precisam de alternativas adequadas ao toque.

---

# 2. Pacotes de trabalho

## Visão geral

| Pacote | Entrega | Prioridade | Tamanho | Migration |
|---|---|---|---|---|
| WP-01 | Aproveitamento da tela | P1 | S | Não |
| WP-02 | Grade responsiva e calendário | P1 | M | Não |
| WP-03 | Redesign dos cartões | P1 | M | Não |
| WP-04 | Painel lateral e ações rápidas | P1 | M | Não |
| WP-05 | Faixa diária e estados visuais | P1 | M | Não |
| WP-06 | Expediente e disponibilidade | P2 | L | Sim |
| WP-07 | Salas e cadeiras | P2 | L | Sim |
| WP-08 | Cor manual, recorrência e sessões | P2 | L | Sim |
| WP-09 | Feriados e aniversários | P2 | M | Sim |
| WP-10 | Mês, Programação e navegação | P3 | L | Não |
| WP-11 | Filtros avançados | P3 | M | Não |
| WP-12 | Formulário unificado | P3 | L | Sim |
| WP-13 | Painel de chamada | P3 | L | Sim |
| WP-14 | Relatório de agendamentos | P3/P4 | L | Sim |
| WP-15 | Estoque, lotes e validade | P4 | L | Sim |
| WP-16 | Agendamento online | P4 | L | Sim |
| WP-17 | Abstração de confirmação automática | P4 | M | Sim |

**Estimativa relativa**

- **S** — alteração localizada, com baixo impacto estrutural.
- **M** — mudança envolvendo componentes e regras relacionadas.
- **L** — mudança envolvendo múltiplas camadas, segurança, persistência ou fluxos novos.

### Convenções deste plano

Os caminhos seguintes são relativos a `web/`, exceto quando indicado.

Os arquivos identificados como **alterar** existem no projeto. Os identificados como **criar** são propostas de implementação.

Os nomes das migrations são sugestões sequenciais. As datas devem ser ajustadas no momento da implantação para evitar colisões com migrations futuras.

### Requisitos transversais

Todos os pacotes devem respeitar:

- Identidade visual descrita em `DESIGN.md`.
- Componentes existentes em `components/ui.tsx`.
- Tokens de `app/globals.css`.
- Contraste WCAG AA nos temas claro e escuro.
- Alvos de toque de pelo menos 44 × 44 px para controles interativos.
- Navegação por teclado, foco visível e nomes acessíveis.
- Compatibilidade com registros antigos.
- Demonstração local e Supabase funcionando de maneira equivalente.
- Consulta disponível com acesso vencido e gravação bloqueada.
- Permissões verificadas no servidor sempre que houver persistência.

---

## WP-01 — Aproveitamento da altura da tela

**Prioridade P1 · Tamanho S**

### Objetivo

Aumentar a quantidade de horários visíveis, principalmente na resolução de 1366 × 599 utilizada na comparação.

### Alterar

- `components/shell.tsx`
- `components/agenda-tabs.tsx`
- `app/agenda/page.tsx`

### Criar

- `components/agenda-toolbar.tsx`

### Implementação

- Compactar o espaçamento vertical exclusivo da agenda.
- Preservar o cabeçalho global e reduzir a duplicação de informações.
- Integrar data, navegação, visão e ações em uma barra mais eficiente.
- Manter as abas Calendário, Confirmar, Retornos e Espera.
- Transformar o onboarding em uma apresentação compacta quando estiver pendente.
- Respeitar `progress.balloonDismissed` e `db.profile.onboardingDone`, já utilizados pelo `Shell`.
- Revisar o cálculo atual de altura do `scroller`, especialmente o mínimo de 448 px.
- Evitar duas barras de rolagem verticais concorrentes.

### Critérios de aceite

- Em 1366 × 599, com onboarding dispensado, o início da área de horários deve ficar preferencialmente até 180 px do topo.
- Exibir pelo menos cinco horas completas na configuração visual padrão proposta, com possibilidade de seis ou mais no modo compacto.
- Nenhum título, botão ou indicador cortado.
- O onboarding dispensado permanece dispensado após recarregar.
- As demais áreas do sistema mantêm suas dimensões atuais.

### Dados

Sem alteração em tipos, migrations, RLS, `store.ts`, `remote.ts` ou MCP.

### Testes

Criar `tests/agenda-layout.spec.ts`, como teste visual automatizado futuro.

Casos:

- Onboarding ativo, dispensado e concluído.
- Agenda em notebook, desktop e celular.
- Acesso vencido com aviso visível.
- Navegação entre todas as abas.
- Redimensionamento da janela.

### Acessibilidade e celular

Preservar o título semântico da página, a ordem de foco e a barra inferior móvel. Em telas estreitas, permitir que as opções secundárias migrem para um menu.

### Risco e reversão

O maior risco é alterar o cabeçalho de outras páginas. Restringir a compactação à condição de agenda já existente no `Shell`.

**Reversão:** reverter o commit do pacote.

---

## WP-02 — Grade elástica, horários e mini-calendário

**Prioridade P1 · Tamanho M**

### Objetivo

Eliminar o espaço vazio da visão Dia e melhorar a legibilidade dos horários.

### Alterar

- `app/agenda/page.tsx`
- `lib/agenda.ts`
- `lib/agenda.test.mts`

### Criar

- `components/agenda-grid.tsx`
- `components/agenda-mini-calendar.tsx`
- `lib/agenda-layout.ts`
- `lib/agenda-layout.test.mts`

### Implementação

Substituir a composição fixa atual de `gridCols` por uma grade elástica.

Referência conceitual:

```tsx
const gridCols = `56px repeat(${columns.length}, minmax(${minCol}px, 1fr))`;
```

Aplicar a mesma definição ao cabeçalho e ao corpo.

- Um profissional ocupa toda a largura disponível.
- Dois profissionais dividem igualmente o espaço.
- Muitas colunas preservam largura mínima e rolagem horizontal interna.
- Manter a coluna de horários fixa durante rolagem horizontal.
- Aumentar os rótulos de hora de 10 px para 12 px, com números tabulares.
- Apresentar o mês em uma única linha, usando abreviação quando necessário.
- Sincronizar o mini-calendário com a data selecionada.
- Preservar `layoutLanes` para encaixes simultâneos.
- Extrair os cálculos geométricos sem reescrever as regras de negócio.

### Critérios de aceite

| Cenário | Resultado esperado |
|---|---|
| Um profissional | Ocupa 100% da área útil |
| Dois profissionais | Larguras equilibradas |
| Dez profissionais | Rolagem interna sem quebrar a página |
| Semana completa | Sete colunas alinhadas |
| Sem fim de semana | Cinco colunas alinhadas |
| Sem profissional | Compromissos antigos continuam visíveis |
| Dezembro de 2026 | Mês sem quebra inadequada |
| Encaixes simultâneos | Cartões distintos e acessíveis |

### Dados

Sem alterações de persistência. Manter `NO_PROFESSIONAL` e as regras atuais de exibição de profissionais históricos.

### Testes

Em `lib/agenda-layout.test.mts`:

- Zero, uma, duas e muitas colunas.
- Largura mínima e distribuição proporcional.
- Intervalos adjacentes e sobrepostos.
- Três encaixes simultâneos.
- Horários de início e fim da grade.
- Compromisso parcialmente fora da janela visível.

Em `lib/agenda.test.mts`:

- Profissional inativo com histórico.
- Compromisso sem profissional.
- Compromisso sem horário.

### Acessibilidade e celular

- Permitir seleção de horários intermediários por teclado. Atualmente parte das células recebe `tabIndex={-1}`.
- Implementar navegação com setas entre horários.
- No celular, manter Dia como visão inicial.
- Usar um seletor de data ampliado no celular, evitando comprimir sete controles de 44 px dentro de um painel estreito.

### Risco e reversão

O cabeçalho e o corpo podem perder alinhamento se calcularem larguras separadamente.

**Reversão:** restaurar a definição anterior de grade pelo commit do pacote.

---

## WP-03 — Redesign dos cartões de agendamento

**Prioridade P1 · Tamanho M**

### Objetivo

Permitir que a recepção identifique paciente, horário, situação e profissional em poucos segundos.

### Alterar

- `app/agenda/page.tsx`
- `components/agenda-status.tsx`
- `app/globals.css`
- `DESIGN.md`

### Criar

- `components/agenda-appointment-card.tsx`
- `lib/agenda-card.ts`
- `lib/agenda-card.test.mts`

### Implementação

Extrair a função local `apptCard` para um componente específico.

Hierarquia proposta:

```text
┌──────────────────────────────┐
│▌ Maria Oliveira           ✓  │
│▌ 09:00–09:30 · Retorno       │
│▌ Dra. Ana                    │
└──────────────────────────────┘
```

Em cartões estreitos:

```text
┌───────────────┐
│▌Maria Oliveira│
│▌09:00 Retorno │
└───────────────┘
```

- Remover a reserva permanente de `pr-14`.
- Exibir nome do paciente primeiro.
- Colocar horário e procedimento na segunda linha.
- Mostrar detalhes adicionais conforme a altura disponível.
- Usar `STATUS_CARD` como base para o fundo.
- Usar `proColor` para identificar o profissional na barra lateral.
- Preservar `StatusCheck`, `StatusPopover` e `AppointmentCheckout`.
- Exibir ações em hover e `focus-within`, com alternativa permanente para toque.
- Manter a identificação de encaixe e etiquetas.
- Diferenciar compromissos pessoais de consultas.
- Atualizar a regra de cartões em `DESIGN.md`, que atualmente recomenda ausência de faixa lateral.

### Semântica visual proposta

| Status | Aparência | Identificação adicional |
|---|---|---|
| A confirmar | Neutro | Ícone de pendência |
| Confirmado | Sucesso suave | Check |
| Aguardando | Atenção suave | Relógio |
| Em atendimento | Violeta da marca | Indicador ativo |
| Atendido | Sucesso discreto | Concluído |
| Faltou | Perigo suave | Ausência |
| Cancelado | Neutro atenuado | Cancelado |
| Bloqueio | Hachura neutra | Cadeado |

As cores finais devem ser obtidas dos tokens existentes ou de novos tokens semânticos próprios, validados nos dois temas.

### Critérios de aceite

- A visão Semana deixa de apresentar cartões normais contendo apenas `09:00…` quando houver espaço para o primeiro nome.
- O nome tem prioridade sobre ícones e informações secundárias.
- Status reconhecível sem depender exclusivamente de cor.
- Comanda e alteração de status continuam funcionando.
- O cartão mantém seu nome acessível completo.
- A linha do horário atual utiliza `border-brand` e `bg-brand`.

### Dados

Sem migration, mudança de tipos persistidos ou alteração no MCP.

### Testes

`lib/agenda-card.test.mts`:

- Nome curto, composto e muito longo.
- Paciente sem cadastro disponível.
- Consulta de 5, 15, 30, 60 e 120 minutos.
- Compromisso pessoal.
- Múltiplos procedimentos.
- Profissional ausente e cor inválida.
- Todos os sete status.
- Encaixes sobrepostos.

### Acessibilidade e celular

Para consultas muito curtas, evitar expandir artificialmente o cartão sobre o próximo horário. Disponibilizar uma ação acessível em uma lista de compromissos ou painel de detalhes com controles de 44 px.

Garantir contraste AA, foco visível e leitura completa por tecnologia assistiva.

### Risco e reversão

A barra de cor pode conflitar com a identificação do status ou com a futura cor manual.

**Reversão:** restaurar `apptCard` e os estilos anteriores. Nenhuma transformação de dados é necessária.

---

## WP-04 — Painel lateral e menu de ações rápidas

**Prioridade P1 · Tamanho M**

### Objetivo

Reduzir a densidade do painel lateral e facilitar as ações frequentes.

### Alterar

- `app/agenda/page.tsx`
- `components/agenda-tabs.tsx`

### Criar

- `components/agenda-sidebar.tsx`
- `components/agenda-settings-menu.tsx`
- `components/agenda-quick-actions.tsx`
- `lib/agenda-actions.test.mts`

### Implementação

Organizar o painel lateral nesta ordem:

1. Mini-calendário.
2. Busca.
3. Profissionais.
4. Legenda resumida.
5. Configurações recolhidas.

Mover para configurações:

- Largura das colunas.
- Intervalo de horários.
- Exibição de fim de semana.
- Preferências de visualização.

Criar botão de ações rápidas com:

| Ação | Destino |
|---|---|
| Novo agendamento | `AppointmentForm` |
| Bloquear horário | `BlockDialog` |
| Novo atendimento | `TreatmentForm` |
| Nova venda | Fluxo disponível em `/vendas` |
| Lista de espera | `/agenda/espera` |

`CreateOpportunityDialog` existe em `components/sales-dialogs.tsx`. A utilização desse diálogo como destino de venda depende da confirmação do significado comercial desejado pelo dono.

Preservar os atalhos existentes, incluindo `N` e `T`.

Adicionar sinalização visual em células livres ao passar o mouse ou receber foco, com texto próprio do SmillicOS, por exemplo, **“Adicionar às 09:30”**.

### Critérios de aceite

- Configurações raras não ocupam espaço permanente.
- É possível recolher e restaurar o painel.
- Um clique em horário livre abre o formulário com data, hora e profissional corretos.
- O menu não apresenta ações financeiras para papéis sem acesso.
- O botão flutuante não cobre consultas nem a navegação inferior.

### Dados

Sem migration. Preferências visuais podem ser armazenadas localmente, separadas dos dados clínicos, preservando os padrões existentes quando ausentes.

### Testes

`lib/agenda-actions.test.mts`:

- Dono, dentista, recepção e financeiro.
- Demonstração sem papel definido.
- Acesso vencido.
- Atalho em campo de texto.
- Horário livre, ocupado e bloqueado.
- Fechamento do menu por Escape.

### Acessibilidade e celular

Botão com nome acessível, `aria-expanded`, retorno de foco ao fechar e opções de pelo menos 44 px.

Em celular, abrir um painel inferior ou modal de ações utilizando os componentes existentes.

### Risco e reversão

Ações duplicadas podem produzir comportamentos diferentes. Todas devem reutilizar os fluxos atuais.

**Reversão:** remover o menu novo e restaurar a disposição original dos controles.

---

## WP-05 — Faixa de dia inteiro e estados visuais da grade

**Prioridade P1 · Tamanho M**

### Objetivo

Preparar a grade para feriados, aniversários e horários indisponíveis sem modificar o banco.

### Alterar

- `app/agenda/page.tsx`
- `app/globals.css`

### Criar

- `components/agenda-all-day.tsx`
- `components/agenda-availability-overlay.tsx`
- `lib/agenda-day-markers.ts`
- `lib/agenda-day-markers.test.mts`

### Implementação

- Criar faixa abaixo dos cabeçalhos das colunas.
- Separar compromissos sem horário de eventos de dia inteiro.
- Aproveitar `Patient.birthDate` para sinalizar aniversários dos pacientes agendados naquele dia.
- Criar apresentação visual de feriado preparada para receber dados do WP-09.
- Reaproveitar o padrão de hachura `HATCH` para indisponibilidade.
- Diferenciar bloqueio explícito de período fora do expediente.
- Preservar o acesso aos detalhes de `BlockDetail`.

**Limite desta etapa:** não presumir que sábado, domingo ou intervalo de almoço estejam fechados. A hachura de expediente real será alimentada pelo WP-06.

### Critérios de aceite

- Compromissos sem horário permanecem visíveis e editáveis.
- A faixa não ocupa altura quando estiver vazia.
- Aniversários são calculados pelo dia e mês corretos.
- Bloqueios permanecem distinguíveis dos demais estados.
- Nenhum feriado fictício aparece em produção.

### Dados

Sem migration. Usar apenas dados já disponíveis e funções puras de apresentação.

### Testes

`lib/agenda-day-markers.test.mts`:

- Data de nascimento ausente.
- Aniversário em 29 de fevereiro.
- Virada de dezembro para janeiro.
- Dois aniversariantes no mesmo dia.
- Consulta cancelada.
- Compromisso pessoal.
- Compromisso sem horário.
- Bloqueio geral e individual.

### Acessibilidade e celular

Ícones acompanhados de descrição acessível. Em telas pequenas, mostrar um resumo expansível com a quantidade de itens.

### Risco e reversão

Uma faixa muito alta pode anular o ganho do WP-01. Limitar a altura inicial e oferecer expansão.

**Reversão:** remover a faixa e os componentes de sobreposição.

---

# Ponto de revisão obrigatório após P1

Antes de iniciar alterações no banco, recomendo apresentar os cinco primeiros pacotes ao dono em demonstração.

O resultado esperado é uma agenda com esta organização funcional:

```text
┌────────────────────────────────────────────────────────────────────┐
│ Agenda       Calendário   Confirmar   Retornos   Espera            │
├─────────────────┬──────────────────────────────────────────────────┤
│ Dezembro 2026   │ ‹  Hoje  ›   21–27 dez.      Dia  Semana   +    │
│                 ├──────────────────────────────────────────────────┤
│ Mini-calendário │       Seg    Ter    Qua    Qui    Sex    Sáb    │
│                 │       Faixa de dia inteiro                      │
│ Buscar          ├──────────────────────────────────────────────────┤
│                 │ 08:00                                           │
│ Profissionais   │ 09:00  Maria Oliveira                           │
│ ☑ Dra. Ana      │        Retorno                                  │
│ ☑ Dr. João      │ 10:00                Carlos Lima                │
│                 │                      Avaliação                  │
│ Legenda         │ 11:00 ───────── horário atual ────────────────   │
│                 │ 12:00                                           │
│ Configurações   │                                          (+)    │
└─────────────────┴──────────────────────────────────────────────────┘
```

Este desenho representa a organização proposta. Não é uma reprodução visual do concorrente.

---

# P2 — Dados e regras de funcionamento

## WP-06 — Expediente e regras de disponibilidade

**Prioridade P2 · Tamanho L**

### Objetivo

Permitir que cada profissional tenha horários próprios de atendimento e garantir que todas as formas de marcação respeitem as mesmas regras.

### Alterar

- `lib/types.ts`
- `lib/agenda.ts`
- `lib/agenda.test.mts`
- `lib/store.ts`
- `lib/remote.ts`
- `components/professionals-dialog.tsx`
- `components/appointment-form.tsx`
- `components/block-dialog.tsx`
- `app/agenda/page.tsx`
- `lib/mcp/tools-agenda.ts`
- `lib/mcp/db.ts`
- `lib/mcp/store.ts`
- `lib/mcp/supabase-store.ts`
- `lib/mcp/mcp.test.mts`

### Criar

- `lib/availability.ts`
- `lib/availability.test.mts`
- `components/working-hours-editor.tsx`
- `supabase/migrations/20261222000001_agenda_disponibilidade.sql`
- `supabase/tests/agenda_disponibilidade.sql`

### Modelo proposto

```ts
interface WorkingInterval {
  start: string;
  end: string;
}

type WorkingHours = Partial<
  Record<0 | 1 | 2 | 3 | 4 | 5 | 6, WorkingInterval[]>
>;

interface Professional {
  // Campos existentes
  workingHours?: WorkingHours;
}
```

Adicionar também a configuração de fuso horário da clínica, caso não exista uma configuração persistida equivalente após a verificação do esquema efetivamente implantado.

### Regras

- Permitir dois ou mais períodos no mesmo dia.
- Representar intervalo de almoço.
- Diferenciar expediente não configurado de dia explicitamente fechado.
- Preservar o comportamento legado de 07:00 a 22:00 quando não houver configuração.
- Impedir intervalos invertidos, sobrepostos ou inválidos.
- Impedir novas consultas para profissional inativo.
- Permitir a leitura de histórico de profissionais inativos.
- Reutilizar as mesmas regras em `findConflict`, `prepareAppointment` e `nextFreeSlot`.
- Adaptar as grades para expedientes além da janela atual.
- Usar o fuso da clínica para hoje, agora, confirmações e pendências.

### Migration e segurança

- Adicionar `working_hours` a `professionals`, inicialmente opcional.
- Validar a estrutura JSON no banco.
- Manter cadastro e configuração de profissionais restritos ao dono.
- Preservar `is_member`, `can_write`, `has_role` e `agenda_professional_guard`.
- Implementar validação transacional da disponibilidade no banco.
- Serializar gravações concorrentes por clínica, recurso e data, com ordem de aquisição consistente.

A verificação exclusiva em JavaScript não impede que dois computadores reservem o mesmo horário simultaneamente.

### Store, remote e MCP

- `store.ts`: aplicar valores padrão a demonstrações antigas e validar antes de persistir.
- `remote.ts`: mapear `working_hours` e devolver erros de disponibilidade compreensíveis.
- MCP: atualizar `agendaDb`, `marcar_consulta`, `remarcar_consulta` e leitura de profissionais.
- Reutilizar a lógica de fuso já representada por `clinicNow` em `lib/mcp/kit.ts`, extraindo uma função compartilhada quando apropriado.

### Critérios de aceite

- Profissional que trabalha das 08:00 às 12:00 e das 14:00 às 18:00 não recebe sugestão às 13:00.
- Consulta de 60 minutos não começa às 11:30 se ultrapassar o expediente.
- A grade hachura períodos indisponíveis.
- Duas gravações concorrentes incompatíveis não são aceitas silenciosamente.
- Demonstração, nuvem e MCP aplicam a mesma política.

### Testes

`lib/availability.test.mts`, `lib/agenda.test.mts`, `lib/mcp/mcp.test.mts` e `supabase/tests/agenda_disponibilidade.sql`:

- Fuso do navegador diferente do fuso da clínica.
- Virada de dia, mês e ano.
- Dia fechado e configuração ausente.
- Profissional inativo ou inexistente.
- Consulta sem horário.
- Encaixe autorizado.
- Bloqueio geral.
- Duas gravações simultâneas.
- Acesso vencido.
- Usuário de outra clínica.
- Token MCP sem escopo de escrita.

### Acessibilidade e celular

Editor semanal com controles rotulados, validação textual e botão para copiar períodos entre dias. Evitar sete colunas comprimidas no celular.

### Risco e reversão

Regras excessivamente rígidas podem impedir a operação de clínicas existentes.

**Reversão:** manter a configuração opcional, desativar a aplicação das novas regras por configuração de implantação e preservar os dados preenchidos.

---

## WP-07 — Salas e cadeiras

**Prioridade P2 · Tamanho L**

### Objetivo

Separar o recurso físico do profissional e evitar reserva dupla da mesma sala.

### Alterar

- `lib/types.ts`
- `lib/agenda.ts`
- `lib/store.ts`
- `lib/remote.ts`
- `components/appointment-form.tsx`
- `components/block-dialog.tsx`
- `app/agenda/page.tsx`
- `lib/mcp/db.ts`
- `lib/mcp/store.ts`
- `lib/mcp/supabase-store.ts`
- `lib/mcp/tools.ts`
- `lib/mcp/tools-agenda.ts`
- `lib/mcp/mcp.test.mts`

### Criar

- `components/rooms-dialog.tsx`
- `lib/rooms.ts`
- `lib/rooms.test.mts`
- `supabase/migrations/20261222000002_agenda_salas.sql`
- `supabase/tests/agenda_salas.sql`

### Modelo proposto

```ts
interface Room {
  id: string;
  name: string;
  active: boolean;
}

interface Appointment {
  // Campos existentes
  roomId?: string;
}
```

Adicionar `rooms: Room[]` ao `Db` e `roomId` opcional aos bloqueios quando necessário.

### Migration e RLS

- Criar `rooms` com `clinic_id`, nome e indicador de atividade.
- Adicionar `room_id` opcional a `appointments` e `time_blocks`.
- Criar índices por clínica, sala e data.
- Impedir referências entre clínicas.
- Permitir leitura por membros autorizados.
- Restringir gerenciamento ao dono com acesso vigente.
- Preferir inativação para preservar o histórico.
- Não converter automaticamente profissionais existentes em salas.

### Regras

| Situação | Resultado |
|---|---|
| Mesmo profissional, salas diferentes, mesmo horário | Conflito |
| Profissionais diferentes, mesma sala, mesmo horário | Conflito |
| Profissionais e salas diferentes | Permitido |
| Sala não informada | Compatibilidade com registros antigos |
| Sala inativa | Impedir nova reserva |
| Consulta cancelada | Liberar recurso |
| Bloqueio de sala | Impedir reserva naquele recurso |

### Store, remote e MCP

Adicionar cadastro, edição, consulta e inativação nas duas camadas. Atualizar mapeamentos e ferramentas MCP de criação, remarcação e listagem.

A reserva de sala deve participar da mesma transação de disponibilidade do WP-06.

### Critérios de aceite

- Cadastro e filtro por sala funcionando.
- Nenhuma reserva dupla acidental.
- Histórico sem sala permanece acessível.
- As quatro combinações principais de conflito passam nos testes.

### Testes

`lib/rooms.test.mts`, `lib/agenda.test.mts`, `lib/mcp/mcp.test.mts` e `supabase/tests/agenda_salas.sql`.

Incluir concorrência, identidade de clínica, sala inativa, reagendamento, bloqueio, acesso vencido, profissional inativo e consulta sem horário.

### Acessibilidade e celular

Seletor de sala com rótulo visível, opção “Sem sala definida” e mensagem textual de conflito.

### Risco e reversão

O sistema atual permite que clínicas utilizem profissionais como representação de cadeiras. A transição deve ser manual e assistida.

**Reversão:** ocultar as funcionalidades de salas e manter as referências opcionais no banco.

---

## WP-08 — Cor manual, recorrência e sessões de tratamento

**Prioridade P2 · Tamanho L**

### Objetivo

Permitir personalização individual, séries de agendamentos confiáveis e indicação de sessões vinculadas ao tratamento.

### Alterar

- `lib/types.ts`
- `lib/agenda.ts`
- `lib/store.ts`
- `lib/remote.ts`
- `components/appointment-form.tsx`
- `components/agenda-status.tsx`
- `app/agenda/page.tsx`
- `lib/mcp/db.ts`
- `lib/mcp/store.ts`
- `lib/mcp/supabase-store.ts`
- `lib/mcp/tools-agenda.ts`
- `lib/mcp/tools.ts`

### Criar

- `lib/appointment-series.ts`
- `lib/appointment-series.test.mts`
- `components/appointment-recurrence.tsx`
- `components/appointment-session.tsx`
- `components/appointment-color-picker.tsx`
- `supabase/migrations/20261222000003_agenda_series_sessoes.sql`
- `supabase/tests/agenda_series.sql`

### Estado atual confirmado

`AppointmentForm` já utiliza `repeatDates` e executa gravações em sequência:

```ts
for (const date of dates) {
  await api.appointments.save({ ...base, date });
  saved++;
}
```

O formulário já prevê o caso em que apenas parte das consultas foi gravada. Essa é a principal dívida técnica deste pacote.

### Modelo proposto

```ts
interface AppointmentRecurrence {
  everyDays: number;
  occurrences: number;
}

interface TreatmentSession {
  planId: string;
  planItemId: string;
  number: number;
  total: number;
}

interface Appointment {
  // Campos existentes
  color?: string;
  seriesId?: string;
  recurrence?: AppointmentRecurrence;
  treatmentSession?: TreatmentSession;
}
```

### Regras de cor

1. Status continua identificado por ícone e texto.
2. A barra lateral continua representando o profissional.
3. Cor manual, quando configurada, substitui o fundo padrão.
4. Fundo e texto devem preservar contraste nos dois temas.
5. Remover a cor manual restaura a apresentação padrão.

### Regras de recorrência

- Reaproveitar `repeatDates` e `MAX_REPEAT`, atualmente 26.
- Validar toda a série antes de gravar.
- Executar criação atômica.
- Permitir editar apenas a ocorrência ou as ocorrências futuras.
- Preservar consultas já atendidas.
- Prevenir duplicidade em reenvio da mesma operação.

### Regras de sessão

- Vincular a `TreatmentPlan` e `PlanItem` existentes.
- Validar paciente, clínica, plano e item.
- Exibir “Sessão 2 de 4” no cartão quando houver espaço.
- Separar sessão agendada de sessão efetivamente realizada.
- Não considerar automaticamente a quantidade comercial do item como quantidade de sessões sem confirmação do dono.

### Migration e RLS

- Criar tabela de séries com `clinic_id`.
- Acrescentar campos opcionais de cor, série e sessão.
- Validar cores e limites numéricos.
- Impedir vínculo com plano de outro paciente ou clínica.
- Garantir transação única para a série.
- Preservar as relações financeiras existentes em `treatments`.

### Store, remote e MCP

- Demonstração deve validar uma cópia completa da série antes de atualizar o estado.
- Nuvem deve utilizar operação transacional.
- MCP deve aceitar os campos novos com validação estrita e limite de lote.
- Escopo `agenda:write` não deve liberar automaticamente informações clínicas adicionais do plano.

### Critérios de aceite

- Uma série de quatro consultas salva quatro ocorrências ou nenhuma.
- Um conflito na terceira ocorrência é explicado antes da gravação.
- A alteração individual não modifica as demais.
- Sessão vinculada incorretamente é rejeitada.
- Consultas antigas continuam funcionando sem campos novos.

### Testes

`lib/appointment-series.test.mts`, `lib/agenda.test.mts`, `lib/mcp/mcp.test.mts` e `supabase/tests/agenda_series.sql`.

Cobrir:

- Limites 1, 26 e acima de 26.
- Virada de mês e ano.
- Ano bissexto.
- Conflito intermediário.
- Profissional inativo em nova reserva.
- Reenvio duplicado.
- Falha de transação.
- Sessão maior que o total.
- Plano de outro paciente.
- Acesso vencido no meio da operação.

### Acessibilidade e celular

Seletor de cores com nomes, indicação de seleção e alternativa textual. Apresentar prévia das datas de forma expansível.

### Risco e reversão

Séries podem multiplicar erros de marcação. A operação precisa ser atômica em todas as camadas.

**Reversão:** desativar novos comandos de série, mantendo as consultas individuais e os vínculos registrados.

---

## WP-09 — Feriados e aniversários

**Prioridade P2 · Tamanho M**

### Objetivo

Conectar a faixa visual do WP-05 a um calendário real da clínica.

### Alterar

- `lib/types.ts`
- `lib/store.ts`
- `lib/remote.ts`
- `lib/agenda.ts`
- `app/agenda/page.tsx`
- `lib/mcp/tools-agenda.ts`
- `lib/mcp/supabase-store.ts`

### Criar

- `lib/holidays.ts`
- `lib/holidays.test.mts`
- `components/holiday-dialog.tsx`
- `supabase/migrations/20261222000004_agenda_feriados.sql`
- `supabase/tests/agenda_feriados.sql`

### Modelo proposto

```ts
interface ClinicHoliday {
  id: string;
  date: string;
  name: string;
  closed: boolean;
}
```

### Implementação

- Disponibilizar calendário nacional versionado e revisável.
- Permitir feriados municipais, estaduais e recessos cadastrados pela clínica.
- Permitir que a clínica trabalhe em um feriado.
- Separar o aviso visual do fechamento efetivo.
- Calcular aniversários a partir de `Patient.birthDate`, sem duplicar esse dado.
- Restringir os aniversários aos pacientes autorizados e ao contexto necessário.

### Migration e RLS

Criar `clinic_holidays`, com leitura por membros da clínica e configuração pelo dono com acesso vigente.

Não criar uma tabela separada de aniversários.

### Store, remote e MCP

Adicionar gerenciamento de feriados nas duas camadas. Considerá-los no cálculo de disponibilidade e na validação MCP.

A leitura de disponibilidade pelo MCP não deve revelar datas de nascimento.

### Critérios de aceite

- Feriado cadastrado aparece no dia correto.
- Feriado com fechamento impede sugestão de horário.
- Feriado aberto mantém a agenda disponível.
- Aniversariante tem indicação acessível.
- Viradas de ano não deslocam datas.

### Testes

`lib/holidays.test.mts`, `lib/agenda-day-markers.test.mts`, `lib/mcp/mcp.test.mts` e `supabase/tests/agenda_feriados.sql`.

Cobrir feriados coincidentes, regras móveis, 29 de fevereiro, fuso horário, exceção da clínica e acesso entre clínicas.

### Acessibilidade e celular

Resumo de feriados e aniversários por dia, com texto acessível e expansão por toque.

### Risco e reversão

Um calendário nacional desatualizado pode bloquear datas incorretamente. Manter origem e versão dos dados, além de permitir correção local.

**Reversão:** desativar a lista nacional e preservar os registros próprios da clínica.

---

# P3 — Novas telas e experiência de operação

## WP-10 — Visões Mês e Programação com URL navegável

**Prioridade P3 · Tamanho L**

### Objetivo

Permitir navegar por períodos maiores, compartilhar a localização da agenda e retornar ao estado anterior pelo navegador.

### Alterar

- `app/agenda/page.tsx`
- `components/agenda-tabs.tsx`
- `lib/format.ts`

### Criar

- `components/agenda-month.tsx`
- `components/agenda-program.tsx`
- `components/agenda-view-selector.tsx`
- `lib/agenda-navigation.ts`
- `lib/agenda-navigation.test.mts`

### Rotas propostas

Recomendo manter `/agenda` como rota principal e utilizar parâmetros de consulta.

```text
/agenda
/agenda?view=day&date=2026-12-21
/agenda?view=week&date=2026-12-21
/agenda?view=month&date=2026-12-21
/agenda?view=program&date=2026-12-21
```

Esta abordagem preserva:

```text
/agenda/confirmar
/agenda/retornos
/agenda/espera
```

Também evita interferência na condição `path === "/agenda"` utilizada pelo onboarding.

### Implementação

**Mês**

- Grade mensal.
- Destaque do dia atual.
- Quantidade de consultas por dia.
- Resumo limitado com ação para visualizar os demais compromissos.
- Feriados, aniversários e bloqueios.
- Clique no dia abre a visão diária.

**Programação**

- Lista cronológica agrupada por data.
- Horário, paciente, procedimento, profissional, sala e status.
- Grupo específico para horários indefinidos.
- Ações reutilizando os fluxos existentes.

### Critérios de aceite

- Atualizar a página mantém data e visão.
- Voltar e avançar do navegador funcionam.
- Datas inválidas recebem tratamento previsível.
- As quatro visões apresentam os mesmos compromissos conforme seus critérios.
- As abas antigas continuam funcionando.

### Dados

Sem migration. Utilizar os registros já carregados e reaproveitar as regras de filtragem e permissões.

MCP permanece com as ferramentas atuais de listagem por período.

### Testes

`lib/agenda-navigation.test.mts`:

- Janeiro para dezembro.
- Fevereiro com 28 e 29 dias.
- Meses com seis semanas visuais.
- Semana abrangendo dois anos.
- Parâmetro de visão inválido.
- Data inexistente.
- Consulta sem horário.
- Navegação com fuso diferente.

Criar `tests/agenda-navigation.spec.ts` para testar histórico do navegador e recarregamento.

### Acessibilidade e celular

A visão Programação deve ser especialmente confortável no celular. O mês pode apresentar contagens e abrir detalhes em painel separado.

### Risco e reversão

Sincronização incorreta entre estado React e URL pode criar ciclos de navegação.

**Reversão:** remover os novos modos e ignorar os parâmetros desconhecidos, preservando `/agenda`.

---

## WP-11 — Filtros avançados

**Prioridade P3 · Tamanho M**

### Objetivo

Permitir que a recepção encontre rapidamente os agendamentos necessários.

### Alterar

- `app/agenda/page.tsx`
- `lib/agenda.ts`
- `lib/mcp/tools.ts`
- `lib/mcp/store.ts`
- `lib/mcp/supabase-store.ts`
- `lib/mcp/mcp.test.mts`

### Criar

- `components/agenda-filters.tsx`
- `lib/agenda-filters.ts`
- `lib/agenda-filters.test.mts`

### Filtros

| Filtro | Comportamento |
|---|---|
| Status | Um ou vários estados |
| Profissional | Seleção múltipla e sem profissional |
| Paciente | Busca por nome ou identificação autorizada |
| Procedimento | Um ou vários procedimentos |
| Sala | Seleção de sala ou sem sala |
| Limpar filtros | Restaurar o estado inicial |

### Implementação

- Reaproveitar `matchesPatient`, `STATUS_ORDER` e `NO_PROFESSIONAL`.
- Extrair a lógica atualmente distribuída entre `everyone`, `live`, `isHidden` e `colAppts`.
- Aplicar os mesmos filtros às quatro visões.
- Exibir quantidade de filtros ativos.
- Permitir consultar cancelados explicitamente.
- Manter bloqueios gerais visíveis mesmo quando profissionais estiverem ocultos.
- Evitar inserir nome, CPF ou telefone em URLs.

### Critérios de aceite

- Combinações de filtros retornam resultados coerentes.
- Limpar filtros restaura a agenda.
- Contadores correspondem aos resultados apresentados.
- O filtro de cancelados funciona, apesar da exclusão atual em `everyone`.
- A pesquisa não altera a disponibilidade real.

### Dados

Sem nova migration. A sala depende do WP-07.

Atualizar `listar_agenda` no MCP com parâmetros opcionais equivalentes e validar os identificadores por clínica.

### Testes

`lib/agenda-filters.test.mts`:

- Nome com e sem acento.
- Múltiplos procedimentos.
- Registro antigo sem sala.
- Profissional inativo.
- Cancelados.
- Sem horário.
- Sem profissional.
- Zero resultados.
- Limpeza de todos os filtros.
- Bloqueio geral com filtro ativo.

### Acessibilidade e celular

Painel recolhível com contagem acessível, opções rotuladas e anúncio discreto da quantidade de resultados.

### Risco e reversão

Filtros persistentes podem fazer o usuário acreditar que a agenda está vazia.

**Reversão:** restaurar filtros simples e o estado padrão.

---

## WP-12 — Formulário unificado de agenda

**Prioridade P3 · Tamanho L**

### Objetivo

Centralizar a criação de consultas, bloqueios, lembretes e eventos sem duplicar formulários existentes.

### Alterar

- `app/agenda/page.tsx`
- `components/appointment-form.tsx`
- `components/block-dialog.tsx`
- `lib/types.ts`
- `lib/store.ts`
- `lib/remote.ts`
- `lib/mcp/db.ts`
- `lib/mcp/tools-agenda.ts`
- `lib/mcp/store.ts`
- `lib/mcp/supabase-store.ts`

### Criar

- `components/agenda-entry-dialog.tsx`
- `components/agenda-reminder-form.tsx`
- `components/agenda-event-form.tsx`
- `lib/agenda-entries.ts`
- `lib/agenda-entries.test.mts`
- `supabase/migrations/20261223000001_agenda_eventos_lembretes.sql`
- `supabase/tests/agenda_eventos.sql`

### Organização

```text
┌─────────────────────────────────────────────────┐
│ Novo compromisso                            ×   │
├─────────────────────────────────────────────────┤
│ Agendamento | Bloqueio | Lembrete | Evento      │
├─────────────────────────────────────────────────┤
│                                                 │
│ Campos específicos do tipo selecionado          │
│                                                 │
├─────────────────────────────────────────────────┤
│                         Cancelar    Salvar       │
└─────────────────────────────────────────────────┘
```

`AppointmentForm` já possui abas internas de Atendimento, Situação e Mais. A implementação deve preservar esses campos, evitando dois conjuntos de abas aninhados desnecessariamente.

### Modelo proposto

```ts
interface AgendaEntry {
  id: string;
  kind: "reminder" | "event";
  title: string;
  date: string;
  time?: string;
  endTime?: string;
  allDay: boolean;
  professionalId?: string;
  patientId?: string;
  completed?: boolean;
}
```

### Links diretos

```text
/agenda?date=2026-12-21&new=appointment
/agenda?date=2026-12-21&new=block
/agenda?date=2026-12-21&new=reminder
/agenda?date=2026-12-21&new=event
```

Não inserir informações identificáveis do paciente nos parâmetros.

### Migration e RLS

Criar `agenda_entries` com `clinic_id`, validação de horários e referências da mesma clínica.

Lembretes não devem ocupar horário automaticamente. Eventos que precisem reservar um recurso devem seguir a política de disponibilidade, sem criar bloqueios duplicados.

### Store, remote e MCP

Implementar criação, edição, conclusão e exclusão nas duas camadas. Adicionar ferramentas MCP específicas dentro dos escopos autorizados e com auditoria.

### Critérios de aceite

- Todos os quatro tipos podem ser criados pelo mesmo ponto de entrada.
- Selecionar uma célula preserva dia, hora e profissional.
- Links diretos funcionam após recarregar.
- Fechar o modal remove o estado correspondente da URL.
- Nenhum fluxo anterior de agendamento ou bloqueio é perdido.
- O mesmo modal não abre duas vezes.

### Testes

`lib/agenda-entries.test.mts`, `lib/mcp/mcp.test.mts`, `supabase/tests/agenda_eventos.sql` e `tests/agenda-dialog.spec.ts`.

Cobrir troca de tipo com dados não salvos, Escape, acesso vencido, horário inválido, eventos de dia inteiro, permissões, paciente de outra clínica e reabertura por URL.

### Acessibilidade e celular

Utilizar `Modal` existente, foco inicial previsível, navegação por setas nas abas, mensagens de erro ligadas aos campos e rodapé visível durante o uso do teclado móvel.

### Risco e reversão

Refatorar simultaneamente todos os formulários pode introduzir regressões. Manter `AppointmentForm`, `BlockDialog` e `BlockDetail` reutilizáveis pelos consumidores antigos.

**Reversão:** restaurar os pontos de entrada anteriores e ocultar eventos e lembretes sem excluir registros.

---

## WP-13 — Painel de chamada para sala de espera

**Prioridade P3 · Tamanho L**

### Objetivo

Permitir que a recepção chame pacientes em uma tela de TV sem expor a ficha clínica.

### Alterar

- `app/agenda/page.tsx`
- `components/shell.tsx`
- `lib/types.ts`
- `lib/store.ts`
- `lib/remote.ts`
- `lib/roles.ts`
- `lib/roles.test.mts`
- `middleware.ts`

### Criar

- `app/agenda/chamada/page.tsx`
- `app/painel-chamada/page.tsx`
- `components/call-display.tsx`
- `components/call-controls.tsx`
- `lib/agenda-calls.ts`
- `lib/agenda-calls.test.mts`
- `supabase/migrations/20261223000002_agenda_chamadas.sql`
- `supabase/tests/agenda_chamadas.sql`

### Implementação

- Ação “Chamar” para pacientes aguardando.
- Indicação de sala ou profissional.
- Última chamada em destaque.
- Histórico curto e temporário.
- Opção de repetir chamada.
- Atualização automática da tela.
- Pareamento seguro da TV com a clínica.
- Demonstração local com sincronização entre abas do mesmo navegador.

### Modelo e segurança

Criar registros de chamada com clínica, agendamento, horário, responsável e identificação pública reduzida.

A TV deve receber somente o conteúdo necessário, como primeiro nome e inicial do sobrenome ou uma senha.

Nunca enviar à TV:

- CPF ou telefone.
- Data de nascimento.
- Procedimentos.
- Observações.
- Prontuário.
- Dados financeiros.

O pareamento deve expirar e ser revogável. Não utilizar uma sessão administrativa completa na TV.

### Store, remote e MCP

- `store.ts`: chamada simulada para demonstração.
- `remote.ts`: comando autorizado e projeção reduzida para exibição.
- MCP: sem comando de chamada por padrão. Se necessário posteriormente, exigir autorização e escopo adequados.

### Critérios de aceite

- Chamada aparece na TV dentro do intervalo definido, com meta inicial de até cinco segundos.
- A TV não consegue consultar a lista completa de pacientes.
- Uma clínica não consegue exibir chamadas de outra.
- Revogar o pareamento interrompe o acesso.
- Acesso vencido impede novas chamadas.
- A tela não altera automaticamente o status clínico do paciente.

### Testes

`lib/agenda-calls.test.mts`, `supabase/tests/agenda_chamadas.sql`, `lib/roles.test.mts` e `tests/agenda-calls.spec.ts`.

Cobrir pareamento expirado, clínica incorreta, replay, chamada repetida, duas TVs, perda de conexão, paciente cancelado e privacidade do conteúdo.

### Acessibilidade e celular

Tipografia grande, contraste elevado, informação visual independente de som, movimento reduzido e controles operacionais acessíveis pelo celular.

### Risco e reversão

O maior risco é expor dados de pacientes em ambiente público.

**Reversão:** desativar a rota de exibição, revogar pareamentos e manter somente registros administrativos autorizados.

---

## WP-14 — Relatório de agendamentos

**Prioridade P3/P4 · Tamanho L**

### Objetivo

Entregar um único módulo de relatório para os dois itens repetidos no briefing, cobrindo faltas, remarcações e ocupação.

### Alterar

- `components/agenda-tabs.tsx`
- `lib/types.ts`
- `lib/agenda.ts`
- `lib/store.ts`
- `lib/remote.ts`
- `lib/roles.ts`
- `lib/mcp/tools-agenda.ts`
- `lib/mcp/store.ts`
- `lib/mcp/supabase-store.ts`

### Criar

- `app/agenda/relatorio/page.tsx`
- `components/agenda-report-filters.tsx`
- `components/agenda-report-summary.tsx`
- `lib/agenda-report.ts`
- `lib/agenda-report.test.mts`
- `supabase/migrations/20261223000003_agenda_historico_relatorios.sql`
- `supabase/tests/agenda_relatorios.sql`

### Indicadores

| Indicador | Regra proposta |
|---|---|
| Agendamentos | Compromissos de pacientes no período |
| Atendidos | Status `done` |
| Faltas | Status `no_show` |
| Cancelamentos | Status `cancelled` |
| Taxa de faltas | Faltas ÷ (atendidos + faltas) |
| Remarcações | Alterações efetivas de data ou hora registradas |
| Ocupação | Minutos reservados ÷ minutos disponíveis |
| Horários livres | Disponibilidade líquida menos ocupação |

### Mudança necessária de dados

O estado atual de um agendamento não informa quantas vezes ele foi remarcado.

Criar histórico de alterações com:

- Clínica.
- Identificador do agendamento.
- Tipo da mudança.
- Data e horário anteriores.
- Data e horário novos.
- Responsável ou origem.
- Momento da alteração.

Manter o histórico operacional necessário após exclusões, com minimização de dados pessoais.

### Regras de cálculo

- Descontar bloqueios, feriados fechados e intervalos de almoço.
- Não somar duas vezes minutos ocupados por encaixes simultâneos.
- Excluir compromissos pessoais das métricas de pacientes.
- Consultas sem horário entram nas contagens, mas não ocupam minutos.
- Tratar denominador zero como indicador indisponível.
- Identificar remarcações anteriores à implantação como dado não disponível.

### Migration e RLS

Registrar mudanças no banco por mecanismo transacional, cobrindo operações da interface e MCP.

Restringir consulta ao histórico conforme permissões. Impedir alteração direta do histórico por usuários comuns.

### Store, remote e MCP

- Demonstrar histórico equivalente no armazenamento local.
- Consultar agregações da clínica na nuvem.
- MCP pode disponibilizar indicadores agregados quando autorizado, sem ampliar acesso a prontuário ou dados financeiros.

### Critérios de aceite

- Uma consulta remarcada duas vezes contabiliza duas remarcações no histórico.
- Um encaixe não faz a ocupação ultrapassar 100% pela duplicação de minutos.
- Filtros por período, profissional e sala produzem resultados conferíveis.
- Não são apresentados números históricos inventados.

### Testes

`lib/agenda-report.test.mts`, `supabase/tests/agenda_relatorios.sql` e `lib/mcp/mcp.test.mts`.

Cobrir minutos sobrepostos, profissional inativo, dia fechado, consulta sem horário, ausência de dados, virada de mês, período anterior ao histórico, papel sem acesso e clínica incorreta.

### Acessibilidade e celular

Apresentar indicadores acompanhados de descrição e tabela acessível. No celular, usar uma coluna para os indicadores principais.

### Risco e reversão

A ausência de uma definição comum de ocupação e remarcação pode gerar divergência com a percepção da clínica.

**Reversão:** ocultar o relatório, mantendo o histórico registrado para utilização posterior.

---

# P4 — Novos módulos

## WP-15 — Estoque com lotes e validade

**Prioridade P4 · Tamanho L**

### Objetivo

Controlar materiais odontológicos por lote, quantidade e vencimento.

### Alterar

- `components/shell.tsx`
- `lib/types.ts`
- `lib/store.ts`
- `lib/remote.ts`
- `lib/roles.ts`
- `lib/roles.test.mts`
- `middleware.ts`

### Criar

- `app/estoque/page.tsx`
- `components/inventory-product-dialog.tsx`
- `components/inventory-lot-dialog.tsx`
- `components/inventory-movement-dialog.tsx`
- `components/inventory-expiry-list.tsx`
- `lib/inventory.ts`
- `lib/inventory.test.mts`
- `supabase/migrations/20261224000001_estoque_lotes.sql`
- `supabase/tests/estoque.sql`

### Modelo proposto

| Entidade | Dados principais |
|---|---|
| `InventoryProduct` | Nome, unidade, estoque mínimo e atividade |
| `InventoryLot` | Produto, lote, validade e data de entrada |
| `InventoryMovement` | Lote, quantidade, tipo, responsável e motivo |

### Funcionalidades

- Cadastro de materiais.
- Entrada por lote.
- Saída manual.
- Ajuste justificado.
- Saldo por produto e lote.
- Alertas de estoque baixo.
- Alertas de validade.
- Identificação de lotes vencidos.
- Sugestão de utilização dos lotes com vencimento mais próximo.

Não incluir baixa automática vinculada a procedimentos neste primeiro pacote.

### Migration e RLS

Criar tabelas separadas de produtos, lotes e movimentações, sempre vinculadas à clínica.

- Impedir retirada superior ao saldo em operação transacional.
- Impedir transferência de lote entre clínicas.
- Preservar histórico de movimentações.
- Permitir correção por movimentação compensatória.
- Aplicar papéis específicos definidos pelo dono.

### Store, remote e MCP

- Adicionar coleções ao `Db` e valores padrão em `emptyDb`.
- Implementar operações equivalentes nas duas camadas.
- Não conceder acesso automático ao estoque por `agenda:write`.
- Manter o MCP sem exposição do módulo inicialmente, salvo decisão de criar escopos próprios.

### Critérios de aceite

- A entrada aumenta o saldo.
- A retirada reduz o saldo.
- Duas retiradas simultâneas não produzem saldo negativo.
- Lotes vencidos recebem identificação clara.
- O histórico permite conferir a origem do saldo.
- Acesso vencido mantém leitura, bloqueando movimentações.

### Testes

`lib/inventory.test.mts`, `supabase/tests/estoque.sql` e `lib/roles.test.mts`.

Cobrir quantidade inválida, lote duplicado, validade do dia, virada de data, unidades, duas retiradas simultâneas, ajuste compensatório e isolamento de clínicas.

### Acessibilidade e celular

Alertas com texto e ícone. Tabelas com alternativa em lista no celular. Formulários de movimentação com campos numéricos adequados ao toque.

### Risco e reversão

Erros de concorrência ou arredondamento podem comprometer saldos. Definir unidade e precisão antes de iniciar.

**Reversão:** desativar o módulo e manter o histórico intacto.

---

## WP-16 — Agendamento online do paciente

**Prioridade P4 · Tamanho L**

### Objetivo

Permitir que pacientes solicitem ou reservem horários disponíveis sem acesso ao sistema interno.

### Alterar

- `lib/types.ts`
- `lib/agenda.ts`
- `lib/store.ts`
- `lib/remote.ts`
- `components/shell.tsx`
- `middleware.ts`

### Criar

- `app/agendar/[slug]/page.tsx`
- `app/api/agendamento-online/disponibilidade/route.ts`
- `app/api/agendamento-online/reservar/route.ts`
- `components/online-booking-form.tsx`
- `components/online-booking-settings.tsx`
- `lib/online-booking.ts`
- `lib/online-booking.test.mts`
- `supabase/migrations/20261224000002_agendamento_online.sql`
- `supabase/tests/agendamento_online.sql`

### Fluxo proposto

1. Paciente abre o endereço público da clínica.
2. Seleciona procedimento disponibilizado online.
3. Seleciona profissional, quando permitido.
4. Escolhe data e horário.
5. Preenche identificação mínima.
6. Confirma a solicitação.
7. A agenda interna recebe a reserva com origem online.

### Modelo de dados

- Configuração pública da clínica.
- Endereço público único.
- Procedimentos e profissionais habilitados.
- Antecedência mínima e máxima.
- Duração aplicável.
- Identificador de idempotência da reserva.
- Origem da marcação.

### Segurança e RLS

A rota pública deve fornecer somente horários disponíveis.

Nunca expor diretamente ao visitante:

- Coleção `appointments`.
- Pacientes cadastrados.
- Motivos de bloqueio.
- Profissionais não publicados.
- Dados internos da clínica.
- Credenciais privilegiadas do Supabase.

As operações públicas devem utilizar validação no servidor, limitação de requisições, controles contra abuso e reserva transacional.

Não criar uma política anônima ampla de leitura ou escrita sobre as tabelas internas.

### Store, remote e MCP

- Demonstração com fluxo local claramente identificado como simulado.
- Nuvem reutilizando as regras do WP-06, WP-07 e WP-09.
- MCP deve reconhecer a origem da consulta, sem compartilhar ferramentas administrativas com o visitante.
- Não cadastrar silenciosamente pacientes duplicados quando a identificação for ambígua.

### Critérios de aceite

- Somente horários realmente disponíveis aparecem.
- Duas pessoas tentando o mesmo horário não conseguem reservar simultaneamente.
- A repetição da mesma solicitação não duplica a marcação.
- Clínica desativada ou com acesso vencido não aceita novas reservas.
- O paciente não consegue consultar dados de terceiros.

### Testes

`lib/online-booking.test.mts`, `supabase/tests/agendamento_online.sql` e `tests/online-booking.spec.ts`.

Cobrir:

- Fuso diferente do navegador.
- Virada de dia.
- Antecedência insuficiente.
- Horário vencido durante o preenchimento.
- Reserva simultânea.
- Profissional ou sala inativa.
- Feriado e bloqueio.
- Reenvio.
- Clínica incorreta.
- Ausência de dados pessoais nas respostas públicas.

### Acessibilidade e celular

Fluxo prioritariamente móvel, com horários em botões amplos, instruções claras, foco em erros e confirmação legível sem depender de cor.

### Risco e reversão

É o pacote com maior exposição pública e risco de reserva indevida.

**Reversão:** desativar a configuração pública da clínica e os endpoints de reserva. Preservar agendamentos já criados.

---

## WP-17 — Abstração para confirmação automática por WhatsApp

**Prioridade P4 · Tamanho M**

### Objetivo

Preparar a arquitetura de confirmação automática para futura utilização da API oficial da Meta.

**Limite do pacote:** nenhuma integração externa, envio real ou cadastro de credenciais.

### Alterar

- `lib/types.ts`
- `lib/store.ts`
- `lib/remote.ts`
- `lib/agenda.ts`
- `components/message-templates-card.tsx`

### Criar

- `lib/notifications/provider.ts`
- `lib/notifications/mock-provider.ts`
- `lib/notifications/confirmation.ts`
- `lib/notifications/confirmation.test.mts`
- `components/confirmation-settings.tsx`
- `supabase/migrations/20261224000003_agenda_confirmacoes.sql`
- `supabase/tests/agenda_confirmacoes.sql`

### Contrato proposto

```ts
interface ConfirmationProvider {
  sendConfirmation(
    input: ConfirmationRequest
  ): Promise<ConfirmationResult>;
}
```

Implementar somente um provedor simulado, sem comunicação externa.

### Modelo de dados

- Registro de preferência de contato.
- Identificação do agendamento.
- Momento previsto.
- Estado da tentativa.
- Chave de idempotência.
- Quantidade de tentativas.
- Último erro sanitizado.

### Regras

- Reaproveitar `needsConfirmation` e `agendaPending`.
- Impedir confirmação duplicada.
- Invalidar programação anterior ao remarcar.
- Cancelar programação ao cancelar a consulta.
- Respeitar preferência de contato.
- Não programar envio para compromisso pessoal.
- Não tratar uma simulação como mensagem entregue.
- Não registrar conteúdo sensível desnecessário.

Há uma divergência já existente que deve ser corrigida durante essa revisão. O comentário de `needsConfirmation` menciona dois dias seguintes, enquanto o parâmetro padrão da função é sete.

### Migration e RLS

Criar fila ou registro de confirmações por clínica, protegida por RLS. Separar configurações administrativas de registros operacionais.

Acesso vencido impede criação de novas tentativas.

### Store, remote e MCP

- Demonstrar o agendamento simulado de confirmações.
- Persistir estado equivalente na nuvem.
- MCP pode consultar o estado autorizado da confirmação em fase posterior.
- Não disponibilizar nenhuma ferramenta de envio real.

### Critérios de aceite

- Nenhuma chamada de rede para a Meta.
- Nenhuma credencial exigida.
- Simulação explicitamente identificada.
- Repetição não duplica tentativas.
- Remarcação invalida tentativa antiga.
- Cancelamento impede processamento posterior.
- Ausência de autorização de contato impede programação.

### Testes

`lib/notifications/confirmation.test.mts` e `supabase/tests/agenda_confirmacoes.sql`.

Cobrir duplicidade, fuso horário, mudança de data, consulta sem horário, telefone ausente, acesso vencido, cancelamento, falha simulada e isolamento entre clínicas.

### Acessibilidade e celular

Exibir estado com texto claro e distinguir “simulado”, “pendente”, “cancelado” e “falhou”.

### Risco e reversão

O usuário pode interpretar uma simulação como confirmação real.

**Reversão:** manter o recurso desativado por padrão e remover a interface experimental. Nenhuma conexão externa precisará ser desfeita.

---

# 3. Ordem de execução e dependências

## 3.1. Sequência recomendada

```text
P1 — DESIGN
│
├── WP-01  Altura e cabeçalho
├── WP-02  Grade elástica
├── WP-03  Cartões
├── WP-04  Painel e ações rápidas
└── WP-05  Faixa diária
          │
          ▼
    REVISÃO VISUAL DO DONO
          │
          ▼
P2 — DADOS
│
├── WP-06  Expediente e disponibilidade
├── WP-07  Salas
├── WP-08  Recorrência e sessões
└── WP-09  Feriados
          │
          ▼
    REVISÃO DE DADOS E SEGURANÇA
          │
          ▼
P3 — TELAS
│
├── WP-10  Mês e Programação
├── WP-11  Filtros
├── WP-12  Formulário unificado
├── WP-13  Painel de chamada
└── WP-14  Relatórios
          │
          ▼
P4 — EXPANSÃO
│
├── WP-15  Estoque
├── WP-16  Agendamento online
└── WP-17  Confirmação automática simulada
```

## 3.2. Dependências específicas

| Pacote | Depende de | Motivo |
|---|---|---|
| WP-01 | — | Ajuste visual inicial |
| WP-02 | WP-01 | Utiliza a nova área disponível |
| WP-03 | WP-02 | Cartões dependem da geometria |
| WP-04 | WP-01, WP-02 | Organização dos controles |
| WP-05 | WP-02 | Faixa integrada à grade |
| WP-06 | P1 aprovada | Alimenta a disponibilidade real |
| WP-07 | WP-06 | Compartilha regras de conflito |
| WP-08 | WP-06, WP-07 | Série deve validar todos os recursos |
| WP-09 | WP-05, WP-06 | Marcadores e disponibilidade |
| WP-10 | WP-02, WP-05 | Reutiliza apresentação e datas |
| WP-11 | WP-07, WP-10 | Sala e quatro visões |
| WP-12 | WP-04, WP-08, WP-10 | Ações, recorrência e URLs |
| WP-13 | WP-07 | Direcionamento para sala |
| WP-14 | WP-06, WP-07, WP-09 | Cálculo de ocupação |
| WP-15 | Independente funcionalmente | Compartilha infraestrutura |
| WP-16 | WP-06, WP-07, WP-09 | Disponibilidade segura |
| WP-17 | WP-06, WP-08 | Fuso, cancelamento e remarcação |

## 3.3. Trabalho paralelo seguro

Os pacotes completos não devem ser enviados simultaneamente a agentes diferentes quando incluírem os mesmos arquivos centrais.

O paralelismo seguro deve acontecer primeiro em arquivos isolados.

| Frente paralela | Agente A | Agente B | Agente C |
|---|---|---|---|
| Visual | `agenda-toolbar.tsx` | `agenda-card.ts` e componente de cartão | `agenda-mini-calendar.tsx` |
| Disponibilidade | `availability.ts` | `rooms.ts` | `holidays.ts` |
| Novas visões | `agenda-month.tsx` | `agenda-program.tsx` | `agenda-filters.ts` |
| Novos módulos | `inventory.ts` | `online-booking.ts` | `notifications/` |

Cada agente escreve somente seus arquivos e testes isolados. O responsável pela integração conecta as entregas aos arquivos compartilhados, respeitando a ordem de dependências.

## 3.4. Conflitos prováveis de merge

| Arquivo | Risco | Estratégia |
|---|---|---|
| `app/agenda/page.tsx` | Muito alto | Um integrador por vez |
| `lib/types.ts` | Muito alto | Alterações sequenciais de contrato |
| `lib/store.ts` | Muito alto | Um responsável por pacote de dados |
| `lib/remote.ts` | Muito alto | Mesmo responsável da camada local |
| `lib/agenda.ts` | Alto | Extrair regras novas em módulos próprios |
| `components/appointment-form.tsx` | Alto | Integrar WP-06, 07, 08 e 12 em sequência |
| `components/shell.tsx` | Alto | Separar alterações de agenda e novos módulos |
| `lib/mcp/tools-agenda.ts` | Alto | Revisão centralizada de permissões |
| `lib/mcp/supabase-store.ts` | Alto | Revisar filtros de clínica a cada alteração |
| `app/globals.css` | Médio | Um responsável pelos tokens |
| `package.json` | Médio | Responsável único pela inclusão de testes |
| `supabase/migrations/` | Médio | Reservar previamente os números |

### Regra de integração

O agente que alterar `lib/types.ts` em um pacote de dados deve ser responsável por coordenar também `store.ts`, `remote.ts` e as adaptações do MCP daquele pacote.

Isso reduz a chance de um campo funcionar na demonstração e desaparecer na nuvem.

---

# 4. Divisão sugerida em subagentes

A divisão abaixo é uma proposta para a implementação futura. Nenhum subagente precisa modificar arquivos durante esta etapa de planejamento.

## Agente A — Estrutura visual

**Pacotes:** WP-01 e WP-02.

```text
Leia PRODUCT.md, DESIGN.md e a agenda atual antes de implementar.
Execute WP-01 e WP-02 em commits separados, começando pela altura útil.
Extraia a barra da agenda, a grade e o mini-calendário em componentes.
Preserve layoutLanes, encaixes, profissionais e compromissos sem horário.
Teste 1366×599, desktop, celular, teclado e os dois temas.
Não altere banco, store.ts, remote.ts, MCP ou formulários.
```

## Agente B — Cartões e identidade visual

**Pacote:** WP-03.

```text
Implemente o WP-03 usando os tokens e componentes do SmillicOS.
Extraia o cartão, priorizando o nome do paciente e o horário.
Use STATUS_CARD para situação e proColor para o profissional.
Preserve StatusPopover, comanda, encaixes e informações acessíveis.
Valide cartões estreitos, temas claro e escuro e uso por toque.
Não altere persistência, regras de conflito ou navegação.
```

## Agente C — Ações e marcadores

**Pacotes:** WP-04 e WP-05.

```text
Execute WP-04 e WP-05 em commits independentes.
Simplifique o painel lateral e crie o menu de ações rápidas.
Reutilize os diálogos e as permissões já existentes.
Prepare a faixa diária, os aniversários e as hachuras de disponibilidade.
Não invente feriados nem horários de funcionamento da clínica.
Não modifique migrations, contratos de dados ou regras do MCP.
```

## Agente D — Disponibilidade e recursos físicos

**Pacotes:** WP-06 e WP-07.

```text
Implemente expediente individual e salas em duas etapas separadas.
Centralize regras puras de disponibilidade e conflito de recursos.
Atualize types.ts, store.ts, remote.ts e MCP de forma coordenada.
Crie migrations aditivas com RLS, isolamento de clínica e concorrência.
Teste fuso, virada de dia, inativos, encaixes e acesso vencido.
Não altere o design global, relatórios ou módulos comerciais.
```

## Agente E — Séries e calendário

**Pacotes:** WP-08 e WP-09.

```text
Implemente cor manual, séries atômicas, sessões e feriados.
Reutilize repeatDates e preserve os agendamentos antigos.
Valide vínculos de plano, item, paciente, sala e clínica.
Atualize demonstração, nuvem e MCP sem ampliar escopos indevidamente.
Teste falha intermediária, duplicidade, ano bissexto e cancelamentos.
Não modifique o financeiro ou a estrutura do prontuário.
```

## Agente F — Visões e filtros

**Pacotes:** WP-10 e WP-11.

```text
Crie Mês e Programação mantendo as rotas atuais da agenda.
Sincronize visão e data com parâmetros seguros de URL.
Crie filtros comuns para status, profissional, paciente, sala e procedimento.
Reutilize os componentes existentes de cartões e ações.
Teste recarregamento, histórico, datas inválidas e telas pequenas.
Não altere o esquema do banco ou as regras de disponibilidade.
```

## Agente G — Formulário e eventos

**Pacote:** WP-12.

```text
Implemente o formulário único para os quatro tipos de compromisso.
Preserve AppointmentForm, BlockDialog e seus consumidores antigos.
Crie eventos e lembretes com persistência local e remota equivalente.
Adicione migration, RLS, validação de clínica e suporte seguro no MCP.
Teste links diretos, troca de abas, cancelamento e dados não salvos.
Não modifique recorrência, estoque, relatórios ou pagamentos.
```

## Agente H — Chamada e relatórios

**Pacotes:** WP-13 e WP-14.

```text
Implemente painel de chamada e relatório em commits separados.
Restrinja a TV à identificação pública mínima e pareamento revogável.
Registre histórico de remarcações com origem e horário das mudanças.
Calcule ocupação sem duplicar períodos simultâneos.
Teste permissões, isolamento de clínicas e privacidade das respostas.
Não exponha prontuário, dados financeiros ou sessão administrativa na TV.
```

## Agente I — Estoque

**Pacote:** WP-15.

```text
Crie o módulo independente de estoque com produto, lote e movimentação.
Garanta histórico de entradas, saídas, ajustes e validade.
Implemente saldos transacionais e prevenção de saldo negativo.
Mantenha demonstração, nuvem, RLS e permissões equivalentes.
Teste concorrência, vencimento, acesso vencido e isolamento de clínicas.
Não altere a agenda nem automatize baixa por procedimento.
```

## Agente J — Agendamento online

**Pacote:** WP-16.

```text
Crie a experiência pública de agendamento com dados mínimos.
Reutilize a disponibilidade central e valide toda reserva no servidor.
Implemente idempotência, isolamento de clínicas e prevenção de abuso.
Teste reservas simultâneas e ausência de dados privados nas respostas.
Mantenha o funcionamento público desativado até configuração do dono.
Não conceda acesso anônimo amplo às tabelas internas ou ao MCP.
```

## Agente K — Confirmações simuladas

**Pacote:** WP-17.

```text
Crie somente a abstração e o provedor simulado de confirmações.
Reutilize needsConfirmation e as regras de acesso da clínica.
Implemente idempotência, cancelamento e reagendamento de tentativas.
Garanta que toda simulação seja identificada claramente na interface.
Teste fuso horário, duplicidade, ausência de consentimento e falhas.
Não integre a Meta, não solicite credenciais e não envie mensagens.
```

## Agente de integração e revisão

Responsável pela sequência de merges e validação final.

```text
Revise cada pacote contra seus critérios de aceite antes da integração.
Controle alterações nos arquivos compartilhados e contratos de dados.
Confira equivalência entre store, remote, banco e ferramentas MCP.
Execute testes, lint, TypeScript, build e revisão visual em demonstração.
Revise RLS, acesso vencido, papéis e isolamento entre clínicas.
Não acrescente funcionalidades fora do pacote em revisão.
```

---

# 5. Checklist de qualidade por pacote

## 5.1. Comandos obrigatórios

Executar futuramente dentro de `web/`:

```powershell
Set-Location "D:\PROJETOS IA\sistema-odonto\web"

npm test

npm run lint

npx tsc --noEmit

npm run build
```

Todos devem terminar com código de saída zero.

O `package.json` atual executa explicitamente os testes de:

- `lib/format.test.mts`
- `lib/odontogram.test.mts`
- `lib/roles.test.mts`
- `lib/mcp/mcp.test.mts`
- `lib/agenda.test.mts`

**Atenção:** criar um novo arquivo `.test.mts` não faz com que ele seja executado automaticamente pelo `npm test` atual.

Cada pacote que criar testes deve adicioná-los ao comando de testes ou incluí-los em um executor comum aprovado.

Exemplo de execução individual durante o desenvolvimento:

```powershell
node --experimental-strip-types lib/agenda.test.mts

node --experimental-strip-types lib/mcp/mcp.test.mts

node --experimental-strip-types lib/availability.test.mts
```

O último arquivo será criado no WP-06.

Os arquivos `.spec.ts` propostos pressupõem a adoção de um executor de testes de navegador, como Playwright. Não considerei essa infraestrutura como já disponível no projeto.

---

## 5.2. Demonstração em porta livre

Antes de iniciar, confirmar que o ambiente está configurado para demonstração local, sem utilizar dados reais de pacientes.

Sugestão de comando PowerShell para escolher uma porta livre:

```powershell
Set-Location "D:\PROJETOS IA\sistema-odonto\web"

$porta = 3100

while (
  Get-NetTCPConnection `
    -LocalPort $porta `
    -State Listen `
    -ErrorAction SilentlyContinue
) {
  $porta++
}

Write-Host "Porta selecionada: $porta"

npm run dev -- --port $porta
```

Abrir o endereço informado pelo servidor.

Exemplo:

```text
http://localhost:3100/agenda
```

Confirmar visualmente que o sistema está em demonstração. Uma porta diferente cria uma origem de navegador diferente e pode fazer o armazenamento local aparecer vazio.

Utilizar a mesma massa de dados demonstrativa nos comparativos.

---

## 5.3. Matriz de verificação visual

| Resolução | Finalidade |
|---|---|
| 1366 × 599 | Comparação direta com os prints atuais |
| 1366 × 768 | Notebook convencional |
| 1920 × 1080 | Desktop amplo |
| 1024 × 768 | Tablet horizontal |
| 390 × 844 | Celular |
| 360 × 800 | Celular estreito |

Para cada resolução relevante:

- [ ] Tema claro.
- [ ] Tema escuro.
- [ ] Agenda vazia.
- [ ] Agenda com consultas.
- [ ] Um profissional.
- [ ] Vários profissionais.
- [ ] Horários sobrepostos.
- [ ] Consulta sem horário.
- [ ] Compromisso pessoal.
- [ ] Bloqueio.
- [ ] Paciente com nome longo.
- [ ] Acesso vencido.
- [ ] Navegação por teclado.
- [ ] Zoom do navegador em 200%.
- [ ] Ausência de rolagem horizontal global indevida.

---

## 5.4. Checklist específico de cada pacote

| Pacote | Condição necessária para aprovação |
|---|---|
| WP-01 | Altura útil medida e onboarding preservado |
| WP-02 | Coluna única elástica e alinhamento correto em todas as larguras |
| WP-03 | Nome legível, status identificável e ações acessíveis |
| WP-04 | Ações rápidas funcionais e filtradas por papel |
| WP-05 | Faixa diária sem perda de consultas sem horário |
| WP-06 | Disponibilidade consistente na interface, banco e MCP |
| WP-07 | Conflito de sala e profissional validado simultaneamente |
| WP-08 | Série atômica, cor válida e vínculo correto de sessão |
| WP-09 | Feriados e aniversários corretos no fuso da clínica |
| WP-10 | URLs, histórico, Mês e Programação funcionando |
| WP-11 | Combinação e limpeza de filtros coerentes |
| WP-12 | Quatro tipos de compromisso sem regressão |
| WP-13 | TV recebe somente identificação mínima |
| WP-14 | Indicadores conferidos com massa de dados conhecida |
| WP-15 | Saldos corretos e impossibilidade de retirada excessiva |
| WP-16 | Reserva pública segura e sem vazamento de dados |
| WP-17 | Simulação funcional e zero chamadas externas |

---

## 5.5. Revisão obrigatória de migrations e RLS

Aplicável aos pacotes WP-06, WP-07, WP-08, WP-09 e WP-12 a WP-17.

### Estrutura

- [ ] Migration com numeração única.
- [ ] Alterações preferencialmente aditivas.
- [ ] Novos campos opcionais ou com padrão compatível.
- [ ] Índices adequados às consultas por clínica e período.
- [ ] Chaves estrangeiras validadas.
- [ ] Referências pertencentes à mesma clínica.
- [ ] Nenhuma exclusão em cascata indevida de registros clínicos ou financeiros.
- [ ] Validação de limites no banco e na aplicação.

### RLS

- [ ] RLS habilitada nas tabelas novas.
- [ ] `SELECT` restrito aos membros autorizados.
- [ ] `INSERT` com `WITH CHECK`.
- [ ] `UPDATE` com `USING` e `WITH CHECK`.
- [ ] `DELETE` conforme papel e finalidade.
- [ ] `clinic_id` protegido contra mudança indevida.
- [ ] `can_write` considerado nas gravações.
- [ ] `can_see_patient` considerado quando houver vínculo com paciente.
- [ ] Funções privilegiadas com permissões restritas e `search_path` seguro.
- [ ] Teste com duas clínicas independentes.

### Matriz de papéis

| Operação | Dono | Dentista | Recepção | Financeiro |
|---|---|---|---|---|
| Consultar agenda autorizada | Sim | Sim | Sim | Sim |
| Excluir consulta | Sim | Não | Sim | Não |
| Gerenciar profissionais | Sim | Não | Não | Não |
| Gerenciar salas proposto | Sim | Não | Não | Não |
| Acessar vendas | Sim | Não | Não | Sim |
| Configurar agenda online proposto | Sim | Não | Não | Não |
| Gravar com acesso vencido | Não | Não | Não | Não |

A tabela preserva as restrições confirmadas em `lib/roles.ts`, `canDeleteAppointment` e na migration de exclusão. As permissões identificadas como propostas precisam de aprovação do dono.

### Testes de banco

Se a infraestrutura local do Supabase estiver configurada, utilizar um banco descartável de desenvolvimento.

```powershell
npx supabase status

npx supabase migration list --local

npx supabase db lint --local

npx supabase test db
```

A disponibilidade da CLI e da infraestrutura de testes SQL deve ser confirmada antes da execução.

Não aplicar migrations automaticamente em produção como parte da revisão.

---

## 5.6. Revisão específica do MCP

Os arquivos `lib/mcp/db.ts`, `lib/mcp/tools-agenda.ts` e `lib/mcp/supabase-store.ts` precisam de atenção especial.

O último declara explicitamente que utiliza `service role`, ignorando RLS.

Checklist:

- [ ] Toda consulta contém restrição efetiva por `clinic_id`.
- [ ] Identificadores recebidos pertencem à clínica autorizada.
- [ ] Escopos de leitura e escrita são verificados.
- [ ] Token inválido ou revogado é rejeitado.
- [ ] Acesso vencido impede escrita.
- [ ] Limites de lote continuam aplicados.
- [ ] Campos desconhecidos são rejeitados conforme o contrato.
- [ ] Operações destrutivas mantêm suas exigências atuais.
- [ ] Auditoria registra a operação necessária sem dados sensíveis excessivos.
- [ ] Campos clínicos adicionais não são liberados pelo simples acesso à agenda.
- [ ] Novas regras de disponibilidade não podem ser ignoradas por ferramentas MCP.

---

## 5.7. Critérios gerais para considerar um pacote pronto

Um pacote só deve ser encerrado quando:

- [ ] Os critérios de aceite específicos forem cumpridos.
- [ ] Os quatro comandos obrigatórios passarem.
- [ ] Os novos testes estiverem incluídos na execução regular.
- [ ] O modo demonstração funcionar.
- [ ] O modo nuvem tiver sido validado em ambiente de teste quando aplicável.
- [ ] Os papéis e o acesso vencido forem verificados.
- [ ] A revisão visual estiver registrada.
- [ ] Não houver regressão fora do pacote.
- [ ] O caminho de reversão estiver documentado.
- [ ] O commit contiver somente alterações relacionadas ao pacote.

---

# 6. Plano de revisão para o dono

## 6.1. Organização de branches

Utilizar uma branch por pacote.

```text
branch principal
│
├── melhoria/wp-01-altura-agenda
├── melhoria/wp-02-grade-elastica
├── melhoria/wp-03-cartoes-agenda
├── melhoria/wp-04-acoes-rapidas
├── melhoria/wp-05-faixa-diaria
├── melhoria/wp-06-disponibilidade
├── melhoria/wp-07-salas
├── melhoria/wp-08-series-sessoes
├── melhoria/wp-09-feriados
├── melhoria/wp-10-visoes-agenda
├── melhoria/wp-11-filtros
├── melhoria/wp-12-formulario-unificado
├── melhoria/wp-13-painel-chamada
├── melhoria/wp-14-relatorio-agenda
├── melhoria/wp-15-estoque
├── melhoria/wp-16-agendamento-online
└── melhoria/wp-17-confirmacoes
```

A branch principal efetiva deve ser confirmada com `git branch --show-current` antes da implementação.

Cada branch começa a partir da última dependência aprovada.

---

## 6.2. Um commit final por pacote

O histórico observado utiliza mensagens como `fix:`, `feat:` e `fix(mcp):`.

Mensagens sugeridas, seguindo esse padrão:

| Pacote | Mensagem de commit |
|---|---|
| WP-01 | `fix(agenda): ampliar a altura útil da grade` |
| WP-02 | `fix(agenda): distribuir colunas e melhorar leitura dos horários` |
| WP-03 | `feat(agenda): destacar paciente, situação e profissional nos cartões` |
| WP-04 | `feat(agenda): simplificar painel e adicionar ações rápidas` |
| WP-05 | `feat(agenda): adicionar faixa diária e indicadores visuais` |
| WP-06 | `feat(agenda): configurar expediente e validar disponibilidade` |
| WP-07 | `feat(agenda): cadastrar salas e impedir reservas conflitantes` |
| WP-08 | `feat(agenda): adicionar cores, séries e sessões de tratamento` |
| WP-09 | `feat(agenda): exibir feriados e aniversários` |
| WP-10 | `feat(agenda): adicionar mês, programação e navegação por data` |
| WP-11 | `feat(agenda): filtrar consultas por situação, paciente e recursos` |
| WP-12 | `feat(agenda): unificar criação de consultas, bloqueios e eventos` |
| WP-13 | `feat(agenda): adicionar painel de chamada da sala de espera` |
| WP-14 | `feat(agenda): registrar remarcações e calcular ocupação` |
| WP-15 | `feat(estoque): controlar materiais, lotes e validade` |
| WP-16 | `feat(agenda): disponibilizar agendamento online por clínica` |
| WP-17 | `feat(agenda): preparar confirmação automática com provedor simulado` |

Durante o desenvolvimento podem existir commits intermediários. Para revisão e integração, consolidar o pacote em um commit final.

---

## 6.3. Prints antes e depois

Preservar os arquivos atuais:

```text
replica/screens/smillicos-app-agenda-dia.jpg
replica/screens/smillicos-app-agenda-semana.jpg
replica/screens/smillicos-app-novo-agendamento.jpg
```

Criar futuramente evidências com nomenclatura consistente:

```text
replica/screens/
├── wp-01-antes-desktop-1366x599.jpg
├── wp-01-depois-desktop-1366x599.jpg
├── wp-02-antes-dia-um-profissional.jpg
├── wp-02-depois-dia-um-profissional.jpg
├── wp-03-antes-semana.jpg
├── wp-03-depois-semana.jpg
├── wp-03-depois-semana-escuro.jpg
├── wp-04-depois-menu-rapido.jpg
├── wp-05-depois-faixa-diaria.jpg
└── ...
```

### Regras de captura

- Mesma resolução.
- Mesmo zoom.
- Mesma data.
- Mesmos pacientes fictícios.
- Mesmos profissionais.
- Mesmo estado de abertura do painel.
- Mesmo tema no comparativo principal.
- Print adicional no tema escuro e no celular.
- Nenhuma informação de paciente real.

Os prints do concorrente permanecem apenas como referência de pesquisa. Não devem ser incorporados ao aplicativo.

---

## 6.4. Modelo de apresentação de cada pacote

Cada entrega ao dono deve seguir uma estrutura curta.

### Exemplo do WP-03

**Problema observado**

Na visão Semana, o horário e os controles ocupavam o espaço necessário para identificar o paciente.

**Alteração realizada**

O nome passa a ter prioridade, o status ganha fundo próprio e o profissional permanece identificado pela barra lateral.

**Antes**

`replica/screens/wp-03-antes-semana.jpg`

**Depois**

`replica/screens/wp-03-depois-semana.jpg`

**Verificações**

- Identificação do paciente.
- Alteração de status.
- Abertura da comanda.
- Consultas curtas.
- Tema escuro.
- Celular.
- Navegação por teclado.

**Impacto nos dados**

Nenhum.

**Reversão**

Reverter o commit do WP-03.

Esse formato permite avaliar uma mudança sem precisar compreender toda a arquitetura técnica.

---

## 6.5. Como revisar tecnicamente

Comandos de leitura para o responsável pela revisão:

```powershell
git status --short

git log -5 --oneline

git show --stat HEAD

git diff HEAD~1 HEAD -- web/app/agenda

git diff HEAD~1 HEAD -- web/components

git diff HEAD~1 HEAD -- web/lib

git diff HEAD~1 HEAD -- web/supabase/migrations
```

Em pacotes exclusivamente visuais, o último comando deve mostrar ausência de alterações de banco.

---

## 6.6. Como desfazer um pacote

### Pacotes exclusivamente visuais

Depois da aprovação para reversão:

```powershell
git revert <hash-do-commit>
```

Em seguida, executar novamente os testes, lint, TypeScript e build.

Esse procedimento registra a reversão e preserva o histórico.

### Pacotes com migrations

Reverter o código Git não desfaz uma migration já aplicada ao Supabase.

A estratégia deve ser:

1. Desativar a funcionalidade afetada.
2. Confirmar quais dados novos já existem.
3. Restaurar uma versão compatível da aplicação.
4. Preservar tabelas e colunas aditivas sempre que possível.
5. Criar uma migration corretiva se houver necessidade de modificar regras.
6. Validar novamente RLS e integridade dos vínculos.
7. Confirmar que registros financeiros e clínicos permanecem intactos.

Não excluir automaticamente tabelas com dados reais para desfazer uma funcionalidade.

### Pacotes dependentes

Se WP-07 depender de WP-06, a reversão do WP-06 precisa considerar primeiro os recursos introduzidos pelo WP-07.

Aplicar a reversão em ordem inversa de dependência ou preparar uma correção compatível.

---

# 7. Perguntas em aberto para o dono

Estas são as oito decisões de produto que não podem ser determinadas apenas pelo código.

| Nº | Pergunta | Minha recomendação |
|---|---|---|
| 1 | Qual deve ser o padrão visual dos cartões quando houver cor manual? | Fundo por status, barra por profissional e cor manual opcional substituindo apenas o fundo. Preservar o ícone do status. |
| 2 | A recepção pode marcar consultas fora do expediente ou sobre bloqueios? | Permitir encaixe consciente para dono e recepção, com confirmação explícita e registro. Nunca permitir reserva dupla silenciosa. |
| 3 | A sala será obrigatória em todas as clínicas? | Torná-la opcional por padrão. Permitir obrigatoriedade configurável para clínicas com várias cadeiras. |
| 4 | Como deve funcionar uma série quando uma ocorrência tiver conflito? | Não gravar parcialmente. Mostrar os conflitos e permitir corrigir as datas antes de salvar a série inteira. |
| 5 | O total de sessões deve vir automaticamente da quantidade do item do plano? | Usar um total de sessões explícito vinculado ao item, pois quantidade comercial e quantidade de consultas podem ser diferentes. |
| 6 | O que deve significar “Nova venda” no menu rápido? | Inicialmente abrir a criação de oportunidade já existente em Vendas, identificando claramente essa ação. |
| 7 | Como o paciente deve ser identificado na TV da sala de espera? | Primeiro nome e inicial do sobrenome, com opção de usar somente senha para clínicas que desejarem maior privacidade. |
| 8 | O agendamento online entra confirmado ou precisa de validação da recepção? | Entrar como `to_confirm`, reservando o horário e deixando a confirmação final para a recepção inicialmente. |

---

# Recomendação final

**Começaria pelos cinco pacotes de P1 e faria uma revisão visual completa antes de qualquer migration.**

A ordem de maior retorno imediato é:

1. **WP-01** — recuperar espaço vertical.
2. **WP-02** — fazer a agenda ocupar a largura disponível.
3. **WP-03** — tornar os pacientes e status legíveis.
4. **WP-04** — simplificar a operação diária.
5. **WP-05** — organizar informações de dia inteiro.

Esses cinco pacotes resolvem as principais diferenças visuais identificadas na comparação sem introduzir risco de migração de dados.

A base atual do SmillicOS já oferece funcionalidades importantes, especialmente comanda, encaixes, bloqueios, pendências e integração com o MCP. O melhor aproveitamento desse investimento é preservar essas capacidades e melhorar progressivamente a interface e as regras que as sustentam.

**Resultado desta etapa:** 17 pacotes planejados, com dependências, critérios de aceite, arquivos, migrations propostas, testes, segurança, divisão de trabalho e estratégia de reversão. Nenhum arquivo do projeto foi modificado.