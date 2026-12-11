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

const PALETAS = {
  massa: { borda: '#E8D4AC', fora: '#D8BE8C', centro: '#EBD9B3', clara: '#F7EFDC', escura: '#D2B98A' },
  crua: { borda: '#E8D4AC', fora: '#D8BE8C', clara: '#F7EFDC', escura: '#D2B98A', molho: '#C3301B', molho2: '#D6452B', molho3: '#A82616', queijo: '#F6F0E2', queijo2: '#FFFDF6' },
  assada: { borda: '#D99C55', fora: '#B5742F', clara: '#E8B877', escura: '#A86A30', molho: '#9C2616', molho2: '#B5361F', molho3: '#7E1D10', queijo: '#F1D392', queijo2: '#E3B35E' },
};

function layoutTopo() {
  const r = rng(11);
  const borda = Array.from({ length: 90 }, (_, i) => 0.79 + (r() - 0.5) * 0.02 + Math.sin(i * 0.7) * 0.005);
  const sorteia = (n, raio, f) => Array.from({ length: n }, () => { const a = r() * TAU, d = Math.sqrt(r()) * raio; return { x: Math.sin(a) * d, z: Math.cos(a) * d, ...f() }; });
  return {
    borda,
    queijo: sorteia(48, 0.7, () => ({ r: 0.03 + r() * 0.05, sub: Array.from({ length: 3 }, () => [(r() - 0.5) * 0.05, (r() - 0.5) * 0.05, 0.5 + r() * 0.5]) })),
    molho: sorteia(300, 0.78, () => ({ r: 0.004 + r() * 0.014, t: r() })),
    farinha: sorteia(900, 1, () => ({ r: 0.002 + r() * 0.006, t: r() })),
    douradas: sorteia(70, 0.72, () => ({ r: 0.006 + r() * 0.02, t: r() })),
    pintas: Array.from({ length: 96 }, () => { const a = r() * TAU, d = 0.83 + r() * 0.15; return { x: Math.sin(a) * d, z: Math.cos(a) * d, rx: 0.006 + r() * 0.016, ry: 0.004 + r() * 0.01, rot: r() * Math.PI, forte: r() }; }),
  };
}

