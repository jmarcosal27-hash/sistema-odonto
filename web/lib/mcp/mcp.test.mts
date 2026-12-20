/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from "node:assert/strict";
import { handleMcp } from "./protocol.ts";
import { bearerToken, generateToken, hashToken } from "./tokens.ts";
import type { AuditEntry, McpStore, TokenRow, ApptRow } from "./store.ts";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const P1 = "11111111-1111-4111-8111-111111111111", P2 = "22222222-2222-4222-8222-222222222222";
const NOW = new Date("2026-12-20T15:00:00Z");

const tA = generateToken(), tB = generateToken(), tExp = generateToken(), tRev = generateToken(), tAll = generateToken(), tRev2 = generateToken();
const tokens = new Map<string, TokenRow>([
  [tA.hash, { id: "ta", clinicId: A, name: "A", scopes: ["agenda:read", "pacientes:read", "procedimentos:read"], expiresAt: "2027-01-01T00:00:00Z", revokedAt: null }],
  [tB.hash, { id: "tb", clinicId: B, name: "B", scopes: ["agenda:read", "pacientes:read"], expiresAt: "2027-01-01T00:00:00Z", revokedAt: null }],
  [tExp.hash, { id: "te", clinicId: A, name: "E", scopes: ["agenda:read"], expiresAt: "2026-12-01T00:00:00Z", revokedAt: null }],
  [tRev.hash, { id: "tr", clinicId: A, name: "R", scopes: ["agenda:read"], expiresAt: "2027-01-01T00:00:00Z", revokedAt: "2026-12-10T00:00:00Z" }],
  [tRev2.hash, { id: "tn", clinicId: A, name: "N", scopes: ["agenda:read"], expiresAt: "2027-01-01T00:00:00Z", revokedAt: null }],
  [tAll.hash, { id: "tall", clinicId: A, name: "All", scopes: ["agenda:read", "pacientes:read", "financeiro:read", "clinico:read", "sensivel:read"], expiresAt: "2027-01-01T00:00:00Z", revokedAt: null }],
]);

const patients = [
  { id: P1, clinicId: A, fullName: "Maria Silva", birthDate: "1990-05-10", sex: "female", lastVisitAt: "2026-11-01", recallEnabled: true, cpf: "123.456.789-09", phone: "(11) 98888-7777", email: "m@x.com", address: { rua: "X" }, notes: "obs" },
  { id: P2, clinicId: B, fullName: "Maria Outra Clinica", birthDate: null, sex: null, lastVisitAt: null, recallEnabled: true, cpf: null, phone: null, email: null, address: null, notes: null },
];
const appt = (id: string, clinicId: string, date: string, status: string): ApptRow & { clinicId: string } => ({ id, clinicId, date, time: "09:00:00", durationMinutes: 30, status, kind: "consultation", title: "Titulo livre", patientId: P1, patientName: "Maria Silva", professionalId: null, professionalName: "Dra. Ana", procedures: ["Limpeza"], notes: "nota livre" });
const appts = [appt("a1", A, "2026-12-21", "to_confirm"), appt("a2", A, "2026-12-10", "confirmed"), appt("a3", A, "2026-12-10", "done"), appt("b1", B, "2026-12-21", "to_confirm")];

const log: AuditEntry[] = [];
const calls = new Map<string, number>();
const seenClinics: string[] = [];
const store: McpStore = {
  async findToken(h) { return tokens.get(h) ?? null; },
  async touchToken() {},
  async countCallsSince(id) { return calls.get(id) ?? 0; },
  async audit(e) { log.push(e); },
  async clinic(c) { seenClinics.push(c); return { name: "C", timezone: "America/Sao_Paulo" }; },
  async appointments(c, q) { seenClinics.push(c); return appts.filter((a) => a.clinicId === c && a.date >= q.from && a.date <= q.to); },
  async pendingAppointments(c, q) { seenClinics.push(c); return appts.filter((a) => a.clinicId === c && a.date >= q.since && (a.status === "to_confirm" || a.date <= q.today) && a.status !== "done" && a.status !== "cancelled"); },
  async searchPatients(c, n) { seenClinics.push(c); return patients.filter((p) => p.clinicId === c && p.fullName.toLowerCase().includes(n.toLowerCase())); },
  async patient(c, id) { seenClinics.push(c); return patients.find((p) => p.clinicId === c && p.id === id) ?? null; },
  async patientUpcoming() { return []; }, async patientTreatments() { return []; }, async patientBudgets() { return []; },
  async patientOpenBalance() { return { openCents: 10000, overdueCents: 2500 }; },
  async finance() { return { receivedCents: 100000, overdueCents: 5000, overdueCount: 2, upcomingCents: 7000, upcomingCount: 1, expensesCents: 30000 }; },
  async procedures() { return [{ id: "p", specialty: "Geral", group: null, name: "Limpeza", priceCents: 15000, custom: false }]; },
};

