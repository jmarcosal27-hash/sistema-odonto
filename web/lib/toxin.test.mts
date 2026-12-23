import assert from "node:assert/strict";
import {
  calcDose, concentration, vialPlan, MAX_VIAL_HOURS, vialExpiry, vialRemaining, isVialExpired,
  formatMl, formatUnits, formatPct,
  type DilutionInput, type Syringe,
} from "./toxin.ts";

// ATENCAO: todos os numeros abaixo sao FICTICIOS e simples, escolhidos para conferir
// aritmetica a mao. NAO sao doses, diluicoes nem fatores de nenhuma marca.

const syr: Syringe = { label: "1 mL / 100", capacityMl: 1, marks: 100 };
const dil: DilutionInput = { vialUnits: 100, diluentMl: 2, unitFactor: 1 };

// concentracao: 100 / 2 = 50 por mL
assert.equal(concentration(dil), 50);
assert.equal(concentration({ vialUnits: 0, diluentMl: 2, unitFactor: 1 }), 0);
assert.equal(concentration({ vialUnits: 100, diluentMl: 0, unitFactor: 1 }), 0);

// base: desejado 10 -> 10/50 = 0,2 mL -> 20 marcas exatas
{
  const r = calcDose(dil, syr, 10);
  assert.equal(r.ok, true);
  assert.equal(r.brandUnits, 10);
  assert.equal(r.ml, 0.2);
  assert.equal(r.marks, 20);
  assert.equal(r.roundedMarks, 20);
  assert.equal(r.roundedMl, 0.2);
  assert.equal(r.roundedBrandUnits, 10);
  assert.equal(r.errorPct, 0);
  assert.equal(r.fitsSyringe, true);
  assert.deepEqual(r.warnings, []);
}

// fator 2: desejado 10 -> 20 unidades da marca -> 0,4 mL -> 40 marcas
{
  const r = calcDose({ ...dil, unitFactor: 2 }, syr, 10);
  assert.equal(r.brandUnits, 20);
  assert.equal(r.ml, 0.4);
  assert.equal(r.marks, 40);
}

// fator fracionario sem ruido: 0,1 * 3 = 0,3 (nao 0,30000000000000004)
{
  const r = calcDose({ ...dil, unitFactor: 0.1 }, syr, 3);
  assert.equal(r.brandUnits, 0.3);
}

// arredondamento: frasco 100 em 3 mL (33,333.../mL), desejado 1 -> 0,03 mL -> 3 marcas exatas
{
  const r = calcDose({ vialUnits: 100, diluentMl: 3, unitFactor: 1 }, syr, 1);
  assert.equal(r.marks, 3);
  assert.equal(r.errorPct, 0);
}
// frasco 100 em 1 mL, desejado 1 -> 0,01 mL = 1 marca. Seringa 1 mL/40 marcas: 0,4 marca -> 0
{
  const r = calcDose({ vialUnits: 100, diluentMl: 1, unitFactor: 1 }, { label: "x", capacityMl: 1, marks: 40 }, 1);
  assert.equal(r.marks, 0.4);
  assert.equal(r.roundedMarks, 0);
  assert.equal(r.errorPct, -100);
  assert.ok(r.warnings.some((w) => w.code === "tiny_volume"));
  assert.ok(r.warnings.some((w) => w.code === "rounding_error_high"));
}

// fronteira x,5 sobe: frasco 100 em 1 mL (100/mL), seringa 1 mL/100 marcas: 1 unidade = 1 marca.
// 2,5 unidades -> 2,5 marcas -> 3 ; 3,5 -> 4 ; 0,5 -> 1 ; 2,4 -> 2 ; 2,6 -> 3
{
  const d1: DilutionInput = { vialUnits: 100, diluentMl: 1, unitFactor: 1 };
  const want: [number, number][] = [[2.5, 3], [3.5, 4], [0.5, 1], [2.4, 2], [2.6, 3], [10.5, 11], [0.7, 1]];
  for (const [u, m] of want) assert.equal(calcDose(d1, syr, u).roundedMarks, m, `marcas de ${u}`);
  // x,5 vindo de ponto flutuante impreciso: 0,1*25 = 2,5000000000000004 e 1,15*10 = 11,5
  assert.equal(calcDose(d1, syr, 11.5).roundedMarks, 12);
  // 2,5 marcas -> 3: erro = (3-2,5)/2,5 = +20%
  const r = calcDose(d1, syr, 2.5);
  assert.equal(r.errorPct, 20);
  assert.equal(r.roundedMl, 0.03);
  assert.equal(r.roundedBrandUnits, 3);
  assert.ok(r.warnings.some((w) => w.code === "rounding_error_high"));
}

