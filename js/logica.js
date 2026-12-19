// KasKo — lógica de saldo e itens parados.
// Regra central: saldo = soma dos movimentos. Nunca existe saldo editável.
// Tipos: inicial (+), deixei (+), recolhi (-), baixa (-) e estorno (inverso do original).
(function (global) {
  

  function idsEstornados(movimentos) {
    const s = {};
    movimentos.forEach(function (m) {
      if (m.tipo === 'estorno' && m.estornoDe) s[m.estornoDe] = true;
    });
    return s;
  }

  // Movimentos que valem para saldo/parados: exclui estornos e os originais estornados.
  function movimentosValidos(movimentos) {
    const est = idsEstornados(movimentos);
    return movimentos.filter(function (m) {
      return m.tipo !== 'estorno' && !est[m.id];
    });
  }

  function saldo(movimentos, clienteId, itemId) {
    let total = 0;
    movimentos.forEach(function (m) {
      if (m.clienteId === clienteId && m.itemId === itemId) total += m.delta;
    });
    return total;
  }

  function saldoCliente(movimentos, clienteId) {
    const porItem = {};
    movimentos.forEach(function (m) {
      if (m.clienteId !== clienteId) return;
      porItem[m.itemId] = (porItem[m.itemId] || 0) + m.delta;
    });
    return porItem;
  }

  // Valor na rua: saldo positivo x valor atual do item. Saldo negativo vale R$ 0.
  function valorNaRua(movimentos, itensPorId) {
    const saldos = {};
    movimentos.forEach(function (m) {
      const k = m.clienteId + '|' + m.itemId;
      saldos[k] = (saldos[k] || 0) + m.delta;
    });
    let unidades = 0, centavos = 0;
    Object.keys(saldos).forEach(function (k) {
      const s = saldos[k];
      if (s <= 0) return;
      const itemId = k.split('|')[1];
      const item = itensPorId[itemId];
      unidades += s;
      centavos += s * (item ? item.valorCentavos : 0);
    });
    return { unidades: unidades, centavos: centavos };
  }

  function diasEntre(deISO, ateISO) {
    const de = new Date(deISO + 'T12:00:00');
    const ate = new Date(ateISO + 'T12:00:00');
    return Math.floor((ate - de) / 86400000);
  }

  // Itens parados por FIFO: recolhimentos e baixas abatem primeiro as unidades
  // mais antigas. Retorna lotes restantes [{clienteId,itemId,qtd,desde,dias}].
  function lotesParados(movimentos, hojeISO) {
    const validos = movimentosValidos(movimentos).slice().sort(function (a, b) {
      if (a.ocorridoEm !== b.ocorridoEm) return a.ocorridoEm < b.ocorridoEm ? -1 : 1;
      return (a.criadoEm || '') < (b.criadoEm || '') ? -1 : 1;
    });
    const filas = {}; // cliente|item -> [{qtd, desde}]
    validos.forEach(function (m) {
      const k = m.clienteId + '|' + m.itemId;
      if (!filas[k]) filas[k] = [];
      if (m.delta > 0) {
        filas[k].push({ qtd: m.delta, desde: m.ocorridoEm });
      } else if (m.delta < 0) {
        let falta = -m.delta;
        while (falta > 0 && filas[k].length) {
          const lote = filas[k][0];
          const abate = Math.min(lote.qtd, falta);
          lote.qtd -= abate;
          falta -= abate;
          if (lote.qtd === 0) filas[k].shift();
        }
        // Recolheu mais do que havia: o excedente não vira lote negativo.
      }
    });
    const lotes = [];
    Object.keys(filas).forEach(function (k) {
      const partes = k.split('|');
      filas[k].forEach(function (lote) {
        if (lote.qtd <= 0) return;
        lotes.push({
          clienteId: partes[0],
          itemId: partes[1],
          qtd: lote.qtd,
          desde: lote.desde,
          dias: Math.max(0, diasEntre(lote.desde, hojeISO))
        });
      });
    });
    lotes.sort(function (a, b) { return b.dias - a.dias; });
    return lotes;
  }

  // Perdas: baixas válidas pelo valor do dia.
  function totalPerdasCentavos(movimentos) {
    let total = 0;
    movimentosValidos(movimentos).forEach(function (m) {
      if (m.tipo === 'baixa') total += -m.delta * (m.valorCentavosNoDia || 0);
    });
    return total;
  }

  function jaEstornado(movimentos, movimentoId) {
    return movimentos.some(function (m) {
      return m.tipo === 'estorno' && m.estornoDe === movimentoId;
    });
  }

  const api = {
    movimentosValidos: movimentosValidos,
    saldo: saldo,
    saldoCliente: saldoCliente,
    valorNaRua: valorNaRua,
    lotesParados: lotesParados,
    totalPerdasCentavos: totalPerdasCentavos,
    jaEstornado: jaEstornado,
    diasEntre: diasEntre
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.KasKoLogica = api;
})(typeof window !== 'undefined' ? window : globalThis);
