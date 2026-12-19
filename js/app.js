'use strict';
/* KasKo — retornáveis e comodatos. Dados só neste aparelho (IndexedDB). */
const L = window.KasKoLogica;
const $app = document.getElementById('app');
const $modal = document.getElementById('modal');
const $modalCaixa = $modal.querySelector('.modal-caixa');

let db = null;
let dados = { clientes: [], itens: [], operacoes: [], movimentos: [], fotos: [], config: {} };
let view = 'inicio';
let clienteAbertoId = null;
let filtroParados = '30';
let ordemClientes = 'saldo';
let demoAtiva = false; // demonstração: dados de exemplo em memória, separados dos reais
let dadosReaisGuardados = null;

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
const hojeISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reais = centavos => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = iso => iso ? iso.split('-').reverse().join('/') : '';
const clientePorId = id => dados.clientes.find(c => c.id === id);
const itemPorId = id => dados.itens.find(i => i.id === id);
const itensMap = () => Object.fromEntries(dados.itens.map(i => [i.id, i]));

/* ---------- IndexedDB ---------- */
function abrirDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('kasko', 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      ['clientes', 'itens', 'operacoes', 'movimentos', 'fotos', 'config'].forEach(s => d.createObjectStore(s, { keyPath: 'id' }));
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function tx(store, modo, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, modo);
    const r = fn(t.objectStore(store));
    t.oncomplete = () => resolve(r && r.result);
    t.onerror = () => reject(t.error);
  });
}
const lerTodos = store => new Promise((resolve, reject) => {
  const r = db.transaction(store).objectStore(store).getAll();
  r.onsuccess = () => resolve(r.result || []);
  r.onerror = () => reject(r.error);
});
async function carregar() {
  const [clientes, itens, operacoes, movimentos, fotos, config] = await Promise.all(
    ['clientes', 'itens', 'operacoes', 'movimentos', 'fotos', 'config'].map(lerTodos));
  dados = { clientes, itens, operacoes, movimentos, fotos, config: (config[0] || {}) };
}
async function gravar(store, registro) {
  if (demoAtiva) return; // demonstração nunca grava por cima dos dados reais
  await tx(store, 'readwrite', s => s.put(registro));
}
async function gravarVarios(registros) { // [{store, registro}] — tudo ou nada por store
  if (demoAtiva) return;
  const stores = [...new Set(registros.map(r => r.store))];
  await new Promise((resolve, reject) => {
    const t = db.transaction(stores, 'readwrite');
    registros.forEach(r => t.objectStore(r.store).put(r.registro));
    t.oncomplete = resolve;
    t.onerror = () => reject(t.error);
  });
}

/* ---------- Modal ---------- */
function abrirModal(html) { $modalCaixa.innerHTML = html; $modal.hidden = false; }
function fecharModal() { $modal.hidden = true; $modalCaixa.innerHTML = ''; }
$modal.addEventListener('click', e => { if (e.target === $modal) fecharModal(); });

/* ---------- Navegação ---------- */
document.getElementById('menu').addEventListener('click', e => {
  const b = e.target.closest('button[data-view]');
  if (!b) return;
  view = b.dataset.view;
  clienteAbertoId = null;
  render();
});
function render() {
  document.querySelectorAll('#menu button').forEach(b => b.classList.toggle('ativo', b.dataset.view === view));
  document.getElementById('empresaNome').textContent =
    (demoAtiva ? 'DEMONSTRAÇÃO · ' : '') + (dados.config.empresa || 'Retornáveis e comodatos');
  if (!demoAtiva && !dados.config.empresa) return renderOnboarding();
  ({ inicio: renderInicio, clientes: renderClientes, movimentar: renderMovimentar, parados: renderParados, mais: renderMais }[view] || renderInicio)();
  window.scrollTo(0, 0);
}
const bannerDemo = () => demoAtiva
  ? '<div class="card" style="border-color:var(--warn)"><strong class="amarelo">Dados fictícios — demonstração</strong><div class="rotulo">Exemplo para mostrar o app. Nada aqui é real nem toca nos seus dados.</div><button class="btn sec" id="sairDemo">Sair da demonstração</button></div>'
  : '';
function ligarBannerDemo() {
  const b = document.getElementById('sairDemo');
  if (b) b.onclick = sairDemo;
}

/* ---------- Primeiro uso guiado ---------- */
function renderOnboarding() {
  $app.innerHTML = `
    <h1>Caixas, cascos e freezers que estão com seus clientes.</h1>
    <div class="card">
      <p>Registre o que <strong>deixou</strong> e o que <strong>recolheu</strong>. O KasKo mostra o saldo de cada cliente, em unidades e em reais, e o que está parado há tempo demais.</p>
      <label>Nome da sua empresa<input id="obEmpresa" placeholder="Ex.: Distribuidora Exemplo" autocomplete="organization"></label>
      <label>Primeiro item retornável<input id="obItem" placeholder="Ex.: Caixa plástica"></label>
      <label>Valor de reposição desse item (R$)<input id="obValor" inputmode="decimal" placeholder="35,00"></label>
      <label>Primeiro cliente<input id="obCliente" placeholder="Ex.: Mercado Bom Preço"></label>
      <label>Saldo inicial nesse cliente (opcional)<input id="obSaldo" inputmode="numeric" placeholder="0"></label>
      <button class="btn" id="obComecar">Começar</button>
      <button class="btn sec" id="obDemo">Ver demonstração</button>
    </div>`;
  document.getElementById('obDemo').onclick = entrarDemo;
  document.getElementById('obComecar').onclick = async () => {
    const empresa = document.getElementById('obEmpresa').value.trim();
    const itemNome = document.getElementById('obItem').value.trim();
    const valor = parseValor(document.getElementById('obValor').value);
    const clienteNome = document.getElementById('obCliente').value.trim();
    const saldoInicial = parseInt(document.getElementById('obSaldo').value, 10) || 0;
    if (!empresa || !itemNome || !valor || !clienteNome) { alert('Preencha empresa, item, valor de reposição e cliente.'); return; }
    const agora = new Date().toISOString();
    const item = { id: uid(), nome: itemNome, valorCentavos: valor, arquivado: false, criadoEm: agora };
    const cliente = { id: uid(), nome: clienteNome, whatsapp: '', bairro: '', obs: '', arquivado: false, criadoEm: agora };
    const config = { id: 'config', empresa, deviceId: uid(), versaoDados: 1, ultimoBackup: null };
    const regs = [
      { store: 'config', registro: config },
      { store: 'itens', registro: item },
      { store: 'clientes', registro: cliente }
    ];
    if (saldoInicial > 0) {
      const op = { id: uid(), clienteId: cliente.id, ocorridoEm: hojeISO(), recebidoPor: '', fotoId: null, obs: 'Saldo inicial', criadoEm: agora };
      regs.push({ store: 'operacoes', registro: op });
      regs.push({ store: 'movimentos', registro: mov(op, cliente.id, item, 'inicial', saldoInicial, hojeISO(), 'Saldo inicial') });
    }
    await gravarVarios(regs);
    await carregar();
    view = 'inicio';
    render();
  };
}
function parseValor(txt) {
  const n = parseFloat(String(txt).replace(/\./g, '').replace(',', '.'));
  return isNaN(n) || n <= 0 ? 0 : Math.round(n * 100);
}
function mov(op, clienteId, item, tipo, delta, ocorridoEm, motivo) {
  return {
    id: uid(), operacaoId: op.id, clienteId, itemId: item.id, tipo, delta,
    valorCentavosNoDia: item.valorCentavos, ocorridoEm, motivo: motivo || '',
    estornoDe: null, criadoEm: new Date().toISOString(), deviceId: dados.config.deviceId || '', sincronizado: false
  };
}