// limiar de 5%: 10,5 marcas -> 11 = +4,76% (sem aviso); 9,5 -> 10 = +5,26% (aviso)
{
  const d1: DilutionInput = { vialUnits: 100, diluentMl: 1, unitFactor: 1 };
  const a = calcDose(d1, syr, 10.5);
  assert.equal(formatPct(a.errorPct), "+4,8%");
  assert.ok(!a.warnings.some((w) => w.code === "rounding_error_high"));
  const b = calcDose(d1, syr, 9.5);
  assert.equal(formatPct(b.errorPct), "+5,3%");
  assert.ok(b.warnings.some((w) => w.code === "rounding_error_high"));
}

// exceeds_syringe: 100 unidades em 2 mL, desejado 60 -> 1,2 mL > 1 mL
{
  const r = calcDose(dil, syr, 60);
  assert.equal(r.ml, 1.2);
  assert.equal(r.fitsSyringe, false);
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => w.code === "exceeds_syringe"));
  // exatamente a capacidade nao avisa: desejado 50 -> 1 mL
  const e = calcDose(dil, syr, 50);
  assert.equal(e.fitsSyringe, true);
  assert.ok(!e.warnings.some((w) => w.code === "exceeds_syringe"));
}

// exceeds_vial: fator 2, desejado 60 -> 120 > 100
{
  const r = calcDose({ ...dil, unitFactor: 2 }, syr, 60);
  assert.ok(r.warnings.some((w) => w.code === "exceeds_vial"));
  assert.ok(!calcDose({ ...dil, unitFactor: 2 }, syr, 50).warnings.some((w) => w.code === "exceeds_vial"));
}

// tiny_volume: exatamente 1 marca nao avisa
{
  const d1: DilutionInput = { vialUnits: 100, diluentMl: 1, unitFactor: 1 };
  assert.ok(!calcDose(d1, syr, 1).warnings.some((w) => w.code === "tiny_volume"));
  assert.ok(calcDose(d1, syr, 0.9).warnings.some((w) => w.code === "tiny_volume"));
}

// entrada invalida: ok false, zeros, nunca lanca
{
  const bad: [DilutionInput, Syringe, number][] = [
    [{ ...dil, vialUnits: 0 }, syr, 10],
    [{ ...dil, vialUnits: -1 }, syr, 10],
    [{ ...dil, vialUnits: 100001 }, syr, 10],
    [{ ...dil, diluentMl: 0 }, syr, 10],
    [{ ...dil, diluentMl: 100.01 }, syr, 10],
    [{ ...dil, unitFactor: 0.009 }, syr, 10],
    [{ ...dil, unitFactor: 100.1 }, syr, 10],
    [{ ...dil, unitFactor: NaN }, syr, 10],
    [dil, { ...syr, capacityMl: 0 }, 10],
    [dil, { ...syr, capacityMl: 20.1 }, 10],
    [dil, { ...syr, marks: 0 }, 10],
    [dil, { ...syr, marks: 1001 }, 10],
    [dil, { ...syr, marks: 10.5 }, 10],
    [dil, syr, 0],
    [dil, syr, -3],
    [dil, syr, 100001],
    [dil, syr, Infinity],
    [dil, syr, NaN],
    [dil, syr, "10" as unknown as number],
    [undefined as unknown as DilutionInput, syr, 10],
    [dil, null as unknown as Syringe, 10],
  ];
  for (const [i, s, d] of bad) {
    const r = calcDose(i, s, d);
    assert.equal(r.ok, false);
    assert.equal(r.ml, 0);
    assert.equal(r.marks, 0);
    assert.equal(r.brandUnits, 0);
    assert.equal(r.warnings.length, 1);
    assert.equal(r.warnings[0].code, "invalid_input");
  }
  // limites inclusivos validos
  assert.equal(calcDose({ vialUnits: 100000, diluentMl: 100, unitFactor: 100 }, { label: "g", capacityMl: 20, marks: 1000 }, 100000).ok, true);
  assert.equal(calcDose({ vialUnits: 1, diluentMl: 1, unitFactor: 0.01 }, { label: "p", capacityMl: 0.5, marks: 1 }, 1).ok, true);
}

