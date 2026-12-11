// La Vera · o que mexe na página: o horário do forno, a agenda, os capítulos, o pedido, a rolagem e a cena 3D.
const html = document.documentElement;
const reduzido = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const WHATS = '5573999328824';

// estado que a cena 3D lê a cada quadro
const E = {
  palcos: $$('[data-palco]'),
  progresso: { massa: 0, fogo: 0, mesa: 0 },
  reduzido,
  saborCardapio: 'margherita',
  creme: 0,
  chama: 1,
  revela: { massa: 0, fogo: 0, mesa: 0 }, // quanto a foto de verdade já cobre o palco (fim de cada capítulo)
  segura: {}, // palco em que alguém está segurando o dedo
};
let lenis = null; // rolagem macia (vendor/lenis.min.js), só com mouse e sem "reduzir movimento"

function el(tag, attrs = {}, ...filhos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...filhos);
  return n;
}

const aviso = el('p', { class: 'so-leitor', 'aria-live': 'polite' });
document.body.append(aviso);
function avisar(texto) {
  aviso.textContent = '';
  requestAnimationFrame(() => { aviso.textContent = texto; });
}

/* ---------------- o forno segue o horário da casa (hora da Bahia) ---------------- */
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const ABRE = 18 * 60, FECHA = 23 * 60;
const DIAS_ABERTOS = [4, 5, 6, 0, 1]; // quinta a segunda
const DATAS_EXTRAS = ['2026-12-30']; // quarta de show [A CONFIRMAR o horário]
const diaDaSemana = (data) => new Date(data + 'T12:00:00Z').getUTCDay();
const somaDias = (data, n) => { const d = new Date(data + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const abreNo = (dia, data) => DIAS_ABERTOS.includes(dia) || DATAS_EXTRAS.includes(data);

// para apresentar fora do horário: ?hora=21:30&dia=6 (0 = domingo) ou ?data=2026-12-12
function agora() {
  const p = {};
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  for (const x of fmt.formatToParts(new Date())) p[x.type] = x.value;
  let data = `${p.year}-${p.month}-${p.day}`;
  let min = (+p.hour % 24) * 60 + +p.minute;
  const q = new URLSearchParams(location.search);
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.get('data') || '')) data = q.get('data');
  let dia = diaDaSemana(data);
  if (/^[0-6]$/.test(q.get('dia') || '')) dia = +q.get('dia');
  const h = (q.get('hora') || '').match(/^(\d{1,2}):(\d{2})$/);
  if (h) min = Math.min(+h[1], 23) * 60 + Math.min(+h[2], 59);
  return { data, dia, min };
}

function estadoForno(t) {
  if (abreNo(t.dia, t.data) && t.min < FECHA) {
    if (t.min >= ABRE) return { modo: 'aceso', curto: 'Forno aceso até as 23h', longo: 'Agora: forno aceso, até as 23h.' };
    return { modo: 'espera', curto: 'Hoje o forno acende às 18h', longo: 'Hoje o forno acende às 18h e vai até as 23h.' };
  }
  let k = 1;
  while (k < 8 && !abreNo((t.dia + k) % 7, somaDias(t.data, k))) k++;
  const quando = k === 1 ? 'amanhã' : DIAS[(t.dia + k) % 7];
  return { modo: 'descansa', curto: `Forno descansando, volta ${quando} às 18h`, longo: `Agora: o forno descansa. Volta ${quando}, às 18h.` };
}

function atualizarForno() {
  const t = agora();
  const f = estadoForno(t);
  for (const n of $$('[data-forno]')) n.textContent = f[n.dataset.forno];
  html.classList.toggle('forno-aceso', f.modo === 'aceso');
  E.chama = { aceso: 1, espera: 0.45, descansa: 0.25 }[f.modo];
  return marcarAgenda(t.data);
}

/* ---------------- agenda de sábado ---------------- */
const shows = $$('.show');

