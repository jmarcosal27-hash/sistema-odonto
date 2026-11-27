import assert from "node:assert/strict";
import { parseMoney } from "./format.ts";

const cases: [string, number | undefined][] = [
  ["10.5", 1050], ["10.50", 1050], ["10,5", 1050], ["1.050", 105000], ["1.050,00", 105000], ["1.050.000", 105000000],
  ["R$ 1.234,56", 123456], ["0,99", 99], ["-5", -500], ["1.05", 105], ["1.5", 150], ["1,5.5", 155], [".5", 50], ["", undefined], ["abc", undefined],
];
for (const [input, want] of cases) assert.equal(parseMoney(input), want, `parseMoney(${JSON.stringify(input)})`);
console.log(`parseMoney: ${cases.length} casos ok`);
