import assert from "node:assert/strict";
import { cardBox, gridMinWidth, gridTemplate, laneBox, minColumnWidth, monthLabel, neighborSlot } from "./agenda-layout.ts";
import { layoutLanes } from "./agenda.ts";

// Colunas: zero, uma, duas e muitas. Todas dividem o que sobra (1fr) e respeitam a largura mínima.
assert.equal(gridTemplate(0, 200), "56px");
assert.equal(gridTemplate(1, 200), "56px repeat(1, minmax(200px, 1fr))");
assert.equal(gridTemplate(2, 200), "56px repeat(2, minmax(200px, 1fr))");
assert.equal(gridTemplate(10, 200), "56px repeat(10, minmax(200px, 1fr))");
assert.equal(gridTemplate(-3, 200), "56px", "negativo vira zero colunas");
assert.equal(gridTemplate(3, 119.6), "56px repeat(3, minmax(120px, 1fr))", "largura arredondada");

// Largura mínima do conteúdo: aí começa a rolagem horizontal.
assert.equal(gridMinWidth(1, 200), 256);
assert.equal(gridMinWidth(10, 200), 2056);
assert.equal(gridMinWidth(0, 200), 56);

// Semana: 7 colunas, 5 sem fim de semana; mais estreitas que no dia.
assert.equal(minColumnWidth("day", 200), 200);
assert.equal(minColumnWidth("week", 200), 120);
assert.equal(gridMinWidth(7, minColumnWidth("week", 200)), 56 + 7 * 120);
assert.equal(gridMinWidth(5, minColumnWidth("week", 200)), 56 + 5 * 120);

// Cartão: 07:00 a 22:00, 30 min = 96 px/h (1,6 px/min).
const ppm = 96 / 60, W0 = 7 * 60, W1 = 22 * 60;
assert.deepEqual(cardBox(9 * 60, 30, ppm, W0, W1), { top: 2 * 96, height: 30 * ppm - 2 }, "09:00 de 30 min");
assert.equal(cardBox(9 * 60, 5, ppm, W0, W1)!.height, 28, "altura mínima");
assert.deepEqual(cardBox(W0, 60, ppm, W0, W1), { top: 0, height: 96 - 2 }, "início da grade");
// Parcialmente fora da janela: corta, não vaza.
assert.deepEqual(cardBox(6 * 60 + 30, 60, ppm, W0, W1), { top: 0, height: 30 * ppm - 2 }, "começa 06:30: só 07:00 a 07:30");
assert.equal(cardBox(21 * 60 + 30, 120, ppm, W0, W1)!.height, 30 * ppm - 2, "termina depois de 22:00: corta em 22:00");
assert.equal(cardBox(5 * 60, 60, ppm, W0, W1), null, "inteiro antes da janela");
assert.equal(cardBox(22 * 60, 30, ppm, W0, W1), null, "começa quando a janela acaba");
assert.equal(cardBox(7 * 60 - 30, 30, ppm, W0, W1), null, "termina exatamente no início da janela");

// Faixas: intervalos adjacentes não dividem largura; sobrepostos dividem; três encaixes simultâneos viram 3 faixas.
{
  const adj = layoutLanes([{ start: 540, end: 570 }, { start: 570, end: 600 }]);
  assert.deepEqual(adj.map((a) => [a.lane, a.lanes]), [[0, 1], [0, 1]]);
  const over = layoutLanes([{ start: 540, end: 600 }, { start: 570, end: 630 }]);
  assert.deepEqual(over.map((a) => [a.lane, a.lanes]), [[0, 2], [1, 2]]);
  const tri = layoutLanes([{ start: 540, end: 600 }, { start: 540, end: 600 }, { start: 550, end: 580 }]);
  assert.equal(tri.length, 3);
  assert.deepEqual(tri.map((a) => a.lane).sort(), [0, 1, 2]);
  assert.ok(tri.every((a) => a.lanes === 3));
  const boxes = tri.map((a) => laneBox(a.lane, a.lanes));
  assert.ok(boxes.every((b) => Math.abs(b.width - 100 / 3) < 1e-9));
  assert.equal(new Set(boxes.map((b) => b.left)).size, 3, "cartões não se sobrepõem na horizontal");
}
assert.deepEqual(laneBox(0, 1), { left: 0, width: 100 });
assert.deepEqual(laneBox(1, 2), { left: 50, width: 50 });
assert.deepEqual(laneBox(5, 2), { left: 50, width: 50 }, "faixa fora do total fica na última");
assert.deepEqual(laneBox(0, 0), { left: 0, width: 100 }, "zero faixas não divide por zero");

// Mês em uma linha.
assert.equal(monthLabel("2026-12"), "Dez 2026");
assert.equal(monthLabel("2026-03"), "Mar 2026");
assert.equal(monthLabel("2026-12", false), "Dezembro 2026");
assert.equal(monthLabel("2027-01"), "Jan 2027", "virada de ano");

// Navegação por setas entre horários.
assert.equal(neighborSlot(3, "ArrowDown", 30), 4);
assert.equal(neighborSlot(3, "ArrowUp", 30), 2);
assert.equal(neighborSlot(0, "ArrowUp", 30), null, "não passa do primeiro");
assert.equal(neighborSlot(29, "ArrowDown", 30), null, "não passa do último");
assert.equal(neighborSlot(10, "Home", 30), 0);
assert.equal(neighborSlot(10, "End", 30), 29);
assert.equal(neighborSlot(10, "a", 30), null, "outras teclas não movem");

console.log("agenda-layout: ok");