function marcarAgenda(hoje) {
  let proximo = null;
  for (const s of shows) {
    const passou = s.dataset.data < hoje;
    s.classList.toggle('passou', passou);
    s.classList.remove('proximo');
    $('[data-tag]', s).textContent = passou ? 'Já foi' : '';
    if (!passou && !proximo) proximo = s;
  }
  $('.sabado-nota').classList.toggle('destaque', !proximo);
  if (proximo) {
    proximo.classList.add('proximo');
    const n = Math.round((Date.parse(proximo.dataset.data) - Date.parse(hoje)) / 864e5);
    const d = diaDaSemana(proximo.dataset.data);
    $('[data-tag]', proximo).textContent = n === 0 ? 'Hoje' : n === 1 ? 'Amanhã'
      : n < 7 ? `${d === 0 || d === 6 ? 'Este' : 'Esta'} ${DIAS[d]}` : 'O próximo';
  }
  return proximo;
}

/* ---------------- diálogos: capítulos e pedido ---------------- */
const fundos = () => [$('.barra'), $('main'), $('.rodape'), $('.comanda')];
let aberto = null, origem = null;

function abrir(dlg, botao) {
  if (aberto) fechar(false);
  aberto = dlg;
  origem = botao || document.activeElement;
  dlg.hidden = false;
  for (const n of fundos()) n.inert = true;
  html.classList.add('travado');
  lenis?.stop();
  botao?.setAttribute('aria-expanded', 'true');
  const foco = $('.fatia.atual', dlg) || $('.fechar', dlg);
  foco?.focus({ preventScroll: true });
}

function fechar(devolver = true) {
  if (!aberto) return;
  aberto.hidden = true;
  for (const n of fundos()) n.inert = false;
  html.classList.remove('travado');
  lenis?.start();
  for (const b of $$(`[aria-controls="${aberto.id}"]`)) b.setAttribute('aria-expanded', 'false');
  aberto = null;
  if (devolver && origem?.isConnected && origem.offsetParent !== null) origem.focus({ preventScroll: true });
}

function secaoAtual() {
  const meio = innerHeight / 2;
  let atual = 'inicio';
  for (const s of $$('main > section')) if (s.getBoundingClientRect().top <= meio) atual = s.id;
  return atual;
}

const capitulos = $('#capitulos');
const botaoFatias = $('.botao-fatias');
botaoFatias.addEventListener('click', () => {
  const atual = secaoAtual();
  for (const f of $$('.fatia', capitulos)) {
    const sim = f.dataset.capitulo === atual;
    f.classList.toggle('atual', sim);
    if (sim) f.setAttribute('aria-current', 'location'); else f.removeAttribute('aria-current');
  }
  abrir(capitulos, botaoFatias);
});

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-fechar]')) fechar();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && aberto) fechar();
});

/* ---------------- âncoras com rolagem suave ---------------- */
function irPara(alvo) {
  const y = alvo.getBoundingClientRect().top + scrollY;
  if (lenis) lenis.scrollTo(y, { duration: 1.4 });
  else scrollTo({ top: y, behavior: reduzido ? 'auto' : 'smooth' });
  if (!alvo.hasAttribute('tabindex')) alvo.setAttribute('tabindex', '-1');
  alvo.focus({ preventScroll: true });
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const id = a.getAttribute('href').slice(1);
  const alvo = id && document.getElementById(id);
  if (!alvo) return;
  e.preventDefault();
  if (aberto) fechar(false);
  irPara(alvo);
  history.replaceState(null, '', '#' + id);
});

/* ---------------- o pedido (vai pronto para o WhatsApp) ---------------- */
const CARDAPIO = new Map($$('#cardapio .item').map((li) => [li.dataset.id, { nome: li.dataset.nome, preco: +li.dataset.preco, li }]));
const pedido = new Map(); // id → quantidade
const CHAVE = 'lavera-pedido', VALIDADE = 12 * 3600e3, MAXIMO = 30;
const reais = (v) => 'R$ ' + v.toLocaleString('pt-BR');
const modo = () => $('input[name="modo"]:checked')?.value || 'entrega';

