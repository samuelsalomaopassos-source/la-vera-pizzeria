// La Vera · a cena 3D: a pizza de 8 fatias, os ingredientes, o forno a lenha e as faíscas.
// Tudo é feito em código (geometria e texturas desenhadas em canvas), sem arquivo de modelo.
import * as THREE from '../vendor/three.module.min.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const suave = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

// Perfil da massa (raio, altura): fundo, borda (cornicione) e topo.
const PERFIL = [
  [0, 0], [0.94, 0], [0.975, 0.012], [0.995, 0.04], [1.0, 0.075], [0.99, 0.11], [0.965, 0.14],
  [0.925, 0.158], [0.885, 0.155], [0.85, 0.135], [0.825, 0.1], [0.805, 0.072], [0.78, 0.062], [0.5, 0.058], [0, 0.056],
];
const TOPO = 0.058;
const SEP = 0.1; // quanto as fatias se afastam na mesa
const DIRS = Array.from({ length: 8 }, (_, i) => { const m = (i + 0.5) * TAU / 8; return { x: Math.sin(m), z: Math.cos(m) }; });

function alturaTopo(r) {
  const p = PERFIL.slice(4, 13).reverse(); // de 0.78 até 1.0
  if (r <= p[0][0]) return TOPO;
  for (let i = 1; i < p.length; i++) if (r <= p[i][0]) return lerp(p[i - 1][1], p[i][1], (r - p[i - 1][0]) / (p[i][0] - p[i - 1][0]));
  return 0.075;
}

// A borda de pizza feita à mão não é um anel perfeito: a largura e a altura variam ao redor.
// Soma de senos com fases sorteadas: contínua na volta inteira, igual para as 8 fatias e para as bolhas.
function ondas(seed, freqs) {
  const r = rng(seed);
  const partes = freqs.map((f) => [f, r() * TAU, 0.55 + r() * 0.45]);
  const total = partes.reduce((s, p) => s + p[2], 0);
  return (a) => partes.reduce((s, [f, fase, amp]) => s + Math.sin(a * f + fase) * amp, 0) / total;
}
const LARGURA_BORDA = ondas(31, [3, 5, 8, 13]);
const ALTURA_BORDA = ondas(47, [2, 4, 7, 11]);
function desloca(r, y, a) {
  if (r <= 0.78) return [r, y];
  const t = suave(0.78, 0.84, r);
  const nr = 0.78 + (r - 0.78) * (1 + 0.13 * LARGURA_BORDA(a) * t);
  const ny = y > TOPO ? TOPO + (y - TOPO) * (1 + 0.3 * ALTURA_BORDA(a) * t) : y;
  return [nr, ny];
}
function deformar(geo) {
  const p = geo.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), z = p.getZ(k), r = Math.hypot(x, z);
    if (r <= 0.78) continue;
    const [nr, ny] = desloca(r, p.getY(k), Math.atan2(x, z));
    p.setXYZ(k, (x / r) * nr, ny, (z / r) * nr);
  }
}

// ---------------- texturas desenhadas ----------------
function tela(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function textura(c, repetir) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repetir) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function ponto(g, x, y, r, cor, alfa = 1) { g.globalAlpha = alfa; g.fillStyle = cor; g.beginPath(); g.arc(x, y, Math.max(0.5, r), 0, TAU); g.fill(); g.globalAlpha = 1; }
function brilho(g, x, y, r, cor, fim = 'rgba(255,120,40,0)') {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, cor); gr.addColorStop(1, fim);
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}

// borrão irregular (queijo derretido, mancha de molho): curva fechada por pontos com raios sorteados
function borrao(g, cx, cy, raio, forma, rot = 0) {
  const n = forma.length;
  const pts = forma.map((f, i) => { const a = rot + (i / n) * TAU; return [cx + Math.cos(a) * raio * f, cy + Math.sin(a) * raio * f]; });
  const meio = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  let m = meio(pts[n - 1], pts[0]);
  g.beginPath(); g.moveTo(m[0], m[1]);
  for (let i = 0; i < n; i++) { const p = pts[i]; m = meio(p, pts[(i + 1) % n]); g.quadraticCurveTo(p[0], p[1], m[0], m[1]); }
  g.closePath();
}
// mancha de borda macia (degradê radial até o transparente); rgb como "r,g,b"
function nuvem(g, x, y, r, rgb, alfa) {
  if (r < 0.5) return;
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, `rgba(${rgb},${alfa})`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}

function layoutTopo() {
  const r = rng(11);
  const borda = Array.from({ length: 120 }, (_, i) => 0.785 + (r() - 0.5) * 0.016 + Math.sin(i * 0.37) * 0.006);
  const sorteia = (n, raio, f) => Array.from({ length: n }, () => { const a = r() * TAU, d = Math.sqrt(r()) * raio; return { x: Math.sin(a) * d, z: Math.cos(a) * d, ...f() }; });
  const forma = (n, v) => Array.from({ length: n }, () => 1 - v / 2 + r() * v);
  return {
    borda,
    manchas: sorteia(80, 0.78, () => ({ r: 0.04 + r() * 0.11, t: r() })),
    molho: sorteia(320, 0.78, () => ({ r: 0.003 + r() * 0.011, t: r() })),
    // mussarela: cada porção derrete numa poça irregular; crua, é um montinho de fios ralados
    queijo: sorteia(46, 0.65, () => ({
      r: 0.075 + r() * 0.075, forma: forma(13, 0.55), rot: r() * TAU,
      dour: Array.from({ length: 2 + ((r() * 4) | 0) }, () => [(r() - 0.5) * 1.3, (r() - 0.5) * 1.3, 0.14 + r() * 0.26, r()]),
      fios: Array.from({ length: 11 }, () => [(r() - 0.5) * 1.6, (r() - 0.5) * 1.6, 0.18 + r() * 0.22, r() * Math.PI]),
    })),
    oleo: sorteia(46, 0.7, () => ({ r: 0.008 + r() * 0.022 })),
    farinha: sorteia(1500, 1, () => ({ r: 0.0015 + r() * 0.005, t: r() })),
    nuvensMassa: sorteia(60, 1, () => ({ r: 0.05 + r() * 0.14, t: r() })),
    pintas: Array.from({ length: 150 }, () => { const a = r() * TAU, d = 0.8 + r() * 0.2; return { x: Math.sin(a) * d, z: Math.cos(a) * d, rx: 0.006 + r() * 0.022, ry: 0.004 + r() * 0.012, rot: r() * Math.PI, forte: r() }; }),
  };
}

