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
function envio() { $('envio').textContent = pendentes.size ? 'Enviando…' : '✓ Apareceu na tela'; }
function enviar(m) {
  const msg = { t: 'fala', quem, nome, ...m };
  if (m.final) { pendentes.set(m.id, msg); envio(); } else $('envio').textContent = '';
  $('previa').textContent = m.texto;
  $('previa').scrollTop = $('previa').scrollHeight;
  if (conectado()) con.send(msg);
}

// ---------- voz ----------
const PARADO = IPHONE ? 'Toque para falar' : 'Segure para falar';
let livre = false, esperando = false;
// Em mãos livres, pausa enquanto o tablet lê em voz alta, para não transcrever a voz dele.
function esperarTablet(on) {
  if (on && livre) { voz.parar(); esperando = true; $('livre').textContent = 'Esperando a leitura em voz alta…'; }
  else if (!on && esperando) { esperando = false; ligarLivre(); }
}
function ligarLivre() { erro(''); livre = true; voz.comecar({ porFrase: true }); }
const voz = criarVoz({
  aoTexto: enviar,
  aoErro: (c) => erro(textoErroVoz(c)),
  aoEstado: (on) => {
    if (!on) livre = false;
    $('segurar').classList.toggle('on', on);
    $('segurar').textContent = on ? 'Espere…' : PARADO;
    $('livre').textContent = livre ? 'Parar mãos livres' : 'Mãos livres';
  },
  aoPronto: () => { $('segurar').textContent = IPHONE ? 'Fale agora' : livre ? 'Fale agora (toque para parar)' : 'Fale agora e solte no fim'; },
});
const b = $('segurar');
b.addEventListener('contextmenu', (e) => e.preventDefault());
// iPhone: o Safari só ouve bem começando de um toque simples, sem abrir o microfone antes, uma fala por vez.
if (IPHONE) {
  b.onclick = () => {
    if (b.classList.contains('on')) voz.parar();
    else { erro(''); voz.comecar({ umaVez: true }); }
  };
} else {
  b.addEventListener('pointerdown', (e) => {
    if (livre) { voz.parar(); return; }
    b.setPointerCapture(e.pointerId); erro(''); voz.comecar();
  });
  for (const ev of ['pointerup', 'pointercancel']) b.addEventListener(ev, () => { if (!livre) voz.parar(); });
}
b.textContent = PARADO;
$('livre').onclick = () => {
  if (livre) voz.parar();
  else if (esperando) { esperando = false; $('livre').textContent = 'Mãos livres'; }
  else ligarLivre();
};
document.addEventListener('visibilitychange', () => { if (document.hidden && voz) { esperando = false; voz.parar(); } });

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
  if (!voz) {
    b.hidden = $('livre').hidden = true;
    erro('Este navegador não reconhece voz. No iPhone use o Safari; no Android, o Chrome. Ou digite abaixo.');
    return;
  }
  if (IPHONE) { $('livre').hidden = true; return; }
  // Pede o microfone agora, para o aviso de permissão não atrapalhar o "segure para falar".
  try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop()); registrar('permissão: ok'); }
  catch (e) { registrar('permissão: negada', e.name); erro(textoErroVoz('not-allowed')); }
};
if (!sala) { $('entrada').hidden = true; $('semsala').hidden = false; }