function passos(nome) {
  return el('div', { class: 'item-qtd', role: 'group', 'aria-label': `Quantidade de ${nome}` },
    el('button', { type: 'button', class: 'qtd-botao', 'data-menos': '', 'aria-label': `Tirar 1 ${nome}` }, '−'),
    el('span', { class: 'qtd-num', 'aria-hidden': 'true' }, '0'),
    el('button', { type: 'button', class: 'qtd-botao', 'data-mais': '', 'aria-label': `Adicionar 1 ${nome}` }, '+'));
}
for (const [, c] of CARDAPIO) c.li.append(passos(c.nome));

function salvar() {
  try { localStorage.setItem(CHAVE, JSON.stringify({ t: Date.now(), itens: [...pedido], modo: modo() })); } catch { /* navegação privada */ }
}
function carregar() {
  try {
    const d = JSON.parse(localStorage.getItem(CHAVE) || 'null');
    if (!d || Date.now() - d.t > VALIDADE) return;
    for (const [id, q] of d.itens || []) if (CARDAPIO.has(id) && q > 0) pedido.set(id, Math.min(+q, MAXIMO));
    if (d.modo === 'retirar') $('input[name="modo"][value="retirar"]').checked = true;
  } catch { /* sem pedido salvo */ }
}

function totais() {
  let t = 0, n = 0;
  for (const [id, q] of pedido) { t += CARDAPIO.get(id).preco * q; n += q; }
  return { t, n };
}

function mensagem() {
  const linhas = ['Olá, La Vera! Quero fazer um pedido:', ''];
  for (const [id, q] of pedido) {
    const c = CARDAPIO.get(id);
    linhas.push(`${q}x ${c.nome} (${reais(c.preco * q)})`);
  }
  linhas.push('', `Total dos itens: ${reais(totais().t)}`);
  const endereco = $('input[name="endereco"]').value.trim();
  linhas.push(modo() === 'retirar' ? 'Vou retirar no local.' : endereco ? `Para entrega: ${endereco}` : 'Para entrega.');
  const obs = $('input[name="obs"]').value.trim();
  if (obs) linhas.push(`Observação: ${obs}`);
  return linhas.join('\n');
}

function atualizarLinks() {
  const url = pedido.size ? `https://wa.me/${WHATS}?text=${encodeURIComponent(mensagem())}` : `https://wa.me/${WHATS}`;
  for (const a of $$('[data-whats]')) {
    a.href = url;
    if (pedido.size || a.hasAttribute('data-whats-livre')) a.removeAttribute('aria-disabled'); else a.setAttribute('aria-disabled', 'true');
  }
}

function desenharLista() {
  const ul = $('[data-pedido-itens]');
  if (!pedido.size) {
    if (!$('.pedido-vazio', ul)) ul.replaceChildren(el('li', { class: 'pedido-vazio' }, 'Nenhum item ainda. Escolha no cardápio.'));
    return;
  }
  $('.pedido-vazio', ul)?.remove();
  for (const li of $$('li[data-id]', ul)) if (!pedido.has(li.dataset.id)) li.remove();
  for (const [id, q] of pedido) {
    const c = CARDAPIO.get(id);
    let li = $(`li[data-id="${id}"]`, ul);
    if (!li) {
      li = el('li', { 'data-id': id }, el('p', { class: 'nome' }, c.nome), el('p', { class: 'valor' }), passos(c.nome));
      ul.append(li);
    }
    $('.valor', li).textContent = q > 1 ? `${q} × ${reais(c.preco)} = ${reais(c.preco * q)}` : reais(c.preco);
    $('.qtd-num', li).textContent = q;
  }
}