// As texturas do topo: a cor (massa crua, pizza crua, pizza assada), o relevo e o brilho.
// Todas saem do mesmo sorteio, então o brilho do queijo cai exatamente sobre o queijo.
function texturaTopo(L, tipo, S) {
  const [c, g] = tela(S, S);
  const K = S / 2;
  const px = (v) => (0.5 + v / 2) * S;
  const R = (v) => v * K;
  const contorno = () => {
    g.beginPath();
    L.borda.forEach((b, i) => { const a = (i / L.borda.length) * TAU; const x = K + Math.sin(a) * b * K, y = K + Math.cos(a) * b * K; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.closePath();
  };
  const assada = tipo === 'assada';
  // massa e borda
  g.fillStyle = assada ? '#8E5424' : '#D2B47E'; g.fillRect(0, 0, S, S);
  const gr = g.createRadialGradient(K, K, K * 0.76, K, K, K);
  if (assada) { gr.addColorStop(0, '#E7B46C'); gr.addColorStop(0.35, '#DDA25A'); gr.addColorStop(0.7, '#C4823F'); gr.addColorStop(1, '#94582A'); }
  else { gr.addColorStop(0, '#EEDDB8'); gr.addColorStop(0.6, '#E6D0A4'); gr.addColorStop(1, '#D6BA88'); }
  g.fillStyle = gr; g.beginPath(); g.arc(K, K, K, 0, TAU); g.fill();
  for (const n of L.nuvensMassa) nuvem(g, px(n.x), px(n.z), R(n.r), n.t > 0.5 ? (assada ? '246,206,140' : '250,240,218') : (assada ? '170,104,48' : '208,182,136'), assada ? 0.3 : 0.35);
  for (const f of L.farinha) ponto(g, px(f.x), px(f.z), R(f.r), f.t > 0.45 ? (assada ? '#F3D9A8' : '#FBF5E8') : (assada ? '#8E5428' : '#CBB07E'), assada ? 0.32 : 0.42);

  if (tipo === 'massa') {
    g.fillStyle = '#EEDDBA'; contorno(); g.fill();
    for (const n of L.nuvensMassa) if (n.x * n.x + n.z * n.z < 0.6) nuvem(g, px(n.x), px(n.z), R(n.r), n.t > 0.5 ? '252,246,232' : '220,198,156', 0.4);
    for (const f of L.farinha) if (f.x * f.x + f.z * f.z < 0.62) ponto(g, px(f.x), px(f.z), R(f.r) * 1.4, '#FFFBF2', 0.55);
    return textura(c);
  }

  // molho: base, manchas mais escuras e mais claras, pontinhos de polpa
  g.save(); contorno(); g.clip();
  g.fillStyle = assada ? '#8A2213' : '#BC311C'; g.fillRect(0, 0, S, S);
  for (const m of L.manchas) nuvem(g, px(m.x), px(m.z), R(m.r), m.t > 0.55 ? (assada ? '170,52,26' : '214,72,42') : (assada ? '96,22,10' : '150,32,18'), 0.55);
  for (const m of L.molho) ponto(g, px(m.x), px(m.z), R(m.r), m.t > 0.5 ? (assada ? '#B03A1E' : '#DE5634') : (assada ? '#5E160A' : '#8E2212'), 0.65);
  if (assada) {
    // o molho da beirada carameliza primeiro
    const anel = g.createRadialGradient(K, K, K * 0.6, K, K, K * 0.8);
    anel.addColorStop(0, 'rgba(70,16,6,0)'); anel.addColorStop(1, 'rgba(70,16,6,0.55)');
    g.fillStyle = anel; g.fillRect(0, 0, S, S);
  }
  g.restore();

  // queijo
  if (!assada) {
    for (const q of L.queijo) {
      const x = px(q.x), y = px(q.z), rq = R(q.r);
      nuvem(g, x, y, rq * 1.1, '120,30,16', 0.25);
      for (const [dx, dy, len, rot] of q.fios) {
        g.save(); g.translate(x + dx * rq * 0.6, y + dy * rq * 0.6); g.rotate(rot);
        g.fillStyle = '#D9CDB0'; g.beginPath(); g.ellipse(1, 1.5, rq * len, rq * 0.09, 0, 0, TAU); g.fill();
        g.fillStyle = '#F8F3E6'; g.beginPath(); g.ellipse(0, 0, rq * len, rq * 0.085, 0, 0, TAU); g.fill();
        g.restore();
      }
    }
  } else {
    for (const q of L.queijo) {
      const x = px(q.x), y = px(q.z), rq = R(q.r);
      // a borda do queijo derrete em degraus (sem contorno duro), o miolo fica mais claro
      g.fillStyle = 'rgba(222,160,84,0.3)'; borrao(g, x, y, rq * 1.24, q.forma, q.rot); g.fill();
      g.fillStyle = 'rgba(236,194,118,0.65)'; borrao(g, x, y, rq * 1.1, q.forma, q.rot); g.fill();
      g.fillStyle = '#F2D795'; borrao(g, x, y, rq, q.forma, q.rot); g.fill();
      nuvem(g, x, y, rq * 0.82, '253,243,210', 0.8);
      for (const [dx, dy, tam, t] of q.dour) nuvem(g, x + dx * rq * 0.55, y + dy * rq * 0.55, rq * tam, t > 0.62 ? '158,90,34' : '212,148,64', 0.62);
    }
    for (const o of L.oleo) nuvem(g, px(o.x), px(o.z), R(o.r), '236,150,40', 0.45);
    // as pintinhas do forno na borda
    for (const p of L.pintas) {
      g.save(); g.translate(px(p.x), px(p.z)); g.rotate(p.rot);
      g.globalAlpha = 0.3; g.fillStyle = '#6A3412'; g.beginPath(); g.ellipse(0, 0, R(p.rx) * 2.1, R(p.ry) * 2.1, 0, 0, TAU); g.fill();
      g.globalAlpha = 0.5 + p.forte * 0.45; g.fillStyle = '#24110A'; g.beginPath(); g.ellipse(0, 0, R(p.rx), R(p.ry), 0, 0, TAU); g.fill();
      g.restore();
    }
  }
  return textura(c);
}

// relevo (bump) e aspereza (roughness) em tons de cinza; o mapa de aspereza é lido no canal verde
function texturaMapas(L, S) {
  const mapas = [];
  for (const tipo of ['relevo', 'aspereza']) {
    const [c, g] = tela(S, S);
    const K = S / 2, px = (v) => (0.5 + v / 2) * S, R = (v) => v * K;
    const relevo = tipo === 'relevo';
    const cinza = (v) => `rgb(${v},${v},${v})`;
    g.fillStyle = cinza(relevo ? 130 : 214); g.fillRect(0, 0, S, S);
    for (const f of L.farinha) ponto(g, px(f.x), px(f.z), R(f.r) * 1.2, cinza(relevo ? (f.t > 0.5 ? 152 : 112) : (f.t > 0.5 ? 232 : 200)), 0.6);
    g.save();
    g.beginPath();
    L.borda.forEach((b, i) => { const a = (i / L.borda.length) * TAU; const x = K + Math.sin(a) * b * K, y = K + Math.cos(a) * b * K; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.closePath(); g.clip();
    g.fillStyle = cinza(relevo ? 118 : 128); g.fillRect(0, 0, S, S);
    for (const m of L.molho) ponto(g, px(m.x), px(m.z), R(m.r), cinza(relevo ? 132 : 104), 0.6);
    g.restore();
    for (const q of L.queijo) {
      const x = px(q.x), y = px(q.z), rq = R(q.r);
      g.fillStyle = cinza(relevo ? 158 : 96); borrao(g, x, y, rq * 1.05, q.forma, q.rot); g.fill();
      nuvem(g, x, y, rq * 0.8, relevo ? '196,196,196' : '58,58,58', 0.85);
      for (const [dx, dy, tam] of q.dour) nuvem(g, x + dx * rq * 0.55, y + dy * rq * 0.55, rq * tam, relevo ? '220,220,220' : '150,150,150', 0.7);
    }
    for (const o of L.oleo) nuvem(g, px(o.x), px(o.z), R(o.r), relevo ? '140,140,140' : '30,30,30', 0.8);
    for (const p of L.pintas) {
      g.save(); g.translate(px(p.x), px(p.z)); g.rotate(p.rot);
      g.fillStyle = cinza(relevo ? 92 : 244); g.beginPath(); g.ellipse(0, 0, R(p.rx) * 1.2, R(p.ry) * 1.2, 0, 0, TAU); g.fill();
      g.restore();
    }
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    mapas.push(t);
  }
  return mapas;
}

// fatia de tomate vista de frente: casca, paredes, lóculos com gel e sementes
function texturaTomate() {
  const [c, g] = tela(128, 128);
  const r = rng(29);
  g.fillStyle = '#BF2A16'; g.fillRect(0, 0, 128, 128);
  ponto(g, 64, 64, 60, '#CE3620');
  for (let k = 0; k < 4; k++) {
    const a = k * (TAU / 4) + 0.5;
    g.save(); g.translate(64, 64); g.rotate(a);
    g.fillStyle = '#E8603C'; g.beginPath(); g.ellipse(30, 0, 22, 15, 0, 0, TAU); g.fill();
    for (let s = 0; s < 6; s++) { g.fillStyle = '#F4D488'; g.beginPath(); g.ellipse(22 + r() * 18, (r() - 0.5) * 14, 3.2, 2, r() * 3, 0, TAU); g.fill(); }
    g.restore();
  }
  ponto(g, 64, 64, 12, '#D94428');
  return textura(c);
}
// rodela de embutido (calabresa, linguiça): base clara que a cor de cada pedaço tinge, gordura e pimenta
function texturaEmbutido() {
  const [c, g] = tela(128, 128);
  const r = rng(37);
  g.fillStyle = '#B8B2AE'; g.fillRect(0, 0, 128, 128);
  ponto(g, 64, 64, 59, '#F2EEEA');
  for (let k = 0; k < 46; k++) { const a = r() * TAU, d = Math.sqrt(r()) * 50; ponto(g, 64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 1.5 + r() * 3.5, r() > 0.35 ? '#FFFFFF' : '#8E8480', 0.85); }
  return textura(c);
}
// granulado suave para os outros ingredientes e os tijolos do arco: tira a cara de plástico
function texturaRuido() {
  const [c, g] = tela(128, 128);
  const r = rng(23);
  g.fillStyle = '#ECECEC'; g.fillRect(0, 0, 128, 128);
  for (let k = 0; k < 420; k++) nuvem(g, r() * 128, r() * 128, 2 + r() * 7, r() > 0.5 ? '255,255,255' : '170,170,170', 0.5);
  return textura(c, true);
}

function texturaCorte() {
  const W = 256, H = 64;
  const [c, g] = tela(W, H);
  const r = rng(5);
  const py = (h) => H - (h / 0.2) * H;
  g.fillStyle = '#E2C58F'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 80; i++) { g.fillStyle = r() > 0.5 ? '#CFAE74' : '#EED7A8'; g.beginPath(); g.ellipse(r() * W, r() * H, 1 + r() * 4, 1 + r() * 3, 0, 0, TAU); g.fill(); }
  g.fillStyle = '#9C2616'; g.fillRect(0, py(0.05), W * 0.8, py(0.04) - py(0.05));
  g.fillStyle = '#F1D392'; g.fillRect(0, py(0.057), W * 0.79, py(0.05) - py(0.057));
  g.fillStyle = '#B07434'; g.fillRect(0, py(0.009), W, H - py(0.009));
  g.strokeStyle = '#B97A38'; g.lineWidth = 5; g.beginPath();
  PERFIL.slice(1, 12).forEach(([rr, h], i) => (i ? g.lineTo(rr * W, py(h)) : g.moveTo(rr * W, py(h))));
  g.stroke();
  const t = textura(c);
  t.repeat.set(1, 5);
  return t;
}

function texturaMadeira() {
  const S = 512;
  const [c, g] = tela(S, S);
  const r = rng(3);
  g.fillStyle = '#B98953'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 150; i++) {
    const y = r() * S;
    g.strokeStyle = r() > 0.5 ? 'rgba(118,74,36,.35)' : 'rgba(220,176,116,.28)';
    g.lineWidth = 1 + r() * 2.5;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= S; x += 32) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 3);
    g.stroke();
  }
  for (let k = 0; k < 10; k++) ponto(g, r() * S, r() * S, 18 + r() * 40, 'rgba(60,30,10,.12)');
  return textura(c, true);
}

