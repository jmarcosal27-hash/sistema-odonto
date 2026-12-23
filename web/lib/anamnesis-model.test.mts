import assert from "node:assert/strict";
import type { AnamnesisAnswer, AnamnesisQuestion } from "./types.ts";
import { alertsOf, buildSummary, filterByContext, groupBySection, migrateTemplateQuestions, normalizeQuestionText, progress, SECTION_ORDER, templateReviewState } from "./anamnesis-model.ts";

const q = (id: string, text: string, extra: Partial<AnamnesisQuestion> = {}): AnamnesisQuestion => ({ id, text, kind: "yesno", ...extra });

// ficha antiga: lista plana
const old = [q("a", "Tem diabetes?"), q("b", "Fuma?")];
const g0 = groupBySection(old);
assert.equal(g0.length, 1); assert.equal(g0[0].label, "Outras perguntas"); assert.equal(g0[0].questions.length, 2);
assert.deepEqual(buildSummary([{ questionId: "a", text: "x", kind: "yesno", answer: "yes" }]), { items: [], pendingKeys: [] });

// agrupamento em ordem + outras no fim
const g1 = groupBySection([q("1", "h", { section: "habitos" }), q("2", "s", { section: "motivo" }), q("3", "z")]);
assert.deepEqual(g1.map((g) => g.section), ["motivo", "habitos", null]);

// contextos
const qs = [q("1", "geral"), q("2", "hof", { contexts: ["hof"] }), q("3", "orto", { contexts: ["orto"] }), q("4", "core orto", { contexts: ["orto"], core: true })];
assert.deepEqual(filterByContext(qs, ["hof"]).map((x) => x.id), ["1", "2", "4"]);
assert.deepEqual(filterByContext(qs, []).map((x) => x.id), ["1", "4"]);

// resumo
const keys = { al: "alergia", pr: "pressao", di: "diabetes", an: "anticoagulante", gr: "gestacao" } as const;
const ans = (id: string, answer?: AnamnesisAnswer["answer"], extra: Partial<AnamnesisAnswer> = {}): AnamnesisAnswer => ({ questionId: id, text: "T " + id, kind: "yesno", answer, ...extra });
const s = buildSummary([ans("di", "unknown"), ans("pr", "no"), ans("al", "yes", { detail: "dipirona" }), ans("an"), ans("gr", "na"), ans("zz", "yes")], keys);
assert.deepEqual(s.items.map((i) => [i.key, i.status]), [["alergia", "yes"], ["diabetes", "unknown"]]);
assert.equal(s.items[0].detail, "dipirona"); assert.equal(s.items[0].text, "T al");
assert.deepEqual(s.pendingKeys, ["anticoagulante"]);
// ordem fixa independente da ordem na ficha e resposta legada (yes booleano)
const s2 = buildSummary([ans("gr", "private"), { questionId: "an", text: "t", kind: "yesno", yes: true }, ans("al", "yes")], keys);
assert.deepEqual(s2.items.map((i) => i.key), ["alergia", "anticoagulante", "gestacao"]);
// summaryKey na própria resposta
assert.equal(buildSummary([{ ...ans("x", "yes"), summaryKey: "cardiaco" } as AnamnesisAnswer]).items[0].key, "cardiaco");

// alertas, progresso, revisão, normalização
assert.equal(alertsOf([ans("a", "yes", { alert: true }), ans("b", "yes"), ans("c", "no", { alert: true })]).length, 1);
const pq = [q("1", "a", { section: "motivo" }), q("2", "b", { section: "motivo", kind: "text" }), q("3", "c")];
const p = progress([ans("1", "no"), { questionId: "2", text: "b", kind: "text", detail: " " }], pq);
assert.deepEqual(p, { answered: 1, total: 3, bySection: { motivo: { answered: 1, total: 2 }, outras: { answered: 0, total: 1 } } });
assert.equal(templateReviewState({}), "draft");
assert.equal(templateReviewState({ reviewedBy: "Dra. Ana" }), "draft");
assert.equal(templateReviewState({ reviewedBy: "Dra. Ana", reviewedAt: "2026-12-01" }), "reviewed");
assert.equal(normalizeQuestionText("  Está   GRÁVIDA, ou amamentando?! "), "esta gravida ou amamentando");
assert.equal(SECTION_ORDER.length, 7);

// migração
const novo = [q("n1", "Tem diabetes?", { section: "coracao_sangue", summaryKey: "diabetes" }), q("n2", "Tem alergia?", { section: "alergias_medicamentos" })];
const antigo = [q("o1", "tem diabetes", { alert: true }), q("o2", "Usa colar de ouro?")];
const m = migrateTemplateQuestions(antigo, novo);
assert.deepEqual(m.questions.map((x) => x.id), ["o1", "n2", "o2"]);
assert.equal(m.questions[0].summaryKey, "diabetes");
assert.deepEqual([m.kept.length, m.added.length, m.custom.length], [1, 1, 1]);
assert.equal(m.custom[0].section, "saude_geral");
const m2 = migrateTemplateQuestions(m.questions, novo);
assert.deepEqual(m2.questions, m.questions, "idempotente");
assert.equal(m2.added.length, 0);
console.log("anamnesis-model: ok");