function atualizarPedido() {
  const { t, n } = totais();
  for (const [id, c] of CARDAPIO) {
    const q = pedido.get(id) || 0;
    c.li.classList.toggle('no-pedido', q > 0);
    $('.qtd-num', c.li).textContent = q;
  }
  $('.comanda').hidden = n === 0;
  $('[data-comanda-qtd]').textContent = n === 1 ? '1 item' : `${n} itens`;
  $('[data-comanda-total]').textContent = reais(t);
  $('[data-pedido-total]').textContent = reais(t);
  desenharLista();
  atualizarLinks();
  salvar();
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-mais], [data-menos]');
  if (!b) return;
  const id = b.closest('[data-id]')?.dataset.id;
  const c = CARDAPIO.get(id);
  if (!c) return;
  const q = Math.min((pedido.get(id) || 0) + (b.hasAttribute('data-mais') ? 1 : -1), MAXIMO);
  if (q > 0) pedido.set(id, q); else pedido.delete(id);
  atualizarPedido();
  avisar(q > 0 ? `${c.nome}: ${q} no pedido` : `${c.nome} saiu do pedido`);
  // o "−" some quando o sabor sai do pedido: o foco passa para o "+" do mesmo sabor
  if (b.isConnected && b.offsetParent === null) b.parentElement.querySelector('[data-mais]')?.focus();
  if (aberto && !aberto.contains(document.activeElement)) $('.fechar', aberto)?.focus();
});

document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-whats]:not([data-whats-livre])');
  if (a && !pedido.size) e.preventDefault();
});

for (const r of $$('input[name="modo"]')) {
  r.addEventListener('change', () => {
    $('[data-campo-endereco]').hidden = modo() === 'retirar';
    atualizarPedido();
  });
}
for (const i of $$('input[name="endereco"], input[name="obs"]')) i.addEventListener('input', atualizarLinks);

const pedidoDlg = $('#pedido');
const resumo = $('.comanda-resumo');
resumo.addEventListener('click', () => abrir(pedidoDlg, resumo));
$('[data-limpar]').addEventListener('click', () => {
  pedido.clear();
  $('input[name="obs"]').value = '';
  atualizarPedido();
  fechar(false);
  avisar('Pedido limpo');
});

carregar();
$('[data-campo-endereco]').hidden = modo() === 'retirar';
atualizarPedido();

/* ---------------- cardápio: o sabor da linha ativa monta a pizza 3D ---------------- */
const legenda = $('[data-sabor-nome]');
const linhas = $$('.pizzas .item');
let ativa = null, esperaSabor = 0;

function ativar(li) {
  if (!li || li === ativa) return;
  ativa?.classList.remove('ativo');
  ativa = li;
  li.classList.add('ativo');
  legenda.textContent = li.dataset.nome;
  clearTimeout(esperaSabor);
  esperaSabor = setTimeout(() => { E.saborCardapio = li.dataset.id; }, reduzido ? 0 : 130);
}

// a linha que passa pela altura de leitura (logo abaixo da faixa da pizza, no celular) escolhe o sabor;
// medido a cada quadro de rolagem, para uma rolagem rápida não pular o sabor certo
const celular = matchMedia('(max-width: 900px)');
const listaPizzas = $('.pizzas');
let pedidoQuadro = 0;
function linhaDeLeitura() {
  pedidoQuadro = 0;
  const lista = listaPizzas.getBoundingClientRect();
  if (lista.bottom < 0 || lista.top > innerHeight) return;
  const alvo = innerHeight * (celular.matches ? 0.54 : 0.5);
  let melhor = null, menor = Infinity;
  for (const l of linhas) {
    const r = l.getBoundingClientRect();
    const d = r.top <= alvo && r.bottom >= alvo ? 0 : Math.min(Math.abs(r.top - alvo), Math.abs(r.bottom - alvo));
    if (d < menor) { menor = d; melhor = l; }
  }
  if (melhor && menor < innerHeight * 0.3) ativar(melhor);
}
addEventListener('scroll', () => { if (!pedidoQuadro) pedidoQuadro = requestAnimationFrame(linhaDeLeitura); }, { passive: true });
for (const l of linhas) {
  l.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') ativar(l); });
  l.addEventListener('click', () => ativar(l));
  l.addEventListener('focusin', () => ativar(l));
}