// tijolos da fachada: a cor e o relevo (o rejunte fica fundo, as quinas lascadas)
function texturaTijolo() {
  const S = 512;
  const [c, g] = tela(S, S);
  const [c2, g2] = tela(S, S);
  const r = rng(9);
  g.fillStyle = '#1F1410'; g.fillRect(0, 0, S, S);
  g2.fillStyle = '#000'; g2.fillRect(0, 0, S, S);
  const cores = ['#6B2C1D', '#7A3522', '#5E2618', '#84402A', '#6F3020', '#55231A', '#8A4A30'];
  const h = S / 8, w = S / 4;
  for (let lin = 0; lin < 8; lin++) {
    for (let col = -1; col < 5; col++) {
      const x = col * w + (lin % 2) * (w / 2);
      g.fillStyle = cores[(r() * cores.length) | 0];
      g.fillRect(x + 3, lin * h + 3, w - 6, h - 6);
      g2.fillStyle = '#C8C8C8'; g2.fillRect(x + 4, lin * h + 4, w - 8, h - 8);
      for (let k = 0; k < 16; k++) {
        const px = x + 3 + r() * (w - 6), py = lin * h + 3 + r() * (h - 6), pr = 1 + r() * 2.8;
        ponto(g, px, py, pr, r() > 0.5 ? 'rgba(0,0,0,.28)' : 'rgba(255,200,150,.1)');
        ponto(g2, px, py, pr, r() > 0.5 ? '#8A8A8A' : '#F0F0F0');
      }
      // a fuligem e o calor deixam as bordas de cada tijolo mais escuras
      const gr = g.createLinearGradient(0, lin * h, 0, lin * h + h);
      gr.addColorStop(0, 'rgba(0,0,0,0.18)'); gr.addColorStop(0.3, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.22)');
      g.fillStyle = gr; g.fillRect(x + 3, lin * h + 3, w - 6, h - 6);
    }
  }
  for (let k = 0; k < 34; k++) ponto(g, r() * S, r() * S, 20 + r() * 60, 'rgba(10,6,4,.2)');
  return [textura(c, true), textura(c2, true)];
}

// fogo: o desenho da chama sai de um ruído que sobe com o tempo (sem imagem, roda na placa de vídeo)
const CHAMA_VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const CHAMA_FRAG = `
uniform float uTempo;
uniform float uIntens;
uniform float uFase;
varying vec2 vUv;
float h(vec2 p) { p = mod(p, 289.0); return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float ru(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), u.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * ru(p); p = p * 2.03 + 3.7; a *= 0.5; } return v; }
void main() {
  vec2 uv = vUv;
  float t = mod(uTempo, 200.0) * 1.5 + uFase * 3.0;
  float n1 = fbm(vec2(uv.x * 3.5 + uFase, uv.y * 2.6 - t));
  float n2 = fbm(vec2(uv.x * 8.0 - uFase, uv.y * 5.0 - t * 1.6));
  float y = uv.y;
  // a chama balança mais em cima do que embaixo
  float x = (uv.x - 0.5) * 2.0 + (n1 - 0.5) * 0.9 * y + sin(t * 0.7 + uFase) * 0.08 * y;
  // gota: larga embaixo, fina em cima, com a base macia
  float larg = mix(0.9, 0.05, pow(y, 0.7));
  float corpo = 1.0 - smoothstep(larg * 0.15, larg, abs(x));
  // línguas: o ruído recorta o topo em pontas que sobem
  float topo = 1.0 - smoothstep(0.25, 0.92, y + (n2 - 0.5) * 0.5);
  float f = corpo * topo * smoothstep(0.1, 0.55, n2 + (1.0 - y) * 0.5) * smoothstep(0.0, 0.14, y);
  f = clamp(f * uIntens, 0.0, 1.0);
  // o miolo amarelo fica embaixo, no centro; as pontas são vermelhas
  float miolo = f * (1.0 - smoothstep(0.1, 0.6, y)) * (1.0 - smoothstep(0.0, 0.5, abs(x) / max(larg, 0.001)));
  vec3 cor = mix(vec3(0.7, 0.1, 0.01), vec3(1.0, 0.42, 0.06), smoothstep(0.05, 0.5, f));
  cor = mix(cor, vec3(1.0, 0.8, 0.42), smoothstep(0.2, 0.75, miolo));
  gl_FragColor = vec4(cor, f * 0.8);
}`;
// lenha em brasa: preta, com as rachaduras acesas
function texturaRachas() {
  const [c, g] = tela(256, 128);
  const r = rng(13);
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 128);
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.shadowColor = '#FF6A1F'; g.shadowBlur = 8;
  for (let k = 0; k < 30; k++) {
    let x = r() * 256, y = r() * 128;
    g.strokeStyle = r() > 0.45 ? '#FF8A2A' : '#FFD27A';
    g.lineWidth = 1 + r() * 2.6;
    g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 5; s++) { x += (r() - 0.3) * 34; y += (r() - 0.5) * 16; g.lineTo(x, y); }
    g.stroke();
  }
  return textura(c, true);
}
// o leito de brasas embaixo da lenha
function texturaLeito() {
  const [c, g] = tela(256, 256);
  const r = rng(17);
  for (let k = 0; k < 90; k++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 112;
    nuvem(g, 128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 5 + r() * 18, r() > 0.45 ? '255,96,24' : '255,176,72', 0.45 + r() * 0.45);
  }
  return textura(c);
}
// brilho redondo e macio (fica atrás das chamas)
function texturaBrilho() {
  const [c, g] = tela(128, 128);
  nuvem(g, 64, 64, 64, '255,200,140', 0.9);
  nuvem(g, 64, 76, 34, '255,240,200', 0.6);
  return textura(c);
}
// a fuligem que o fogo deixa em cima da boca do forno
function texturaFuligem() {
  const [c, g] = tela(128, 256);
  g.save(); g.scale(1, 2);
  const gr = g.createRadialGradient(64, 96, 0, 64, 96, 64);
  gr.addColorStop(0, 'rgba(6,3,2,0.78)'); gr.addColorStop(0.55, 'rgba(6,3,2,0.4)'); gr.addColorStop(1, 'rgba(6,3,2,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  g.restore();
  return textura(c);
}
function texturaFaisca() { const [c, g] = tela(32, 32); brilho(g, 16, 16, 16, 'rgba(255,236,190,1)', 'rgba(255,150,60,0)'); return textura(c); }
function texturaSombra() { const [c, g] = tela(128, 128); brilho(g, 64, 64, 64, 'rgba(0,0,0,.6)', 'rgba(0,0,0,0)'); const t = new THREE.CanvasTexture(c); return t; }

// ---------------- geometria ----------------
function juntar(partes, materiais) {
  const lista = partes.map((p) => (p.index ? p.toNonIndexed() : p));
  const total = lista.reduce((s, p) => s + p.attributes.position.count, 0);
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  const out = new THREE.BufferGeometry();
  let o = 0;
  lista.forEach((p, k) => {
    const n = p.attributes.position.count;
    pos.set(p.attributes.position.array, o * 3);
    nor.set(p.attributes.normal.array, o * 3);
    uv.set(p.attributes.uv.array, o * 2);
    out.addGroup(o, n, materiais[k]);
    o += n;
  });
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

function geometriaFatia(i, segs) {
  const f0 = (i * TAU) / 8, df = TAU / 8;
  const pts = PERFIL.map(([x, y]) => new THREE.Vector2(x, y));
  const torno = new THREE.LatheGeometry(pts, segs, f0, df);
  const p = torno.attributes.position, uv = torno.attributes.uv;
  for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) / 2 + 0.5, 0.5 - p.getZ(k) / 2);
  deformar(torno);
  torno.computeVertexNormals();
  const forma = new THREE.Shape(pts);
  const t1 = new THREE.ShapeGeometry(forma); t1.rotateY(f0 - Math.PI / 2); deformar(t1);
  const t2 = new THREE.ShapeGeometry(forma); t2.rotateY(f0 + df - Math.PI / 2); deformar(t2);
  return juntar([torno, t1, t2], [0, 1, 1]);
}

