import assert from "node:assert/strict";
import { ANAMNESE_PADRAO_V2, ANAMNESE_DECLARACAO, ANAMNESE_AVISO_DADOS, ANAMNESE_FONTES } from "./anamnese-padrao.ts";

const qs = ANAMNESE_PADRAO_V2.questions;
const SECTIONS = ["identificacao", "motivo", "alergias_medicamentos", "coracao_sangue", "saude_geral", "saude_bucal", "habitos"];
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// Perguntas que valem para o contexto geral (sem contexts, ou com "geral").
const geral = qs.filter((q) => !q.contexts || q.contexts.includes("geral"));
assert.ok(geral.length >= 38 && geral.length <= 56, `perguntas gerais: ${geral.length}`);
assert.ok(qs.length <= 66, `total: ${qs.length}`);
assert.equal(qs.filter((q) => q.contexts?.includes("hof")).length, 7);
assert.equal(qs.filter((q) => q.contexts?.includes("orto")).length, 3);

for (const q of qs) {
  assert.ok(q.section && SECTIONS.includes(q.section), `seção inválida: ${q.text}`);
  assert.ok(q.text.length <= 190, `longa: ${q.text}`);
  assert.ok(!q.help || q.help.length <= 110, `help longo: ${q.text}`);
  assert.ok(!/deve tomar|pare de|suspenda|use o rem[eé]dio/i.test(`${q.text} ${q.help ?? ""}`), `conduta: ${q.text}`);
  if (q.core) assert.ok(!q.contexts, `core com contexts: ${q.text}`);
}
assert.equal(new Set(qs.map((q) => norm(q.text))).size, qs.length, "pergunta duplicada");
for (const q of qs.filter((x) => x.section === "identificacao")) assert.equal(q.kind, "text");
assert.ok(qs.filter((q) => q.core).length >= 10);

const keys = ["alergia", "pressao", "diabetes", "medicamentos", "anticoagulante", "gestacao", "cardiaco"];
for (const k of keys) assert.equal(qs.filter((q) => q.summaryKey === k).length, 1, `summaryKey ${k}`);
assert.equal(qs.filter((q) => q.summaryKey).length, keys.length);

assert.ok(ANAMNESE_DECLARACAO.length > 40 && ANAMNESE_AVISO_DADOS.length > 40 && ANAMNESE_FONTES.length >= 2);
assert.ok(!ANAMNESE_FONTES.some((f) => /resolu[cç][aã]o\s*(n|\d)|CFO|conselho|boas pr[aá]ticas/i.test(f)));
assert.ok(!/apenas|na cl[ií]nica/i.test(ANAMNESE_AVISO_DADOS));
assert.ok(/Li o aviso/.test(ANAMNESE_DECLARACAO) && /respons[aá]vel legal/.test(ANAMNESE_DECLARACAO));
assert.ok(!qs.some((q) => /(^| )(cpf|rg|endereco)( |$)/.test(norm(q.text))), "CPF/RG/endereço ficam no cadastro");
assert.ok(!qs.some((q) => /\d+\s?mg|\bdose\b/i.test(`${q.text} ${q.help ?? ""}`)), "sem dose");
assert.ok(qs.filter((q) => q.core).length >= 12);
const must = (re: RegExp, core: boolean) => { const q = qs.find((x) => re.test(x.text)); assert.ok(q, String(re)); if (core) assert.ok(q!.core && !q!.contexts); };
must(/endocardite/, true); must(/l[aá]tex/, true); must(/infarto/, true); must(/pressão alta/, true);
assert.ok(!qs.find((q) => /doença que pode passar/.test(q.text))!.alert, "transmissível sem alert");
console.log(`anamnese-padrao ok: ${qs.length} perguntas (${geral.length} gerais)`);