/* ---------------- a verdadeira: segurar o dedo na pizza mostra a de verdade ---------------- */
// (no fim de cada capítulo preso a foto abre sozinha; segurando, ela abre antes, e no início é o único jeito de ver)
for (const palco of $$('[data-segura]')) {
  const nome = palco.dataset.palco;
  let espera = 0, cobre = 0, x0 = 0, y0 = 0, apertado = false, ativo = false;
  const soltar = () => {
    apertado = false;
    clearTimeout(espera); clearTimeout(cobre);
    if (!ativo) return;
    ativo = false;
    palco.classList.remove('segurando');
    E.segura[nome] = 0;
  };
  palco.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    apertado = true; x0 = e.clientX; y0 = e.clientY;
    clearTimeout(espera);
    espera = setTimeout(() => {
      ativo = true;
      palco.classList.add('segurando');
      // a pizza 3D some só quando a foto já cobriu o palco
      cobre = setTimeout(() => { if (ativo) E.segura[nome] = 1; }, reduzido ? 0 : 420);
    }, 380);
  });
  palco.addEventListener('pointermove', (e) => { if (apertado && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) soltar(); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) palco.addEventListener(ev, soltar);
  palco.addEventListener('contextmenu', (e) => { if (apertado || ativo) e.preventDefault(); });
}

/* ---------------- barra: ganha fundo depois do topo ---------------- */
let rolou = null;
function aoRolar() {
  const r = scrollY > 24;
  if (r !== rolou) { rolou = r; html.classList.toggle('rolou', r); }
}
addEventListener('scroll', aoRolar, { passive: true });
aoRolar();

