import assert from "node:assert/strict";
import { DEFAULT_PREFS, parsePrefs } from "./agenda-prefs.ts";

// Ausente, vazio e lixo: padrão.
assert.deepEqual(parsePrefs(undefined), DEFAULT_PREFS);
assert.deepEqual(parsePrefs(null), DEFAULT_PREFS);
assert.deepEqual(parsePrefs(""), DEFAULT_PREFS);
assert.deepEqual(parsePrefs("{quebrado"), DEFAULT_PREFS);
assert.deepEqual(parsePrefs("[1,2]"), DEFAULT_PREFS, "array não é objeto");
assert.deepEqual(parsePrefs("null"), DEFAULT_PREFS);
assert.deepEqual(parsePrefs("42"), DEFAULT_PREFS);

// Valores válidos são mantidos.
assert.deepEqual(parsePrefs(JSON.stringify({ zoom: "60", colW: 260, colorBy: "pro", hideWeekend: true, side: false })), { zoom: "60", colW: 260, colorBy: "pro", hideWeekend: true, side: false });

// Cada campo se protege sozinho: um ruim não derruba os outros.
assert.deepEqual(parsePrefs(JSON.stringify({ zoom: "15", colW: 260 })), { ...DEFAULT_PREFS, colW: 260 });
assert.equal(parsePrefs(JSON.stringify({ colorBy: "cor" })).colorBy, "status");
assert.equal(parsePrefs(JSON.stringify({ hideWeekend: "sim" })).hideWeekend, false);
assert.equal(parsePrefs(JSON.stringify({ side: 0 })).side, true);

// Largura: fora da faixa é limitada; não numérico volta ao padrão; decimal é arredondado.
assert.equal(parsePrefs(JSON.stringify({ colW: 10 })).colW, 140);
assert.equal(parsePrefs(JSON.stringify({ colW: 9999 })).colW, 320);
assert.equal(parsePrefs(JSON.stringify({ colW: "200" })).colW, 200);
assert.equal(parsePrefs(JSON.stringify({ colW: null })).colW, 200);
assert.equal(parsePrefs(JSON.stringify({ colW: 199.6 })).colW, 200);
assert.equal(parsePrefs('{"colW": 1e999}').colW, 200, "infinito não vale");

console.log("agenda-prefs: ok");
