# Pendências: onboarding (T4), menu e papéis (T13), mensagens (T5)

## T4 Onboarding
- Progresso do assistente e horários de funcionamento ficam no `localStorage` (chave `smillicos-onboarding-v1:<clinicId|demo>`, `web/lib/onboarding.ts`). Não valem em outro aparelho.
- Falta migration: colunas jsonb em `clinics` (ex.: `onboarding_progress`, `work_hours`) + leitura em `loadRemote` e escrita em `updateProfile` (`remote.ts`/`store.ts`/`types.ts`). Feito de propósito sem tocar nesses arquivos.
- A agenda ainda não lê os horários de funcionamento (a tela de agenda é de outro agente).
- Preços sugeridos: o catálogo não traz valores; os campos vêm vazios e são opcionais.

## T13 Papéis
- Regras em `web/lib/roles.ts` (testadas em `roles.test.mts`), aplicadas no menu (`shell.tsx`), na página (aviso "Sem acesso") e no `middleware.ts` (redireciona; consulta `clinic_members` só nas rotas protegidas).
- Recepção: sem Financeiro (Vendas, Caixa, Financeiro, Convênios, Indicadores), sem Plano/Prótese e sem Ajustes. Dentista: sem Financeiro e sem Assinatura. Financeiro: sem Plano/Prótese e sem Assinatura.
- A RLS do banco não restringe leitura de caixa/convênios para recepção (só `expenses` é restrita a dono/financeiro). Para proteção real dos dados, reforçar as policies numa migration.

## T5 WhatsApp
- Hoje: modelos em Ajustes ({nome} {data} {hora} {profissional}) e envio por link `wa.me` (a pessoa clica e envia). Paciente sem celular recebe aviso e atalho para cadastrar.
- Falta para envio automático: contratar provedor WhatsApp Business API (Meta Cloud API ou BSP), templates de mensagem aprovados pela Meta, credenciais em variáveis de servidor (nunca no cliente), rota de envio (cron/fila) e webhook de status/resposta (SIM/NÃO) que atualize `appointments.status`, além de consentimento (opt-in) do paciente.