/* ---------- Início ---------- */
function renderInicio() {
  const rua = L.valorNaRua(dados.movimentos, itensMap());
  const lotes = L.lotesParados(dados.movimentos, hojeISO());
  const parados30 = lotes.filter(l => l.dias >= 30);
  const un30 = parados30.reduce((s, l) => s + l.qtd, 0);
  const perdas = L.totalPerdasCentavos(dados.movimentos);
  const ultimas = dados.operacoes.slice().sort((a, b) => (b.criadoEm || '').localeCompare(a.criadoEm || '')).slice(0, 6);
  const backupVelho = !dados.config.ultimoBackup || (Date.now() - new Date(dados.config.ultimoBackup)) > 7 * 86400000;
  $app.innerHTML = bannerDemo() + `
    <h1>Na rua agora</h1>
    <div class="grade">
      <div class="card"><div class="rotulo">Itens com clientes</div><div class="numero">${rua.unidades}</div><div class="rotulo">${reais(rua.centavos)} em reposição</div></div>
      <div class="card"><div class="rotulo">Parados há 30+ dias</div><div class="numero ${un30 ? 'vermelho' : 'verde'}">${un30}</div><div class="rotulo">${un30 ? 'hora de cobrar a devolução' : 'nada esquecido'}</div></div>
    </div>
    ${perdas ? `<div class="card linha"><span>Perdas registradas (perdido/quebrado)</span><strong class="vermelho">${reais(perdas)}</strong></div>` : ''}
    ${backupVelho && !demoAtiva ? '<div class="card"><strong class="amarelo">Faça backup.</strong> <span class="rotulo">Os dados ficam só neste aparelho. Exporte em Mais → Backup.</span></div>' : ''}
    <button class="btn" id="irMovimentar">Movimentar (deixei / recolhi)</button>
    <h2>Últimas movimentações</h2>
    ${ultimas.length ? '<div class="card">' + ultimas.map(op => linhaOperacao(op)).join('') + '</div>'
      : '<div class="vazio">Nenhuma movimentação ainda.<br>Toque em Movimentar para registrar a primeira entrega.</div>'}`;
  ligarBannerDemo();
  document.getElementById('irMovimentar').onclick = () => { view = 'movimentar'; render(); };
  ligarOperacoes();
}
function resumoOperacao(op) {
  return dados.movimentos.filter(m => m.operacaoId === op.id).map(m => {
    const item = itemPorId(m.itemId);
    const nome = item ? item.nome : 'Item';
    const estornado = L.jaEstornado(dados.movimentos, m.id);
    const rotulo = { deixei: 'deixei', recolhi: 'recolhi', inicial: 'saldo inicial', baixa: 'baixa', estorno: 'estorno' }[m.tipo] || m.tipo;
    return `<span class="${estornado ? 'riscado' : ''}">${rotulo} ${Math.abs(m.delta)} ${esc(nome)}</span>`;
  }).join(' · ');
}
function linhaOperacao(op) {
  const cliente = clientePorId(op.clienteId);
  return `<div class="hist linha"><div><strong>${esc(cliente ? cliente.nome : 'Cliente')}</strong>
    <small>${dataBR(op.ocorridoEm)} · ${resumoOperacao(op)}${op.recebidoPor ? ' · recebido por ' + esc(op.recebidoPor) : ''}</small></div>
    <button class="btn sec pequeno" data-op="${op.id}">Ver</button></div>`;
}
function ligarOperacoes() {
  $app.querySelectorAll('[data-op]').forEach(b => b.onclick = () => abrirOperacao(b.dataset.op));
}

