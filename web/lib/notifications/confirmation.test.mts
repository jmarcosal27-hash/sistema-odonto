import assert from "node:assert/strict";
import { jobKey, planConfirmations, runDue, type ConfirmationJob } from "./confirmation.ts";
import { mockProvider } from "./mock-provider.ts";

const now = new Date("2026-12-21T08:00:00");
const ap = (o: object = {}) => ({ id: "a1", patientId: "p1", kind: "consultation", status: "to_confirm", date: "2026-12-23", time: "10:00", durationMinutes: 30, ...o });
const pt = (o: object = {}) => ({ id: "p1", phone: "(11) 98888-7777", contactAllowed: true, ...o });
const plan = (o: Record<string, unknown> = {}) => planConfirmations({ appointments: [ap()], patients: [pt()], jobs: [], now, ...o } as never);

// Caminho feliz: cria 1, 24 h antes.
let p = plan();
assert.equal(p.create.length, 1);
assert.equal(p.create[0].key, "a1|2026-12-23|10:00");
assert.equal(p.create[0].dueAt, new Date("2026-12-22T10:00:00").toISOString());
// Já passou da hora de enviar (consulta amanhã cedo): sai agora, nunca no passado.
p = plan({ appointments: [ap({ date: "2026-12-21", time: "18:00" })] });
assert.equal(p.create[0].dueAt, now.toISOString());
// Não programa: pessoal, sem horário, sem telefone, sem autorização (falso ou ausente), outra situação, paciente inexistente.
assert.equal(plan({ appointments: [ap({ kind: "personal" })] }).create.length, 0);
assert.equal(plan({ appointments: [ap({ time: undefined })] }).create.length, 0, "consulta sem horário");
assert.equal(plan({ patients: [pt({ phone: "" })] }).create.length, 0);
assert.equal(plan({ patients: [pt({ phone: "abc" })] }).create.length, 0);
assert.equal(plan({ patients: [pt({ contactAllowed: false })] }).create.length, 0);
assert.equal(plan({ patients: [pt({ contactAllowed: undefined })] }).create.length, 0, "sem registro de autorização = não programa");
assert.equal(plan({ appointments: [ap({ status: "confirmed" })] }).create.length, 0);
assert.equal(plan({ appointments: [ap({ patientId: "x" })] }).create.length, 0);
// Fora da janela de 7 dias.
assert.equal(plan({ appointments: [ap({ date: "2027-01-15" })] }).create.length, 0);
// Idempotência: repetir o planejamento não duplica, e vale para tarefa já simulada.
const job = (o: Partial<ConfirmationJob> = {}): ConfirmationJob => ({ id: "j1", appointmentId: "a1", key: jobKey(ap()), dueAt: now.toISOString(), status: "pending", attempts: 0, ...o });
assert.equal(plan({ jobs: [job()] }).create.length, 0);
assert.equal(plan({ jobs: [job({ status: "simulated" })] }).create.length, 0);
assert.equal(plan({ appointments: [ap(), ap()] }).create.length, 1, "duas linhas iguais");
// Remarcou: a antiga vira superseded e uma nova é criada.
p = plan({ appointments: [ap({ date: "2026-12-24" })], jobs: [job()] });
assert.deepEqual(p.cancel, [{ jobId: "j1", status: "superseded" }]);
assert.equal(p.create[0].key, "a1|2026-12-24|10:00");
// Cancelou, confirmou ou sumiu: cancela a pendente.
for (const o of [{ status: "cancelled" }, { status: "confirmed" }]) assert.deepEqual(plan({ appointments: [ap(o)], jobs: [job()] }).cancel, [{ jobId: "j1", status: "cancelled" }]);
assert.deepEqual(plan({ appointments: [], jobs: [job()] }).cancel, [{ jobId: "j1", status: "cancelled" }]);
assert.deepEqual(plan({ jobs: [job({ status: "failed" })] }).cancel, [], "só pendente é invalidada");
// Acesso vencido: não cria, mas invalida o velho.
p = plan({ readOnly: true, appointments: [ap({ status: "cancelled" })], jobs: [job()] });
assert.equal(p.create.length, 0);
assert.equal(p.cancel.length, 1);
assert.equal(plan({ readOnly: true }).create.length, 0);

// Execução: simulada nunca vira "entregue"; repetir não reenvia; cancelada não processa; não vencida espera.
const info = () => ({ firstName: "Ana", date: "2026-12-23", time: "10:00" });
const prov = mockProvider();
let jobs = await runDue([job(), job({ id: "j2", status: "cancelled" }), job({ id: "j3", dueAt: "2099-01-01T00:00:00.000Z" })], now, prov, info);
assert.deepEqual(jobs.map((j) => j.status), ["simulated", "cancelled", "pending"]);
assert.equal(prov.sent.length, 1);
jobs = await runDue(jobs, now, prov, info);
assert.equal(prov.sent.length, 1, "repetir a execução não reenvia");
// Falha: tenta de novo até 3 e falha; erro sanitizado e curto.
const bad = mockProvider({ failFor: () => true });
let j = [job()];
for (let n = 0; n < 3; n++) j = await runDue(j, now, bad, info);
assert.deepEqual([j[0].status, j[0].attempts, j[0].lastError], ["failed", 3, "falha simulada"]);
j = await runDue(j, now, bad, info);
assert.equal(j[0].attempts, 3, "falhou de vez: não tenta mais");
// Agendamento desapareceu entre planejar e executar.
assert.equal((await runDue([job()], now, prov, () => undefined))[0].status, "cancelled");
console.log("confirmation: ok");
