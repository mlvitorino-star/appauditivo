const $ = (id) => document.getElementById(id);
const CORES = 6; // cores --c0 a --c5 em tema.css
const MAX_FALAS = 300;

// O código da sala é aleatório e fica só neste aparelho; quem tem o link pode entrar.
const novoCodigo = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
let sala = localStorage.sala || (localStorage.sala = novoCodigo());
const link = () => new URL('falar.html', location.href.split(/[?#]/)[0]).href + '#' + sala;

// ---------- leitura em voz alta ----------
let lendoTudo = false, falando = false, voltarMic = false;
const leitor = criarLeitor({
  aoFalar(el) {
    const antes = document.querySelector('.lendo');
    if (antes && antes !== el) { antes.classList.remove('lendo'); antes.querySelector('button').textContent = 'Ouvir'; }
    if (el && antes !== el) { el.classList.add('lendo'); el.querySelector('button').textContent = 'Parar'; }
    const agora = !!leitor.ocupado(); // enquanto lê, os microfones abertos esperam, para não transcrever a própria voz
    if (agora === falando) return;
    falando = agora;
    if (falando) { voltarMic = ouvindo; if (ouvindo) voz.parar(); }
    else if (voltarMic) { voltarMic = false; voz.comecar({ porFrase: true }); }
    avisarVoz();
  },
  aoErro(c) { aviso(c === 'not-allowed' ? 'Toque em "Voz" para liberar o som.' : 'A voz falhou (' + c + ').'); if (c === 'not-allowed') lerTudo(false); },
});
function avisarVoz() { for (const c of conexoes.keys()) if (c.open) c.send({ t: 'lendo', on: falando }); }
function lerTudo(on) {
  lendoTudo = on;
  $('ler').classList.toggle('cheio', on);
  $('ler').setAttribute('aria-pressed', on);
  $('ler').querySelector('span').textContent = on ? 'Voz ligada' : 'Voz';
}
if (!leitor) $('ler').hidden = $('ajustar').hidden = $('calibrarvoz').hidden = true;
else {
  const EXEMPLO = 'Oi! O almoço fica pronto daqui a pouco. Você quer suco ou água?';
  const exemplo = () => { leitor.parar(); leitor.ler(EXEMPLO); };
  const mostrarCfg = () => {
    $('tom').value = leitor.cfg.tom; $('vel').value = leitor.cfg.vel; $('pausa').value = leitor.cfg.pausa;
    $('ntom').textContent = Number(leitor.cfg.tom).toFixed(1); $('nvel').textContent = Math.round(leitor.cfg.vel * 100) + '%';
    $('npausa').textContent = ['nenhuma', 'leve', 'média', 'longa'][Math.min(3, Math.round(leitor.cfg.pausa / 0.3))];
    leitor.salvar();
  };
  const listar = () => {
    $('qualvoz').replaceChildren(new Option('Voz padrão do aparelho', ''), ...leitor.vozes().map((v) => new Option(v.name, v.voiceURI)));
    $('qualvoz').value = leitor.cfg.voz;
    if ($('qualvoz').selectedIndex < 0) $('qualvoz').value = '';
  };
  speechSynthesis.addEventListener?.('voiceschanged', listar);
  listar(); mostrarCfg();
  $('ler').onclick = () => { aviso(''); lerTudo(!lendoTudo); if (!lendoTudo) leitor.parar(); else leitor.ler('Voz ligada.'); };
  $('ajustar').onclick = () => { listar(); $('opcoes').hidden = true; $('ajuste').hidden = false; };
  $('pronto').onclick = () => { leitor.parar(); $('ajuste').hidden = true; };
  $('testar').onclick = exemplo;
  $('qualvoz').onchange = () => { leitor.cfg.voz = $('qualvoz').value; mostrarCfg(); exemplo(); };
  for (const k of ['tom', 'vel', 'pausa']) {
    $(k).oninput = () => { leitor.cfg[k] = Number($(k).value); mostrarCfg(); };
    $(k).onchange = exemplo;
  }
  const calibragem = criarCalibragem({
    leitor,
    aoTerminar(r) { Object.assign(leitor.cfg, r); listar(); mostrarCfg(); $('ajuste').hidden = true; lerTudo(true); leitor.ler('Voz guardada.'); },
  });
  $('calibra').onclick = calibragem.comecar;
  $('calibrarvoz').onclick = () => { $('opcoes').hidden = true; calibragem.comecar(); };
}

// ---------- falas na tela ----------
const falas = $('falas'), elementos = new Map(), cores = new Map();
let seguindo = true;
falas.hidden = true;
const corDe = (quem) => {
  if (!cores.has(quem)) cores.set(quem, `var(--c${cores.size % CORES})`);
  return cores.get(quem);
};
const descer = () => { falas.scrollTop = falas.scrollHeight; };
let medida = '';
falas.addEventListener('scroll', () => {
  const m = falas.clientWidth + 'x' + falas.clientHeight; // girar o tablet também rola a tela; não conta como toque
  if (m !== medida) { medida = m; if (seguindo) { descer(); return; } }
  seguindo = falas.scrollHeight - falas.scrollTop - falas.clientHeight < 80;
  $('agora').hidden = seguindo;
});
$('agora').onclick = () => { seguindo = true; descer(); };
new ResizeObserver(() => { medida = falas.clientWidth + 'x' + falas.clientHeight; if (seguindo) descer(); }).observe(falas);

function mostrar(quem, nome, id, texto, final) {
  const chave = quem + ':' + id;
  let el = elementos.get(chave);
  if (!el) {
    el = document.createElement('article');
    const topo = document.createElement('header'), ouvir = document.createElement('button');
    ouvir.textContent = 'Ouvir';
    ouvir.hidden = !leitor;
    ouvir.onclick = () => {
      const lendo = el.classList.contains('lendo');
      leitor.parar();
      if (lendo) return;
      leitor.ler(el.texto, el);
    };
    const inicial = document.createElement('span');
    inicial.className = 'inicial'; inicial.setAttribute('aria-hidden', 'true');
    inicial.textContent = ([...nome][0] || '?').toUpperCase();
    topo.append(inicial, document.createElement('b'), ouvir);
    $('vazio').hidden = true; falas.hidden = false;
    el.append(topo, document.createElement('p'));
    el.style.setProperty('--cor', corDe(quem));
    elementos.set(chave, el);
    falas.append(el);
    if (elementos.size > MAX_FALAS) {
      const [k, velho] = elementos.entries().next().value;
      velho.remove(); elementos.delete(k);
    }
  }
  if (el.dataset.final) return;
  if (final) el.dataset.final = '1';
  el.className = 'fala' + (final ? '' : ' parcial');
  el.querySelector('b').textContent = nome;
  el.texto = texto;
  el.querySelector('p').replaceChildren(...texto.split(/\n+/).map((t) => {
    const s = document.createElement('span'); s.textContent = t; return s;
  }));
  if (seguindo) descer();
  if (final && lendoTudo && $('calibrar').hidden) leitor.ler(texto, el);
}

// ---------- conexão com os celulares ----------
const conexoes = new Map();
let peer, geracao = 0;
function estado() {
  const nomes = [...new Set([...conexoes.values()].filter((c) => c.nome).map((c) => c.nome))];
  const online = peer && peer.open;
  $('estado').textContent = nomes.length ? 'Com ' + nomes.join(', ') : online ? 'Ninguém entrou' : 'Conectando…';
  $('topo').className = nomes.length ? 'ok' : '';
}
function conectar() {
  const g = ++geracao;
  if (peer) peer.destroy();
  conexoes.clear();
  const p = peer = new Peer('legenda-' + sala);
  const denovo = (ms) => setTimeout(() => { if (g === geracao) conectar(); }, ms);
  p.on('open', () => { if (g === geracao) { aviso(''); estado(); } });
  p.on('disconnected', () => {
    if (g !== geracao) return;
    estado();
    setTimeout(() => { if (g === geracao && !p.destroyed && p.disconnected) p.reconnect(); }, 3000);
  });
  p.on('error', (e) => {
    registrar('conexão: erro', e.type);
    if (g !== geracao) return;
    if (e.type === 'unavailable-id') { aviso('Esta tela já está aberta em outra aba. Feche a outra. Tentando de novo…'); denovo(5000); }
    else if (p.destroyed) denovo(5000);
  });
  p.on('connection', (c) => {
    c.on('open', () => conexoes.set(c, { nome: '', visto: Date.now() }));
    c.on('close', () => { conexoes.delete(c); estado(); });
    c.on('error', () => { conexoes.delete(c); estado(); });
    c.on('data', (m) => {
      if (!m || typeof m !== 'object') return;
      const info = conexoes.get(c) || { nome: '' };
      conexoes.set(c, info);
      info.visto = Date.now();
      const nome = String(m.nome || '').slice(0, 30) || 'Alguém';
      if (info.nome !== nome) { info.nome = nome; estado(); }
      if (m.t === 'oi') { $('convite').hidden = true; c.send({ t: 'lendo', on: falando }); }
      if (m.t === 'ping') c.send({ t: 'pong', on: falando });
      if (m.t === 'fala') {
        mostrar(String(m.quem).slice(0, 40), nome, String(m.id).slice(0, 40), String(m.texto || '').slice(0, 20000), !!m.final);
        if (m.final) c.send({ t: 'ok', id: m.id });
      }
    });
  });
}
setInterval(() => {
  for (const [c, i] of conexoes) if (Date.now() - i.visto > 30000) { conexoes.delete(c); c.close(); estado(); }
  if (peer && peer.destroyed) conectar();
}, 5000);

// ---------- botões ----------
function aviso(t) { $('aviso').textContent = t; $('aviso').hidden = !t; }
function desenharQR() {
  const q = qrcode(0, 'M');
  q.addData(link()); q.make();
  $('qr').innerHTML = $('qrinicio').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}
$('abrir').onclick = () => { $('opcoes').hidden = false; };
$('voltar').onclick = () => { $('opcoes').hidden = true; };
$('chamar').onclick = () => { $('convite').hidden = false; };
const tema = (x) => {
  document.documentElement.dataset.tema = localStorage.tema = x;
  $('tema').textContent = x === 'escuro' ? 'Fundo claro' : 'Fundo escuro';
};
$('tema').onclick = () => tema(localStorage.tema === 'escuro' ? 'claro' : 'escuro');
tema(localStorage.tema || 'claro');
$('fechar').onclick = () => { $('convite').hidden = true; };
$('copiar').onclick = async () => {
  try { await navigator.clipboard.writeText(link()); $('copiar').textContent = 'Copiado'; }
  catch { prompt('Copie o link:', link()); }
  setTimeout(() => { $('copiar').textContent = 'Copiar o link'; }, 2000);
};
$('trocar').onclick = () => {
  if (!confirm('Trocar o código? Todos vão precisar ler o novo QR code.')) return;
  sala = localStorage.sala = novoCodigo();
  desenharQR(); conectar(); estado();
};
$('limpar').onclick = () => {
  if (!confirm('Apagar a conversa da tela?')) return;
  leitor?.parar(); falas.replaceChildren(); elementos.clear(); seguindo = true; $('agora').hidden = true;
  falas.hidden = true; $('vazio').hidden = false; $('opcoes').hidden = true;
};
$('repete').onclick = () => {
  let n = 0;
  for (const c of conexoes.keys()) if (c.open) { c.send({ t: 'repete' }); n++; }
  const rotulo = $('repete').querySelector('span');
  rotulo.textContent = n ? 'Pedido enviado' : 'Ninguém conectado';
  setTimeout(() => { rotulo.textContent = 'Repete, por favor'; }, 2000);
};
const pequeno = Math.min(screen.width, screen.height, innerWidth) < 600;
let tam = Number(localStorage.tam) || (pequeno ? 34 : 56);
const letra = (d) => {
  tam = Math.min(140, Math.max(24, tam + d)); localStorage.tam = tam;
  document.documentElement.style.setProperty('--tam', tam + 'px');
  if (seguindo) descer();
};
$('menor').onclick = () => letra(pequeno ? -4 : -8);
$('maior').onclick = () => letra(pequeno ? 4 : 8);

let ouvindo = false;
const voz = criarVoz({
  aoTexto: (m) => mostrar('tablet', 'Perto de você', m.id, m.texto, m.final),
  aoErro: (c) => aviso(textoErroVoz(c)),
  aoEstado: (on) => {
    ouvindo = on;
    $('mic').classList.toggle('on', on);
    $('mic').setAttribute('aria-pressed', on);
    $('mic').querySelector('span').textContent = on ? 'Ouvindo…' : 'Microfone';
    if (on) $('dica').textContent = 'Ouvindo… Pode falar.';
  },
});
if (!voz) $('mic').hidden = true;
else $('mic').onclick = () => { if (ouvindo) voz.parar(); else { aviso(''); voz.comecar({ porFrase: true }); } };

// ---------- entrada ----------
function iniciar() { $('inicio').hidden = true; desenharQR(); conectar(); manterTelaLigada(); }
$('souosni').onclick = () => { localStorage.papel = 'osni'; iniciar(); };
$('souvisita').onclick = () => { location.href = 'falar.html' + (localStorage.salaVisita ? '#' + localStorage.salaVisita : ''); };
$('defeito').onclick = () => { location.href = 'diagnostico.html?v=10#registro'; };
$('sair').onclick = () => { delete localStorage.papel; location.reload(); };
letra(0);
if (localStorage.papel === 'osni') iniciar(); else $('inicio').hidden = false;
