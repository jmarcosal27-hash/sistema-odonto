/**
 * Cobrança e bloqueio por vencimento ainda NÃO começaram. Com false: nada fica "vencido" na tela, a aba/aviso de assinatura some
 * e a página de assinatura só explica. Para começar a cobrar, mude para true (o banco também precisa voltar a prazos curtos:
 * ver replica/REVISAO.md, seção "Sem cobrança por enquanto"). Nada é apagado: Stripe, planos e a lógica continuam no código.
 */
export const BILLING_ENABLED = false;