/* ---------- Clientes ---------- */
function saldoResumoCliente(clienteId) {
  const porItem = L.saldoCliente(dados.movimentos, clienteId);
  let un = 0, centavos = 0, conferir = false;
  Object.entries(porItem).forEach(([itemId, s]) => {
    if (s < 0) conferir = true;
    if (s > 0) { un += s; const it = itemPorId(itemId); centavos += s * (it ? it.valorCentavos : 0); }
  });
  const lotes = L.lotesParados(dados.movimentos, hojeISO()).filter(l => l.clienteId === clienteId);
  const maisAntigo = lotes.length ? Math.max(...lotes.map(l => l.dias)) : 0;
  return { un, centavos, conferir, maisAntigo };
}
function renderClientes() {
  if (clienteAbertoId) return renderClienteDetalhe(clienteAbertoId);
  const ativos = dados.clientes.filter(c => !c.arquivado);
  $app.innerHTML = bannerDemo() + `
    <h1>Clientes</h1>
    <input id="busca" placeholder="Buscar cliente" aria-label="Buscar cliente">
    <div class="filtros">
      <button data-ordem="saldo" class="${ordemClientes === 'saldo' ? 'ativo' : ''}">Maior saldo</button>
      <button data-ordem="antigo" class="${ordemClientes === 'antigo' ? 'ativo' : ''}">Mais antigo</button>
    </div>
    <div id="listaClientes"></div>
    <button class="btn" id="novoCliente">Novo cliente</button>`;
  ligarBannerDemo();
  const desenhar = () => {
    const termo = document.getElementById('busca').value.trim().toLowerCase();
    const lista = ativos.filter(c => c.nome.toLowerCase().includes(termo))
      .map(c => ({ c, r: saldoResumoCliente(c.id) }));
    lista.sort((a, b) => ordemClientes === 'antigo' ? b.r.maisAntigo - a.r.maisAntigo : b.r.centavos - a.r.centavos);
    document.getElementById('listaClientes').innerHTML = lista.length ? lista.map(({ c, r }) => `
      <button class="cliente" data-cliente="${c.id}">
        <span><strong>${esc(c.nome)}</strong><small>${esc(c.bairro || '')}${r.maisAntigo ? ' · mais antigo há ' + r.maisAntigo + ' dias' : ''}</small></span>
        <span class="saldo"><b class="${r.conferir ? 'amarelo' : ''}">${r.conferir ? 'Conferir' : r.un + ' un'}</b><small>${reais(r.centavos)}</small></span>
      </button>`).join('')
      : '<div class="vazio">Nenhum cliente aqui ainda.</div>';
    $app.querySelectorAll('[data-cliente]').forEach(b => b.onclick = () => { clienteAbertoId = b.dataset.cliente; render(); });
  };
  document.getElementById('busca').oninput = desenhar;
  $app.querySelectorAll('[data-ordem]').forEach(b => b.onclick = () => { ordemClientes = b.dataset.ordem; render(); });
  document.getElementById('novoCliente').onclick = () => formularioCliente(null);
  desenhar();
}
function formularioCliente(cliente) {
  abrirModal(`
    <h2>${cliente ? 'Editar cliente' : 'Novo cliente'}</h2>
    <label>Nome *<input id="fNome" value="${esc(cliente ? cliente.nome : '')}"></label>
    <label>WhatsApp (com DDD)<input id="fWhats" inputmode="tel" placeholder="65 99999-9999" value="${esc(cliente ? cliente.whatsapp : '')}"></label>
    <label>Bairro<input id="fBairro" value="${esc(cliente ? cliente.bairro : '')}"></label>
    <label>Observação<textarea id="fObs" rows="2">${esc(cliente ? cliente.obs : '')}</textarea></label>
    <button class="btn" id="fSalvar">Salvar</button>
    <button class="btn sec" id="fCancelar">Cancelar</button>`);
  document.getElementById('fCancelar').onclick = fecharModal;
  document.getElementById('fSalvar').onclick = async () => {
    const nome = document.getElementById('fNome').value.trim();
    if (!nome) { alert('Nome é obrigatório.'); return; }
    const registro = Object.assign({}, cliente || { id: uid(), arquivado: false, criadoEm: new Date().toISOString() }, {
      nome,
      whatsapp: document.getElementById('fWhats').value.trim(),
      bairro: document.getElementById('fBairro').value.trim(),
      obs: document.getElementById('fObs').value.trim()
    });
    if (demoAtiva) {
      const i = dados.clientes.findIndex(c => c.id === registro.id);
      if (i >= 0) dados.clientes[i] = registro; else dados.clientes.push(registro);
    } else { await gravar('clientes', registro); await carregar(); }
    fecharModal(); render();
  };
}
function renderClienteDetalhe(id) {
  const cliente = clientePorId(id);
  if (!cliente) { clienteAbertoId = null; return renderClientes(); }
  const porItem = L.saldoCliente(dados.movimentos, id);
  const lotes = L.lotesParados(dados.movimentos, hojeISO()).filter(l => l.clienteId === id);
  const ops = dados.operacoes.filter(o => o.clienteId === id)
    .sort((a, b) => (b.criadoEm || '').localeCompare(a.criadoEm || ''));
  const linhasItens = dados.itens.filter(i => !i.arquivado || porItem[i.id]).map(item => {
    const s = porItem[item.id] || 0;
    const idade = lotes.filter(l => l.itemId === item.id);
    const maisAntigo = idade.length ? Math.max(...idade.map(l => l.dias)) : 0;
    return `<div class="hist linha"><div><strong>${esc(item.nome)}</strong>
      <small>${maisAntigo ? 'mais antigo há ' + maisAntigo + ' dias' : 'sem item parado'}</small></div>
      <span class="saldo"><b class="${s < 0 ? 'amarelo' : ''}">${s < 0 ? 'Conferir (' + s + ')' : s + ' un'}</b>
      <small>${reais(Math.max(0, s) * item.valorCentavos)}</small></span></div>`;
  }).join('');
  $app.innerHTML = bannerDemo() + `
    <button class="btn sec pequeno" id="voltar">← Clientes</button>
    <h1>${esc(cliente.nome)}</h1>
    <div class="rotulo">${esc(cliente.bairro || '')}${cliente.whatsapp ? ' · ' + esc(cliente.whatsapp) : ''}${cliente.obs ? '<br>' + esc(cliente.obs) : ''}</div>
    <div class="card" style="margin-top:12px">${linhasItens || '<div class="vazio">Sem itens cadastrados.</div>'}</div>
    <button class="btn" id="movCliente">Movimentar</button>
    <button class="btn sec" id="cobrarWhats">Cobrar devolução no WhatsApp</button>
    <button class="btn sec" id="baixaCliente">Perdido / quebrado</button>
    <button class="btn sec" id="editarCliente">Editar cliente</button>
    <button class="btn sec" id="arquivarCliente">Arquivar cliente</button>
    <h2>Histórico</h2>
    ${ops.length ? '<div class="card">' + ops.map(op => linhaOperacao(op)).join('') + '</div>' : '<div class="vazio">Sem movimentações.</div>'}`;
  ligarBannerDemo(); ligarOperacoes();
  document.getElementById('voltar').onclick = () => { clienteAbertoId = null; render(); };
  document.getElementById('movCliente').onclick = () => { view = 'movimentar'; render(); setTimeout(() => { const s = document.getElementById('movClienteSel'); if (s) { s.value = id; s.dispatchEvent(new Event('change')); } }, 0); };
  document.getElementById('editarCliente').onclick = () => formularioCliente(cliente);
  document.getElementById('cobrarWhats').onclick = () => cobrarWhatsApp(cliente);
  document.getElementById('baixaCliente').onclick = () => formularioBaixa(cliente);
  document.getElementById('arquivarCliente').onclick = async () => {
    const r = saldoResumoCliente(id);
    if (r.un > 0 || r.conferir) { alert('Cliente com saldo aberto não pode ser arquivado. Recolha ou baixe os itens primeiro.'); return; }
    if (!confirm('Arquivar ' + cliente.nome + '? O histórico continua guardado.')) return;
    cliente.arquivado = true;
    if (!demoAtiva) { await gravar('clientes', cliente); await carregar(); }
    clienteAbertoId = null; render();
  };
}
function textoSaldoCliente(cliente) {
  const porItem = L.saldoCliente(dados.movimentos, cliente.id);
  const linhas = Object.entries(porItem).filter(([, s]) => s !== 0).map(([itemId, s]) => {
    const item = itemPorId(itemId);
    return '• ' + (item ? item.nome : 'Item') + ': ' + s;
  });
  return 'Olá, ' + cliente.nome + '! Aqui é da ' + (dados.config.empresa || 'empresa') + '.\n' +
    (linhas.length ? 'Itens retornáveis com você:\n' + linhas.join('\n') + '\nPode separar para recolhermos na próxima entrega?' : 'Nenhum item retornável em aberto. Obrigado!');
}
function linkWhatsApp(numero, texto) {
  const digitos = String(numero || '').replace(/\D/g, '');
  const completo = digitos.length >= 12 ? digitos : '55' + digitos;
  return 'https://wa.me/' + completo + '?text=' + encodeURIComponent(texto);
}
function cobrarWhatsApp(cliente) {
  const texto = textoSaldoCliente(cliente);
  abrirModal(`<h2>Cobrar devolução</h2><pre class="comprovante">${esc(texto)}</pre>
    ${cliente.whatsapp ? `<a class="btn" target="_blank" rel="noopener" href="${linkWhatsApp(cliente.whatsapp, texto)}">Abrir WhatsApp</a>` : '<p class="rotulo">Cliente sem WhatsApp cadastrado. Copie o texto e envie como preferir.</p>'}
    <button class="btn sec" id="copiarCobranca">Copiar texto</button>
    <button class="btn sec" id="fecharCobranca">Fechar</button>`);
  document.getElementById('copiarCobranca').onclick = () => copiar(texto);
  document.getElementById('fecharCobranca').onclick = fecharModal;
}
async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); alert('Texto copiado.'); }
  catch (e) { prompt('Copie o texto:', texto); }
}

