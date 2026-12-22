import assert from "node:assert/strict";
import { CODE_ALPHABET, codeFromBytes, formatCode, isValidCode, normalizeCode, parsePoll, secretFromBytes } from "./tv-pairing.ts";

// código: 8 símbolos do alfabeto, sem ambíguos
assert.equal(CODE_ALPHABET.length, 32);
assert.ok(!/[IO01]/.test(CODE_ALPHABET));
assert.equal(codeFromBytes([0, 1, 2, 3, 4, 5, 6, 7]), "ABCDEFGH");
assert.equal(codeFromBytes([255, 254, 253, 252, 251, 250, 249, 248]), "98765432"); // byte % 32
assert.equal(codeFromBytes(new Uint8Array(8).fill(32)).length, 8);
assert.equal(secretFromBytes([0, 15, 255]), "000fff");

// digitação: minúsculas, hífen e espaço; ambíguos não passam
assert.equal(normalizeCode("abcd-efgh"), "ABCDEFGH");
assert.equal(normalizeCode(" abcd efgh "), "ABCDEFGH");
assert.equal(normalizeCode("ABCD-EFGH-JKLM"), "ABCDEFGH");
assert.equal(isValidCode("abcd-efgh"), true);
assert.equal(isValidCode("ABCDEFG"), false);
assert.equal(isValidCode("ABCD-EF0H"), false); // 0 não existe no alfabeto
assert.equal(isValidCode("ABCD-EFGH-JK"), false);
assert.equal(formatCode("ABCDEFGH"), "ABCD-EFGH");

const NOW = Date.parse("2026-12-25T10:00:00Z");
const future = "2026-12-25T10:05:00Z", past = "2026-12-25T09:59:00Z";
// resposta do banco
assert.deepEqual(parsePoll({ status: "pending", code: "ABCDEFGH", expires_at: future }, NOW), { kind: "pending", code: "ABCDEFGH", expiresAt: Date.parse(future) });
assert.equal(parsePoll({ status: "pending", code: "ABCDEFGH", expires_at: past }, NOW).kind, "lost"); // vencido
assert.equal(parsePoll({ status: "pending", code: "curto", expires_at: future }, NOW).kind, "lost");
assert.equal(parsePoll({ status: "revoked" }, NOW).kind, "lost");
assert.equal(parsePoll({ status: "unknown" }, NOW).kind, "lost");
assert.equal(parsePoll(null, NOW).kind, "lost");
assert.equal(parsePoll("lixo", NOW).kind, "lost");
const paired = parsePoll({ status: "paired", name: "TV sala", calls: [{ id: "a", seq: 1, label: "Maria S.", place: "Sala 1", at: past, cpf: "123", phone: "999" }, { lixo: true }] }, NOW);
assert.equal(paired.kind, "paired");
if (paired.kind === "paired") {
  assert.equal(paired.name, "TV sala");
  assert.equal(paired.calls.length, 1); // item inválido descartado
  assert.deepEqual(Object.keys(paired.calls[0]).sort(), ["at", "id", "label", "place", "seq"]); // campos extras (cpf, phone) nunca passam
}
assert.equal(parsePoll({ status: "paired", calls: "x" }, NOW).kind, "paired");
console.log("ok tv-pairing");
