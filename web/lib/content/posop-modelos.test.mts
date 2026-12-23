import assert from "node:assert/strict";
import { POSOP_MODELOS, POSOP_TARGET } from "./posop-modelos.ts";

const PERIODOS = ["primeiras_24h", "dias_2_3", "dias_4_7", "depois"];
const TIPOS = ["fazer", "evitar", "procurar", "informacao"];
const DOSE = /\b\d+\s?(mg|ml|mL|ui|UI|mcg|g)\b/;
const REMEDIOS = /ibuprofeno|dipirona|paracetamol|amoxicilina|nimesulida|diclofenaco|cetoprofeno|dexametasona|[aá]cido tranex[aâ]mico/i;
const PROMESSA = /garantido|garantida|100%|definitivo|sem risco/i;

assert.equal(POSOP_MODELOS.length, 12);
const keys = POSOP_MODELOS.map((m) => m.key as string);
assert.equal(new Set(keys).size, 12, "keys únicas");

const ids = new Set<string>();
for (const m of POSOP_MODELOS) {
  const k = m.key as string;
  assert.ok(m.name && m.area, `${k}: nome e área`);
  assert.ok(m.intro.length > 0 && m.intro.length <= 300, `${k}: intro`);
  const frases = m.intro.split(/[.!?]\s+/).filter(Boolean).length;
  assert.ok(frases >= 1 && frases <= 2, `${k}: intro com 1 a 2 frases (${frases})`);
  assert.ok(m.blocks.length >= 10 && m.blocks.length <= 18, `${k}: ${m.blocks.length} blocos`);
  for (const b of m.blocks) {
    assert.ok(!ids.has(b.id), `id repetido: ${b.id}`);
    ids.add(b.id);
    assert.ok(b.id.startsWith(`${k}-`), `${b.id}: prefixo`);
    assert.ok(PERIODOS.includes(b.period), `${b.id}: período`);
    assert.ok(TIPOS.includes(b.kind), `${b.id}: tipo`);
    assert.ok(b.text.length <= 190, `${b.id}: ${b.text.length} caracteres`);
    for (const t of [b.text, m.intro, m.name]) {
      assert.ok(!DOSE.test(t), `${b.id}: dose`);
      assert.ok(!REMEDIOS.test(t), `${b.id}: medicamento`);
      assert.ok(!PROMESSA.test(t), `${b.id}: promessa`);
    }
    assert.ok(!/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(b.text), `${b.id}: emoji`);
  }
  assert.ok(m.blocks.filter((b) => b.kind === "procurar").length >= 3, `${k}: procurar`);
  assert.ok(m.blocks.filter((b) => b.kind === "informacao").length >= 1, `${k}: informacao`);
  const cobertos = new Set(m.blocks.map((b) => b.period));
  assert.equal(cobertos.size, 4, `${k}: todos os períodos`);
  assert.ok(["tooth", "arch", "none"].includes(POSOP_TARGET[k]), `${k}: alvo`);
}
assert.deepEqual(Object.keys(POSOP_TARGET).sort(), [...keys].sort());
console.log("posop-modelos ok");
