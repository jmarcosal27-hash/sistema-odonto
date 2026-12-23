import assert from "node:assert/strict";
import {
  toothName, isValidTooth, sortTeeth, describeTarget, periodLabel, PERIOD_ORDER, groupBlocks, removeBlock, editBlockText,
  instantiateFromTemplate, returnSummary, validateReturn, addDays, weekdayName, toWhatsappText, validateForDelivery,
} from "./postop.ts";
import type { PostopBlock, PostopRecord, PostopTemplate } from "./types.ts";

// dentes
assert.equal(toothName(38), "38 · terceiro molar inferior esquerdo (siso)");
assert.equal(toothName(36), "36 · primeiro molar inferior esquerdo");
assert.equal(toothName(75), "75 · segundo molar inferior esquerdo (dente de leite)");
assert.equal(toothName(11), "11 · incisivo central superior direito");
assert.equal(toothName(48), "48 · terceiro molar inferior direito (siso)");
assert.equal(toothName(65), "65 · segundo molar superior esquerdo (dente de leite)");
assert.equal(toothName(99), null);
assert.equal(toothName(19), null);
assert.equal(toothName(56), null);
assert.equal(isValidTooth(38), true); assert.equal(isValidTooth(56), false); assert.equal(isValidTooth(1.5), false);
assert.deepEqual(sortTeeth([38, 11, 48, 21, 75, 18, 51, 11, 99]), [18, 11, 21, 48, 38, 51, 75]);
assert.equal(describeTarget([38], []), "dente 38 (terceiro molar inferior esquerdo (siso))");
assert.equal(describeTarget([37, 36], []), "dentes 36 e 37 (primeiro molar inferior esquerdo e segundo molar inferior esquerdo)");
assert.equal(describeTarget([38, 36, 37], []), "dentes 36, 37 e 38");
assert.equal(describeTarget([], ["superior"]), "arcada superior");
assert.equal(describeTarget([], ["inferior", "superior"]), "arcada superior e inferior");
assert.equal(describeTarget([], []), "");

// períodos e agrupamento
assert.equal(periodLabel("primeiras_24h"), "Primeiras 24 horas");
assert.equal(periodLabel("dias_2_3"), "Dias 2 e 3");
assert.equal(periodLabel("dias_4_7"), "Dias 4 a 7");
assert.equal(periodLabel("depois"), "Depois");
assert.deepEqual(PERIOD_ORDER, ["primeiras_24h", "dias_2_3", "dias_4_7", "depois"]);
const B = (id: string, period: PostopBlock["period"], kind: PostopBlock["kind"], text = id): PostopBlock => ({ id, period, kind, text });
const blocks = [B("a", "dias_4_7", "informacao"), B("b", "primeiras_24h", "procurar"), B("c", "primeiras_24h", "fazer"), B("d", "primeiras_24h", "evitar"), B("e", "primeiras_24h", "fazer")];
const g = groupBlocks(blocks);
assert.deepEqual(g.map((x) => x.period), ["primeiras_24h", "dias_4_7"], "blocos vazios não aparecem");
assert.deepEqual(g[0].kinds.map((k) => k.kind), ["fazer", "evitar", "procurar"]);
assert.deepEqual(g[0].kinds[0].blocks.map((b) => b.id), ["c", "e"], "ordem original dentro do grupo");

// registro / modelo
const tpl: PostopTemplate = { id: "t1", key: "extracao_simples", name: "Extração simples", area: "Cirurgia", intro: "Cuide bem.", blocks, createdAt: "2026-01-01" };
let n = 0;
const input = { patientId: "p1", issuedOn: "2026-12-23", teeth: [37, 36], newId: () => `id${++n}`, createdAt: "2026-12-23T10:00:00Z" };
const rec = instantiateFromTemplate(tpl, input, "tooth");
assert.deepEqual(rec.teeth, [36, 37], "ordem clínica");
assert.deepEqual(rec.teeth, sortTeeth([36, 37]));
assert.equal(rec.procedureLabel, "Extração simples");
assert.equal(rec.blocks.length, 5);
assert.notEqual(rec.blocks[0], tpl.blocks[0], "sem referência compartilhada");
assert.notEqual(rec.blocks[0].id, tpl.blocks[0].id);
assert.equal(new Set(rec.blocks.map((b) => b.id)).size, 5);
rec.blocks[0].text = "mudou"; assert.equal(tpl.blocks[0].text, "a");
assert.equal(rec.medication, undefined);
assert.throws(() => instantiateFromTemplate(tpl, { ...input, teeth: [] }, "tooth"), /dente/);
assert.throws(() => instantiateFromTemplate(tpl, { ...input, teeth: [99] }, "tooth"), /inválido/);
assert.throws(() => instantiateFromTemplate(tpl, { ...input, arches: [] }, "arch"), /arcada/);
const arch = instantiateFromTemplate(tpl, { ...input, teeth: [11], arches: ["inferior", "superior"] }, "arch");
assert.deepEqual(arch.teeth, []); assert.deepEqual(arch.arches, ["superior", "inferior"]);
const none = instantiateFromTemplate(tpl, { patientId: "p1", issuedOn: "2026-12-23", teeth: [11] }, "none");
assert.deepEqual([none.teeth, none.arches], [[], []]);