// vialPlan: frasco 100 em 2 mL, 3 pontos de 10, 20 e 5 -> 35 usadas, sobram 65, 1 frasco
{
  const p = vialPlan(dil, syr, [10, 20, 5]);
  assert.equal(p.totalBrandUnits, 35);
  assert.equal(p.vialUnitsLeft, 65);
  assert.equal(p.vialsNeeded, 1);
  assert.equal(p.perPoint.length, 3);
  assert.equal(p.perPoint[1].ml, 0.4);
  // com fator 2: 70 unidades; 4 pontos de 30 -> 120*... = 4*60 = 240 -> 3 frascos, sobra 0
  const q = vialPlan({ ...dil, unitFactor: 2 }, { label: "g", capacityMl: 5, marks: 100 }, [30, 30, 30, 30]);
  assert.equal(q.totalBrandUnits, 240);
  assert.equal(q.vialsNeeded, 3);
  assert.equal(q.vialUnitsLeft, 0);
  // exatamente 100 -> 1 frasco, sobra 0 ; 100,1 -> 2 frascos
  assert.equal(vialPlan(dil, syr, [50, 50]).vialsNeeded, 1);
  assert.equal(vialPlan(dil, { label: "g", capacityMl: 5, marks: 100 }, [50, 50.1]).vialsNeeded, 2);
  // 0,1+0,2 sem ruido
  assert.equal(vialPlan(dil, syr, [0.1, 0.2]).totalBrandUnits, 0.3);
  // lista vazia / invalida
  const v = vialPlan(dil, syr, []);
  assert.deepEqual([v.totalBrandUnits, v.vialsNeeded, v.vialUnitsLeft, v.allOk, v.invalidCount], [0, 0, 100, true, 0]);
  // ponto invalido: allOk falso e contagem de frascos NAO confiavel (null), nunca "0 frascos"
  const w = vialPlan(dil, syr, [10, -1]);
  assert.equal(w.totalBrandUnits, 10);
  assert.equal(w.perPoint[1].ok, false);
  assert.equal(w.invalidCount, 1);
  assert.equal(w.allOk, false);
  assert.equal(w.vialsNeeded, null);
  assert.equal(w.vialUnitsLeft, null);
  // diluicao invalida
  const z = vialPlan({ ...dil, vialUnits: 0 }, syr, [10]);
  assert.deepEqual([z.totalBrandUnits, z.vialsNeeded, z.vialUnitsLeft, z.allOk, z.invalidCount], [0, null, null, false, 1]);
  assert.equal(vialPlan({ ...dil, vialUnits: 0 }, syr, []).allOk, false);
  // ponto calculado mas bloqueado (nao cabe na seringa): allOk falso
  const bl = vialPlan(dil, syr, [10, 60]);
  assert.equal(bl.invalidCount, 0);
  assert.equal(bl.blockedCount, 1);
  assert.equal(bl.allOk, false);
  assert.equal(bl.vialsNeeded, null);
  // total entregue = soma dos roundedBrandUnits (2,5 un. em 100/mL e 1 mL/100 -> 3 marcas -> 3 un.)
  const dd = vialPlan({ vialUnits: 100, diluentMl: 1, unitFactor: 1 }, syr, [2.5, 2.5]);
  assert.equal(dd.totalBrandUnits, 5);
  assert.equal(dd.deliveredBrandUnits, 6);
  assert.equal(dd.allOk, true);
}

// calcDose: saida nao finita vira entrada invalida (antes dava ok:true com Infinity/NaN)
{
  for (const [i, sy] of [
    [{ vialUnits: 1e-320, diluentMl: 2, unitFactor: 1 }, syr],
    [dil, { label: "t", capacityMl: 1e-320, marks: 100 }],
    [{ vialUnits: 100, diluentMl: 1e-320, unitFactor: 1 }, syr],
  ] as [DilutionInput, Syringe][]) {
    const r = calcDose(i, sy, 10);
    assert.equal(r.ok, false);
    assert.equal(r.blocking, true);
    assert.equal(r.warnings[0].code, "invalid_input");
    for (const k of ["ml", "marks", "roundedMarks", "roundedMl", "brandUnits", "roundedBrandUnits", "errorPct"] as const) assert.ok(Number.isFinite(r[k]), k);
  }
  // minimos de sanidade: 0,01 ainda vale, abaixo nao
  assert.equal(calcDose({ vialUnits: 0.01, diluentMl: 0.01, unitFactor: 1 }, { label: "m", capacityMl: 0.01, marks: 1 }, 0.01).ok, true);
  assert.equal(calcDose({ ...dil, vialUnits: 0.009 }, syr, 1).ok, false);
  assert.equal(calcDose({ ...dil, diluentMl: 0.009 }, syr, 1).ok, false);
  assert.equal(calcDose(dil, { ...syr, capacityMl: 0.009 }, 1).ok, false);
}

