import assert from "node:assert/strict";
import { ANAMNESE_V2_KEY, isReviewed, makeStamp, recordReviewState, reviewAfterSave, sameContent } from "./review.ts";
import { checkPostopRecord, checkPostopTemplate, deliveryError, sanitizeBlocks, ERR_DELIVERED_EDIT } from "./postop-checks.ts";
import { POSOP_MODELOS } from "./content/posop-modelos.ts";
import type { PostopBlock } from "./types.ts";

let n = 0;
const id = () => `n${++n}`;
const blk = (text: string, extra: Partial<PostopBlock> = {}): PostopBlock => ({ id: id(), period: "primeiras_24h", kind: "fazer", text, ...extra });

// revisão: preserva sem mudança, limpa com mudança
const rev = { reviewedBy: "Dra. Ana", reviewedAt: "2026-12-01T10:00:00Z" };
assert.deepEqual(reviewAfterSave(rev, false), rev);
assert.deepEqual(reviewAfterSave(rev, true), {});
assert.deepEqual(reviewAfterSave({}, false), {});
assert.deepEqual(reviewAfterSave({ reviewedBy: "x" }, false), {}); // carimbo incompleto não vale
assert.ok(isReviewed(rev) && !isReviewed({ reviewedBy: " ", reviewedAt: "x" }) && !isReviewed(undefined));
assert.ok(sameContent({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1, z: undefined }));
assert.ok(!sameContent({ a: [1, 2] }, { a: [2, 1] }));
assert.equal(makeStamp("  Dr. Bo ", "t").reviewedBy, "Dr. Bo");
assert.throws(() => makeStamp("  ", "t"), /quem está revisando/);
assert.throws(() => makeStamp("x".repeat(121), "t"), /longo demais/);

// modelo
const ok = checkPostopTemplate({ name: " Extração ", area: "Cirurgia", intro: "oi", blocks: [blk(" Descanse ")] }, id);
assert.equal(ok.name, "Extração"); assert.equal(ok.blocks[0].text, "Descanse");
assert.throws(() => checkPostopTemplate({ name: "", area: "", intro: "", blocks: [] }, id), /nome/);
assert.throws(() => checkPostopTemplate({ name: "a".repeat(121), area: "", intro: "", blocks: [] }, id), /120/);
assert.throws(() => checkPostopTemplate({ name: "a", area: "", intro: "", blocks: Array.from({ length: 41 }, () => blk("x")) }, id), /40/);
assert.throws(() => checkPostopTemplate({ name: "a", area: "", intro: "", blocks: [blk("x".repeat(401))] }, id), /400/);
assert.throws(() => checkPostopTemplate({ name: "a", area: "", intro: "", blocks: [blk("  ")] }, id), /sem texto/);
const dup = checkPostopTemplate({ name: "a", area: "", intro: "", blocks: [blk("x", { id: "d" }), blk("y", { id: "d" })] }, id);
assert.notEqual(dup.blocks[0].id, dup.blocks[1].id);

// documento
const base = { patientId: "p1", templateName: "Extração", procedureLabel: "", teeth: [38, 48], arches: [] as ("superior" | "inferior")[], intro: "", blocks: [blk("ok")], issuedOn: "2026-12-23" };
assert.deepEqual(checkPostopRecord(base, id).teeth, [38, 48]);
assert.throws(() => checkPostopRecord({ ...base, teeth: [19] }, id), /dente inválido/);
assert.throws(() => checkPostopRecord({ ...base, teeth: [86] }, id), /dente inválido/);
assert.ok(checkPostopRecord({ ...base, teeth: [55, 85] }, id));
assert.throws(() => checkPostopRecord({ ...base, arches: ["lado" as never] }, id), /Arcada/);
assert.throws(() => checkPostopRecord({ ...base, medication: "m".repeat(2001) }, id), /2000/);
assert.throws(() => checkPostopRecord({ ...base, note: "n".repeat(1001) }, id), /1000/);
assert.throws(() => checkPostopRecord({ ...base, issuedOn: "2026-02-31" }, id), /inválida/);
assert.throws(() => checkPostopRecord({ ...base, returnOn: "2026-12-30", returnTime: "25:00" }, id), /Horário/);
assert.equal(checkPostopRecord({ ...base, medication: "  " }, id).medication, undefined);
assert.match(ERR_DELIVERED_EDIT, /já entregue.*alterada: crie uma nova\.$/);

// selo no documento entregue: vale o snapshot, nunca o modelo atual
const tplRev = { reviewedBy: "Dra. Ana", reviewedAt: "2026-12-01T10:00:00Z" };
assert.equal(recordReviewState({ deliveredAt: "2026-12-02" }, tplRev).unreviewed, true); // entregue sem snapshot: modelo revisado DEPOIS não vale
assert.equal(recordReviewState({ deliveredAt: "2026-12-02", templateReviewedBy: "Dr. Bo", templateReviewedAt: "2026-12-01" }, undefined).unreviewed, false);
assert.equal(recordReviewState({ deliveredAt: "2026-12-02", templateReviewedBy: "Dr. Bo", templateReviewedAt: "2026-12-01" }, {}).by, "Dr. Bo"); // modelo apagado/editado depois: snapshot permanece
assert.equal(recordReviewState({}, tplRev).unreviewed, false); // rascunho usa o modelo atual
assert.equal(recordReviewState({}, {}).unreviewed, true);
assert.equal(recordReviewState({}, undefined).unreviewed, true); // sem modelo e sem snapshot = não revisado
assert.equal(ANAMNESE_V2_KEY, "padrao_v2");

// leitura defensiva dos blocos vindos do banco
const dirty: unknown = [blk("ok"), { id: "x", period: "depois", kind: "fazer" }, { id: "y", period: "depois", kind: "fazer", text: 5 }, null, "s", { id: "z", period: "nunca", kind: "fazer", text: "t" }, { id: "w", period: "depois", kind: "evitar", text: "bom" }];
assert.deepEqual(sanitizeBlocks(dirty).map((b) => b.text), ["ok", "bom"]);
assert.deepEqual(sanitizeBlocks({ a: 1 }), []);
assert.equal(sanitizeBlocks(Array.from({ length: 50 }, () => blk("x"))).length, 40);

// regras de entrega (iguais às do guard do banco)
const del = { blocks: [blk("a")], procedureLabel: "Extração", issuedOn: "2026-12-10" };
assert.equal(deliveryError(del), null);
assert.match(deliveryError({ ...del, blocks: [] })!, /sem itens/);
assert.match(deliveryError({ ...del, procedureLabel: "  " })!, /procedimento/);
assert.match(deliveryError({ ...del, returnOn: "2026-12-09" })!, /anterior/);
assert.equal(deliveryError({ ...del, returnOn: "2026-12-10" }), null);

// os modelos da casa respeitam as mesmas regras do postop_valid_blocks (id 1-64, texto 1-400)
for (const m of POSOP_MODELOS) {
  assert.ok(m.blocks.length >= 1 && m.blocks.length <= 40, m.key);
  for (const b of m.blocks) assert.ok(b.id.length >= 1 && b.id.length <= 64 && b.text.trim().length >= 1 && b.text.length <= 400, `${m.key}:${b.id}`);
}
console.log("postop-store.test ok");
