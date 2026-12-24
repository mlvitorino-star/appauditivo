const $ = (id) => document.getElementById(id);
const sala = location.hash.slice(1);
const quem = localStorage.quem || (localStorage.quem = Math.random().toString(36).slice(2, 12));
let nome = localStorage.nome || '';
$('nome').value = nome;
const erro = (t) => { $('erro').textContent = t; $('erro').hidden = !t; };

// ---------- conexão com o tablet ----------
let peer, con, visto = 0, tentativa = 0, abrindo = 0;
const pendentes = new Map(); // falas finais ainda não confirmadas pelo tablet
const conectado = () => !!(con && con.open);
function estado() {
  $('estado').textContent = conectado() ? 'Conectado como ' + nome : 'Conectando à outra tela…';
  $('estado').className = conectado() ? 'ok' : '';
}
function conectar() {
  const t = ++tentativa;
  abrindo = Date.now();
  if (peer) peer.destroy();
  con = null; estado();
  const p = peer = new Peer();
  registrar('conexão: tentativa', t);
  p.on('error', (e) => registrar('conexão: erro', e.type));
  p.on('open', () => {
    if (t !== tentativa) return;
    const c = con = p.connect('legenda-' + sala, { reliable: true });
    c.on('open', () => {
      if (t !== tentativa) return;
      registrar('conexão: pronta');
      visto = Date.now(); estado();
      c.send({ t: 'oi', nome });
      for (const m of pendentes.values()) c.send(m);
    });
    c.on('data', (m) => {
      visto = Date.now();
      if (m?.t === 'ok') { pendentes.delete(m.id); envio(); }
      if (m?.t === 'lendo' || m?.t === 'pong') esperarTablet(!!m.on);
      if (m?.t === 'repete') {
        $('repete').hidden = false;
        navigator.vibrate?.([200, 100, 200]);
        clearTimeout(conectar.r);
        conectar.r = setTimeout(() => { $('repete').hidden = true; }, 6000);
      }
    });
    c.on('close', () => { if (t === tentativa) { con = null; estado(); esperarTablet(false); } });
  });
}
setInterval(() => {
  if (!peer) return;
  if (conectado() && Date.now() - visto < 15000) con.send({ t: 'ping', nome });
  else if (Date.now() - abrindo > 12000) conectar();
}, 4000);
// Botão "pergunta": a entonação não chega ao app, então quem fala avisa. Vale antes, durante ou logo depois da fala.
let pergunta = false, falando = false, ultimaFala = null, prazo = 0, parcial = null, tocouPergunta = 0;
function rotuloPergunta() {
  $('pergunta').querySelector('b').textContent = pergunta ? '✓ Vai como pergunta' : falando ? 'Isto é uma pergunta' : ultimaFala ? 'A última foi pergunta' : 'Vou fazer uma pergunta';
  $('pergunta').querySelector('small').textContent = pergunta ? 'Toque de novo para desfazer' : 'Se for pergunta, toque aqui para ajudar o app';
  $('pergunta').classList.toggle('cheio', pergunta);
  $('pergunta').setAttribute('aria-pressed', pergunta);
}
// Reage ao encostar, e não ao soltar: com outro dedo segurando "falar", o Android não avisa o clique.
// O preventDefault mantém o teclado do iPhone aberto. Nada aqui pode interromper a fala.
let mouse = false;
for (const ev of ['mousedown', 'touchstart']) $('pergunta').addEventListener(ev, (e) => e.preventDefault(), { passive: false });
$('pergunta').addEventListener('pointerdown', (e) => { mouse = e.pointerType === 'mouse'; marcarPergunta(); });
$('pergunta').onclick = () => { if (mouse) mouse = false; else marcarPergunta(); }; // teclado e leitor de tela
function marcarPergunta() {
  tocouPergunta = Date.now();
  if (soltando) travar();
  if (!pergunta && !falando && ultimaFala) {
    const { id, texto } = ultimaFala, espera = pendentes.get(id);
    ultimaFala = null;
    if (espera) espera.p = true;
    if (conectado()) con.send({ t: 'pergunta', quem, nome, id });
    $('previa').textContent = comoPergunta(texto);
    registrar('pergunta: corrigiu a última');
  } else { pergunta = !pergunta; registrar('pergunta: ' + (pergunta ? 'ligou' : 'desligou')); if (falando && parcial) enviar(parcial); }
  rotuloPergunta();
}
function envio() { $('envio').textContent = pendentes.size ? 'Enviando…' : '✓ Apareceu na tela'; }
function enviar(m) {
  const p = pergunta, msg = { t: 'fala', quem, nome, v: VERSAO, p, ...m };
  if (m.final) { pendentes.set(m.id, msg); envio(); } else $('envio').textContent = '';
  const texto = (m.final ? pontuar : pontuarParcial)(m.texto); // como aparece para o Osni
  $('previa').textContent = p ? comoPergunta(texto) : texto;
  falando = !m.final; parcial = m;
  if (m.final) { ultimaFala = p ? null : { id: m.id, texto }; pergunta = false; clearTimeout(prazo); prazo = setTimeout(() => { ultimaFala = null; rotuloPergunta(); }, 15000); }
  rotuloPergunta();
  $('previa').scrollTop = $('previa').scrollHeight;
  if (conectado()) con.send(msg);
}

