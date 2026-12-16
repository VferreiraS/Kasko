// Teste de aceite da lógica do KasKo (Node, sem dependências).
// Cenário: item R$ 35; dia 1 Deixei 10; dia 10 Deixei 5 e Recolhi 8;
// no dia 20: saldo 7 un / R$ 245; parados 2 há 19d e 5 há 10d.
// Estornar o Recolhi 8: saldo 15 un / R$ 525; parados 10 há 19d e 5 há 10d.
'use strict';
const assert = require('assert');
const L = require('../js/logica.js');

const item = { id: 'item1', nome: 'Caixa plástica', valorCentavos: 3500 };
const itensPorId = { item1: item };
let seq = 0;
function mov(tipo, delta, dia, extra) {
  seq += 1;
  return Object.assign({
    id: 'm' + seq, operacaoId: 'op' + seq, clienteId: 'cli1', itemId: 'item1',
    tipo, delta, valorCentavosNoDia: 3500,
    ocorridoEm: '2026-12-' + String(dia).padStart(2, '0'),
    criadoEm: '2026-12-' + String(dia).padStart(2, '0') + 'T10:00:00'
  }, extra || {});
}

const movimentos = [
  mov('deixei', 10, 1),
  mov('deixei', 5, 10),
  mov('recolhi', -8, 10)
];

assert.strictEqual(L.saldo(movimentos, 'cli1', 'item1'), 7, 'saldo 7');
const rua = L.valorNaRua(movimentos, itensPorId);
assert.strictEqual(rua.unidades, 7);
assert.strictEqual(rua.centavos, 24500, 'R$ 245');

const lotes = L.lotesParados(movimentos, '2026-12-20');
assert.deepStrictEqual(
  lotes.map(l => [l.qtd, l.dias]),
  [[2, 19], [5, 10]],
  'parados FIFO 2x19d + 5x10d'
);

// Estorna o Recolhi 8
const recolhi = movimentos[2];
movimentos.push(mov('estorno', 8, 20, { id: 'est_' + recolhi.id, estornoDe: recolhi.id }));
assert.strictEqual(L.saldo(movimentos, 'cli1', 'item1'), 15, 'saldo 15 apos estorno');
assert.strictEqual(L.valorNaRua(movimentos, itensPorId).centavos, 52500, 'R$ 525');
assert.deepStrictEqual(
  L.lotesParados(movimentos, '2026-12-20').map(l => [l.qtd, l.dias]),
  [[10, 19], [5, 10]],
  'parados apos estorno'
);
assert.strictEqual(L.jaEstornado(movimentos, recolhi.id), true);

// Baixa (perdido) soma em perdas pelo valor do dia e abate o lote mais antigo
movimentos.push(mov('baixa', -3, 20, { motivo: 'quebrou' }));
assert.strictEqual(L.totalPerdasCentavos(movimentos), 10500, 'perdas R$ 105');
assert.deepStrictEqual(
  L.lotesParados(movimentos, '2026-12-20').map(l => [l.qtd, l.dias]),
  [[7, 19], [5, 10]]
);

// Saldo negativo vale R$ 0 na rua
const negativos = [mov('recolhi', -4, 5)];
assert.strictEqual(L.saldo(negativos, 'cli1', 'item1'), -4);
assert.deepStrictEqual(L.valorNaRua(negativos, itensPorId), { unidades: 0, centavos: 0 });

console.log('logica.test.js: TODOS OS TESTES PASSARAM');
