// Regras puras de busca e de paciente duplicado. Sem imports de execução (roda direto no Node nos testes).

type P = { id?: string; fullName: string; phone?: string; cpf?: string };

/** Minúsculas, sem acento e com espaços simples. */
export const plainText = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
export const digitsOf = (s?: string) => (s ?? "").replace(/\D/g, "");

/** Distância de edição entre dois textos curtos (nomes). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** Nomes iguais ou quase: mesma sequência de palavras (em qualquer ordem) ou até 2 letras de diferença. */
export function similarNames(a: string, b: string): boolean {
  const x = plainText(a), y = plainText(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if ([...x.split(" ")].sort().join(" ") === [...y.split(" ")].sort().join(" ")) return true;
  return Math.min(x.length, y.length) >= 8 && editDistance(x, y) <= 2;
}

/** Mesmo celular: compara os 8 últimos dígitos (ignora DDD, 55 e o 9 inicial). */
export function samePhone(a?: string, b?: string): boolean {
  const x = digitsOf(a), y = digitsOf(b);
  return x.length >= 8 && y.length >= 8 && x.slice(-8) === y.slice(-8);
}

export type Duplicate<T> = { patient: T; reason: "cpf" | "name_phone" | "name"; text: string };

/**
 * Pacientes que parecem ser a mesma pessoa. CPF igual é certeza (bloqueia no cadastro).
 * Nome parecido com mesmo telefone ou nome idêntico avisam, mas a pessoa pode seguir.
 * Telefone igual com nome diferente não avisa (família divide número).
 */
export function findDuplicates<T extends P>(patients: T[], c: P): Duplicate<T>[] {
  const cpf = digitsOf(c.cpf);
  const out: Duplicate<T>[] = [];
  for (const p of patients) {
    if (c.id && p.id === c.id) continue;
    if (cpf.length === 11 && digitsOf(p.cpf) === cpf) out.push({ patient: p, reason: "cpf", text: "mesmo CPF" });
    else if (samePhone(p.phone, c.phone) && similarNames(p.fullName, c.fullName)) out.push({ patient: p, reason: "name_phone", text: "nome e telefone parecidos" });
    else if (plainText(p.fullName) === plainText(c.fullName) && plainText(c.fullName)) out.push({ patient: p, reason: "name", text: "mesmo nome" });
  }
  const rank = { cpf: 0, name_phone: 1, name: 2 };
  return out.sort((a, b) => rank[a.reason] - rank[b.reason]);
}

/** Busca por nome (sem acento nem caixa), telefone ou CPF (só dígitos, a partir de 3). */
export function matchesPatientQuery(p: P, query: string): boolean {
  const q = plainText(query);
  if (!q) return true;
  const d = digitsOf(query);
  if (d.length >= 3 && (digitsOf(p.phone).includes(d) || digitsOf(p.cpf).includes(d))) return true;
  return plainText(p.fullName).includes(q);
}