/* ---------- Movimentar ---------- */
function renderMovimentar() {
  const clientes = dados.clientes.filter(c => !c.arquivado);
  const itens = dados.itens.filter(i => !i.arquivado);
  if (!clientes.length || !itens.length) {
    $app.innerHTML = bannerDemo() + '<h1>Movimentar</h1><div class="vazio">Cadastre pelo menos um cliente e um item para movimentar.</div>';
    ligarBannerDemo(); return;
  }
  $app.innerHTML = bannerDemo() + `
    <h1>Movimentar</h1>
    <label>Cliente<select id="movClienteSel">${clientes.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></label>
    <label>Data<input type="date" id="movData" value="${hojeISO()}"></label>
    <div class="card">
      <div class="mov-linha" style="border-bottom:0;padding-bottom:0"><span class="rotulo">Item</span><span class="rotulo" style="text-align:center">Deixei</span><span class="rotulo" style="text-align:center">Recolhi</span></div>
      ${itens.map(item => `
        <div class="mov-linha" data-item="${item.id}">
          <div><strong>${esc(item.nome)}</strong><div class="previa" data-previa></div></div>
          <input inputmode="numeric" type="number" min="0" value="0" data-deixei aria-label="Deixei ${esc(item.nome)}">
          <input inputmode="numeric" type="number" min="0" value="0" data-recolhi aria-label="Recolhi ${esc(item.nome)}">
        </div>`).join('')}
    </div>
    <label>Quem recebeu<input id="movRecebido" placeholder="Nome de quem recebeu"></label>
    <label>Foto (opcional)<input type="file" id="movFoto" accept="image/*"></label>
    <label>Observação<input id="movObs" placeholder="Opcional"></label>
    <button class="btn" id="movSalvar">Salvar movimentação</button>`;
  ligarBannerDemo();
  const atualizarPrevias = () => {
    const clienteId = document.getElementById('movClienteSel').value;
    $app.querySelectorAll('.mov-linha[data-item]').forEach(linha => {
      const itemId = linha.dataset.item;
      const atual = L.saldo(dados.movimentos, clienteId, itemId);
      const deixei = parseInt(linha.querySelector('[data-deixei]').value, 10) || 0;
      const recolhi = parseInt(linha.querySelector('[data-recolhi]').value, 10) || 0;
      const novo = atual + deixei - recolhi;
      linha.querySelector('[data-previa]').textContent =
        'Saldo: ' + atual + ' → ' + novo + (novo < 0 ? ' (conferir)' : '');
    });
  };
  document.getElementById('movClienteSel').onchange = atualizarPrevias;
  $app.querySelectorAll('[data-deixei],[data-recolhi]').forEach(i => i.oninput = atualizarPrevias);
  atualizarPrevias();
  let salvando = false;
  document.getElementById('movSalvar').onclick = async () => {
    if (salvando) return; // toque duplo grava uma vez só
    const clienteId = document.getElementById('movClienteSel').value;
    const cliente = clientePorId(clienteId);
    const data = document.getElementById('movData').value || hojeISO();
    const linhas = [...$app.querySelectorAll('.mov-linha[data-item]')].map(linha => ({
      item: itemPorId(linha.dataset.item),
      deixei: parseInt(linha.querySelector('[data-deixei]').value, 10) || 0,
      recolhi: parseInt(linha.querySelector('[data-recolhi]').value, 10) || 0
    })).filter(l => l.deixei > 0 || l.recolhi > 0);
    if (!linhas.length) { alert('Informe quanto deixou ou recolheu em pelo menos um item.'); return; }
    for (const l of linhas) {
      const atual = L.saldo(dados.movimentos, clienteId, l.item.id);
      if (atual + l.deixei - l.recolhi < 0) {
        const motivo = prompt('Recolher mais do que o saldo de ' + l.item.nome + ' (' + atual + ').\nConfirme com o motivo para salvar mesmo assim:');
        if (!motivo) return;
        l.motivoExcedente = motivo;
      }
    }
    salvando = true;
    try {
      const fotoId = await salvarFoto(document.getElementById('movFoto').files[0]);
      const op = {
        id: uid(), clienteId, ocorridoEm: data,
        recebidoPor: document.getElementById('movRecebido').value.trim(),
        fotoId, obs: document.getElementById('movObs').value.trim(),
        criadoEm: new Date().toISOString()
      };
      const novos = [];
      linhas.forEach(l => {
        if (l.deixei > 0) novos.push(mov(op, clienteId, l.item, 'deixei', l.deixei, data, ''));
        if (l.recolhi > 0) novos.push(mov(op, clienteId, l.item, 'recolhi', -l.recolhi, data, l.motivoExcedente || ''));
      });
      if (demoAtiva) {
        dados.operacoes.push(op); dados.movimentos.push(...novos);
      } else {
        await gravarVarios([{ store: 'operacoes', registro: op },
          ...novos.map(m => ({ store: 'movimentos', registro: m }))]);
        await carregar();
      }
      mostrarComprovante(op.id);
    } finally { salvando = false; }
  };
}
async function salvarFoto(arquivo) {
  if (!arquivo) return null;
  const dataUrl = await new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, 1024 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => resolve(null);
    img.src = URL.createObjectURL(arquivo);
  });
  if (!dataUrl) return null;
  const foto = { id: uid(), dataUrl, criadoEm: new Date().toISOString() };
  if (demoAtiva) dados.fotos.push(foto); else await gravar('fotos', foto);
  return foto.id;
}
function textoComprovante(op) {
  const cliente = clientePorId(op.clienteId);
  const linhas = dados.movimentos.filter(m => m.operacaoId === op.id && m.tipo !== 'estorno').map(m => {
    const item = itemPorId(m.itemId);
    const rotulo = { deixei: 'deixei', recolhi: 'recolhi', inicial: 'saldo inicial', baixa: 'baixa (perdido/quebrado)' }[m.tipo] || m.tipo;
    return '• ' + (item ? item.nome : 'Item') + ': ' + rotulo + ' ' + Math.abs(m.delta);
  });
  const saldos = [...new Set(dados.movimentos.filter(m => m.operacaoId === op.id).map(m => m.itemId))].map(itemId => {
    const item = itemPorId(itemId);
    return 'Saldo atual de ' + (item ? item.nome : 'item') + ': ' + L.saldo(dados.movimentos, op.clienteId, itemId);
  });
  return 'KasKo · ' + (dados.config.empresa || 'Empresa') + '\n' +
    'Cliente: ' + (cliente ? cliente.nome : '') + '\n' +
    dataBR(op.ocorridoEm) + '\n' + linhas.join('\n') + '\n' + saldos.join('\n') +
    (op.recebidoPor ? '\nRecebido por: ' + op.recebidoPor : '');
}
function mostrarComprovante(opId) {
  const op = dados.operacoes.find(o => o.id === opId);
  if (!op) return;
  const cliente = clientePorId(op.clienteId);
  const texto = textoComprovante(op);
  abrirModal(`<h2>Salvo ${demoAtiva ? '(demonstração)' : 'neste aparelho'} ✓</h2>
    <pre class="comprovante">${esc(texto)}</pre>
    ${cliente && cliente.whatsapp ? `<a class="btn" target="_blank" rel="noopener" href="${linkWhatsApp(cliente.whatsapp, texto)}">Abrir WhatsApp</a>` : ''}
    <button class="btn sec" id="copiarComp">Copiar texto</button>
    <button class="btn sec" id="fecharComp">Fechar</button>`);
  document.getElementById('copiarComp').onclick = () => copiar(texto);
  document.getElementById('fecharComp').onclick = () => { fecharModal(); view = 'inicio'; clienteAbertoId = null; render(); };
}