const FORMAS = {
  disco: () => new THREE.CylinderGeometry(1, 1, 0.24, 18),
  rodela: () => new THREE.CylinderGeometry(1, 1, 0.2, 24),
  embutido: () => new THREE.CylinderGeometry(1, 1, 0.26, 20),
  bolota: () => new THREE.SphereGeometry(1, 12, 8).scale(1, 0.42, 1),
  folha: () => new THREE.SphereGeometry(1, 10, 6).scale(1, 0.1, 0.42),
  anel: () => new THREE.TorusGeometry(1, 0.16, 6, 20).rotateX(Math.PI / 2),
  oliva: () => new THREE.TorusGeometry(1, 0.42, 8, 14).rotateX(Math.PI / 2),
  arco: () => new THREE.TorusGeometry(1, 0.36, 7, 12, Math.PI * 1.3).rotateX(Math.PI / 2),
  tira: () => new THREE.BoxGeometry(2, 0.16, 0.8),
  pedaco: () => new THREE.IcosahedronGeometry(1, 0).scale(1, 0.7, 1),
  fio: () => new THREE.CapsuleGeometry(0.22, 1.4, 2, 5).rotateZ(Math.PI / 2),
  lasca: () => new THREE.BoxGeometry(1, 0.14, 0.62),
  cogumelo: () => {
    const s = new THREE.Shape();
    s.moveTo(-0.26, -0.85); s.lineTo(0.26, -0.85); s.lineTo(0.3, -0.1);
    s.quadraticCurveTo(1.0, -0.12, 1.0, 0.18); s.quadraticCurveTo(0.92, 0.88, 0, 0.92);
    s.quadraticCurveTo(-0.92, 0.88, -1.0, 0.18); s.quadraticCurveTo(-1.0, -0.12, -0.3, -0.1); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: false, curveSegments: 6 });
    g.translate(0, 0, -0.11); g.rotateX(-Math.PI / 2);
    return g;
  },
};
const MEIA = { disco: 0.12, rodela: 0.1, embutido: 0.13, bolota: 0.42, folha: 0.1, anel: 0.16, oliva: 0.42, arco: 0.36, tira: 0.08, pedaco: 0.7, fio: 0.22, lasca: 0.07, cogumelo: 0.11 };
const PEGADA = { disco: 1, rodela: 1, embutido: 1, bolota: 1, folha: 1, anel: 1.16, oliva: 1.42, arco: 1.36, tira: 1.05, pedaco: 1, fio: 0.9, lasca: 0.6, cogumelo: 1 };
const CAPACIDADE = { lasca: 220, pedaco: 170, fio: 130, folha: 130, anel: 130, disco: 80, rodela: 60, embutido: 70, bolota: 90, oliva: 60, arco: 60, tira: 90, cogumelo: 90 };

// Ingredientes: forma, cores, tamanho e quantidade (miúdo = pode sobrepor)
// (o tomate e os embutidos têm textura própria: a cor só tinge)
const ING = {
  tomate: { forma: 'rodela', cores: ['#FFFFFF', '#F7ECE6', '#FFF6F2'], tam: [0.085, 0.1], qtd: 7 },
  tomateFresco: { forma: 'pedaco', cores: ['#D23A24', '#E04A2E'], tam: [0.035, 0.05], qtd: 16 },
  oregano: { forma: 'lasca', cores: ['#3E4A22', '#4F5A2A', '#34401C'], tam: [0.012, 0.02], qtd: 46, miudo: true },
  parmesao: { forma: 'lasca', cores: ['#F2E4B8', '#E9D59E'], tam: [0.03, 0.05], qtd: 16, miudo: true },
  presunto: { forma: 'tira', cores: ['#DE9A96', '#E7ACA6', '#D88A88'], tam: [0.06, 0.085], qtd: 9 },
  azeitona: { forma: 'oliva', cores: ['#2B2620', '#3A3226'], tam: [0.026, 0.032], qtd: 9 },
  cebola: { forma: 'anel', cores: ['#EADCE4', '#DCC0D2', '#F2E8EE'], tam: [0.05, 0.075], qtd: 8 },
  bacon: { forma: 'tira', cores: ['#A4503C', '#B9644A', '#8E4030'], tam: [0.045, 0.065], qtd: 12 },
  calabresa: { forma: 'embutido', cores: ['#A8402C', '#B44A34', '#963624'], tam: [0.065, 0.08], qtd: 10 },
  ovo: { forma: 'disco', cores: ['#F6F1E4'], tam: [0.06, 0.07], qtd: 6, par: { forma: 'disco', cor: '#F2B53A', fator: 0.5, sobe: 0.012 } },
  palmito: { forma: 'disco', cores: ['#F1EAD2', '#E8DFC2'], tam: [0.035, 0.045], qtd: 7 },
  brocolis: { forma: 'pedaco', cores: ['#3E6B2A', '#4D7E33', '#355E24'], tam: [0.045, 0.06], qtd: 12 },
  creme: { forma: 'bolota', cores: ['#FBF6EA', '#F4ECD8'], tam: [0.05, 0.07], qtd: 8 },
  catupiry: { forma: 'bolota', cores: ['#FFFDF6', '#F7F1E2'], tam: [0.05, 0.075], qtd: 8 },
  alhoPoro: { forma: 'anel', cores: ['#D6E6AE', '#C2D88F', '#E6EFC8'], tam: [0.035, 0.05], qtd: 12 },
  vinagrete: { forma: 'pedaco', cores: ['#D23A2A', '#3F7A2E', '#F2EEDC', '#E8C440'], tam: [0.014, 0.022], qtd: 34, miudo: true },
  gorgonzola: { forma: 'pedaco', cores: ['#EEE9D8', '#D6DCCB', '#E4E2CF'], tam: [0.03, 0.045], qtd: 12 },
  atum: { forma: 'pedaco', cores: ['#C9A98C', '#B8977A', '#D4B79C'], tam: [0.03, 0.045], qtd: 14 },
  frango: { forma: 'fio', cores: ['#E8D2AA', '#DBC196', '#F0DDB8'], tam: [0.03, 0.045], qtd: 26, miudo: true },
  carneSeca: { forma: 'fio', cores: ['#6E3B22', '#5C301B', '#7E4628'], tam: [0.03, 0.045], qtd: 24, miudo: true },
  salsinha: { forma: 'folha', cores: ['#3F7A2E', '#4E8A38'], tam: [0.012, 0.02], qtd: 28, miudo: true },
  pimenta: { forma: 'pedaco', cores: ['#E8A020', '#D8401F', '#F0C030'], tam: [0.015, 0.022], qtd: 16, miudo: true },
  provolone: { forma: 'bolota', cores: ['#F2DCA0', '#EACB86'], tam: [0.04, 0.06], qtd: 7 },
  camarao: { forma: 'arco', cores: ['#F2895A', '#EE7A4C', '#F59C6C'], tam: [0.05, 0.062], qtd: 9 },
  shiitake: { forma: 'cogumelo', cores: ['#7A5438', '#6A4630'], tam: [0.045, 0.058], qtd: 6 },
  shimeji: { forma: 'cogumelo', cores: ['#E6D6BA', '#DCCAA8'], tam: [0.03, 0.04], qtd: 8 },
  champignon: { forma: 'cogumelo', cores: ['#D8C2A0', '#CDB48E'], tam: [0.045, 0.058], qtd: 6 },
  cebolinha: { forma: 'anel', cores: ['#5E9A3A', '#4E8A30'], tam: [0.012, 0.016], qtd: 22, miudo: true },
  linguica: { forma: 'embutido', cores: ['#8E4A30', '#9C5638', '#7E3E26'], tam: [0.055, 0.068], qtd: 9 },
  barbecue: { forma: 'bolota', cores: ['#5A1E12', '#4A180E'], tam: [0.022, 0.032], qtd: 10, miudo: true },
  rucula: { forma: 'folha', cores: ['#4E8A2E', '#3F7A26', '#5A9636'], tam: [0.06, 0.085], qtd: 14 },
  parma: { forma: 'tira', cores: ['#C8606A', '#D47A80', '#BE5560'], tam: [0.07, 0.095], qtd: 8 },
  file: { forma: 'pedaco', cores: ['#5E3020', '#6E3A26', '#52281A'], tam: [0.04, 0.055], qtd: 13 },
  molhoGorgonzola: { forma: 'bolota', cores: ['#EEEAD8', '#E2E4D0'], tam: [0.045, 0.065], qtd: 8 },
  manga: { forma: 'pedaco', cores: ['#F2A02A', '#F7B23A', '#EE9420'], tam: [0.04, 0.052], qtd: 12 },
  cremeQueijos: { forma: 'bolota', cores: ['#FBF3DE', '#F1E6C6'], tam: [0.05, 0.07], qtd: 7 },
};