function texturaTopo(L, tipo, S) {
  const [c, g] = tela(S, S);
  const K = S / 2;
  const px = (v) => (0.5 + v / 2) * S;
  const P = PALETAS[tipo];
  g.fillStyle = P.fora; g.fillRect(0, 0, S, S);
  const gr = g.createRadialGradient(K, K, K * 0.78, K, K, K);
  gr.addColorStop(0, P.borda); gr.addColorStop(0.62, P.borda); gr.addColorStop(1, P.fora);
  g.fillStyle = gr; g.beginPath(); g.arc(K, K, K, 0, TAU); g.fill();
  for (const f of L.farinha) ponto(g, px(f.x), px(f.z), f.r * K, f.t > 0.5 ? P.clara : P.escura, 0.35);
  const contorno = () => {
    g.beginPath();
    L.borda.forEach((b, i) => { const a = (i / L.borda.length) * TAU; const x = K + Math.sin(a) * b * K, y = K + Math.cos(a) * b * K; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.closePath();
  };
  if (tipo === 'massa') {
    g.fillStyle = P.centro; contorno(); g.fill();
    for (const f of L.farinha) if (f.x * f.x + f.z * f.z < 0.6) ponto(g, px(f.x), px(f.z), f.r * K * 1.5, P.clara, 0.45);
  } else {
    g.fillStyle = P.molho; contorno(); g.fill();
    for (const m of L.molho) ponto(g, px(m.x), px(m.z), m.r * K, m.t > 0.5 ? P.molho2 : P.molho3, 0.6);
    const esp = tipo === 'assada' ? 1.35 : 1;
    for (const q of L.queijo) for (const [dx, dz, f] of q.sub) ponto(g, px(q.x + dx), px(q.z + dz), q.r * f * esp * K, P.queijo);
    for (const q of L.queijo) ponto(g, px(q.x), px(q.z), q.r * 0.5 * esp * K, P.queijo2, 0.6);
  }
  if (tipo === 'assada') {
    for (const d of L.douradas) ponto(g, px(d.x), px(d.z), d.r * K, d.t > 0.72 ? '#9A5A26' : '#C98A3A', d.t > 0.72 ? 0.55 : 0.5);
    for (const p of L.pintas) {
      g.save(); g.translate(px(p.x), px(p.z)); g.rotate(p.rot);
      g.globalAlpha = 0.35; g.fillStyle = '#6A3816'; g.beginPath(); g.ellipse(0, 0, p.rx * K * 1.9, p.ry * K * 1.9, 0, 0, TAU); g.fill();
      g.globalAlpha = 0.55 + p.forte * 0.4; g.fillStyle = '#2A140A'; g.beginPath(); g.ellipse(0, 0, p.rx * K, p.ry * K, 0, 0, TAU); g.fill();
      g.restore();
    }
  }
  return textura(c);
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

function texturaTijolo() {
  const S = 512;
  const [c, g] = tela(S, S);
  const r = rng(9);
  g.fillStyle = '#1F1410'; g.fillRect(0, 0, S, S);
  const cores = ['#6B2C1D', '#7A3522', '#5E2618', '#84402A', '#6F3020', '#55231A'];
  const h = S / 8, w = S / 4;
  for (let lin = 0; lin < 8; lin++) {
    for (let col = -1; col < 5; col++) {
      const x = col * w + (lin % 2) * (w / 2);
      g.fillStyle = cores[(r() * cores.length) | 0];
      g.fillRect(x + 3, lin * h + 3, w - 6, h - 6);
      for (let k = 0; k < 12; k++) ponto(g, x + 3 + r() * (w - 6), lin * h + 3 + r() * (h - 6), 1 + r() * 2.5, r() > 0.5 ? 'rgba(0,0,0,.25)' : 'rgba(255,200,150,.08)');
    }
  }
  for (let k = 0; k < 34; k++) ponto(g, r() * S, r() * S, 20 + r() * 60, 'rgba(10,6,4,.2)');
  return textura(c, true);
}

function texturaChama() {
  const [c, g] = tela(128, 256);
  g.globalCompositeOperation = 'lighter';
  brilho(g, 64, 200, 62, 'rgba(255,120,40,.75)');
  brilho(g, 64, 156, 48, 'rgba(255,160,60,.75)');
  brilho(g, 64, 112, 34, 'rgba(255,196,100,.7)');
  brilho(g, 64, 72, 22, 'rgba(255,220,150,.65)');
  brilho(g, 64, 196, 30, 'rgba(255,244,210,.9)');
  return textura(c);
}
function texturaFaisca() { const [c, g] = tela(32, 32); brilho(g, 16, 16, 16, 'rgba(255,236,190,1)', 'rgba(255,150,60,0)'); return textura(c); }
function texturaSombra() { const [c, g] = tela(128, 128); brilho(g, 64, 64, 64, 'rgba(58,62,86,.5)', 'rgba(58,62,86,0)'); const t = new THREE.CanvasTexture(c); return t; }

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
  const forma = new THREE.Shape(pts);
  const t1 = new THREE.ShapeGeometry(forma); t1.rotateY(f0 - Math.PI / 2);
  const t2 = new THREE.ShapeGeometry(forma); t2.rotateY(f0 + df - Math.PI / 2);
  return juntar([torno, t1, t2], [0, 1, 1]);
}

const FORMAS = {
  disco: () => new THREE.CylinderGeometry(1, 1, 0.24, 18),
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
const MEIA = { disco: 0.12, bolota: 0.42, folha: 0.1, anel: 0.16, oliva: 0.42, arco: 0.36, tira: 0.08, pedaco: 0.7, fio: 0.22, lasca: 0.07, cogumelo: 0.11 };
const PEGADA = { disco: 1, bolota: 1, folha: 1, anel: 1.16, oliva: 1.42, arco: 1.36, tira: 1.05, pedaco: 1, fio: 0.9, lasca: 0.6, cogumelo: 1 };
const CAPACIDADE = { lasca: 220, pedaco: 170, fio: 130, folha: 130, anel: 130, disco: 110, bolota: 90, oliva: 60, arco: 60, tira: 90, cogumelo: 90 };

// Ingredientes: forma, cores, tamanho e quantidade (miúdo = pode sobrepor)
const ING = {
  tomate: { forma: 'disco', cores: ['#C8361F', '#D4432A', '#BF2E1A'], tam: [0.085, 0.1], qtd: 7 },
  tomateFresco: { forma: 'pedaco', cores: ['#D23A24', '#E04A2E'], tam: [0.035, 0.05], qtd: 16 },
  oregano: { forma: 'lasca', cores: ['#3E4A22', '#4F5A2A', '#34401C'], tam: [0.012, 0.02], qtd: 46, miudo: true },
  parmesao: { forma: 'lasca', cores: ['#F2E4B8', '#E9D59E'], tam: [0.03, 0.05], qtd: 16, miudo: true },
  presunto: { forma: 'tira', cores: ['#DE9A96', '#E7ACA6', '#D88A88'], tam: [0.06, 0.085], qtd: 9 },
  azeitona: { forma: 'oliva', cores: ['#2B2620', '#3A3226'], tam: [0.026, 0.032], qtd: 9 },
  cebola: { forma: 'anel', cores: ['#EADCE4', '#DCC0D2', '#F2E8EE'], tam: [0.05, 0.075], qtd: 8 },
  bacon: { forma: 'tira', cores: ['#A4503C', '#B9644A', '#8E4030'], tam: [0.045, 0.065], qtd: 12 },
  calabresa: { forma: 'disco', cores: ['#8E2F22', '#9E3A2A', '#7E281C'], tam: [0.065, 0.08], qtd: 10 },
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
  linguica: { forma: 'disco', cores: ['#7A3A26', '#8A4630', '#6A3020'], tam: [0.055, 0.068], qtd: 9 },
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
        ry: r() * TAU, ix: (r() - 0.5) * 0.14, iz: (r() - 0.5) * 0.14,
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
function alvos(nome, E) {
  const p = E.progresso;
  const A = { pa: 0, tilt: 0.95, giro: 0.14, assado: 1, pura: 0, flutua: 0, bolhas: 1, separa: 0, dentro: 0, sombra: 1, angPa: Math.PI / 4, sabor: 'margherita', preenche: 0.92, chamaExtra: 0 };
  switch (nome) {
    case 'inicio':
      A.pa = 1; A.angPa = Math.PI * 0.56; // cabo da pá para o lado, longe do título
      break;
    case 'massa': {
      const m = E.reduzido ? 0.8 : p.massa;
      A.tilt = 1.08; A.giro = 0.1; A.assado = 0; A.sombra = 0.6; A.preenche = 0.84;
      A.pura = suave(0, 0.22, m); A.flutua = suave(0.06, 0.4, m); A.bolhas = suave(0.22, 0.7, m);
      break;
    }
    case 'fogo': {
      const f = E.reduzido ? 0.55 : p.fogo;
      A.pa = 1; A.angPa = 0; A.giro = 0.03; A.sombra = 0;
      A.assado = suave(0.38, 0.76, f);
      A.dentro = suave(0.12, 0.36, f) * (1 - suave(0.8, 0.96, f));
      A.tilt = 0.25 + 0.7 * Math.max(1 - suave(0.02, 0.2, f), suave(0.86, 1, f));
      A.chamaExtra = suave(0.3, 0.45, f) * (1 - suave(0.76, 0.9, f));
      break;
    }
    case 'mesa': {
      const m = E.reduzido ? 0.6 : p.mesa;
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

// ---------------- aquarela ----------------
// A cena é renderizada numa textura e um passe final pinta: a mancha escapa um pouco do contorno, o pigmento
// junta na borda, o grão do papel aparece e o nanquim contorna. A saída é pigmento transparente (o canvas
// multiplica sobre o papel no CSS), então a tinta só escurece o papel, como aquarela de verdade.
function texturaRuidoAquarela() {
  const N = 256, dados = new Uint8Array(N * N * 4), r = rng(77);
  const camada = (P) => {
    const v = Float32Array.from({ length: P * P }, r);
    return (x, y) => {
      const fx = (x / N) * P, fy = (y / N) * P, ix = Math.floor(fx), iy = Math.floor(fy);
      const tx = fx - ix, ty = fy - iy, ux = tx * tx * (3 - 2 * tx), uy = ty * ty * (3 - 2 * ty);
      const x0 = ix % P, x1 = (ix + 1) % P, y0 = iy % P, y1 = (iy + 1) % P;
      const a = v[y0 * P + x0], b = v[y0 * P + x1], c = v[y1 * P + x0], d = v[y1 * P + x1];
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    };
  };
  const fbm = (oitavas) => {
    const cs = oitavas.map(([P, a]) => [camada(P), a]), tot = oitavas.reduce((s, o) => s + o[1], 0);
    return (x, y) => clamp((cs.reduce((s, [f, a]) => s + f(x, y) * a, 0) / tot - 0.5) * 1.9 + 0.5);
  };
  // r, g: tremido; b: grão fino; a: manchas grandes da lavagem
  const canais = [fbm([[4, 1], [8, 0.5], [16, 0.25]]), fbm([[4, 1], [8, 0.5], [16, 0.25]]), fbm([[64, 1], [128, 0.6]]), fbm([[2, 1], [4, 0.6], [8, 0.3]])];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let k = 0; k < 4; k++) dados[(y * N + x) * 4 + k] = canais[k](x, y) * 255;
  const t = new THREE.DataTexture(dados, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const AQUARELA_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const AQUARELA_FRAG = `
uniform sampler2D tCena;
uniform sampler2D tRuido;
uniform vec2 uRes;
uniform float uDpr;
uniform vec2 uBoil;
uniform vec3 uPapel;
varying vec2 vUv;

vec3 srgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
vec3 reta(vec4 c) { return srgb(c.rgb / max(c.a, 0.001)); }
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void main() {
  vec2 px = gl_FragCoord.xy / uDpr;            // em px de CSS: o efeito tem o mesmo tamanho em qualquer tela
  vec2 u1 = uDpr / uRes;                       // 1 px de CSS em uv
  vec4 rLargo = texture2D(tRuido, px / 480.0 + uBoil);
  vec4 rMedio = texture2D(tRuido, px / 150.0 - uBoil * 1.7 + 0.31);
  vec4 rTraco = texture2D(tRuido, px / 260.0 + vec2(0.71, 0.13) + uBoil * 2.3);
  float grao = texture2D(tRuido, px / 300.0 + 0.53).b;
  float flor = texture2D(tRuido, px / 380.0 + vec2(0.2, 0.6)).a;
  float lav = texture2D(tRuido, px / 210.0 + vec2(0.17, 0.43)).a;

  // a mancha escapa do contorno: tremido largo e um mais fino, da fibra do papel
  vec2 uvT = vUv + ((rLargo.rg - 0.5) * 8.0 + (rMedio.rg - 0.5) * 2.2) * u1;
  vec4 c = texture2D(tCena, uvT);
  vec4 perto = vec4(0.0), longe = vec4(0.0);
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 1.0471976 + 0.4;
    vec2 o = vec2(cos(a), sin(a)) * u1;
    perto += texture2D(tCena, uvT + o * 4.0);
    longe += texture2D(tCena, uvT + o * 10.0 + o.yx * 2.5);
  }
  perto /= 6.0; longe /= 6.0;
  vec3 cor = reta(c);
  float borda = clamp((c.a - perto.a) * 2.4, 0.0, 1.0);
  float divisa = clamp(length(cor - reta(perto)) * 1.4, 0.0, 1.0) * c.a * perto.a;

  // a lavagem não tem detalhe miúdo: mistura o ponto com a vizinhança
  vec3 base = mix(cor, reta(perto + longe), 0.55);
  // veladuras: o valor anda em camadas, e cada camada mais escura tem a borda molhada
  float L = luma(base), D = (1.0 - L) * 3.2, f = fract(D);
  float Dq = floor(D) + smoothstep(0.3, 0.7, f);
  base = mix(base, clamp(base * ((1.0 - Dq / 3.2) / max(L, 0.03)), 0.0, 1.0), 0.6);
  float molhado = smoothstep(0.62, 0.7, f) * (1.0 - smoothstep(0.7, 0.86, f));
  base = mix(clamp(mix(vec3(luma(base)), base, 1.15), 0.03, 1.0), vec3(1.0), 0.08);

  // densidade do pigmento: lavagem irregular, grão, flores (água que volta) e tinta na borda da mancha
  float dens = (0.76 + 0.52 * lav) * (0.9 + 0.2 * grao);
  dens *= 1.0 + 0.8 * borda + 0.4 * divisa + 0.35 * molhado;
  float aro = smoothstep(0.55, 0.59, flor) * (1.0 - smoothstep(0.59, 0.66, flor));
  dens *= 1.0 - 0.3 * smoothstep(0.6, 0.7, flor) + 0.45 * aro;
  float cob = clamp(c.a * (1.12 + (grao - 0.5) * 0.5), 0.0, 1.0);   // o grão só mexe onde há tinta
  vec3 lavagem = mix(vec3(1.0), pow(base, vec3(dens)), cob);

  // respingos: pingos da cor vizinha caem no papel em volta da mancha
  vec4 respingo = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    float a = float(i) * 1.5707963 + 0.9;
    respingo += texture2D(tCena, uvT + vec2(cos(a), sin(a)) * 19.0 * u1);
  }
  respingo *= 0.25;
  float pingo = step(0.83, texture2D(tRuido, px / 170.0 + vec2(0.41, 0.77)).b) * smoothstep(0.08, 0.6, respingo.a) * (1.0 - smoothstep(0.05, 0.3, c.a));
  lavagem = mix(lavagem, pow(clamp(reta(respingo), 0.03, 1.0), vec3(1.15)), pingo * 0.8);

  // nanquim: só no contorno do que é sólido, com tremido próprio, falhando às vezes, como pena
  vec2 uvL = vUv + (rTraco.rg - 0.5) * 3.5 * u1;
  float d = 0.9;
  vec4 e1 = texture2D(tCena, uvL + vec2(d, 0.0) * u1);
  vec4 e2 = texture2D(tCena, uvL - vec2(d, 0.0) * u1);
  vec4 e3 = texture2D(tCena, uvL + vec2(0.0, d) * u1);
  vec4 e4 = texture2D(tCena, uvL - vec2(0.0, d) * u1);
  float ga = length(vec2(smoothstep(0.55, 0.8, e1.a) - smoothstep(0.55, 0.8, e2.a), smoothstep(0.55, 0.8, e3.a) - smoothstep(0.55, 0.8, e4.a)));
  float gl = length(vec2(luma(reta(e1)) - luma(reta(e2)), luma(reta(e3)) - luma(reta(e4)))) * min(min(e1.a, e2.a), min(e3.a, e4.a));
  float traco = clamp(smoothstep(0.3, 0.8, ga) + smoothstep(0.26, 0.55, gl) * 0.45, 0.0, 1.0);
  traco *= smoothstep(0.2, 0.42, rTraco.b + 0.12);
  vec3 M = lavagem * mix(vec3(1.0), vec3(0.24, 0.16, 0.12), traco * 0.75);

  // sobre o papel o resultado é o de tinta transparente (papel × M); sobre o deck e as luminárias, a pizza cobre
  float a = clamp(max(max(cob, pingo * 0.8), traco * 0.75), 0.0, 1.0);
  a = max(a, 1.0 - min(min(M.r, M.g), M.b));
  vec3 papel = uPapel * (0.985 + 0.03 * grao);
  gl_FragColor = vec4(papel * clamp(M - 1.0 + a, 0.0, 1.0), a);
}`;

// ---------------- a cena ----------------
export function iniciar(canvas, E) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: devicePixelRatio < 2, powerPreference: 'high-performance' });
  } catch (e) {
    return null;
  }
  const celular = matchMedia('(max-width: 760px)').matches;
  // a aquarela é macia: não precisa da resolução toda (e a qualidade abaixa sozinha se a placa não der conta)
  let dprAtual = Math.min(devicePixelRatio, celular ? 1.3 : 1.5);
  renderer.setPixelRatio(dprAtual);
  renderer.setClearColor(0x000000, 0);

  const cena = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0, 10);

  // a aquarela: a cena vai para esta textura e o passe abaixo pinta a tela
  const alvo = new THREE.WebGLRenderTarget(1, 1, { samples: celular ? 0 : 2 });
  const passe = new THREE.ShaderMaterial({
    uniforms: { tCena: { value: alvo.texture }, tRuido: { value: texturaRuidoAquarela() }, uRes: { value: new THREE.Vector2(1, 1) }, uDpr: { value: 1 }, uBoil: { value: new THREE.Vector2() }, uPapel: { value: new THREE.Vector3(0.969, 0.953, 0.922) } }, // #F7F3EB
    vertexShader: AQUARELA_VERT, fragmentShader: AQUARELA_FRAG,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  const cenaPasse = new THREE.Scene();
  const quadra = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), passe);
  quadra.frustumCulled = false;
  cenaPasse.add(quadra);
  const camPasse = new THREE.Camera();
  // a tinta treme de leve, como desenho animado à mão (três desenhos em ciclo)
  const BOIL = [[0, 0], [0.0045, 0.002], [0.0015, 0.005]];

  // luz de dia, clara e por igual: na aquarela a luz é o papel e a sombra é veladura
  const hemi = new THREE.HemisphereLight('#FFF4E6', '#7A6250', 1.5);
  const chave = new THREE.DirectionalLight('#FFF0DC', 2.2); chave.position.set(-3, 5, 6);
  const contra = new THREE.DirectionalLight('#FFB27A', 0.6); contra.position.set(4, 3, -5);
  cena.add(hemi, chave, contra);

  // texturas
  const S = celular ? 512 : 1024;
  const L = layoutTopo();
  const tex = {
    massa: texturaTopo(L, 'massa', S), crua: texturaTopo(L, 'crua', S), assada: texturaTopo(L, 'assada', S),
    corte: texturaCorte(), madeira: texturaMadeira(), tijolo: texturaTijolo(),
    chama: texturaChama(), faisca: texturaFaisca(), sombra: texturaSombra(),
  };

  // ---- pizza ----
  const raiz = new THREE.Group();
  const inclina = new THREE.Group();
  const giro = new THREE.Group();
  raiz.add(inclina); inclina.add(giro); cena.add(raiz);

  const uni = { uAssada: { value: tex.assada }, uMassa: { value: tex.massa }, uAssado: { value: 1 }, uPura: { value: 0 } };
  const matTopo = new THREE.MeshStandardMaterial({ map: tex.crua, roughness: 1, metalness: 0 });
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
        vec3 corBaixo = mix( vec3( 0.6, 0.42, 0.22 ), vec3( 0.4, 0.22, 0.09 ), uAssado );
        corTopo.rgb = mix( corTopo.rgb, corBaixo, 1.0 - smoothstep( -0.75, -0.25, vCima ) );
        diffuseColor *= corTopo;
      `);
  };
  const matCorte = new THREE.MeshStandardMaterial({ map: tex.corte, roughness: 0.9, side: THREE.DoubleSide });
  const segs = celular ? 9 : 14;
  const fatias = [];
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(geometriaFatia(i, segs), [matTopo, matCorte]);
    giro.add(m);
    fatias.push(m);
  }

  // bolhas da fermentação, na borda
  const rb = rng(21);
  const dadosBolhas = Array.from({ length: 46 }, () => { const a = rb() * TAU, d = 0.84 + rb() * 0.12; return { x: Math.sin(a) * d, z: Math.cos(a) * d, y: alturaTopo(d) - 0.006, s: 0.022 + rb() * 0.03, lim: 0.12 + rb() * 0.6, fase: rb() * TAU, fatia: Math.floor((((Math.atan2(Math.sin(a), Math.cos(a)) % TAU) + TAU) % TAU) / (TAU / 8)) % 8 }; });
  const bolhas = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#EAD5A8', roughness: 1 }), dadosBolhas.length);
  bolhas.frustumCulled = false; bolhas.count = 0;
  giro.add(bolhas);

  // ingredientes: uma malha instanciada por forma
  const matCob = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  const pools = {};
  for (const [nome, fazer] of Object.entries(FORMAS)) {
    const cap = CAPACIDADE[nome];
    const m = new THREE.InstancedMesh(fazer(), matCob, cap);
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
  const matMadeira = new THREE.MeshStandardMaterial({ map: tex.madeira, roughness: 1, transparent: true });
  const lamina = new THREE.Mesh(new THREE.CylinderGeometry(1.13, 1.13, 0.035, 64), matMadeira);
  lamina.position.y = -0.02;
  const cabo = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.25, 14), matMadeira);
  cabo.rotation.x = Math.PI / 2; cabo.position.set(0, -0.02, 1.75);
  pa.add(lamina, cabo);
  const sombra = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({ map: tex.sombra, transparent: true, depthWrite: false }));
  sombra.rotation.x = -Math.PI / 2; sombra.position.y = -0.06; sombra.renderOrder = -1;
  inclina.add(sombra);

  // ---- forno ----
  const forno = new THREE.Group();
  cena.add(forno);
  tex.tijolo.repeat.set(0.42, 0.42);
  const matTijolo = new THREE.MeshStandardMaterial({ map: tex.tijolo, roughness: 0.92 });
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
  const tonsArco = ['#8C3B24', '#7A3220', '#9A4A2C'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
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
  const domo = new THREE.Mesh(new THREE.SphereGeometry(2.7, 32, 14, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4A2A1C', roughness: 1, side: THREE.BackSide }));
  domo.scale.y = 0.85; domo.position.set(0, 0, -2.6);
  const piso = new THREE.Mesh(new THREE.CircleGeometry(2.7, 40), new THREE.MeshStandardMaterial({ color: '#5E4636', roughness: 1 }));
  piso.rotation.x = -Math.PI / 2; piso.position.set(0, 0.002, -2.6);
  const soleira = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 1.1), new THREE.MeshStandardMaterial({ color: '#3E3029', roughness: 0.95 }));
  soleira.position.set(0, -0.08, 0.5);
  forno.add(domo, piso, soleira);

  const fogo = new THREE.Group();
  fogo.position.set(-1.2, 0, -4.0);
  forno.add(fogo);
  const matLenha = new THREE.MeshStandardMaterial({ color: '#2A1A10', roughness: 1, emissive: new THREE.Color('#FF5A1A'), emissiveIntensity: 0.15 });
  for (const [x, z, ry] of [[0, 0, 0.3], [0.25, 0.15, -0.5], [-0.2, 0.25, 1.2]]) {
    const lenha = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.1, 8), matLenha);
    lenha.rotation.set(0, ry, Math.PI / 2); lenha.position.set(x, 0.1, z);
    fogo.add(lenha);
  }
  const chamas = Array.from({ length: 7 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.chama, color: '#FFB066', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    s.center.set(0.5, 0.05);
    s.userData = { base: 0.7 + Math.random() * 0.6, fase: Math.random() * TAU, vel: 5 + Math.random() * 4 };
    s.position.set((Math.random() - 0.5) * 0.8, 0.05, (Math.random() - 0.5) * 0.5);
    fogo.add(s);
    return s;
  });
  // as luzes do fogo ficam sempre na cena (apagadas longe do forno), assim os materiais não recompilam
  const luzFogo = new THREE.PointLight('#FF7A2E', 0, 0, 1.4);
  const luzBoca = new THREE.PointLight('#FF8A40', 0, 0, 1.6);
  const POS_FOGO = new THREE.Vector3(-0.9, 1.0, -3.3), POS_BOCA = new THREE.Vector3(0, 1.2, -1.0);
  cena.add(luzFogo, luzBoca);

  // faíscas: saem do fogo, passam por baixo do arco e sobem na frente do forno
  const nF = celular ? 46 : 80;
  const posF = new Float32Array(nF * 3), corF = new Float32Array(nF * 4);
  const geoF = new THREE.BufferGeometry();
  geoF.setAttribute('position', new THREE.BufferAttribute(posF, 3).setUsage(THREE.DynamicDrawUsage));
  geoF.setAttribute('color', new THREE.BufferAttribute(corF, 4).setUsage(THREE.DynamicDrawUsage));
  const matF = new THREE.PointsMaterial({ size: 0.09, map: tex.faisca, vertexColors: true, transparent: true, depthWrite: false }); // na aquarela a faísca é um pingo de tinta laranja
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
      corF[i * 4] = 1; corF[i * 4 + 1] = 0.5; corF[i * 4 + 2] = 0.15; corF[i * 4 + 3] = Math.min(1, luz);
    }
    geoF.attributes.position.needsUpdate = true;
    geoF.attributes.color.needsUpdate = true;
  }

  // ---- medidas ----
  let largura = 0, altura = 0;
  function medir() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (w === largura && h === altura)) return;
    largura = w; altura = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const dpr = renderer.getPixelRatio(), pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    alvo.setSize(pw, ph);
    passe.uniforms.uRes.value.set(pw, ph);
    passe.uniforms.uDpr.value = dpr;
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
  // qualidade automática: se a mediana dos quadros passa de 26 ms, pinta com menos pixels;
  // se baixar não adiantou (tela presa em 30 qps, modo economia), volta ao que era e para de mexer
  let seguidos = 0;
  const qualidade = { amostras: [], antes: 0, mediaAntes: 0, fixa: false };
  function ajustarQualidade(bruto) {
    if (qualidade.fixa || ++seguidos <= 30 || bruto > 0.25) return;
    const q = qualidade.amostras;
    q.push(bruto);
    if (q.length < 90) return;
    q.sort((x, y) => x - y);
    const mediana = q[45];
    q.length = 0;
    if (qualidade.antes && mediana > qualidade.mediaAntes * 0.85) {
      dprAtual = qualidade.antes;
      qualidade.fixa = true;
    } else if (mediana > 0.026 && dprAtual > 0.9) {
      qualidade.antes = dprAtual;
      qualidade.mediaAntes = mediana;
      dprAtual = Math.max(0.85, dprAtual * 0.75);
    } else {
      if (mediana < 0.02 || qualidade.antes) qualidade.fixa = true;
      return;
    }
    renderer.setPixelRatio(dprAtual);
    largura = 0;
    medir();
    seguidos = 0;
  }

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
      tmp.scale.setScalar(Math.max(s, 0.0001));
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
    const bruto = t - anterior;
    const dt = Math.min(0.05, bruto);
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

    // o forno fica preso ao palco do capítulo Fogo
    let fornoVisivel = false;
    if (rFogo && rFogo.width) {
      const s = Math.min(rFogo.width / 5.9, rFogo.height / 4.2) * wpp * 0.96;
      forno.scale.setScalar(s);
      forno.position.set((rFogo.left + rFogo.width / 2 - W / 2) * wpp, -(rFogo.top + rFogo.height / 2 - H / 2) * wpp - 1.2 * s, 0);
      forno.rotation.x = 0.25;
      forno.updateMatrixWorld();
      fornoVisivel = rFogo.bottom > -40 && rFogo.top < H + 40;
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
    const salto = primeiro || Math.abs(ty - atual.y) > H * wpp * 1.1;
    const kp = salto ? 1 : k;
    atual.x = lerp(atual.x, tx, kp); atual.y = lerp(atual.y, ty, kp); atual.z = lerp(atual.z, tz, kp); atual.s = lerp(atual.s, ts, kp);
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
    for (let i = 0; i < 8; i++) fatias[i].position.set(DIRS[i].x * atual.separa * SEP, 0, DIRS[i].z * atual.separa * SEP);
    atualizarCoberturas(t);
    atualizarBolhas(t);


    if (fornoVisivel) {
      const intens = clamp(E.chama + atual.chamaExtra * 0.6, 0.2, 1.4);
      for (const c of chamas) {
        const u = c.userData;
        const fl = E.reduzido ? 1 : 1 + 0.18 * Math.sin(t * u.vel + u.fase) + 0.1 * Math.sin(t * u.vel * 2.3 + u.fase * 2);
        const h = u.base * (0.3 + 0.8 * intens) * fl;
        c.scale.set(h * 0.62, h, 1);
        c.material.opacity = clamp(0.5 + 0.4 * intens) * (0.85 + 0.15 * fl);
      }
      const s = forno.scale.x;
      luzFogo.position.copy(POS_FOGO); forno.localToWorld(luzFogo.position);
      luzBoca.position.copy(POS_BOCA); forno.localToWorld(luzBoca.position);
      luzFogo.intensity = (12 + 30 * intens) * (E.reduzido ? 1 : 0.9 + 0.1 * Math.sin(t * 9)) * Math.pow(s, 1.4);
      luzBoca.intensity = (4 + 12 * intens) * Math.pow(s, 1.6);
      matLenha.emissiveIntensity = 0.1 + 0.3 * intens;
      matF.size = 0.09 * s;
      faiscas.visible = !E.reduzido;
      if (!E.reduzido) atualizarFaiscas(t, dt, intens);
    } else {
      luzFogo.intensity = 0;
      luzBoca.intensity = 0;
    }

    const rPx = (atual.s / wpp) * 1.4;
    const cy = H / 2 - atual.y / wpp;
    const pizzaVisivel = atual.s > 0.001 && cy + rPx > 0 && cy - rPx < H;
    raiz.visible = pizzaVisivel;
    if (pizzaVisivel || fornoVisivel || desenhou) {
      if (!E.reduzido) { const b = BOIL[Math.floor(t * 4) % 3]; passe.uniforms.uBoil.value.set(b[0], b[1]); }
      renderer.setRenderTarget(alvo);
      renderer.render(cena, camera);
      renderer.setRenderTarget(null);
      renderer.render(cenaPasse, camPasse);
      desenhou = pizzaVisivel || fornoVisivel;
      ajustarQualidade(bruto);
    } else {
      seguidos = 0;
    }
    primeiro = false;
  }

  renderer.compile(cenaPasse, camPasse);
  renderer.compile(cena, camera); // compila tudo de uma vez, antes da primeira rolagem
  quadro();
  return { renderer };
}