/* ---------- Operação: detalhe, correção, baixa ---------- */
function abrirOperacao(opId) {
  const op = dados.operacoes.find(o => o.id === opId);
  if (!op) return;
  const cliente = clientePorId(op.clienteId);
  const foto = op.fotoId ? dados.fotos.find(f => f.id === op.fotoId) : null;
  const movs = dados.movimentos.filter(m => m.operacaoId === op.id);
  abrirModal(`<h2>${esc(cliente ? cliente.nome : 'Cliente')}</h2>
    <div class="rotulo">${dataBR(op.ocorridoEm)}${op.recebidoPor ? ' · recebido por ' + esc(op.recebidoPor) : ''}${op.obs ? '<br>' + esc(op.obs) : ''}</div>
    ${foto ? `<img class="foto" src="${foto.dataUrl}" alt="Foto da movimentação">` : ''}
    <div class="card" style="margin-top:12px">${movs.map(m => {
      const item = itemPorId(m.itemId);
      const estornado = L.jaEstornado(dados.movimentos, m.id);
      const podeCorrigir = m.tipo !== 'estorno' && !estornado;
      return `<div class="hist linha"><div class="${estornado ? 'riscado' : ''}">
        <strong>${esc(item ? item.nome : 'Item')}</strong> — ${m.tipo} ${Math.abs(m.delta)}
        <small>${m.motivo ? esc(m.motivo) : ''}${estornado ? ' · estornado' : ''}</small></div>
        ${podeCorrigir ? `<button class="btn sec pequeno" data-corrigir="${m.id}">Corrigir</button>` : ''}</div>`;
    }).join('')}</div>
    <pre class="comprovante">${esc(textoComprovante(op))}</pre>
    ${cliente && cliente.whatsapp ? `<a class="btn" target="_blank" rel="noopener" href="${linkWhatsApp(cliente.whatsapp, textoComprovante(op))}">Abrir WhatsApp</a>` : ''}
    <button class="btn sec" id="copiarOp">Copiar comprovante</button>
    <button class="btn sec" id="fecharOp">Fechar</button>`);
  document.getElementById('copiarOp').onclick = () => copiar(textoComprovante(op));
  document.getElementById('fecharOp').onclick = fecharModal;
  $modalCaixa.querySelectorAll('[data-corrigir]').forEach(b => b.onclick = () => formularioCorrecao(b.dataset.corrigir));
}
function formularioCorrecao(movId) {
  const original = dados.movimentos.find(m => m.id === movId);
  if (!original) return;
  const item = itemPorId(original.itemId);
  abrirModal(`<h2>Corrigir lançamento</h2>
    <p class="rotulo">O lançamento original continua visível, riscado. O app cria um estorno e um novo lançamento com a quantidade certa.</p>
    <p><strong>${esc(item ? item.nome : 'Item')}</strong> — ${original.tipo} ${Math.abs(original.delta)}</p>
    <label>Quantidade correta<input id="corrQtd" inputmode="numeric" type="number" min="0" value="${Math.abs(original.delta)}"></label>
    <label>Motivo da correção *<input id="corrMotivo" placeholder="Ex.: contei errado na entrega"></label>
    <button class="btn" id="corrSalvar">Estornar e relançar</button>
    <button class="btn sec" id="corrCancelar">Cancelar</button>`);
  document.getElementById('corrCancelar').onclick = fecharModal;
  document.getElementById('corrSalvar').onclick = async () => {
    const motivo = document.getElementById('corrMotivo').value.trim();
    const qtd = parseInt(document.getElementById('corrQtd').value, 10);
    if (!motivo) { alert('Informe o motivo da correção.'); return; }
    if (isNaN(qtd) || qtd < 0) { alert('Quantidade inválida.'); return; }
    const op = dados.operacoes.find(o => o.id === original.operacaoId);
    const estorno = Object.assign({}, original, {
      id: 'est_' + original.id, tipo: 'estorno', delta: -original.delta,
      estornoDe: original.id, motivo, criadoEm: new Date().toISOString()
    });
    const novos = [estorno];
    if (qtd > 0) {
      const sinal = original.delta >= 0 ? 1 : -1;
      novos.push(Object.assign({}, original, {
        id: uid(), delta: sinal * qtd, motivo: 'Correção: ' + motivo,
        estornoDe: null, criadoEm: new Date().toISOString()
      }));
    }
    if (demoAtiva) dados.movimentos.push(...novos);
    else { await gravarVarios(novos.map(m => ({ store: 'movimentos', registro: m }))); await carregar(); }
    fecharModal(); render();
    if (op) abrirOperacao(op.id);
  };
}
function formularioBaixa(cliente) {
  const itens = dados.itens.filter(i => !i.arquivado);
  abrirModal(`<h2>Perdido / quebrado</h2>
    <p class="rotulo">Baixa o saldo de ${esc(cliente.nome)} e soma em Perdas pelo valor de reposição de hoje.</p>
    <label>Item<select id="baixaItem">${itens.map(i => `<option value="${i.id}">${esc(i.nome)} (${reais(i.valorCentavos)})</option>`).join('')}</select></label>
    <label>Quantidade<input id="baixaQtd" inputmode="numeric" type="number" min="1" value="1"></label>
    <label>Motivo *<input id="baixaMotivo" placeholder="Ex.: caixa quebrou / cliente sumiu"></label>
    <button class="btn" id="baixaSalvar">Registrar baixa</button>
    <button class="btn sec" id="baixaCancelar">Cancelar</button>`);
  document.getElementById('baixaCancelar').onclick = fecharModal;
  document.getElementById('baixaSalvar').onclick = async () => {
    const item = itemPorId(document.getElementById('baixaItem').value);
    const qtd = parseInt(document.getElementById('baixaQtd').value, 10) || 0;
    const motivo = document.getElementById('baixaMotivo').value.trim();
    if (!item || qtd <= 0) { alert('Informe item e quantidade.'); return; }
    if (!motivo) { alert('Informe o motivo.'); return; }
    const op = { id: uid(), clienteId: cliente.id, ocorridoEm: hojeISO(), recebidoPor: '', fotoId: null, obs: 'Baixa: ' + motivo, criadoEm: new Date().toISOString() };
    const m = mov(op, cliente.id, item, 'baixa', -qtd, hojeISO(), motivo);
    if (demoAtiva) { dados.operacoes.push(op); dados.movimentos.push(m); }
    else { await gravarVarios([{ store: 'operacoes', registro: op }, { store: 'movimentos', registro: m }]); await carregar(); }
    fecharModal(); render();
  };
}