/* ---------------- rolagem: capítulos presos, chão creme, deck e entradas ---------------- */
function iniciarRolagem() {
  const { gsap, ScrollTrigger } = window;
  const luminarias = $$('.deck .luminaria, .deck .poca');
  const acender = (p) => {
    for (const l of luminarias) l.classList.toggle('acesa', p > 0.06 + (+l.style.getPropertyValue('--i') || 0) * 0.075);
  };
  // sem rolagem presa (sem GSAP ou com "reduzir movimento"): as fotos ficam abertas e as frases, todas à vista
  const semRolagem = () => {
    html.classList.add('sem-rolagem');
    for (const n of Object.keys(E.revela)) E.revela[n] = 1;
  };
  if (!gsap || !ScrollTrigger) {
    E.reduzido = true;
    semRolagem();
    acender(1);
    return;
  }
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });
  // rolagem macia só na roda do mouse e no trackpad; no toque o celular continua com a rolagem dele
  if (window.Lenis && !reduzido) {
    lenis = new window.Lenis({ lerp: 0.1, smoothWheel: true, syncTouch: false });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  // os capítulos presos vêm primeiro: o espaço que eles acrescentam muda a posição de tudo o que vem depois
  if (!reduzido) {
    // cada capítulo preso: até 72% da rolagem é a cena 3D (forno3d.js, FIM_3D); depois a foto de verdade abre
    const FIM_3D = 0.72;
    const suave = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const fotos = Object.fromEntries($$('[data-real]').map((f) => [f.dataset.real, f]));
    const frases = Object.fromEntries($$('[data-frases]').map((u) => [u.dataset.frases, [...u.children]]));
    // onde cada frase troca, no tempo da cena 3D: o fogo acompanha a pizza entrando, assando e saindo
    const CORTES = { massa: [0.3, 0.62], fogo: [0.36, 0.78], mesa: [0.2, 0.55] };
    // o que já está na página: o refresh do ScrollTrigger chama isto em todos os capítulos, entre uma medida e outra,
    // e escrever no DOM sem necessidade ali obriga o navegador a recalcular o layout a cada capítulo
    const naPagina = {};
    const capitulo = (nome, extra) => (s) => {
      const p = s.progress, p3 = Math.min(1, p / FIM_3D);
      E.progresso[nome] = p;
      const abre = suave(0.74, 0.94, p);
      E.revela[nome] = abre;
      const [a, b] = CORTES[nome];
      const i = p3 < a ? 0 : p3 < b ? 1 : 2;
      const pg = (naPagina[nome] ||= { abre: '0.000', i: 0 });
      const txt = abre.toFixed(3);
      if (txt !== pg.abre) { pg.abre = txt; fotos[nome]?.style.setProperty('--abre', txt); }
      if (i !== pg.i) { pg.i = i; frases[nome]?.forEach((li, k) => { li.classList.toggle('ativa', k === i); li.classList.toggle('passou', k < i); }); }
      extra?.(p3);
    };
    const prender = (sel, nome, fim, extra) => ScrollTrigger.create({
      trigger: sel, start: 'top top', end: fim, pin: true, anticipatePin: 1,
      onUpdate: capitulo(nome, extra), onRefresh: capitulo(nome, extra),
    });
    prender('.cena-massa', 'massa', '+=150%');
    prender('.cena-fogo', 'fogo', '+=150%');
    prender('.cena-mesa', 'mesa', '+=140%', acender);
  } else {
    semRolagem();
    acender(1);
  }

  // o chão vira creme no cardápio, como o cardápio impresso da casa
  ScrollTrigger.create({
    trigger: '#cardapio', start: 'top 55%', end: 'bottom 45%',
    onToggle: (s) => { html.classList.toggle('chao-creme', s.isActive); E.creme = s.isActive ? 1 : 0; },
  });
  // no celular, a pizza 3D passa para a frente da lista enquanto o cardápio está na tela,
  // recortada na faixa presa: o resto da tela (títulos, lista) continua por cima de tudo
  const cena = $('#cena'), faixa = $('.cardapio-faixa');
  let frente = false;
  const recortar = () => {
    if (!frente) return;
    const r = faixa.getBoundingClientRect();
    const topo = Math.max(0, r.top), base = Math.max(topo, Math.min(cena.clientHeight, r.bottom));
    cena.style.clipPath = `inset(${topo.toFixed(1)}px 0 ${(cena.clientHeight - base).toFixed(1)}px 0)`;
  };
  const trocarFrente = (ativo) => {
    html.classList.toggle('cena-frente', ativo);
    frente = ativo && celular.matches;
    if (frente) recortar(); else cena.style.clipPath = '';
  };
  addEventListener('scroll', recortar, { passive: true });
  addEventListener('resize', () => trocarFrente(html.classList.contains('cena-frente')));
  ScrollTrigger.create({
    trigger: '.cardapio-grade', start: 'top bottom', end: 'bottom top',
    onToggle: (s) => trocarFrente(s.isActive),
  });

  // o deck aparece atrás do capítulo Mesa
  // e some antes de o título do Sábado chegar
  gsap.timeline({ scrollTrigger: { trigger: '#mesa', start: 'top 75%', end: 'bottom 55%', scrub: true } })
    .fromTo('.fundo-mesa', { opacity: 0 }, { opacity: 1, ease: 'none', duration: 0.2 })
    .to('.fundo-mesa', { opacity: 1, duration: 0.62 })
    .to('.fundo-mesa', { opacity: 0, ease: 'none', duration: 0.18 });

  // a faísca do rodapé sobe e acende a fatia do V
  const marca = $('.rodape-marca'), faisca = $('.faisca'), fatiaPe = $('.rodape-marca .fatia-v');
  ScrollTrigger.create({
    trigger: '.rodape', start: 'top 70%', once: true,
    onEnter: () => {
      if (reduzido) { fatiaPe.classList.add('acesa'); return; }
      const rm = marca.getBoundingClientRect(), rf = fatiaPe.getBoundingClientRect();
      const x1 = rf.left + rf.width / 2 - rm.left - 5, y1 = rf.top + rf.height * 0.42 - rm.top - 5;
      gsap.timeline()
        .set(faisca, { x: rm.width * 0.1, y: rm.height + 80, opacity: 0, scale: 1 })
        .to(faisca, { opacity: 1, duration: 0.15 }, 0)
        .to(faisca, { x: x1, duration: 1.2, ease: 'sine.inOut' }, 0)
        .to(faisca, { y: y1, duration: 1.2, ease: 'power2.out' }, 0)
        .call(() => fatiaPe.classList.add('acesa'), null, 1.1)
        .to(faisca, { scale: 2.4, opacity: 0, duration: 0.35, ease: 'power2.out' }, 1.1);
    },
  });

  if (!reduzido) {
    // a entrada do início é CSS (estilo.css, "entrada do início"): roda no compositor e não espera o 3D montar
    // ao terminar, cada entrada devolve transform e opacidade ao CSS (o clique do botão e o hover voltam a valer)
    const LIMPA = 'transform,opacity';

    for (const bloco of $$('[data-entra]')) {
      const alvos = bloco.children.length ? [...bloco.children] : [bloco];
      gsap.from(alvos, { y: 26, opacity: 0, duration: 0.9, ease: 'power3.out', stagger: 0.08, clearProps: LIMPA, scrollTrigger: { trigger: bloco, start: 'top 85%', once: true } });
    }
    gsap.from('.show', { y: 40, opacity: 0, duration: 0.9, ease: 'power3.out', stagger: 0.09, clearProps: LIMPA, scrollTrigger: { trigger: '.agenda', start: 'top 85%', once: true } });
    for (const p of $$('.painel')) {
      gsap.from($$('.painel-arte, .painel-linha > *, .painel-texto', p), { y: 26, opacity: 0, duration: 0.9, ease: 'power3.out', stagger: 0.08, clearProps: LIMPA, scrollTrigger: { trigger: p, start: 'top 75%', once: true } });
    }
    gsap.from('.endereco-meio > *', { y: 30, opacity: 0, duration: 1, ease: 'power3.out', stagger: 0.1, clearProps: LIMPA, scrollTrigger: { trigger: '.endereco-meio', start: 'top 85%', once: true } });
    gsap.from('.endereco-pe > *', { y: 30, opacity: 0, duration: 1, ease: 'power3.out', stagger: 0.1, clearProps: LIMPA, scrollTrigger: { trigger: '.endereco-pe', start: 'top 85%', once: true } });

    // as fotos da casa se acomodam devagar enquanto atravessam a tela
    for (const img of $$('.foto-quadro img')) {
      gsap.fromTo(img, { scale: 1.12 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: img.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } });
    }
    gsap.from('.rodape-linha > *', { y: 16, opacity: 0, duration: 0.8, ease: 'power2.out', stagger: 0.08, clearProps: LIMPA, scrollTrigger: { trigger: '.rodape-linha', start: 'top 98%', once: true } });

    // as linhas do cardápio entram em pequenos grupos (só opacidade: continuam alcançáveis pelo teclado)
    const linhasMenu = $$('#cardapio .item, .precos h3');
    gsap.set(linhasMenu, { opacity: 0, y: 18 });
    ScrollTrigger.batch(linhasMenu, {
      start: 'top 92%', once: true,
      onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out', stagger: 0.05, overwrite: true, clearProps: LIMPA }),
    });
  }

  document.fonts?.ready.then(() => ScrollTrigger.refresh());
  addEventListener('load', () => {
    if (!location.hash) return;
    const alvo = document.getElementById(location.hash.slice(1));
    if (alvo) scrollTo(0, alvo.getBoundingClientRect().top + scrollY);
  });
}

/* ---------------- a cena 3D (só com WebGL e sem economia de dados) ---------------- */
function semCena() {
  const c = navigator.connection;
  if (c && (c.saveData || /2g$/.test(c.effectiveType || ''))) return true;
  return Boolean(navigator.deviceMemory && navigator.deviceMemory < 2);
}

async function ligarCena() {
  if (semCena()) return;
  try {
    const modulo = import('./forno3d.js?v=4');
    modulo.catch(() => {});
    // o 3D só monta depois do primeiro quadro pintado: a abertura e o texto nunca esperam a placa de vídeo
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const { iniciar } = await modulo;
    if (await iniciar($('#cena'), E)) requestAnimationFrame(() => requestAnimationFrame(() => html.classList.add('webgl')));
  } catch {
    // sem 3D: fica a pizza desenhada em cada palco
  }
}

/* ---------------- início ---------------- */
atualizarForno();
setInterval(atualizarForno, 60e3);
iniciarRolagem();
ligarCena();