const call = (token: string | null, payload: unknown, method = "POST", raw?: string) =>
  handleMcp({ method, authorization: token ? `Bearer ${token}` : null, body: raw ?? JSON.stringify(payload) }, { store, now: () => NOW });
const rpc = (id: number, method: string, params?: unknown) => ({ jsonrpc: "2.0", id, method, params });
const tool = (name: string, args: unknown = {}) => rpc(1, "tools/call", { name, arguments: args });
const body = (r: { body: unknown }) => r.body as any;

// --- tokens
assert.match(tA.token, /^smo_[A-Za-z0-9_-]{43}$/);
assert.equal(tA.hash, hashToken(tA.token));
assert.equal(tA.hash.length, 64);
assert.equal(bearerToken(`Bearer ${tA.token}`), tA.token);
assert.equal(bearerToken("Bearer abc"), null);
assert.equal(bearerToken(null), null);

// --- autenticação
for (const t of [null, "smo_" + "x".repeat(43), tExp.token, tRev.token]) {
  const r = await call(t, rpc(1, "ping"));
  assert.equal(r.status, 401); assert.ok(r.headers["www-authenticate"]);
}
assert.equal((await call(tA.token, null, "GET")).status, 405);

// --- protocolo
let r = await call(tA.token, rpc(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } }));
assert.equal(r.status, 200);
assert.equal(body(r).result.protocolVersion, "2025-06-18");
assert.ok(body(r).result.capabilities.tools);
r = await call(tA.token, rpc(1, "initialize", { protocolVersion: "1999-01-01" }));
assert.equal(body(r).result.protocolVersion, "2025-06-18");
r = await call(tA.token, { jsonrpc: "2.0", method: "notifications/initialized" });
assert.equal(r.status, 202); assert.equal(r.body, null);
assert.deepEqual(body(await call(tA.token, rpc(2, "ping"))).result, {});
assert.equal(body(await call(tA.token, rpc(3, "foo/bar"))).error.code, -32601);
assert.equal((await call(tA.token, null, "POST", "{nao-json")).status, 400);
assert.equal((await call(tA.token, [rpc(1, "ping")])).status, 400, "lote recusado");
assert.equal((await call(tA.token, null, "POST", "x".repeat(40_000))).status, 413);

// --- tools/list respeita escopos e é somente leitura
r = await call(tA.token, rpc(1, "tools/list"));
const names = body(r).result.tools.map((t: any) => t.name).sort();
assert.deepEqual(names, ["buscar_paciente", "listar_agenda", "listar_consultas_pendentes", "listar_procedimentos", "resumo_paciente"]);
assert.ok(!names.includes("resumo_financeiro"));
assert.ok(body(r).result.tools.every((t: any) => t.annotations.readOnlyHint === true && t.inputSchema.type === "object"));
assert.ok((body(await call(tAll.token, rpc(1, "tools/list"))).result.tools as any[]).some((t) => t.name === "resumo_financeiro"));

// --- escopo negado
r = await call(tA.token, tool("resumo_financeiro"));
assert.equal(body(r).result.isError, true);
assert.equal(log.at(-1)!.status, "denied");

// --- validação zod
r = await call(tA.token, tool("listar_agenda", { data: "20/12/2026" }));
assert.equal(body(r).error.code, -32602);
r = await call(tA.token, tool("listar_agenda", { data: "2026-12-21", extra: 1 }));
assert.equal(body(r).error.code, -32602, "campos extras recusados");
r = await call(tA.token, tool("listar_agenda", { data: "2026-02-30" }));
assert.equal(body(r).error.code, -32602, "30/02 não existe");
r = await call(tA.token, tool("listar_agenda", { de: "2026-01-01", ate: "2026-12-31" }));
assert.equal(body(r).result.isError, true, "período longo demais");
assert.equal(body(await call(tA.token, tool("nao_existe"))).error.code, -32602);