// ---------- voz ----------
const PARADO = 'Segure para falar';
let direto = null; // fala direta no iPhone, ver abaixo
let livre = false, esperando = false;
// Quem segura para falar e tira o dedo para tocar em "pergunta" continua sendo ouvido: a fala só para um pouco
// depois de soltar e, se tocou em "pergunta" nesse meio tempo, segue até 3 s de silêncio ou um toque no botão.
let soltando = 0, travado = 0;
function travar() {
  clearTimeout(soltando); soltando = 0;
  clearTimeout(travado); travado = setTimeout(() => voz.parar(), 3000);
  $('segurar').textContent = 'Continue falando (toque para parar)';
}
function soltou() { clearTimeout(soltando); soltando = setTimeout(() => { soltando = 0; voz.parar(); }, 700); }
// Em mãos livres, pausa enquanto o tablet lê em voz alta, para não transcrever a voz dele.
function esperarTablet(on) {
  if (direto) { direto.ignorar = on; return; }
  if (on && livre) { voz.parar(); esperando = true; $('livre').textContent = 'Esperando a leitura em voz alta…'; }
  else if (!on && esperando) { esperando = false; ligarLivre(); }
}
function ligarLivre() { erro(''); livre = true; voz.comecar({ porFrase: true }); }
const voz = criarVoz({
  aoTexto: (m) => { enviar(m); if (travado && !m.final) travar(); },
  aoErro: (c) => { falando = false; rotuloPergunta(); erro(textoErroVoz(c)); },
  aoEstado: (on) => {
    if (!on) { livre = false; clearTimeout(soltando); clearTimeout(travado); soltando = travado = 0; }
    else if (!livre) { ultimaFala = parcial = null; falando = true; rotuloPergunta(); } // o botão passa a valer para esta fala
    $('segurar').classList.toggle('on', on);
    $('segurar').textContent = on ? 'Espere…' : PARADO;
    $('livre').textContent = livre ? 'Parar mãos livres' : 'Mãos livres';
  },
  aoPronto: () => { if (!travado) $('segurar').textContent = livre ? 'Fale agora (toque para parar)' : 'Fale agora e solte no fim'; },
});
const b = $('segurar');
b.addEventListener('contextmenu', (e) => e.preventDefault());
b.addEventListener('pointerdown', (e) => {
  if (livre || travado) { voz.parar(); return; }
  clearTimeout(soltando); soltando = 0;
  b.setPointerCapture(e.pointerId); erro(''); voz.comecar();
});
for (const ev of ['pointerup', 'pointercancel']) b.addEventListener(ev, (e) => {
  if (livre || travado || !$('segurar').classList.contains('on')) return;
  soltou();
  if (ev === 'pointerup' && document.elementFromPoint(e.clientX, e.clientY)?.closest('#pergunta')) marcarPergunta(); // deslizou o dedo até lá
});
$('livre').onclick = () => {
  if (soltando || travado) voz.parar();
  if (livre) voz.parar();
  else if (esperando) { esperando = false; $('livre').textContent = 'Mãos livres'; }
  else ligarLivre();
};
document.addEventListener('visibilitychange', () => { if (document.hidden && voz) { esperando = false; voz.parar(); } });

