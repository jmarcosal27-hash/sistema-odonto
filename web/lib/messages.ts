// Modelos de mensagem (confirmação e retorno): variáveis e preenchimento num lugar só. Sem imports de execução.

export const MESSAGE_VARS = ["nome", "data", "hora", "profissional"] as const;
export type MessageVars = { nome: string; data?: string; hora?: string; profissional?: string };

export const MESSAGE_VARS_HINT = "Use {nome}, {data}, {hora} e {profissional}: são trocados pelos dados de cada paciente.";

export function fillTemplate(body: string, v: MessageVars): string {
  return body
    .replaceAll("{nome}", v.nome)
    .replaceAll("{data}", v.data ?? "")
    .replaceAll("{hora}", v.hora ?? "a combinar")
    .replaceAll("{profissional}", v.profissional ?? "");
}

/** Variáveis entre chaves que não existem (ex.: {nom}): avisam erro de digitação antes de salvar. */
export function unknownVars(body: string): string[] {
  const found = body.match(/\{[^{}\s]+\}/g) ?? [];
  return [...new Set(found.filter((t) => !(MESSAGE_VARS as readonly string[]).includes(t.slice(1, -1))))];
}

export const hasPhone = (phone?: string) => (phone ?? "").replace(/\D/g, "").length >= 10;