// --- dados e isolamento entre clínicas
r = await call(tA.token, tool("listar_agenda", { data: "2026-12-21" }));
let d = body(r).result.structuredContent;
assert.deepEqual(d.consultas.map((c: any) => c.id), ["a1"]);
assert.equal(d.consultas[0].observacoes, undefined, "sem observações sem escopo sensível");
assert.equal(d.consultas[0].titulo, undefined, "sem título livre sem escopo sensível");
assert.equal(d.consultas[0].procedimentos, undefined, "sem procedimentos sem clinico:read");
assert.equal(d.consultas[0].paciente, "Maria Silva");
r = await call(tAll.token, tool("listar_agenda", { data: "2026-12-21" }));
d = body(r).result.structuredContent;
assert.deepEqual(d.consultas[0].procedimentos, ["Limpeza"]); assert.equal(d.consultas[0].titulo, "Titulo livre");
r = await call(tRev2.token, tool("listar_agenda", { data: "2026-12-21" }));
d = body(r).result.structuredContent;
assert.equal(d.consultas[0].paciente, undefined, "sem pacientes:read não traz o nome");
d = body(await call(tA.token, tool("listar_agenda", { data: "2026-12-21" }))).result.structuredContent;
r = await call(tB.token, tool("listar_agenda", { data: "2026-12-21" }));
assert.deepEqual(body(r).result.structuredContent.consultas.map((c: any) => c.id), ["b1"]);
r = await call(tA.token, tool("resumo_paciente", { id: P2 })); // paciente da clínica B
assert.equal(body(r).result.isError, true);
r = await call(tA.token, tool("buscar_paciente", { nome: "maria" }));
d = body(r).result.structuredContent;
assert.equal(d.total, 1);
assert.equal(d.pacientes[0].cpf, undefined); assert.equal(d.pacientes[0].email, undefined);
assert.equal(d.pacientes[0].telefone, "***7777");
assert.ok(!JSON.stringify(body(r)).includes("98888"), "telefone completo não vaza");
r = await call(tAll.token, tool("buscar_paciente", { nome: "maria" }));
assert.equal(body(r).result.structuredContent.pacientes[0].cpf, "123.456.789-09");
assert.equal(body(r).result.structuredContent.pacientes[0].telefone, "(11) 98888-7777");

// --- resumo_paciente: histórico clínico só com clinico:read
d = body(await call(tA.token, tool("resumo_paciente", { id: P1 }))).result.structuredContent;
assert.equal(d.ultimos_atendimentos, "requer escopo clinico:read");

// --- resumo_paciente: financeiro só com escopo
d = body(await call(tA.token, tool("resumo_paciente", { id: P1 }))).result.structuredContent;
assert.equal(d.financeiro, "requer escopo financeiro:read");
d = body(await call(tAll.token, tool("resumo_paciente", { id: P1 }))).result.structuredContent;
assert.deepEqual(d.financeiro, { em_aberto: 100, vencido: 25 });

// --- pendentes, financeiro, procedimentos
d = body(await call(tA.token, tool("listar_consultas_pendentes"))).result.structuredContent;
assert.deepEqual(d.a_confirmar.map((c: any) => c.id), ["a1"]);
assert.deepEqual(d.passadas_sem_desfecho.map((c: any) => c.id), ["a2"]);
d = body(await call(tAll.token, tool("resumo_financeiro"))).result.structuredContent;
assert.equal(d.de, "2026-12-01"); assert.equal(d.saldo, 700); assert.equal(d.recebido, 1000);
d = body(await call(tA.token, tool("listar_procedimentos", { busca: "limp" }))).result.structuredContent;
assert.equal(d.procedimentos[0].preco, 150);

// --- todas as consultas ao store usaram a clínica do token
assert.ok(seenClinics.length > 0 && seenClinics.every((c) => c === A || c === B));

// --- auditoria: registra chamadas e só nomes de argumentos
const last = log.filter((e) => e.tool === "buscar_paciente").at(-1)!;
assert.deepEqual(last.argKeys, ["nome"]);
assert.ok(!JSON.stringify(log).includes("maria"), "valores de argumentos não vão para o log");
await call(tA.token, tool("listar_procedimentos", { segredo_do_cliente: 1 }));
await call(tA.token, rpc(9, "metodo/inventado_pelo_cliente"));
await call(tA.token, tool("ferramenta_inventada"));
assert.ok(!JSON.stringify(log).includes("inventad") && !JSON.stringify(log).includes("segredo"), "identificadores desconhecidos viram constante");
assert.ok(log.some((e) => e.method === "unknown") && log.some((e) => e.tool === "unknown"));
assert.ok(log.every((e) => e.clinicId && e.tokenId));

// --- limite de requisições
calls.set("ta", 60);
r = await call(tA.token, rpc(1, "ping"));
assert.equal(r.status, 429); assert.equal(r.headers["retry-after"], "60");
assert.equal(log.at(-1)!.status, "rate_limited");
calls.set("ta", 59);
assert.equal((await call(tA.token, rpc(1, "ping"))).status, 200);

// --- auditoria falhando = fail closed (dados não saem)
const failing: McpStore = { ...store, async audit() { throw new Error("db"); } };
await assert.rejects(handleMcp({ method: "POST", authorization: `Bearer ${tA.token}`, body: JSON.stringify(tool("listar_procedimentos")) }, { store: failing, now: () => NOW }));

console.log("mcp: ok");
