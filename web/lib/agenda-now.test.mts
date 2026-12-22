import assert from "node:assert/strict";
import { buildNow } from "./agenda-now.ts";

const a = (id: string, time: string | undefined, status: string, name: string, kind = "consultation") => ({ id, time, status, name, kind });
const list = [
  a("1", "08:00", "done", "Ana"), a("2", "09:00", "in_service", "Bia"), a("3", "09:30", "waiting", "Caio"),
  a("4", "10:30", "confirmed", "Duda"), a("5", "09:00", "confirmed", "Eva"), a("6", "11:00", "to_confirm", "Fabio"),
  a("7", "10:00", "confirmed", "Reunião", "personal"), a("8", "12:00", "cancelled", "Gil"), a("9", undefined, "confirmed", "Hugo"),
];
const s = buildNow(list, 9 * 60 + 40);
assert.deepEqual(s.inChair, ["Bia"]);
assert.deepEqual(s.waiting, ["Caio"]);
assert.deepEqual(s.next, { time: "10:30", name: "Duda" }, "próximo = primeiro ainda não chegado a partir de agora, ignora compromisso pessoal");
assert.equal(s.late, 1, "Eva (09:00 confirmada, sem chegada) está atrasada");
assert.equal(buildNow([], 600).next, undefined);
assert.deepEqual(buildNow([a("1", "10:00", "done", "X")], 600), { inChair: [], waiting: [], next: undefined, late: 0 });
console.log("ok agenda-now");