// blocking
{
  assert.equal(calcDose(dil, syr, 10).blocking, false);
  assert.equal(calcDose(dil, syr, 60).blocking, true); // exceeds_syringe
  assert.equal(calcDose({ ...dil, unitFactor: 2 }, syr, 60).blocking, true); // exceeds_vial
  assert.equal(calcDose({ vialUnits: 100, diluentMl: 1, unitFactor: 1 }, syr, 0.9).blocking, true); // tiny_volume
  assert.equal(calcDose(dil, syr, 0).blocking, true); // invalida
  // rounding_error_high sozinho nao bloqueia
  const r = calcDose({ vialUnits: 100, diluentMl: 1, unitFactor: 1 }, syr, 9.5);
  assert.ok(r.warnings.some((w) => w.code === "rounding_error_high"));
  assert.equal(r.blocking, false);
}

// validade: parametro de horas (valores fictícios)
assert.equal(vialExpiry("2026-03-10T08:00:00.000Z", 6), "2026-03-10T14:00:00.000Z");
assert.equal(vialExpiry("2026-03-10T08:00:00.000Z", 0.5), "2026-03-10T08:30:00.000Z");
assert.equal(vialExpiry("2026-03-10T20:00:00.000Z", 5), "2026-03-11T01:00:00.000Z"); // vira o dia
assert.equal(vialExpiry("2026-01-31T23:00:00.000Z", 2), "2026-02-01T01:00:00.000Z"); // vira o mes
assert.equal(vialExpiry("2026-02-28T23:00:00.000Z", 2), "2026-03-01T01:00:00.000Z"); // fev nao bissexto
assert.equal(vialExpiry("2028-02-28T23:00:00.000Z", 2), "2028-02-29T01:00:00.000Z"); // bissexto
assert.equal(vialExpiry("2026-12-31T23:30:00.000Z", 1), "2027-01-01T00:30:00.000Z"); // vira o ano
assert.equal(vialExpiry("2026-03-10T08:00:00-03:00", 1), "2026-03-10T12:00:00.000Z"); // offset
assert.equal(vialExpiry("lixo", 6), "");
// somente ISO estrito COM fuso
assert.equal(vialExpiry("2026-03-10T08:00:00Z", 1), "2026-03-10T09:00:00.000Z");
assert.equal(vialExpiry("2026-03-10T08:00Z", 1), "2026-03-10T09:00:00.000Z");
assert.equal(vialExpiry("2026-03-10T08:00:00+0300", 1), "2026-03-10T06:00:00.000Z");
assert.equal(vialExpiry("2026-03-10T08:00:00", 1), ""); // sem fuso
assert.equal(vialExpiry("2026-03-10", 1), "");
assert.equal(vialExpiry("1", 1), "");
assert.equal(vialExpiry("2000", 1), "");
assert.equal(vialExpiry(1767225600000 as unknown as string, 1), "");
assert.equal(vialExpiry("2026-02-30T08:00:00Z", 1), ""); // dia que nao existe
assert.equal(vialExpiry("2026-03-10T24:00:00Z", 1), "");
assert.equal(vialExpiry("2026-13-10T08:00:00Z", 1), "");
assert.equal(vialExpiry("2026-03-10T08:60:00Z", 1), "");
assert.equal(vialExpiry("2026-03-10T08:00:60Z", 1), "");
assert.equal(vialExpiry("2026-03-10T08:00:00+25:00", 1), "");
assert.equal(vialExpiry("2026-03-10T08:00:00Z\n", 1), "");
assert.equal(vialExpiry("2028-02-29T08:00:00Z", 1), "2028-02-29T09:00:00.000Z");
assert.equal(vialExpiry("2026-02-29T08:00:00Z", 1), ""); // 2026 nao e bissexto
// teto de horas
assert.equal(vialExpiry("2026-03-10T08:00:00Z", MAX_VIAL_HOURS) === "", false);
assert.equal(vialExpiry("2026-03-10T08:00:00Z", MAX_VIAL_HOURS + 1), "");
assert.equal(vialExpiry("2026-03-10T08:00:00Z", Infinity), "");
assert.equal(vialExpiry("2026-03-10T08:00:00Z", 1e12), "");
assert.equal(vialExpiry("2026-03-10T08:00:00.000Z", 0), "");
assert.equal(vialExpiry("2026-03-10T08:00:00.000Z", -2), "");
assert.equal(vialExpiry("2026-03-10T08:00:00.000Z", NaN), "");