// Cada sabor do cardápio vira uma lista de ingredientes (molho, mussarela e azeite já estão na massa)
const SABORES = {
  margherita: ['tomate', 'oregano'],
  napoletana: ['tomate', 'parmesao', 'oregano'],
  prosciutto: ['presunto', 'azeitona', 'oregano'],
  'prosciutto-e-cipolla': ['presunto', 'cebola', 'azeitona', 'oregano'],
  pancetta: ['bacon', 'oregano'],
  calabrese: ['calabresa', 'cebola', 'oregano'],
  portoghese: ['ovo', 'presunto', 'cebola', 'palmito', 'azeitona', 'oregano'],
  broccoli: ['brocolis', 'bacon', 'creme'],
  'al-porro': ['alhoPoro', 'bacon', 'catupiry'],
  cubana: ['calabresa', 'bacon', 'vinagrete', 'parmesao', 'oregano'],
  'la-vera': ['gorgonzola', 'atum', 'presunto', 'cebola', 'oregano'],
  gallo: ['frango', 'catupiry', 'oregano'],
  'al-sole': ['carneSeca', 'cebola', 'salsinha', 'pimenta', 'catupiry', 'oregano'],
  formaggio: ['gorgonzola', 'parmesao', 'provolone', 'catupiry', 'oregano'],
  gamberi: ['camarao', 'catupiry', 'oregano'],
  funghi: ['shiitake', 'shimeji', 'champignon', 'salsinha', 'cebolinha'],
  guaratiba: ['shiitake', 'shimeji', 'champignon', 'linguica', 'barbecue', 'oregano'],
  parma: ['parma', 'parmesao', 'rucula', 'oregano'],
  filetto: ['file', 'molhoGorgonzola'],
  amalfi: ['cremeQueijos', 'camarao', 'tomateFresco'],
  historias: ['manga', 'presunto', 'gorgonzola', 'parmesao'],
};
export const SABORES_3D = Object.keys(SABORES);

function montar(id) {
  const lista = SABORES[id];
  if (!lista) return [];
  const r = rng(hash(id));
  const grandes = lista.filter((k) => !ING[k].miudo).length || 1;
  const carga = Math.min(1, 2.6 / grandes);
  const ocupados = [];
  const out = [];
  for (const k of lista) {
    const ing = ING[k];
    const n = Math.max(ing.miudo ? 8 : 3, Math.round(ing.qtd * (ing.miudo ? 1 : 0.55 + 0.45 * carga)));
    for (let i = 0; i < n; i++) {
      const s = lerp(ing.tam[0], ing.tam[1], r());
      const pe = s * PEGADA[ing.forma];
      let x = 0, z = 0, ok = false;
      for (let t = 0; t < 30 && !ok; t++) {
        const rr = Math.sqrt(r()) * (0.72 - pe);
        const a = r() * TAU;
        x = Math.sin(a) * rr; z = Math.cos(a) * rr;
        ok = ing.miudo || ocupados.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.s + pe) ** 2 * 1.08);
      }
      if (!ok) continue;
      if (!ing.miudo) ocupados.push({ x, z, s: pe });
      const ang = Math.atan2(x, z);
      const fatia = Math.floor((((ang % TAU) + TAU) % TAU) / (TAU / 8)) % 8;
      const rr = Math.hypot(x, z) || 1;
      const peca = {
        forma: ing.forma,
        cor: new THREE.Color(ing.cores[(r() * ing.cores.length) | 0]).multiplyScalar(0.92 + r() * 0.14),
        x, z, s,
        y: TOPO + MEIA[ing.forma] * s * 0.8 + (ing.miudo ? 0.007 + r() * 0.004 : 0.002 + r() * 0.003),
        ry: r() * TAU, ix: (r() - 0.5) * 0.14, iz: (r() - 0.5) * 0.14, sx: 0.88 + r() * 0.24, sz: 0.88 + r() * 0.24,
        fatia, dx: x / rr, dz: z / rr, longe: 0.25 + r() * 0.55, sobe: 0.3 + r() * 0.8, fase: r() * TAU,
      };
      out.push(peca);
      if (ing.par) out.push({ ...peca, forma: ing.par.forma, cor: new THREE.Color(ing.par.cor), s: s * ing.par.fator, y: peca.y + ing.par.sobe });
    }
  }
  return out;
}

function quica(x) {
  const n = 7.5625, d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
  return n * (x -= 2.625 / d) * x + 0.984375;
}

// ---------------- o que cada palco pede ----------------
// Nos capítulos presos, o 3D usa os primeiros 72% da rolagem; o resto é da foto de verdade.
const FIM_3D = 0.72;
const prog = (v) => clamp(v / FIM_3D);
function alvos(nome, E) {
  const p = E.progresso;
  const A = { pa: 0, tilt: 0.95, giro: 0.14, assado: 1, pura: 0, flutua: 0, bolhas: 1, separa: 0, dentro: 0, sombra: 1, angPa: Math.PI / 4, sabor: 'margherita', preenche: 0.92, chamaExtra: 0 };
  switch (nome) {
    case 'inicio':
      A.pa = 1; A.angPa = Math.PI * 0.56; // cabo da pá para o lado, longe do título
      break;
    case 'massa': {
      const m = E.reduzido ? 0.8 : prog(p.massa);
      A.tilt = 1.08; A.giro = 0.1; A.assado = 0; A.sombra = 0.6; A.preenche = 0.84;
      A.pura = suave(0, 0.22, m); A.flutua = suave(0.06, 0.4, m); A.bolhas = suave(0.22, 0.7, m);
      break;
    }
    case 'fogo': {
      const f = E.reduzido ? 0.55 : prog(p.fogo);
      A.pa = 1; A.angPa = 0; A.giro = 0.03; A.sombra = 0;
      A.assado = suave(0.38, 0.76, f);
      A.dentro = suave(0.12, 0.36, f) * (1 - suave(0.8, 0.96, f));
      A.tilt = 0.25 + 0.7 * Math.max(1 - suave(0.02, 0.2, f), suave(0.86, 1, f));
      A.chamaExtra = suave(0.3, 0.45, f) * (1 - suave(0.76, 0.9, f));
      break;
    }
    case 'mesa': {
      const m = E.reduzido ? 0.6 : prog(p.mesa);
      A.pa = 1; A.angPa = Math.PI * 0.3; A.tilt = 1.0; A.giro = 0.05;
      A.separa = suave(0.25, 0.6, m);
      break;
    }
    case 'cardapio':
      A.sabor = E.saborCardapio; A.tilt = 0.9; A.giro = 0.12; A.preenche = 0.95;
      // no celular a pizza mora numa faixa estreita: um pouco menor e com a sombra mais leve, para a sombra não bater na borda
      if (innerWidth <= 900) { A.preenche = 0.86; A.sombra = 0.5; }
      break;
    case 'amalfi':
    case 'historias':
      A.sabor = nome;
      break;
  }
  return A;
}

