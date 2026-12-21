// Estoque por lote e validade: SOMENTE a regra (sem tela, sem banco, sem papel de acesso). Puro.
// Precisão definida aqui: quantidades são INTEIROS na menor unidade (ex.: 1 caixa de 100 luvas = 100 unidades). Nada de decimal,
// para o saldo nunca acumular erro de arredondamento. O saldo não é guardado: sai da soma das movimentações (histórico = origem do saldo).
export type MovementKind = "in" | "out" | "adjust";
export interface Product { id: string; name: string; unit: string; minStock: number; active: boolean }
export interface Lot { id: string; productId: string; code: string; expiresOn?: string; receivedOn: string }
/** `qty` com sinal: entrada > 0, saída < 0, ajuste pode ser os dois (correção por movimentação compensatória, nunca editar o passado). */
export interface Movement { id: string; lotId: string; kind: MovementKind; qty: number; reason: string; at: string; by?: string }

export const MAX_QTY = 1_000_000;
const isQty = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && Math.abs(n) <= MAX_QTY;

export const lotBalance = (moves: Movement[], lotId: string) => moves.reduce((s, m) => (m.lotId === lotId ? s + m.qty : s), 0);
/** Saldo do produto. Com `today`, só conta lote utilizável (vencido fica de fora); sem `today`, conta tudo. */
export const productBalance = (lots: Lot[], moves: Movement[], productId: string, today?: string) => lots.filter((l) => l.productId === productId && !(today && isExpiredLot(l, today))).reduce((s, l) => s + lotBalance(moves, l.id), 0);
const isExpiredLot = (lot: Pick<Lot, "expiresOn">, today: string) => !!lot.expiresOn && lot.expiresOn < today;

/** Vencido = a validade já passou (o próprio dia da validade ainda vale). Sem validade nunca vence. */
export const isExpired = (lot: Pick<Lot, "expiresOn">, today: string) => !!lot.expiresOn && lot.expiresOn < today;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400_000);
export const daysToExpire = (lot: Pick<Lot, "expiresOn">, today: string) => (lot.expiresOn ? daysBetween(today, lot.expiresOn) : null);

/** Valida uma movimentação contra o saldo. Retirada acima do saldo é recusada; lote vencido não pode ter saída para uso (só ajuste de descarte). Lança Error. */
export function checkStockMove(m: { kind: MovementKind; qty: number; reason: string }, lot: Lot, balance: number, today: string, readOnly = false): void {
  if (readOnly) throw new Error("Acesso vencido: o estoque fica só para consulta.");
  if (!isQty(m.qty) || m.qty === 0) throw new Error("Informe uma quantidade inteira diferente de zero.");
  if (m.kind === "in" && m.qty < 0) throw new Error("Entrada precisa ser positiva.");
  if (m.kind === "out" && m.qty > 0) throw new Error("Saída precisa ser negativa.");
  if (m.kind === "adjust" && !m.reason.trim()) throw new Error("Ajuste precisa de justificativa.");
  if (balance + m.qty < 0) throw new Error(`Saldo insuficiente: o lote tem ${balance}.`);
  if (m.kind === "out" && isExpired(lot, today)) throw new Error("Lote vencido: não use. Registre o descarte como ajuste.");
}

/** Cadastro de lote: código único por produto (sem diferenciar caixa), validade com data real. */
export function checkLot(l: { productId: string; code: string; expiresOn?: string }, existing: Lot[]): void {
  const code = l.code.trim();
  if (!code) throw new Error("Informe o código do lote.");
  if (existing.some((x) => x.productId === l.productId && x.code.trim().toLowerCase() === code.toLowerCase())) throw new Error("Já existe um lote com esse código para este produto.");
  if (l.expiresOn && !/^\d{4}-\d{2}-\d{2}$/.test(l.expiresOn)) throw new Error("Validade inválida.");
  if (l.expiresOn && new Date(`${l.expiresOn}T12:00:00Z`).toISOString().slice(0, 10) !== l.expiresOn) throw new Error("Validade inválida.");
}

export type Alert = { kind: "low" | "expired" | "expiring"; productId: string; lotId?: string; text: string };
/** Alertas: estoque abaixo do mínimo (só produto ativo), lote vencido com saldo, lote que vence nos próximos `warnDays` com saldo. */
export function alerts(products: Product[], lots: Lot[], moves: Movement[], today: string, warnDays = 30): Alert[] {
  const out: Alert[] = [];
  for (const p of products.filter((x) => x.active)) {
    const bal = productBalance(lots, moves, p.id, today);
    if (bal < p.minStock) out.push({ kind: "low", productId: p.id, text: `${p.name}: ${bal} ${p.unit} (mínimo ${p.minStock})` });
    for (const l of lots.filter((x) => x.productId === p.id)) {
      const b = lotBalance(moves, l.id);
      if (b <= 0) continue;
      const d = daysToExpire(l, today);
      if (d === null) continue;
      if (d < 0) out.push({ kind: "expired", productId: p.id, lotId: l.id, text: `${p.name}, lote ${l.code}: vencido há ${-d} ${-d === 1 ? "dia" : "dias"} (${b} ${p.unit})` });
      else if (d <= warnDays) out.push({ kind: "expiring", productId: p.id, lotId: l.id, text: `${p.name}, lote ${l.code}: vence ${d === 0 ? "hoje" : `em ${d} ${d === 1 ? "dia" : "dias"}`} (${b} ${p.unit})` });
    }
  }
  return out;
}

/** Qual lote usar primeiro: o de vencimento mais próximo entre os com saldo e não vencidos (sem validade por último; empate pelo mais antigo). */
export function suggestLot(lots: Lot[], moves: Movement[], productId: string, today: string): Lot | undefined {
  return lots.filter((l) => l.productId === productId && lotBalance(moves, l.id) > 0 && !isExpired(l, today))
    .sort((a, b) => (a.expiresOn ?? "9999-12-31").localeCompare(b.expiresOn ?? "9999-12-31") || a.receivedOn.localeCompare(b.receivedOn) || a.code.localeCompare(b.code))[0];
}