// isVialExpired: fronteira (igual = vencido)
{
  const exp = "2026-03-10T14:00:00.000Z";
  assert.equal(isVialExpired(exp, "2026-03-10T13:59:59.999Z"), false);
  assert.equal(isVialExpired(exp, "2026-03-10T14:00:00.000Z"), true);
  assert.equal(isVialExpired(exp, "2026-03-10T14:00:00.001Z"), true);
  assert.equal(isVialExpired(exp, "2026-03-10T11:00:00-03:00"), true); // 11:00-03:00 = 14:00Z
  assert.equal(isVialExpired(exp, "2026-03-10T10:59:00-03:00"), false);

  assert.equal(isVialExpired("lixo", "2026-03-10T14:00:00.000Z"), true);
  assert.equal(isVialExpired(exp, "lixo"), true);
  // so ISO estrito com fuso, nos DOIS parametros; o resto conta como vencido
  for (const bad of ["1", "2000", "2026-03-10", "2026-03-10T08:00:00", "2026-02-30T08:00:00Z", "2026-03-10T24:00:00Z", ""]) {
    assert.equal(isVialExpired(bad, "2020-01-01T00:00:00Z"), true, `validade ${bad}`);
    assert.equal(isVialExpired("2099-01-01T00:00:00Z", bad), true, `agora ${bad}`);
  }
  assert.equal(isVialExpired(1 as unknown as string, "2020-01-01T00:00:00Z"), true);
  assert.equal(isVialExpired("2099-01-01T00:00:00Z", 0 as unknown as string), true);
  assert.equal(isVialExpired("2099-01-01T00:00:00Z", "2020-01-01T00:00:00Z"), false);
}

// vialRemaining: nunca negativo, sem ruido
assert.equal(vialRemaining(100, 35), 65);
assert.equal(vialRemaining(100, 100), 0);
assert.equal(vialRemaining(100, 130), 0);
assert.equal(vialRemaining(0.3, 0.1), 0.2);
assert.equal(vialRemaining(NaN, 1), 0);
assert.equal(vialRemaining(10, Infinity), 0);

// formatacao pt-BR
assert.equal(formatMl(0.2), "0,200");
assert.equal(formatMl(0.0005), "0,001"); // metade sobe
assert.equal(formatMl(0.0004), "0,000");
assert.equal(formatMl(1), "1,00");
assert.equal(formatMl(1.005), "1,01"); // toFixed daria 1,00
assert.equal(formatMl(0.9995), "1,000");
assert.equal(formatMl(12.345), "12,35");
assert.equal(formatMl(1e-7), "0,000");
assert.equal(formatMl(NaN), "0,00");
assert.ok(!/e/i.test(formatMl(1e21)));
assert.equal(formatUnits(10), "10");
assert.equal(formatUnits(2.5), "2,5");
assert.equal(formatUnits(2.25), "2,25");
assert.equal(formatUnits(2.005), "2,01");
assert.equal(formatUnits(0.1 + 0.2), "0,3");
assert.equal(formatUnits(100), "100");
assert.equal(formatUnits(1000), "1000");
assert.equal(formatUnits(0), "0");
assert.equal(formatPct(20), "+20,0%");
assert.equal(formatPct(-100), "\u2212100,0%");
assert.equal(formatPct(0), "0,0%");
assert.equal(formatPct(-0.04), "0,0%");
assert.equal(formatPct(5.25), "+5,3%");
assert.equal(formatPct(-5.25), "\u2212" + "5,3%");

console.log("toxin ok");