// remover + desfazer
const r0: PostopRecord = instantiateFromTemplate(tpl, input, "tooth");
const snapshot = JSON.stringify(r0);
for (const blk of r0.blocks) {
  const { record: r1, undo } = removeBlock(r0, blk.id);
  assert.equal(r1.blocks.length, 4);
  assert.equal(JSON.stringify(r0), snapshot, "imutável");
  assert.equal(JSON.stringify(undo()), snapshot, "desfazer devolve estado idêntico");
}
const mid = removeBlock(r0, r0.blocks[1].id);
const mid2 = removeBlock(mid.record, r0.blocks[3].id);
assert.equal(JSON.stringify(mid.undo(mid2.record).blocks.map((b) => b.id)), JSON.stringify([r0.blocks[0].id, r0.blocks[1].id, r0.blocks[2].id, r0.blocks[4].id]));
// edição
const ed = editBlockText(r0, r0.blocks[0].id, "  novo texto  ");
assert.equal(ed.blocks[0].text, "novo texto"); assert.equal(r0.blocks[0].text, "a");
assert.throws(() => editBlockText(r0, r0.blocks[0].id, "   "), /vazio/);
assert.throws(() => editBlockText(r0, r0.blocks[0].id, "x".repeat(401)), /400/);
assert.equal(editBlockText(r0, r0.blocks[0].id, "x".repeat(400)).blocks[0].text.length, 400);

// datas
assert.equal(weekdayName("2026-12-23"), "quarta-feira");
assert.equal(returnSummary("2027-01-07", "09:30"), "quinta-feira, 07/01/2027, às 09:30");
assert.equal(returnSummary("2027-01-07"), "quinta-feira, 07/01/2027");
assert.equal(returnSummary("2027-02-30"), "");
assert.equal(addDays("2026-12-23", 7), "2026-12-30");
assert.equal(addDays("2026-12-23", 15), "2027-01-07");
assert.equal(addDays("2026-12-23", 30), "2027-01-22");
assert.equal(addDays("2028-02-15", 15), "2028-03-01", "ano bissexto");
assert.equal(addDays("2027-02-15", 15), "2027-03-02", "não bissexto");
assert.equal(addDays("2028-02-28", 1), "2028-02-29");
assert.equal(addDays("2026-12-31", 1), "2027-01-01");
assert.deepEqual(validateReturn("2026-12-23", "2026-12-22"), ["O retorno não pode ser antes da data de emissão."]);
assert.deepEqual(validateReturn("2026-12-23", "2026-12-23", "24:00"), ["O horário do retorno é inválido (use HH:MM)."]);
assert.deepEqual(validateReturn("2026-12-23", "2026-12-23", "09:05"), []);
assert.deepEqual(validateReturn("2026-12-23"), []);