// ---------- iPhone: ditado do teclado ----------
// O reconhecimento de voz do Safari funciona uma vez e depois só ouve silêncio; o ditado do teclado não passa por ele.
// Não apaga a caixa enquanto o teclado está aberto, para não atrapalhar o ditado: guarda até onde já foi enviado.
const PAUSA = 3000;
let enviado = 0, idFala = null, relogio = 0;
const novo = () => $('fala').value.slice(enviado).trim();
// O ditado não avisa as pausas: um intervalo sem palavras novas vira quebra de linha.
// Conta palavras, e não letras, porque o ditado corrige o texto que já escreveu.
const RESPIRO = 1800, SOPRO = 800; // pausa longa: linha nova; curta: vírgula (ver pontuar.js)
let cortes = new Map(), palavras = 0, ultima = 0, tamanho = 0;
function notarPausa() {
  const n = novo() ? novo().split(/\s+/).length : 0, total = $('fala').value.length;
  const ditado = total - tamanho > 1; // digitando à mão entra uma letra por vez
  if (n > palavras) {
    const parou = Date.now() - ultima;
    if (palavras && ditado && parou > SOPRO) cortes.set(palavras, parou > RESPIRO ? '\n' : '\t');
    ultima = Date.now();
  }
  palavras = n; tamanho = total;
  for (const c of cortes.keys()) if (c >= n) cortes.delete(c);
}
const comPausas = () => cortes.size ? novo().split(/\s+/).map((w, i) => (i ? (cortes.get(i) || ' ') : '') + w).join('') : novo();
function mudouFala() {
  const total = $('fala').value.length;
  if (total < enviado) enviado = total; // a pessoa apagou o que já tinha ido
  clearTimeout(relogio);
  notarPausa();
  if (!novo() && !idFala) return;
  if (!idFala) { idFala = 't' + Date.now().toString(36); registrar('ditado: começou'); }
  if (novo()) enviar({ id: idFala, texto: comPausas(), final: false });
  relogio = setTimeout(fecharFala, PAUSA);
}
function fecharFala() {
  clearTimeout(relogio);
  const texto = comPausas();
  if (texto) { enviar({ id: idFala || 't' + Date.now().toString(36), texto, final: true }); registrar('ditado: enviado', resumoPausas(texto)); }
  if (texto) idFala = null;
  enviado = $('fala').value.length;
  cortes = new Map(); palavras = 0;
}
function limparFala() { fecharFala(); $('fala').value = ''; enviado = tamanho = 0; }
function usarDitado() {
  for (const id of ['segurar', 'livre', 'digitar']) $(id).hidden = true;
  $('ditado').after($('pergunta')); // perto da caixa, para não ficar atrás do teclado
  $('defeito').textContent = 'Ver e mandar o registro'; $('defeito').href += '#registro';
  $('ditado').hidden = $('pronto').hidden = false;
  $('fala').oninput = mudouFala;
  $('fala').onblur = () => {
    if (Date.now() - tocouPergunta < 600) setTimeout(() => $('fala').focus()); // foi o toque em "pergunta": a fala continua
    else limparFala();
  };
  $('pronto').onclick = () => setTimeout(() => (direto ? fecharFala() : limparFala()), 800); // a última palavra ainda pode estar chegando
  if (window.webkitSpeechRecognition) { $('direto').hidden = false; $('direto').onclick = () => (direto ? pararDireto() : falarDireto()); }
}

