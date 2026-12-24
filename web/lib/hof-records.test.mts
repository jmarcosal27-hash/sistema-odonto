import assert from "node:assert/strict";
import { vialState, leftText, parseTemp, tempOk } from "./hof-records.ts";

const t0 = "2026-12-24T10:00:00.000Z";
assert.deepEqual(vialState(t0, "2026-12-24T12:30:00.000Z"), { expired: false, minutesLeft: 21 * 60 + 30 });
assert.equal(vialState(t0, "2026-12-25T10:00:00.000Z").expired, true); // 24 h exatas: vencido
assert.equal(vialState(t0, "2026-12-25T09:59:00.000Z").expired, false);
assert.equal(vialState("lixo", t0).expired, true); // dado inválido = lado seguro
assert.equal(leftText(320), "5 h 20 min"); assert.equal(leftText(40), "40 min"); assert.equal(leftText(120), "2 h");
assert.equal(parseTemp("5,5"), 5.5); assert.equal(parseTemp("abc"), null); assert.equal(parseTemp("99"), null); assert.equal(parseTemp(""), null);
assert.equal(tempOk(2), true); assert.equal(tempOk(8), true); assert.equal(tempOk(8.5), false); assert.equal(tempOk(1.9), false);
console.log("hof-records ok");