// WhatsApp
const w1 = toWhatsappText(r0, "Clínica Sorriso", "Dra. Ana · CRO 123");
assert.equal(w1.truncated, false);
assert.ok(w1.text.includes("*Primeiras 24 horas*"));
assert.ok(!w1.text.includes("Medicação"), "sem medicação preenchida, sem bloco");
assert.ok(!w1.text.includes("Retorno"));
assert.ok(w1.text.includes("Dra. Ana · CRO 123"));
assert.ok(w1.text.indexOf("• c") < w1.text.indexOf("• d") && w1.text.indexOf("• d") < w1.text.indexOf("• b"));
const w2 = toWhatsappText({ ...r0, medication: " Dipirona 500mg ", returnOn: "2027-01-07", returnTime: "09:30", note: "Voltar antes se doer" }, "Clínica", undefined);
assert.ok(w2.text.includes("*Medicação prescrita (conforme sua prescrição)*\nDipirona 500mg"));
assert.ok(w2.text.includes("*Retorno:* quinta-feira, 07/01/2027, às 09:30"));
assert.ok(w2.text.includes("*Observação:* Voltar antes se doer"));
// truncamento por bloco
const big: PostopBlock[] = Array.from({ length: 20 }, (_, i) => B(`k${i}`, "dias_2_3", "fazer", `Bloco ${i} ` + "z".repeat(300)));
const wt = toWhatsappText({ ...r0, blocks: big, medication: "Med X", returnOn: "2027-01-07" }, "Clínica");
assert.equal(wt.truncated, true);
assert.ok(wt.text.length <= 3500);
assert.ok(wt.text.includes("Med X") && wt.text.includes("*Retorno:*"), "medicação e retorno sobrevivem");
const shown = big.filter((b) => wt.text.includes(b.text));
assert.ok(shown.length > 0 && shown.length < 20);
assert.deepEqual(shown.map((b) => b.id), big.slice(0, shown.length).map((b) => b.id), "ordem preservada");
for (let i = 0; i < 20; i++) assert.equal(wt.text.includes(`Bloco ${i} `) , i < shown.length, "nenhum bloco cortado pela metade");

// procurar: bloco final fixo, nunca cortado
assert.ok(w1.text.includes("*Quando procurar atendimento*\n• b"), "procurar no bloco final");
assert.equal(w1.text.split("• b").length - 1, 1, "procurar não repetido sob o período");
assert.ok(w1.text.indexOf("• a") < w1.text.indexOf("*Quando procurar atendimento*"));
const mix: PostopBlock[] = [
  B("u1", "primeiras_24h", "procurar", "URGENTE um " + "y".repeat(200)),
  B("u2", "depois", "procurar", "URGENTE dois"),
  ...Array.from({ length: 12 }, (_, i) => B(`f${i}`, "dias_2_3", "fazer", `Faça ${i} ` + "z".repeat(300))),
  ...Array.from({ length: 6 }, (_, i) => B(`i${i}`, "depois", "informacao", `Info ${i} ` + "w".repeat(300))),
];
const wm = toWhatsappText({ ...r0, blocks: mix }, "Clínica");
assert.equal(wm.truncated, true);
assert.ok(wm.text.length <= 3500);
assert.ok(wm.text.includes("URGENTE um") && wm.text.includes("URGENTE dois"), "procurar sobrevive ao corte");
assert.ok(!wm.text.includes("Info 5 "), "informação cortada primeiro");
assert.ok(wm.text.includes("Faça 0 "), "fazer só é cortado depois das informações");
const onlyUrgent = toWhatsappText({ ...r0, blocks: [B("u", "depois", "procurar", "URGENTE " + "q".repeat(390)), ...Array.from({ length: 12 }, (_, i) => B(`g${i}`, "depois", "fazer", `Gg ${i} ` + "z".repeat(390)))] }, "Clínica", undefined, 600);
assert.ok(onlyUrgent.text.includes("URGENTE") && !onlyUrgent.text.includes("Gg 0 "), "só restam os procurar quando o limite é apertado");
assert.equal(onlyUrgent.truncated, true);

// validação de entrega
assert.deepEqual(validateForDelivery(r0, "tooth"), []);
assert.deepEqual(validateForDelivery({ ...r0, teeth: [] }, "tooth"), ["Selecione ao menos um dente."]);
assert.deepEqual(validateForDelivery({ ...r0, arches: [] }, "arch"), ["Selecione a arcada superior, a inferior ou ambas."]);
assert.deepEqual(validateForDelivery({ ...r0, blocks: [] }, "none"), ["O documento não tem nenhuma orientação."]);
assert.deepEqual(validateForDelivery({ ...r0, blocks: [B("x", "depois", "fazer", "  ")] }, "none"), ["Há 1 orientação sem texto: preencha ou remova."]);
assert.deepEqual(validateForDelivery({ ...r0, returnOn: "2020-01-01" }, "tooth"), ["O retorno não pode ser antes da data de emissão."]);
console.log("ok postop");