// ---------- iPhone: fala direta, em teste ----------
// No Safari, a primeira sessão de reconhecimento ouve bem e as seguintes só ouvem silêncio. Por isso abre uma só,
// contínua, e a mantém aberta. O texto passa pela mesma caixa do ditado, que já separa pausas e mensagens.
function falarDireto() {
  erro(''); limparFala(); $('fala').blur();
  const eu = direto = { ignorar: false, sessoes: 0, ouviu: false };
  $('direto').textContent = 'Abrindo o microfone…'; $('direto').classList.add('cheio'); $('ditado').hidden = true;
  const sessao = () => {
    const rec = eu.rec = new webkitSpeechRecognition(), base = $('fala').value ? $('fala').value + ' ' : '';
    let ouviuNesta = false;
    eu.sessoes++;
    rec.lang = 'pt-BR'; rec.interimResults = true; rec.continuous = true;
    vigiarVoz(rec, 'direto' + eu.sessoes);
    rec.onaudiostart = () => {
      if (direto !== eu) return;
      $('direto').textContent = 'Ouvindo… Toque para parar';
      clearTimeout(eu.vigia);
      eu.vigia = setTimeout(() => { if (direto === eu && !ouviuNesta && !eu.ignorar) surdo(); }, 12000);
    };
    rec.onresult = (e) => {
      if (direto !== eu) return;
      ouviuNesta = eu.ouviu = true;
      $('fala').value = base + Array.from(e.results, (r) => r[0].transcript).join(' ').replace(/\s+/g, ' ').trim();
      mudouFala(); // se for só a voz do tablet lendo, o tablet reconhece e ignora
    };
    rec.onerror = (e) => { if (direto === eu && e.error === 'not-allowed') { pararDireto(); erro(textoErroVoz('not-allowed')); } };
    rec.onend = () => {
      if (direto !== eu) return;
      if (!ouviuNesta) return surdo();
      setTimeout(() => { if (direto === eu) sessao(); }, 200);
    };
    try { rec.start(); } catch (e) { registrar('direto: start falhou', e.name); surdo(); }
  };
  const surdo = () => {
    registrar('direto: sem som', 'sessão ' + eu.sessoes + ', já tinha ouvido: ' + eu.ouviu);
    pararDireto();
    erro('O Safari parou de ouvir. Use o microfone do teclado, ou feche o Safari por completo e abra de novo.');
  };
  registrar('direto: começar');
  sessao();
}
function pararDireto() {
  const eu = direto;
  if (!eu) return;
  registrar('direto: parar');
  fecharFala(); direto = null; clearTimeout(eu.vigia);
  try { eu.rec.stop(); } catch {}
  $('fala').value = ''; enviado = tamanho = 0;
  $('ditado').hidden = false; $('direto').classList.remove('cheio'); $('direto').textContent = 'Falar sem o teclado (teste)';
}
document.addEventListener('visibilitychange', () => { if (document.hidden) pararDireto(); });

addEventListener('offline', () => erro('Sem internet. O que você falar será enviado quando voltar.'));
addEventListener('online', () => { erro(''); if (peer) conectar(); });

$('digitar').onsubmit = (e) => {
  e.preventDefault();
  const texto = $('texto').value.trim();
  if (!texto) return;
  enviar({ id: 'd' + Date.now().toString(36), texto, final: true });
  $('texto').value = '';
};

$('entrada').onsubmit = async (e) => {
  e.preventDefault();
  nome = $('nome').value.trim();
  if (!nome) return;
  localStorage.nome = nome;
  localStorage.salaVisita = sala; // para voltar sem ler o QR code de novo
  $('entrada').hidden = true; $('conversa').hidden = false;
  conectar(); manterTelaLigada();
  if (IPHONE) { usarDitado(); return; }
  if (!voz) {
    b.hidden = $('livre').hidden = true;
    erro('Este navegador não reconhece voz. Use o Chrome ou digite abaixo.');
    return;
  }
  // Pede o microfone agora, para o aviso de permissão não atrapalhar o "segure para falar".
  try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop()); registrar('permissão: ok'); }
  catch (e) { registrar('permissão: negada', e.name); erro(textoErroVoz('not-allowed')); }
};
if (!sala) { $('entrada').hidden = true; $('semsala').hidden = false; }