/* ---------- Parados ---------- */
function renderParados() {
  const lotes = L.lotesParados(dados.movimentos, hojeISO());
  const faixas = { '7': l => l.dias >= 7 && l.dias <= 14, '15': l => l.dias >= 15 && l.dias <= 29, '30': l => l.dias >= 30 };
  const filtrados = lotes.filter(faixas[filtroParados]);
  // Agrupa por cliente+item
  const grupos = {};
  filtrados.forEach(l => {
    const k = l.clienteId + '|' + l.itemId;
    if (!grupos[k]) grupos[k] = { clienteId: l.clienteId, itemId: l.itemId, qtd: 0, dias: 0 };
    grupos[k].qtd += l.qtd;
    grupos[k].dias = Math.max(grupos[k].dias, l.dias);
  });
  const lista = Object.values(grupos).sort((a, b) => b.dias - a.dias);
  $app.innerHTML = bannerDemo() + `
    <h1>Parados na rua</h1>
    <p class="rotulo">Dinheiro parado em caixas e cascos, do mais antigo para o mais novo.</p>
    <div class="filtros">
      <button data-faixa="7" class="${filtroParados === '7' ? 'ativo' : ''}">7–14 dias</button>
      <button data-faixa="15" class="${filtroParados === '15' ? 'ativo' : ''}">15–29 dias</button>
      <button data-faixa="30" class="${filtroParados === '30' ? 'ativo' : ''}">30+ dias</button>
    </div>
    ${lista.length ? lista.map(g => {
      const cliente = clientePorId(g.clienteId);
      const item = itemPorId(g.itemId);
      return `<button class="cliente" data-cliente="${g.clienteId}">
        <span><strong>${esc(cliente ? cliente.nome : 'Cliente')}</strong>
        <small>${esc(item ? item.nome : 'Item')} · ${reais(g.qtd * (item ? item.valorCentavos : 0))} parados</small></span>
        <span class="saldo"><b>${g.qtd} un</b><small><span class="tag ${g.dias >= 30 ? 'ruim' : 'media'}">${g.dias} dias</span></small></span>
      </button>`;
    }).join('') : '<div class="vazio">Nada parado nessa faixa. 🎉</div>'}`;
  ligarBannerDemo();
  $app.querySelectorAll('[data-faixa]').forEach(b => b.onclick = () => { filtroParados = b.dataset.faixa; render(); });
  $app.querySelectorAll('[data-cliente]').forEach(b => b.onclick = () => { clienteAbertoId = b.dataset.cliente; view = 'clientes'; render(); });
}

