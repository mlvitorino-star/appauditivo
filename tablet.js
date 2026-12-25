const $ = (id) => document.getElementById(id);
const CORES = 6; // cores --c0 a --c5 em tema.css
const MAX_FALAS = 300;

// O código da sala é aleatório e fica só neste aparelho; quem tem o link pode entrar.
const novoCodigo = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
let sala = localStorage.sala || (localStorage.sala = novoCodigo());
const link = () => new URL('falar.html', location.href.split(/[?#]/)[0]).href + '#' + sala;

// ---------- leitura em voz alta ----------
let lendoTudo = false, falando = false;
const leitor = criarLeitor({
  aoFalar(el) {
    const antes = document.querySelector('.lendo');
    if (antes && antes !== el) { antes.classList.remove('lendo'); antes.querySelector('button').textContent = 'Ouvir'; antes.querySelector('button').disabled = false; }
    if (el && antes !== el) { el.classList.add('lendo'); el.querySelector('button').textContent = 'Parar'; }
    acertarTrava(el);
    const agora = !!leitor.ocupado(); // enquanto lê, os microfones abertos esperam, para não transcrever a própria voz
    if (agora === falando) return;
    falando = agora;
    if (!falando) for (const l of lidos) if (l.ate === Infinity) l.ate = Date.now(); // parou ou falhou no meio
    acertarMic();
    avisarVoz();
  },
  aoErro(c) {
    if (c !== 'not-allowed') return aviso('A voz falhou (' + c + ').');
    // O navegador só libera o som depois de um toque: no próximo, lê a última fala.
    aviso('Toque na tela para ligar a voz.');
    document.addEventListener('pointerup', () => {
      aviso('');
      const ultima = [...falas.children].filter((el) => !el.hidden).pop();
      if (lendoTudo && ultima?.texto && !leitor.ocupado()) lerFala(ultima.texto, ultima);
    }, { once: true });
  },
});
function avisarVoz() { for (const c of conexoes.keys()) if (c.open) c.send({ t: 'lendo', on: falando }); }
// Um convidado pode travar a voz: daqui não dá para desligar nem parar a leitura, até um convidado soltar.
// Se todos saírem e ninguém voltar em 10 minutos, solta sozinha, para ele não ficar preso.
let vozTravada = false, semNinguem = 0;
function acertarTrava(el = document.querySelector('.lendo')) {
  $('jali').disabled = !el || vozTravada;
  if (el) el.querySelector('button').disabled = vozTravada;
}
function travarVoz(on) {
  vozTravada = on; semNinguem = 0;
  registrar('voz ' + (on ? 'travada' : 'destravada'));
  acertarTrava();
  if (on && !lendoTudo) ligarVoz(true); else lerTudo(lendoTudo);
}
setInterval(() => {
  if (!vozTravada || conexoes.size) { semNinguem = 0; return; }
  semNinguem = semNinguem || Date.now();
  if (Date.now() - semNinguem > 600000) travarVoz(false);
}, 10000);
function lerTudo(on) {
  lendoTudo = on;
  if (!on && vozTravada) { vozTravada = false; acertarTrava(); }
  localStorage.lerTudo = on ? '1' : '';
  $('ler').classList.toggle('cheio', on);
  $('ler').setAttribute('aria-pressed', on);
  $('ler').querySelector('span').textContent = vozTravada ? 'Voz travada' : on ? 'Voz ligada' : 'Voz';
  for (const c of conexoes.keys()) contarVoz(c);
}
// A caixinha "Ler em voz alta" dos convidados mostra e muda o mesmo botão Voz daqui.
function contarVoz(c) { if (c.open) c.send({ t: 'voz', on: leitor ? lendoTudo : null, trava: vozTravada }); }
function ligarVoz(on) {
  aviso(''); lerTudo(on);
  if (!$('calibrar').hidden) return; // não atropela o teste de voz
  if (on) leitor.ler('Voz ligada.'); else leitor.parar();
}
if (!leitor) $('jali').hidden = $('ler').hidden = $('ajustar').hidden = $('calibrarvoz').hidden = $('compararvoz').hidden = $('verguardadas').hidden = true;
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
  $('ler').onclick = () => { if (!vozTravada) ligarVoz(!lendoTudo); };
  $('ajustar').onclick = () => { guardarVoz(false); listar(); $('opcoes').hidden = true; $('ajuste').hidden = false; };
  $('pronto').onclick = () => { leitor.parar(); guardarVoz(false); $('ajuste').hidden = true; };
  $('testar').onclick = exemplo;
  $('qualvoz').onchange = () => { leitor.cfg.voz = $('qualvoz').value; mostrarCfg(); exemplo(); };
  for (const k of ['tom', 'vel', 'pausa']) {
    $(k).oninput = () => { leitor.cfg[k] = Number($(k).value); mostrarCfg(); };
    $(k).onchange = exemplo;
  }
  // ---------- vozes guardadas ----------
  // As que a pessoa guarda no fim do teste e, sozinhas, as em uso antes de qualquer troca, para sempre dar para voltar. Só neste aparelho.
  const MAX_SOZINHAS = 8;
  let guardadas = [];
  try { guardadas = JSON.parse(localStorage.vozesGuardadas || '[]'); } catch {}
  const mesma = (a, b) => ['voz', 'tom', 'vel', 'pausa'].every((k) => a[k] === b[k]);
  const quando = (ms) => {
    const d = new Date(ms);
    return d.toLocaleDateString('pt-BR') + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  };
  function guardarVoz(pedida, nota) {
    const { voz, tom, vel, pausa } = leitor.cfg, nova = { voz, tom, vel, pausa, hora: Date.now(), pedida };
    const igual = guardadas.find((g) => mesma(g, nova));
    if (igual && !pedida) return; // já dá para voltar a ela
    nova.nota = nota || igual?.nota;
    guardadas = [nova, ...guardadas.filter((g) => g !== igual)];
    let sozinhas = 0;
    guardadas = guardadas.filter((g) => g.pedida || ++sozinhas <= MAX_SOZINHAS); // as pedidas nunca somem
    localStorage.vozesGuardadas = JSON.stringify(guardadas);
    anotarTeste((pedida ? 'guardou' : 'guardou sozinho') + ' nas vozes anteriores: tom' + tom + ' vel' + vel + ' pausa' + pausa);
  }
  // Vozes guardadas antes de existir a nota: procura o acerto no registro dos testes.
  function notaDoRegistro(g) {
    for (const linha of [...testes].reverse()) {
      const [, letra, ajuste] = linha.match(/\| ficou ([A-H]) = V\d+ (.*)$/) || [];
      if (!ajuste || !(ajuste + ' ').startsWith('tom' + g.tom + ' vel' + g.vel + ' ')) continue;
      const [, ok, n] = linha.match('Voz ' + letra + ': acertou (\\d+) de (\\d+)') || [];
      if (Number(n)) return { ok: Number(ok), n: Number(n) };
    }
  }
  const acerto = (g) => g.nota ? 'Acertou ' + Math.round(100 * g.nota.ok / g.nota.n) + '% (' + g.nota.ok + ' de ' + g.nota.n + ' frases)' : 'Sem teste de acerto';
  const jeito = (g) => 'Voz ' + (g.tom < 0.9 ? 'grave' : g.tom > 1.2 ? 'aguda' : 'normal') + ', velocidade ' + Math.round(g.vel * 100) + '%';
  function listarGuardadas() {
    $('listavozes').replaceChildren(...guardadas.map((g) => {
      const item = document.createElement('div'), titulo = document.createElement('b'), texto = document.createElement('p'), pontos = document.createElement('p');
      pontos.className = 'acerto'; pontos.textContent = acerto(g);
      const botoes = document.createElement('div'), ouvir = document.createElement('button'), usar = document.createElement('button');
      const emUso = mesma(g, leitor.cfg);
      item.className = 'guardada'; botoes.className = 'grade';
      titulo.textContent = (g.pedida ? '★ ' : '') + 'Voz de ' + quando(g.hora);
      texto.textContent = jeito(g) + (g.pedida ? '' : '. Guardada automaticamente.');
      ouvir.textContent = 'Ouvir';
      ouvir.onclick = () => { leitor.parar(); leitor.ler(EXEMPLO, null, { cfg: g }); };
      usar.textContent = emUso ? '✓ Em uso' : 'Voltar para esta'; usar.className = 'cheio'; usar.disabled = emUso;
      usar.onclick = () => {
        guardarVoz(false);
        const { voz, tom, vel, pausa } = g;
        Object.assign(leitor.cfg, { voz, tom, vel, pausa });
        listar(); mostrarCfg(); listarGuardadas(); lerTudo(true);
        anotarTeste('voltou para a voz de ' + quando(g.hora) + ': tom' + tom + ' vel' + vel + ' pausa' + pausa);
        leitor.parar(); leitor.ler('Pronto. Esta é a sua voz de novo.');
      };
      botoes.append(ouvir, usar); item.append(titulo, pontos, texto, botoes);
      return item;
    }));
  }
  guardarVoz(!guardadas.length); // a voz em uso ao abrir o app entra na lista
  for (const g of guardadas) g.nota = g.nota || notaDoRegistro(g);
  localStorage.vozesGuardadas = JSON.stringify(guardadas);
  $('verguardadas').onclick = () => { listarGuardadas(); $('opcoes').hidden = true; $('guardadas').hidden = false; };
  $('fecharguardadas').onclick = () => { leitor.parar(); $('guardadas').hidden = true; };

  const calibragem = criarCalibragem({
    leitor,
    aoTerminar(r, nota) { guardarVoz(false); Object.assign(leitor.cfg, r); guardarVoz(true, nota); listar(); mostrarCfg(); $('ajuste').hidden = true; lerTudo(true); leitor.ler('Voz guardada.'); },
  });
  $('calibra').onclick = () => { guardarVoz(false); calibragem.comecar(); };
  $('compararvoz').onclick = () => { $('opcoes').hidden = true; calibragem.comparar(); };
  $('calibrarvoz').onclick = () => { guardarVoz(false); $('opcoes').hidden = true; calibragem.comecar(); };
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
let mexeu = 0; // só para de acompanhar a conversa quando alguém rola com o dedo
for (const ev of ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'wheel', 'keydown']) falas.addEventListener(ev, () => { mexeu = Date.now(); }, { passive: true });
falas.addEventListener('scroll', () => {
  const m = falas.clientWidth + 'x' + falas.clientHeight; // girar o tablet também rola a tela; não conta como toque
  if (m !== medida) { medida = m; if (seguindo) { descer(); return; } }
  const noFim = falas.scrollHeight - falas.scrollTop - falas.clientHeight < 80;
  if (!noFim && seguindo && Date.now() - mexeu > 2500) { descer(); return; } // ninguém rolou: foi a própria tela que mudou
  seguindo = noFim;
  $('agora').hidden = seguindo;
});
// "Já li": para a leitura desta mensagem. Um toque duplo não pode pular também a seguinte.
let pulou = 0;
$('jali').onclick = () => { if (Date.now() - pulou < 700) return; pulou = Date.now(); registrar('leitura interrompida'); leitor.pular(); };
$('agora').onclick = () => { seguindo = true; descer(); };
new ResizeObserver(() => { medida = falas.clientWidth + 'x' + falas.clientHeight; if (seguindo) descer(); }).observe(falas);

// A conversa das últimas 24 horas fica guardada só neste aparelho, para não sumir se a página recarregar.
const DIA = 24 * 3600 * 1000;
let restaurando = false;
function guardarConversa() {
  const lista = [...elementos.values()].filter((el) => el.dataset.final && el.dados).slice(-MAX_FALAS).map((el) => el.dados);
  try { localStorage.conversa = JSON.stringify(lista); } catch { try { localStorage.conversa = JSON.stringify(lista.slice(-50)); } catch {} }
}
function restaurarConversa() {
  let lista = [];
  try { lista = JSON.parse(localStorage.conversa || '[]').filter((d) => Date.now() - d.hora < DIA); } catch {}
  restaurando = true;
  for (const d of lista) mostrar(d.quem, d.nome, d.id, d.texto, true, d.hora);
  restaurando = false;
}
// Toda mensagem que chega de um celular avisa: pisca em amarelo, vibra, apita e acende a lanterna (ver avisos.js).
function chamarAtencao(el, semBip) {
  if (!restaurando) avisarChegada(el, semBip); // restaurando: conversa antiga, ao abrir o app
}

function escrever(el, texto) {
  el.texto = texto;
  el.querySelector('p').replaceChildren(...texto.split(/\n+/).map((t) => {
    const s = document.createElement('span'); s.textContent = t; return s;
  }));
}
// Quem falou avisou depois que a última frase era pergunta: corrige só na tela, sem ler a mesma frase de novo.
function virarPergunta(quem, id) {
  const el = elementos.get(quem + ':' + id);
  if (!el?.dados || /\?$/.test(el.texto)) return;
  escrever(el, comoPergunta(el.texto));
  el.dados.texto = el.texto;
  guardarConversa();
  registrar('virou pergunta');
}
// Eco: um microfone aberto ouve o tablet lendo e devolve a frase como mensagem nova, que seria lida de novo, sem fim.
// É eco se a fala começou durante a leitura (ou logo depois) e a mensagem inteira é igual à que o tablet leu (fora pontuação e maiúsculas).
let lidos = [];
const soPalavras = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g) || [];
function lerFala(texto, el) {
  const lido = { palavras: soPalavras(texto), pedida: Date.now(), de: Infinity, ate: Infinity };
  lidos = [...lidos.slice(-9), lido];
  leitor.ler(texto, el, { inicio: () => { lido.de = Date.now(); }, fim: () => { lido.ate = Date.now(); } });
}
function ehEco(texto, comecou) {
  const dito = soPalavras(texto).join(' ');
  return !!dito && lidos.some((l) => comecou >= l.de && comecou <= l.ate + 2500 && l.palavras.join(' ') === dito);
}
// Mensagem 100% igual a uma lida há pouco (ou ainda na fila): o ditado do iPhone às vezes devolve o texto antigo.
// Com 3 palavras ou mais, é descartada. "Sim", "não" e "tá bom" podem responder a outra pergunta: aparecem, só não são lidas de novo logo em seguida.
function repetida(texto, comecou) {
  const dito = soPalavras(texto), prazo = dito.length > 2 ? 30000 : 10000;
  return !!dito.length && lidos.some((l) => comecou >= l.pedida && comecou <= l.ate + prazo && l.palavras.join(' ') === dito.join(' '));
}
// Eco parcial ou ouvido errado passa pela regra acima. Para não virar ciclo, depois de duas quase repetições seguidas só mostra, sem ler.
let quaseEcos = 0;
function podeLer(texto, comecou) {
  const dito = soPalavras(texto), lidas = lidos.filter((l) => comecou >= l.de && comecou <= l.ate + 2500).flatMap((l) => l.palavras);
  const quase = dito.length > 2 && dito.filter((p) => lidas.includes(p)).length / dito.length >= 0.6;
  quaseEcos = quase ? quaseEcos + 1 : 0;
  if (quaseEcos > 2) registrar('quase eco: mostrou sem ler');
  return quaseEcos <= 2;
}
function mostrar(quem, nome, id, texto, final, hora = Date.now(), versao = VERSAO, pergunta = false, semBip = false) {
  const chave = quem + ':' + id;
  let el = elementos.get(chave);
  if (!el) {
    el = document.createElement('article');
    const topo = document.createElement('header'), ouvir = document.createElement('button');
    ouvir.textContent = 'Ouvir';
    ouvir.hidden = !leitor;
    ouvir.onclick = () => {
      const lendo = el.classList.contains('lendo');
      if (lendo) return leitor.pular();
      if (!vozTravada) leitor.parar(); // travada: não corta a leitura atual, entra na fila
      lerFala(el.texto, el);
    };
    const inicial = document.createElement('span');
    inicial.className = 'inicial'; inicial.setAttribute('aria-hidden', 'true');
    inicial.textContent = ([...nome][0] || '?').toUpperCase();
    const quando = document.createElement('time');
    quando.textContent = new Date(hora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const autor = document.createElement('div');
    autor.className = 'autor'; autor.append(document.createElement('b'), quando);
    topo.append(inicial, autor, ouvir);
    $('vazio').hidden = true; falas.hidden = false;
    el.append(topo, document.createElement('p'));
    el.style.setProperty('--cor', corDe(quem));
    elementos.set(chave, el); el.comecou = Date.now();
    falas.append(el);
    if (quem !== 'tablet') chamarAtencao(el, semBip);
    if (elementos.size > MAX_FALAS) {
      const [k, velho] = elementos.entries().next().value;
      velho.remove(); elementos.delete(k);
    }
  }
  if (el.dataset.final) return;
  if (final) { el.dataset.final = '1'; const cru = texto; texto = pontuar(texto); if (!restaurando) registrar('chegou de v' + versao, resumoPausas(cru) + ' => ' + resumoPausas(texto)); } else texto = pontuarParcial(texto);
  if (pergunta) texto = comoPergunta(texto);
  el.classList.add('fala'); el.classList.toggle('parcial', !final);
  el.querySelector('b').textContent = nome;
  escrever(el, texto);
  el.hidden = !restaurando && ehEco(texto, el.comecou);
  if (final && el.hidden) { registrar('eco ignorado', soPalavras(texto).length + ' palavras, de ' + (quem === 'tablet' ? 'este aparelho' : 'um celular')); return; }
  const igual = final && !restaurando && repetida(texto, el.comecou), palavras = igual && soPalavras(texto).length;
  if (igual) registrar('repetida 100% igual', palavras + ' palavras, ' + (palavras > 2 ? 'descartada' : 'mostrou sem ler'));
  if (palavras > 2) { el.hidden = true; return; }
  if (seguindo) descer();
  if (!final) return;
  el.dados = { quem, nome, id, texto, hora };
  if (restaurando) return;
  guardarConversa();
  if (lendoTudo && $('calibrar').hidden && !igual && podeLer(texto, el.comecou)) { const falta = bipAte - Date.now(); if (falta > 0) setTimeout(() => lerFala(texto, el), falta); else lerFala(texto, el); }
}

// ---------- conexão com os celulares ----------
const conexoes = new Map();
let peer, geracao = 0, ocupada = 0;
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
  p.on('open', () => { if (g === geracao) { ocupada = 0; aviso(''); estado(); } });
  p.on('disconnected', () => {
    if (g !== geracao) return;
    estado();
    setTimeout(() => { if (g === geracao && !p.destroyed && p.disconnected) p.reconnect(); }, 3000);
  });
  p.on('error', (e) => {
    registrar('conexão: erro', e.type);
    if (g !== geracao) return;
    if (e.type === 'unavailable-id') { // logo depois de recarregar é normal: o código antigo demora a ser liberado
      if (++ocupada > 3) aviso('Esta tela já está aberta em outra aba. Feche a outra. Tentando de novo…'); denovo(5000); }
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
      if (m.t === 'oi') { $('convite').hidden = true; c.send({ t: 'lendo', on: falando }); contarVoz(c); }
      if (m.t === 'voz') {
        if (leitor && !!m.on !== lendoTudo) { registrar('voz ' + (m.on ? 'ligada' : 'desligada') + ' por um convidado'); ligarVoz(!!m.on); } else contarVoz(c);
      }
      if (m.t === 'trava') { if (leitor && !!m.on !== vozTravada) travarVoz(!!m.on); else contarVoz(c); }
      if (m.t === 'ping') c.send({ t: 'pong', on: falando });
      if (m.t === 'chamar') bipDeChamada().then((como) => c.send({ t: 'chamou', como }));
      if (m.t === 'pergunta') virarPergunta(String(m.quem).slice(0, 40), String(m.id).slice(0, 40));
      if (m.t === 'fala') {
        mostrar(String(m.quem).slice(0, 40), nome, String(m.id).slice(0, 40), String(m.texto || '').slice(0, 20000), !!m.final, undefined, Number(m.v) || 'antiga', !!m.p, !!m.sb);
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
$('abrirgerais').onclick = () => { mostrarAvisos(); $('opcoes').hidden = true; $('gerais').hidden = false; };
$('fechargerais').onclick = () => { $('gerais').hidden = true; };
iniciarAvisos();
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
  delete localStorage.conversa;
  falas.hidden = true; $('vazio').hidden = false; $('opcoes').hidden = true;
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

// O botão mostra só a escolha de quem usa (ligado ou desligado). Se está ouvindo agora ou em pausa, por causa da
// leitura em voz alta, aparece no alto da tela, para o botão não ficar piscando.
let micLigado = false, ouvindo = false;
function acertarMic() {
  if (!voz) return;
  const deve = micLigado && !falando;
  if (deve && !ouvindo) voz.comecar({ porFrase: true }); else if (!deve && ouvindo) voz.parar();
  $('mic').classList.toggle('on', micLigado);
  $('mic').setAttribute('aria-pressed', micLigado);
  $('mic').querySelector('span').textContent = micLigado ? 'Mic ligado' : 'Microfone'; // curto, para caber no celular
  $('escuta').hidden = !micLigado;
  $('escuta').classList.toggle('on', ouvindo);
  $('escuta').querySelector('span').textContent = ouvindo ? 'Ouvindo aqui' : 'Em pausa';
  $('dica').textContent = micLigado ? 'Microfone ligado. Pode falar.' : 'Ou toque em Microfone e aponte o aparelho para quem vai falar.';
}
const voz = criarVoz({
  aoTexto: (m) => mostrar('tablet', 'Perto de você', m.id, m.texto, m.final),
  aoErro: (c) => { micLigado = false; aviso(textoErroVoz(c)); }, // logo depois vem aoEstado(false), que acerta o botão
  aoEstado: (on) => { ouvindo = on; acertarMic(); },
});
if (!voz) $('mic').hidden = true;
else $('mic').onclick = () => { micLigado = !micLigado; if (micLigado) aviso(''); acertarMic(); };

// ---------- botão voltar do aparelho: fecha o painel aberto em vez de sair do app ----------
const paineis = ['opcoes', 'convite', 'ajuste', 'calibrar', 'guardadas', 'gerais'].map($);
const algumAberto = () => paineis.some((p) => !p.hidden);
const vigia = new MutationObserver(() => {
  if (algumAberto()) { if (!history.state?.painel) history.pushState({ painel: true }, ''); }
  else if (history.state?.painel) history.back();
});
for (const p of paineis) vigia.observe(p, { attributes: true, attributeFilter: ['hidden'] });
addEventListener('popstate', () => {
  if (!$('calibrar').hidden) $('csair').click();
  if (!$('ajuste').hidden || !$('guardadas').hidden) leitor?.parar();
  for (const p of paineis) p.hidden = true;
});
if (history.state?.painel) history.replaceState(null, '');

// ---------- internet ----------
const SEM_REDE = 'Sem internet. Verifique o Wi-Fi.';
addEventListener('offline', () => aviso(SEM_REDE));
addEventListener('online', () => { if ($('aviso').textContent === SEM_REDE) aviso(''); if (localStorage.papel === 'osni') conectar(); });

// ---------- entrada ----------
function iniciar() {
  $('inicio').hidden = true;
  restaurarConversa(); desenharQR(); conectar(); manterTelaLigada();
  if (leitor && localStorage.lerTudo) lerTudo(true);
  if (!navigator.onLine) aviso(SEM_REDE);
  navigator.storage?.persist?.().catch(() => {}); // pede ao navegador para não apagar os ajustes
}
$('souosni').onclick = () => { localStorage.papel = 'osni'; iniciar(); };
$('souvisita').onclick = () => { location.href = 'falar.html' + (localStorage.salaVisita ? '#' + localStorage.salaVisita : ''); };
$('defeito').onclick = () => { location.href = 'diagnostico.html?v=57#registro'; };
$('sair').onclick = () => { if (!confirm('Trocar quem usa este aparelho?')) return; delete localStorage.papel; location.reload(); };
letra(0);
if (localStorage.papel === 'osni') iniciar(); else $('inicio').hidden = false;