// ---------------- a cena ----------------
export async function iniciar(canvas, E) {
  // o trabalho pesado (texturas, geometria, shaders) vai em etapas, com pausas, para o celular não travar
  const pausa = () => (globalThis.scheduler?.yield ? scheduler.yield() : new Promise((r) => setTimeout(r, 0)));
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: devicePixelRatio < 2, powerPreference: 'high-performance' });
  } catch (e) {
    return null;
  }
  const celular = matchMedia('(max-width: 760px)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, celular ? 1.6 : 1.75));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;

  const cena = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0, 10);

  // Luz de noite: a chave é quente, vem do lado do forno; o contorno é frio, a lua do lado do deck.
  // No cardápio (chão creme) as duas viram luz de dia, neutra.
  const COR = {
    ceuNoite: new THREE.Color('#465068'), chaoNoite: new THREE.Color('#3A2618'),
    ceuDia: new THREE.Color('#FFF1E0'), chaoDia: new THREE.Color('#C9A57A'),
    chaveNoite: new THREE.Color('#FFC89C'), chaveDia: new THREE.Color('#FFE6C8'),
    lua: new THREE.Color('#BCCBEA'), branca: new THREE.Color('#FFFFFF'),
  };
  const hemi = new THREE.HemisphereLight(COR.ceuNoite, COR.chaoNoite, 0.6);
  const chave = new THREE.DirectionalLight(COR.chaveNoite, 2.9); chave.position.set(-4.5, 4.2, 5.5);
  const contra = new THREE.DirectionalLight(COR.lua, 1.3); contra.position.set(4.5, 3.6, -4.5);
  cena.add(hemi, chave, contra);

  // texturas
  const S = celular ? 512 : 1024;
  const L = layoutTopo();
  await pausa();
  const [tijolo, tijoloRelevo] = texturaTijolo();
  await pausa();
  const [relevo, aspereza] = texturaMapas(L, S);
  await pausa();
  const topo = {};
  for (const tipo of ['massa', 'crua', 'assada']) { topo[tipo] = texturaTopo(L, tipo, S); await pausa(); }
  const tex = {
    ...topo,
    relevo, aspereza,
    corte: texturaCorte(), madeira: texturaMadeira(), tijolo, tijoloRelevo,
    faisca: texturaFaisca(), sombra: texturaSombra(),
    tomate: texturaTomate(), embutido: texturaEmbutido(), ruido: texturaRuido(),
    rachas: texturaRachas(), leito: texturaLeito(), fuligem: texturaFuligem(), brilho: texturaBrilho(),
  };
  await pausa();

  // ---- pizza ----
  const raiz = new THREE.Group();
  const inclina = new THREE.Group();
  const giro = new THREE.Group();
  raiz.add(inclina); inclina.add(giro); cena.add(raiz);

  const uni = { uAssada: { value: tex.assada }, uMassa: { value: tex.massa }, uAssado: { value: 1 }, uPura: { value: 0 } };
  // o queijo assado brilha (aspereza baixa); cru e massa pura ficam foscos
  const RELEVO = 2.2;
  const matTopo = new THREE.MeshStandardMaterial({ map: tex.crua, roughness: 1, roughnessMap: tex.aspereza, bumpMap: tex.relevo, bumpScale: RELEVO, metalness: 0 });
  matTopo.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vCima;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvCima = objectNormal.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uAssada;\nuniform sampler2D uMassa;\nuniform float uAssado;\nuniform float uPura;\nvarying float vCima;')
      .replace('#include <map_fragment>', `
        vec4 corCrua = texture2D( map, vMapUv );
        vec4 corAssada = texture2D( uAssada, vMapUv );
        vec4 corMassa = texture2D( uMassa, vMapUv );
        vec4 corTopo = mix( mix( corCrua, corAssada, uAssado ), corMassa, uPura );
        vec3 corBaixo = mix( vec3( 0.62, 0.45, 0.25 ), vec3( 0.36, 0.2, 0.08 ), uAssado );
        corTopo.rgb = mix( corTopo.rgb, corBaixo, 1.0 - smoothstep( -0.75, -0.25, vCima ) );
        diffuseColor *= corTopo;
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix( 0.74, roughnessFactor, uAssado );
        roughnessFactor = mix( roughnessFactor, 0.9, uPura );
      `);
  };
  const matCorte = new THREE.MeshStandardMaterial({ map: tex.corte, roughness: 0.9, side: THREE.DoubleSide });
  const segs = celular ? 11 : 16;
  const fatias = [];
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(geometriaFatia(i, segs), [matTopo, matCorte]);
    giro.add(m);
    fatias.push(m);
  }

  // bolhas da fermentação, na borda
  const rb = rng(21);
  const dadosBolhas = Array.from({ length: 46 }, () => {
    const a = rb() * TAU, d = 0.84 + rb() * 0.12;
    const [nd, ny] = desloca(d, alturaTopo(d), a); // a bolha acompanha a borda irregular
    return { x: Math.sin(a) * nd, z: Math.cos(a) * nd, y: ny - 0.006, s: 0.022 + rb() * 0.03, lim: 0.12 + rb() * 0.6, fase: rb() * TAU, fatia: Math.floor((((Math.atan2(Math.sin(a), Math.cos(a)) % TAU) + TAU) % TAU) / (TAU / 8)) % 8 };
  });
  const bolhas = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#EED9AE', map: tex.ruido, roughness: 0.8 }), dadosBolhas.length);
  bolhas.frustumCulled = false; bolhas.count = 0;
  giro.add(bolhas);

  // ingredientes: uma malha instanciada por forma; tomate e embutidos com a própria textura
  const matCob = new THREE.MeshStandardMaterial({ map: tex.ruido, roughness: 0.55, metalness: 0 });
  const MAT_FORMA = {
    rodela: new THREE.MeshStandardMaterial({ map: tex.tomate, roughness: 0.32, metalness: 0 }),
    embutido: new THREE.MeshStandardMaterial({ map: tex.embutido, roughness: 0.42, metalness: 0 }),
  };
  const pools = {};
  for (const [nome, fazer] of Object.entries(FORMAS)) {
    const cap = CAPACIDADE[nome];
    const m = new THREE.InstancedMesh(fazer(), MAT_FORMA[nome] || matCob, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    m.frustumCulled = false; m.count = 0; m.userData = { n: 0, cap };
    giro.add(m); pools[nome] = m;
  }
  let pecas = [];
  let saborAtual = null;
  function trocarSabor(id, t) {
    if (id === saborAtual || !SABORES[id]) return;
    saborAtual = id;
    for (const p of pecas) if (p.modo !== 'sai') { p.modo = 'sai'; p.t0 = E.reduzido ? -99 : t + Math.random() * 0.12; }
    const novas = montar(id);
    novas.forEach((p, i) => { p.modo = 'entra'; p.t0 = E.reduzido ? -99 : t + 0.14 + (i / novas.length) * 0.45 + Math.random() * 0.05; });
    pecas = pecas.concat(novas);
  }

  // pá de madeira e sombra
  const pa = new THREE.Group();
  inclina.add(pa);
  const matMadeira = new THREE.MeshStandardMaterial({ map: tex.madeira, bumpMap: tex.madeira, bumpScale: 0.6, roughness: 0.75, transparent: true });
  const lamina = new THREE.Mesh(new THREE.CylinderGeometry(1.13, 1.13, 0.035, 64), matMadeira);
  lamina.position.y = -0.02;
  const cabo = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.25, 14), matMadeira);
  cabo.rotation.x = Math.PI / 2; cabo.position.set(0, -0.02, 1.75);
  pa.add(lamina, cabo);
  const sombra = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({ map: tex.sombra, transparent: true, depthWrite: false }));
  sombra.rotation.x = -Math.PI / 2; sombra.position.y = -0.06; sombra.renderOrder = -1;
  inclina.add(sombra);

  await pausa();
  // ---- forno ----
  const forno = new THREE.Group();
  cena.add(forno);
  tex.tijolo.repeat.set(0.42, 0.42);
  tex.tijoloRelevo.repeat.set(0.42, 0.42);
  const matTijolo = new THREE.MeshStandardMaterial({ map: tex.tijolo, bumpMap: tex.tijoloRelevo, bumpScale: 3, roughness: 0.92 });
  const BOCA = 1.38, RETA = 0.5;
  const fachada = new THREE.Shape();
  fachada.moveTo(-2.8, -0.6); fachada.lineTo(2.8, -0.6); fachada.lineTo(2.8, 1.5);
  fachada.absellipse(0, 1.5, 2.8, 1.75, 0, Math.PI, false);
  fachada.lineTo(-2.8, -0.6);
  const furo = new THREE.Path();
  furo.moveTo(-BOCA, 0); furo.lineTo(BOCA, 0); furo.lineTo(BOCA, RETA);
  furo.absarc(0, RETA, BOCA, 0, Math.PI, false); furo.lineTo(-BOCA, 0);
  fachada.holes.push(furo);
  const geoFachada = new THREE.ExtrudeGeometry(fachada, { depth: 0.7, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2, curveSegments: 28 });
  geoFachada.translate(0, 0, -0.7);
  forno.add(new THREE.Mesh(geoFachada, matTijolo));
  const tonsArco = ['#8C3B24', '#7A3220', '#9A4A2C'].map((c) => new THREE.MeshStandardMaterial({ color: c, map: tex.ruido, bumpMap: tex.ruido, bumpScale: 2, roughness: 0.9 }));
  const nArco = 13, ri = BOCA + 0.02, re = BOCA + 0.46;
  for (let k = 0; k < nArco; k++) {
    const a0 = Math.PI - (k / nArco) * Math.PI - 0.012, a1 = Math.PI - ((k + 1) / nArco) * Math.PI + 0.012;
    const s = new THREE.Shape();
    s.moveTo(Math.cos(a0) * ri, Math.sin(a0) * ri + RETA);
    s.lineTo(Math.cos(a0) * re, Math.sin(a0) * re + RETA);
    s.absarc(0, RETA, re, a0, a1, true);
    s.lineTo(Math.cos(a1) * ri, Math.sin(a1) * ri + RETA);
    s.absarc(0, RETA, ri, a1, a0, false);
    forno.add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false, curveSegments: 4 }), tonsArco[k % 3]));
  }
  for (const lado of [-1, 1]) {
    const ombreira = new THREE.Mesh(new THREE.BoxGeometry(0.44, RETA, 0.12), tonsArco[1]);
    ombreira.position.set(lado * (BOCA + 0.24), RETA / 2, 0.06);
    forno.add(ombreira);
  }
  // a cúpula e o piso brilham com o calor (emissivo), assim a luz do fogo pode ser fraca e não estoura a pizza
  const matDomo = new THREE.MeshStandardMaterial({ color: '#4A2A1C', roughness: 1, side: THREE.BackSide, emissive: new THREE.Color('#8A3008'), emissiveIntensity: 0 });
  const domo = new THREE.Mesh(new THREE.SphereGeometry(2.7, 32, 14, 0, TAU, 0, Math.PI / 2), matDomo);
  domo.scale.y = 0.85; domo.position.set(0, 0, -2.6);
  const matPiso = new THREE.MeshStandardMaterial({ color: '#5E4636', roughness: 1, emissive: new THREE.Color('#5A2208'), emissiveIntensity: 0 });
  const piso = new THREE.Mesh(new THREE.CircleGeometry(2.7, 40), matPiso);
  piso.rotation.x = -Math.PI / 2; piso.position.set(0, 0.002, -2.6);
  const soleira = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 1.1), new THREE.MeshStandardMaterial({ color: '#3E3029', roughness: 0.95 }));
  soleira.position.set(0, -0.08, 0.5);
  forno.add(domo, piso, soleira);
  // a fuligem acima da boca: todo forno a lenha de verdade tem
  const fuligem = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.2), new THREE.MeshBasicMaterial({ map: tex.fuligem, transparent: true, depthWrite: false }));
  fuligem.position.set(0, RETA + BOCA + 0.55, 0.13);
  forno.add(fuligem);

  const fogo = new THREE.Group();
  fogo.position.set(-0.85, 0, -3.7); // dentro da cúpula: a chama mais alta não encosta no teto
  forno.add(fogo);
  // a lenha é escura com as rachaduras em brasa; embaixo, o leito de brasas
  const matLenha = new THREE.MeshStandardMaterial({ color: '#24160E', roughness: 1, emissive: new THREE.Color('#FF7A2A'), emissiveMap: tex.rachas, emissiveIntensity: 0.6 });
  for (const [x, z, ry] of [[0, 0, 0.3], [0.25, 0.15, -0.5], [-0.2, 0.25, 1.2], [0.05, -0.2, 2.1]]) {
    const lenha = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.1, 10), matLenha);
    lenha.rotation.set(0, ry, Math.PI / 2); lenha.position.set(x, 0.1, z);
    fogo.add(lenha);
  }
  const leito = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshBasicMaterial({ map: tex.leito, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  leito.rotation.x = -Math.PI / 2; leito.scale.set(1.25, 0.9, 1); leito.position.y = 0.012;
  fogo.add(leito);
  // chamas: planos com o shader de fogo, cada um com o seu tamanho e o seu tempo
  const geoChama = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const rc = rng(41);
  // um brilho quente atrás das chamas, para o fundo do forno não ficar chapado
  const brilhoFogo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.brilho, color: '#FF9A4A', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  brilhoFogo.scale.set(2.6, 2.1, 1); brilhoFogo.position.set(0, 0.75, -0.25);
  fogo.add(brilhoFogo);
  const NCHAMAS = celular ? 3 : 4;
  const chamas = Array.from({ length: NCHAMAS }, (_, i) => {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTempo: { value: 0 }, uIntens: { value: 1 }, uFase: { value: rc() * 10 } },
      vertexShader: CHAMA_VERT, fragmentShader: CHAMA_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(geoChama, mat);
    const larg = 0.95 + rc() * 0.35, alt = 1.05 + rc() * 0.35;
    m.userData = { larg, alt };
    // de frente para a boca (girada, a chama atravessaria a parede do fundo)
    m.position.set((i / Math.max(1, NCHAMAS - 1) - 0.5) * 0.85 + (rc() - 0.5) * 0.12, 0.04, (rc() - 0.5) * 0.3);
    fogo.add(m);
    return m;
  });
  // as luzes do fogo ficam sempre na cena (apagadas longe do forno), assim os materiais não recompilam
  const luzFogo = new THREE.PointLight('#FF7A2E', 0, 0, 1.4);
  const luzBoca = new THREE.PointLight('#FFB677', 0, 0, 1.6); // mais dourada: a laranja deixava o queijo rosado
  const POS_FOGO = new THREE.Vector3(-0.9, 1.0, -3.3), POS_BOCA = new THREE.Vector3(0, 1.2, -1.0);
  cena.add(luzFogo, luzBoca);

  // faíscas: saem do fogo, passam por baixo do arco e sobem na frente do forno
  const nF = celular ? 46 : 80;
  const posF = new Float32Array(nF * 3), corF = new Float32Array(nF * 3);
  const geoF = new THREE.BufferGeometry();
  geoF.setAttribute('position', new THREE.BufferAttribute(posF, 3).setUsage(THREE.DynamicDrawUsage));
  geoF.setAttribute('color', new THREE.BufferAttribute(corF, 3).setUsage(THREE.DynamicDrawUsage));
  const matF = new THREE.PointsMaterial({ size: 0.09, map: tex.faisca, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const faiscas = new THREE.Points(geoF, matF);
  faiscas.frustumCulled = false;
  forno.add(faiscas);
  const dadosF = Array.from({ length: nF }, () => ({ u: Math.random(), vel: 0.16 + Math.random() * 0.24, lado: (Math.random() - 0.5) * 1.8, fase: Math.random() * TAU }));
  const B = [new THREE.Vector3(-1.2, 0.6, -3.9), new THREE.Vector3(-0.7, 1.7, -2.5), new THREE.Vector3(0, 1.5, 0.2), new THREE.Vector3(0, 3.6, 0.7)];
  function atualizarFaiscas(t, dt, intens) {
    for (let i = 0; i < nF; i++) {
      const d = dadosF[i];
      d.u += dt * d.vel * (0.5 + 0.7 * intens);
      if (d.u > 1) { d.u -= 1; d.lado = (Math.random() - 0.5) * 1.8; }
      const u = d.u, v = 1 - u;
      const b0 = v * v * v, b1 = 3 * v * v * u, b2 = 3 * v * u * u, b3 = u * u * u;
      const fimX = d.lado;
      posF[i * 3] = b0 * B[0].x + b1 * B[1].x + b2 * B[2].x + b3 * fimX + Math.sin(t * 3 + d.fase) * 0.06 * u;
      posF[i * 3 + 1] = b0 * B[0].y + b1 * B[1].y + b2 * B[2].y + b3 * B[3].y;
      posF[i * 3 + 2] = b0 * B[0].z + b1 * B[1].z + b2 * B[2].z + b3 * B[3].z;
      const luz = Math.min(1, u * 30) * Math.pow(1 - u, 0.8) * clamp(intens, 0.15, 1.2) * (0.7 + 0.3 * Math.sin(t * 20 + d.fase));
      corF[i * 3] = luz; corF[i * 3 + 1] = luz * 0.55; corF[i * 3 + 2] = luz * 0.2;
    }
    geoF.attributes.position.needsUpdate = true;
    geoF.attributes.color.needsUpdate = true;
  }

  await pausa();
  // ---- medidas ----
  let largura = 0, altura = 0;
  function medir() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (w === largura && h === altura)) return;
    largura = w; altura = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(medir).observe(canvas);
  medir();

  const ponteiro = { x: 0, y: 0, ax: 0, ay: 0 };
  if (!E.reduzido) addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; ponteiro.ax = (e.clientX / innerWidth) * 2 - 1; ponteiro.ay = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });

  let perdeu = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); perdeu = true; document.documentElement.classList.remove('webgl'); });

  // ---- quadro a quadro ----
  const A0 = alvos('inicio', E);
  const atual = { x: 0, y: 0, z: 0, s: 0.0001, giroAng: 0, giroVel: A0.giro, creme: 0 };
  const CHAVES = ['tilt', 'pa', 'sombra', 'assado', 'pura', 'flutua', 'bolhas', 'separa', 'dentro', 'chamaExtra', 'angPa'];
  for (const k of CHAVES) atual[k] = A0[k];
  const tmp = new THREE.Object3D();
  const P = new THREE.Vector3();
  let anterior = performance.now() / 1000;
  let primeiro = true, desenhou = false;
  // a foto de verdade cobre o palco (no fim do capítulo, ou enquanto alguém segura o dedo na pizza)
  const cobertura = (n) => Math.max((E.revela && E.revela[n]) || 0, (E.segura && E.segura[n]) || 0);
  let ultimoPalco = null, escondida = false;

  function atualizarCoberturas(t) {
    for (const k in pools) pools[k].userData.n = 0;
    const f = atual.flutua, sep = atual.separa * SEP;
    for (let i = pecas.length - 1; i >= 0; i--) {
      const p = pecas[i];
      let y = p.y, s = p.s;
      if (p.modo === 'entra') {
        const u = clamp((t - p.t0) / 0.6);
        if (u <= 0) continue;
        y += (1 - quica(u)) * 0.9; s *= clamp(u * 4);
        if (u >= 1) p.modo = 'fica';
      } else if (p.modo === 'sai') {
        const u = clamp((t - p.t0) / 0.35);
        if (u >= 1) { pecas.splice(i, 1); continue; }
        y += u * u * 0.5; s *= 1 - u;
      }
      let x = p.x, z = p.z, gira = 0;
      if (f > 0.001) {
        x += p.dx * f * p.longe; z += p.dz * f * p.longe;
        y += f * p.sobe + Math.sin(t * 0.9 + p.fase) * 0.035 * f;
        gira = f * (t * 0.35 + p.fase);
      }
      if (sep > 0.0005) { const d = DIRS[p.fatia]; x += d.x * sep; z += d.z * sep; }
      const pool = pools[p.forma];
      const n = pool.userData.n;
      if (n >= pool.userData.cap) continue;
      tmp.position.set(x, y, z);
      tmp.rotation.set(p.ix + gira * 0.6, p.ry + gira, p.iz);
      s = Math.max(s, 0.0001);
      tmp.scale.set(s * (p.sx || 1), s, s * (p.sz || 1));
      tmp.updateMatrix();
      pool.setMatrixAt(n, tmp.matrix);
      pool.setColorAt(n, p.cor);
      pool.userData.n = n + 1;
    }
    for (const k in pools) { const m = pools[k]; m.count = m.userData.n; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }

  function atualizarBolhas(t) {
    let n = 0;
    const sep = atual.separa * SEP;
    for (const b of dadosBolhas) {
      const s = b.s * atual.bolhas * (1 - suave(b.lim, b.lim + 0.07, atual.assado)) * (0.85 + 0.15 * Math.sin(t * 1.6 + b.fase));
      if (s < 0.002) continue;
      const d = DIRS[b.fatia];
      tmp.position.set(b.x + d.x * sep, b.y, b.z + d.z * sep);
      tmp.rotation.set(0, 0, 0);
      tmp.scale.set(s, s * 0.7, s);
      tmp.updateMatrix();
      bolhas.setMatrixAt(n++, tmp.matrix);
    }
    bolhas.count = n;
    bolhas.instanceMatrix.needsUpdate = true;
  }

  function quadro() {
    requestAnimationFrame(quadro);
    if (document.hidden || perdeu) return;
    const t = performance.now() / 1000;
    const dt = Math.min(0.05, t - anterior);
    anterior = t;
    const W = largura, H = altura;
    if (!W || !H) return;
    const vh = innerHeight;
    const wpp = (2 * 10 * Math.tan(15 * DEG)) / H;

    // o palco mais perto do meio da tela é quem manda
    let melhor = null, menor = Infinity, rFogo = null;
    for (const el of E.palcos) {
      const r = el.getBoundingClientRect();
      if (el.dataset.palco === 'fogo') rFogo = r;
      if (!r.width) continue;
      const d = Math.abs(r.top + r.height / 2 - vh / 2);
      if (d < menor) { menor = d; melhor = { el, r }; }
    }
    if (!melhor) return;
    const nome = melhor.el.dataset.palco;
    const A = alvos(nome, E);
    // debaixo da foto a pizza some; quando o palco troca, ela nasce no palco novo em vez de sair de baixo da foto
    const coberta = cobertura(nome) > 0.985;
    let troca = false;
    if (nome !== ultimoPalco) { troca = escondida && !primeiro; ultimoPalco = nome; }
    escondida = coberta;

    // o forno fica preso ao palco do capítulo Fogo
    let fornoVisivel = false;
    if (rFogo && rFogo.width) {
      const s = Math.min(rFogo.width / 5.9, rFogo.height / 4.2) * wpp * 0.96;
      forno.scale.setScalar(s);
      forno.position.set((rFogo.left + rFogo.width / 2 - W / 2) * wpp, -(rFogo.top + rFogo.height / 2 - H / 2) * wpp - 1.2 * s, 0);
      forno.rotation.x = 0.25;
      forno.updateMatrixWorld();
      fornoVisivel = rFogo.bottom > -40 && rFogo.top < H + 40 && cobertura('fogo') < 0.985;
    }
    forno.visible = fornoVisivel;

    let tx, ty, tz, ts;
    if (nome === 'fogo' && rFogo) {
      P.set(0, 0.05 + Math.sin(A.dentro * Math.PI) * 0.22, lerp(1.35, -2.0, A.dentro));
      forno.localToWorld(P);
      tx = P.x; ty = P.y; tz = P.z; ts = forno.scale.x;
    } else {
      const r = melhor.r;
      tx = (r.left + r.width / 2 - W / 2) * wpp;
      ty = -(r.top + r.height / 2 - H / 2) * wpp;
      tz = 0;
      ts = (Math.min(r.width, r.height * 1.18) * wpp / 2) * A.preenche;
    }

    const k = E.reduzido ? 1 : 1 - Math.exp(-dt * 6.5);
    const salto = primeiro || troca || Math.abs(ty - atual.y) > H * wpp * 1.1;
    const kp = salto ? 1 : k;
    atual.x = lerp(atual.x, tx, kp); atual.y = lerp(atual.y, ty, kp); atual.z = lerp(atual.z, tz, kp);
    if (troca) atual.s = 0.0001;
    atual.s = lerp(atual.s, ts, salto && !troca ? 1 : k);
    for (const c of CHAVES) atual[c] = lerp(atual[c], A[c], salto ? 1 : k);
    atual.giroVel = lerp(atual.giroVel, A.giro, k);
    atual.creme = lerp(atual.creme, E.creme, k * 0.6);
    ponteiro.x = lerp(ponteiro.x, ponteiro.ax, k * 0.5); ponteiro.y = lerp(ponteiro.y, ponteiro.ay, k * 0.5);
    if (A.sabor !== saborAtual) trocarSabor(A.sabor, t);

    if (!E.reduzido) atual.giroAng += dt * atual.giroVel;
    raiz.position.set(atual.x, atual.y, atual.z);
    raiz.scale.setScalar(Math.max(atual.s, 0.0001));
    inclina.rotation.x = atual.tilt + ponteiro.y * 0.06;
    giro.rotation.y = atual.giroAng + ponteiro.x * 0.18;
    pa.rotation.y = atual.angPa;
    matMadeira.opacity = atual.pa;
    pa.visible = atual.pa > 0.02;
    sombra.material.opacity = atual.sombra * (0.5 + 0.4 * atual.creme);
    sombra.visible = atual.sombra > 0.02;
    uni.uAssado.value = atual.assado;
    uni.uPura.value = atual.pura;
    matTopo.bumpScale = RELEVO * lerp(0.4, 1, atual.assado) * (1 - 0.75 * atual.pura);
    for (let i = 0; i < 8; i++) fatias[i].position.set(DIRS[i].x * atual.separa * SEP, 0, DIRS[i].z * atual.separa * SEP);
    atualizarCoberturas(t);
    atualizarBolhas(t);

    const cr = atual.creme;
    hemi.color.lerpColors(COR.ceuNoite, COR.ceuDia, cr);
    hemi.groundColor.lerpColors(COR.chaoNoite, COR.chaoDia, cr);
    // com a pizza dentro do forno, a luz de fora diminui e quem ilumina é o fogo
    const escuro = 1 - 0.38 * atual.dentro;
    hemi.intensity = lerp(0.65, 1.6, cr) * escuro;
    chave.color.lerpColors(COR.chaveNoite, COR.chaveDia, cr);
    chave.intensity = lerp(2.9, 2.4, cr) * escuro;
    contra.color.lerpColors(COR.lua, COR.branca, cr);
    contra.intensity = lerp(1.3, 0.45, cr) * escuro;

    if (fornoVisivel) {
      const intens = clamp(E.chama + atual.chamaExtra * 0.6, 0.2, 1.4);
      for (const c of chamas) {
        const u = c.userData;
        c.material.uniforms.uTempo.value = E.reduzido ? 0 : t;
        c.material.uniforms.uIntens.value = clamp(0.55 + 0.5 * intens, 0.4, 1.2);
        c.scale.set(u.larg, u.alt * (0.45 + 0.55 * intens), 1);
      }
      const tremor = E.reduzido ? 1 : 0.88 + 0.12 * Math.sin(t * 7.3) * Math.sin(t * 3.1 + 1);
      leito.material.opacity = clamp(0.5 + 0.4 * intens) * tremor;
      brilhoFogo.material.opacity = clamp(0.22 + 0.25 * intens) * tremor;
      const s = forno.scale.x;
      luzFogo.position.copy(POS_FOGO); forno.localToWorld(luzFogo.position);
      luzBoca.position.copy(POS_BOCA); forno.localToWorld(luzBoca.position);
      luzFogo.intensity = (4 + 10 * intens) * (E.reduzido ? 1 : 0.9 + 0.1 * Math.sin(t * 9)) * Math.pow(s, 1.4);
      matDomo.emissiveIntensity = (0.45 + 0.45 * intens) * tremor;
      matPiso.emissiveIntensity = (0.3 + 0.3 * intens) * tremor;
      luzBoca.intensity = (1.2 + 3.5 * intens) * Math.pow(s, 1.6); // forte demais, estoura a pizza lá dentro
      matLenha.emissiveIntensity = (0.3 + 0.7 * intens) * tremor;
      matF.size = 0.09 * s;
      faiscas.visible = !E.reduzido;
      if (!E.reduzido) atualizarFaiscas(t, dt, intens);
    } else {
      luzFogo.intensity = 0;
      luzBoca.intensity = 0;
    }

    const rPx = (atual.s / wpp) * 1.4;
    const cy = H / 2 - atual.y / wpp;
    const pizzaVisivel = atual.s > 0.001 && cy + rPx > 0 && cy - rPx < H && !coberta;
    raiz.visible = pizzaVisivel;
    if (pizzaVisivel || fornoVisivel || desenhou) {
      renderer.render(cena, camera);
      desenhou = pizzaVisivel || fornoVisivel;
    }
    primeiro = false;
  }

  // as texturas sobem para a placa de vídeo uma a uma e os shaders compilam em paralelo, sem travar a página
  for (const t of new Set(Object.values(tex))) { renderer.initTexture(t); await pausa(); }
  await renderer.compileAsync(cena, camera);
  if (perdeu) return null;
  quadro();
  return { renderer };
}