/* ---------- Mais: itens, empresa, backup, demo ---------- */
function renderMais() {
  const perdas = L.totalPerdasCentavos(dados.movimentos);
  $app.innerHTML = bannerDemo() + `
    <h1>Mais</h1>
    <div class="card">
      <div class="rotulo">Empresa</div><strong>${esc(dados.config.empresa || '—')}</strong>
      <button class="btn sec" id="editarEmpresa">Editar nome da empresa</button>
    </div>
    <h2>Itens retornáveis</h2>
    <div class="card">${dados.itens.length ? dados.itens.map(item => `
      <div class="hist linha"><div><strong class="${item.arquivado ? 'riscado' : ''}">${esc(item.nome)}</strong>
      <small>reposição ${reais(item.valorCentavos)}${item.arquivado ? ' · arquivado' : ''}</small></div>
      ${item.arquivado ? '' : `<button class="btn sec pequeno" data-item-editar="${item.id}">Editar</button>
      <button class="btn sec pequeno" data-item-arquivar="${item.id}">Arquivar</button>`}</div>`).join('')
      : '<div class="vazio">Nenhum item.</div>'}</div>
    <button class="btn" id="novoItem">Novo item</button>
    <h2>Perdas</h2>
    <div class="card linha"><span>Perdido/quebrado acumulado</span><strong class="vermelho">${reais(perdas)}</strong></div>
    <h2>Backup</h2>
    <div class="card">
      <p class="rotulo">Versão de teste: os dados ficam só neste aparelho. Exporte o backup toda semana e guarde o arquivo.</p>
      <p class="rotulo">Último backup: ${dados.config.ultimoBackup ? new Date(dados.config.ultimoBackup).toLocaleString('pt-BR') : 'nunca'}</p>
      <button class="btn" id="exportar">Exportar backup (JSON)</button>
      <label style="margin-top:12px">Restaurar backup<input type="file" id="importar" accept="application/json,.json"></label>
    </div>
    <h2>Demonstração</h2>
    <div class="card">
      <p class="rotulo">Dados fictícios para mostrar o app vendendo. Separados dos seus dados reais.</p>
      ${demoAtiva
        ? '<button class="btn sec" id="reiniciarDemo">Reiniciar demonstração</button><button class="btn" id="sairDemo2">Sair da demonstração</button>'
        : '<button class="btn sec" id="entrarDemo">Ver demonstração</button>'}
    </div>
    <p class="rotulo" style="text-align:center">KasKo · versão de teste · dados só neste aparelho</p>`;
  ligarBannerDemo();
  document.getElementById('editarEmpresa').onclick = async () => {
    const nome = prompt('Nome da empresa:', dados.config.empresa || '');
    if (!nome) return;
    dados.config.empresa = nome.trim();
    if (!demoAtiva) { await gravar('config', Object.assign({ id: 'config' }, dados.config)); await carregar(); }
    render();
  };
  document.getElementById('novoItem').onclick = () => formularioItem(null);
  $app.querySelectorAll('[data-item-editar]').forEach(b => b.onclick = () => formularioItem(itemPorId(b.dataset.itemEditar)));
  $app.querySelectorAll('[data-item-arquivar]').forEach(b => b.onclick = async () => {
    const item = itemPorId(b.dataset.itemArquivar);
    const emAberto = dados.clientes.some(c => L.saldo(dados.movimentos, c.id, item.id) !== 0);
    if (emAberto) { alert('Item com saldo aberto em algum cliente não pode ser arquivado.'); return; }
    if (!confirm('Arquivar ' + item.nome + '? O histórico continua guardado.')) return;
    item.arquivado = true;
    if (!demoAtiva) { await gravar('itens', item); await carregar(); }
    render();
  });
  document.getElementById('exportar').onclick = exportarBackup;
  document.getElementById('importar').onchange = e => importarBackup(e.target.files[0]);
  const entrar = document.getElementById('entrarDemo');
  if (entrar) entrar.onclick = entrarDemo;
  const sair = document.getElementById('sairDemo2');
  if (sair) sair.onclick = sairDemo;
  const reiniciar = document.getElementById('reiniciarDemo');
  if (reiniciar) reiniciar.onclick = () => { dados = montarDemo(); view = 'inicio'; render(); };
}
function formularioItem(item) {
  abrirModal(`<h2>${item ? 'Editar item' : 'Novo item'}</h2>
    <label>Nome *<input id="iNome" placeholder="Ex.: Caixa plástica, Casco 600ml, Freezer" value="${esc(item ? item.nome : '')}"></label>
    <label>Valor de reposição (R$) *<input id="iValor" inputmode="decimal" placeholder="35,00" value="${item ? (item.valorCentavos / 100).toFixed(2).replace('.', ',') : ''}"></label>
    <button class="btn" id="iSalvar">Salvar</button>
    <button class="btn sec" id="iCancelar">Cancelar</button>`);
  document.getElementById('iCancelar').onclick = fecharModal;
  document.getElementById('iSalvar').onclick = async () => {
    const nome = document.getElementById('iNome').value.trim();
    const valor = parseValor(document.getElementById('iValor').value);
    if (!nome || !valor) { alert('Nome e valor de reposição são obrigatórios.'); return; }
    const registro = Object.assign({}, item || { id: uid(), arquivado: false, criadoEm: new Date().toISOString() },
      { nome, valorCentavos: valor });
    if (demoAtiva) {
      const i = dados.itens.findIndex(x => x.id === registro.id);
      if (i >= 0) dados.itens[i] = registro; else dados.itens.push(registro);
    } else { await gravar('itens', registro); await carregar(); }
    fecharModal(); render();
  };
}

/* ---------- Backup ---------- */
async function exportarBackup() {
  const pacote = {
    app: 'kasko', versaoDados: 1, exportadoEm: new Date().toISOString(),
    clientes: dados.clientes, itens: dados.itens, operacoes: dados.operacoes,
    movimentos: dados.movimentos, fotos: dados.fotos, config: dados.config
  };
  const blob = new Blob([JSON.stringify(pacote, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'kasko-backup-' + hojeISO() + '.json';
  a.click();
  URL.revokeObjectURL(a.href);
  if (!demoAtiva) {
    dados.config.ultimoBackup = new Date().toISOString();
    await gravar('config', Object.assign({ id: 'config' }, dados.config));
    await carregar(); render();
  }
}
async function importarBackup(arquivo) {
  if (!arquivo) return;
  if (demoAtiva) { alert('Saia da demonstração para restaurar um backup real.'); return; }
  let pacote;
  try { pacote = JSON.parse(await arquivo.text()); }
  catch (e) { alert('Arquivo inválido.'); return; }
  if (!pacote || pacote.app !== 'kasko') { alert('Este arquivo não é um backup do KasKo.'); return; }
  const resumo = ['clientes', 'itens', 'operacoes', 'movimentos', 'fotos']
    .map(s => (pacote[s] || []).length + ' ' + s).join(', ');
  if (!confirm('Restaurar backup de ' + (pacote.exportadoEm || 'data desconhecida') + '?\nContém: ' + resumo +
    '.\nOs registros são juntados por ID, sem apagar o que já existe.')) return;
  const regs = [];
  ['clientes', 'itens', 'operacoes', 'movimentos', 'fotos'].forEach(store => {
    (pacote[store] || []).forEach(registro => { if (registro && registro.id) regs.push({ store, registro }); });
  });
  if (pacote.config && pacote.config.empresa && !dados.config.empresa) {
    regs.push({ store: 'config', registro: Object.assign({ id: 'config' }, pacote.config) });
  }
  await gravarVarios(regs);
  await carregar();
  alert('Backup restaurado.');
  view = 'inicio'; render();
}

/* ---------- Demonstração (dados fictícios, separados dos reais) ---------- */
function montarDemo() {
  const diasAtras = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const caixa = { id: 'demo-item-caixa', nome: 'Caixa plástica', valorCentavos: 3500, arquivado: false, criadoEm: new Date().toISOString() };
  // Total na rua: 186 caixas x R$ 35 = R$ 6.510.
  // Mercado Bom Preço: 14 caixas, 5 há 35 dias e 9 há 10 dias.
  const clientesDemo = [
    ['Mercado Bom Preço', 'Centro', [[35, 5], [10, 9]]],
    ['Padaria Pão Dourado', 'Cristo Rei', [[28, 18], [6, 12]]],
    ['Bar do Zé', 'Jardim Glória', [[18, 19], [3, 12]]],
    ['Mercearia Central', 'Centro', [[12, 20], [2, 15]]],
    ['Restaurante Sabor Caseiro', 'CPA', [[40, 15], [8, 10]]],
    ['Lanchonete Ki-Delícia', 'Várzea Grande', [[22, 18], [5, 9]]],
    ['Mercadinho Boa Praça', 'Mapim', [[9, 14], [1, 10]]]
  ]; // soma: 14+30+31+35+25+27+24 = 186 caixas
  const clientes = [], operacoes = [], movimentos = [];
  clientesDemo.forEach(([nome, bairro, lotes], i) => {
    const cliente = { id: 'demo-cli-' + i, nome, whatsapp: '', bairro, obs: 'Cliente fictício da demonstração', arquivado: false, criadoEm: new Date().toISOString() };
    clientes.push(cliente);
    lotes.forEach(([dias, qtd], j) => {
      const op = { id: 'demo-op-' + i + '-' + j, clienteId: cliente.id, ocorridoEm: diasAtras(dias), recebidoPor: 'Ana (fictício)', fotoId: null, obs: '', criadoEm: diasAtras(dias) + 'T09:00:00' };
      operacoes.push(op);
      movimentos.push({
        id: 'demo-mov-' + i + '-' + j, operacaoId: op.id, clienteId: cliente.id, itemId: caixa.id,
        tipo: 'deixei', delta: qtd, valorCentavosNoDia: 3500, ocorridoEm: diasAtras(dias),
        motivo: '', estornoDe: null, criadoEm: op.criadoEm, deviceId: 'demo', sincronizado: false
      });
    });
  });
  return {
    clientes, itens: [caixa], operacoes, movimentos, fotos: [],
    config: { id: 'config', empresa: 'Distribuidora Exemplo (fictícia)', deviceId: 'demo', versaoDados: 1, ultimoBackup: null }
  };
}
function entrarDemo() {
  if (!demoAtiva) dadosReaisGuardados = dados;
  demoAtiva = true;
  dados = montarDemo();
  view = 'inicio'; clienteAbertoId = null;
  render();
}
async function sairDemo() {
  demoAtiva = false;
  dados = dadosReaisGuardados || dados;
  dadosReaisGuardados = null;
  await carregar(); // relê os dados reais do aparelho, intactos
  view = 'inicio'; clienteAbertoId = null;
  render();
}

/* ---------- Início do app ---------- */
(async function iniciar() {
  try {
    db = await abrirDB();
    await carregar();
  } catch (e) {
    $app.innerHTML = '<div class="vazio">Não foi possível abrir o armazenamento deste aparelho. Tente outro navegador.</div>';
    return;
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
