const $ = (id) => document.getElementById(id);
const sala = location.hash.slice(1);
const quem = localStorage.quem || (localStorage.quem = Math.random().toString(36).slice(2, 12));
let nome = localStorage.nome || '';
$('nome').value = nome;
const erro = (t) => { $('erro').textContent = t; $('erro').hidden = !t; };

// ---------- conexão com o tablet ----------
let peer, con, visto = 0, tentativa = 0;
let refazer = 0, lentas = 0, motivo = '', falhou = false; // refazer: hora de tentar de novo; lentas: tentativas que passaram do tempo sem dizer por quê
const pendentes = new Map(); // falas finais ainda não confirmadas pelo tablet
const conectado = () => !!(con && con.open);
function estado() {
  $('estado').textContent = conectado() ? 'Conectado como ' + nome : 'Conectando à outra tela…';
  $('estado').className = conectado() ? 'ok' : '';
  $('motivo').textContent = motivo; $('motivo').hidden = conectado() || !motivo;
}
const MOTIVOS = {
  osni: 'Não achei o aparelho do Osni. Veja se o app está aberto lá. Se estiver, leia o QR code de novo.',
  rede: 'Achei o aparelho do Osni, mas a rede não deixou ligar. Ponha os dois no mesmo Wi-Fi.',
  servidor: 'O serviço de conexão não respondeu. Verifique a internet deste celular.',
};
// O motivo fica na tela durante as novas tentativas, até conectar.
function naoLigou(qual, espera) { falhou = true; motivo = MOTIVOS[qual]; refazer = Math.min(refazer, Date.now() + espera); estado(); }
function conectar() {
  const t = ++tentativa;
  refazer = Date.now() + Math.min(20000 + lentas * 10000, 40000); // rede lenta: cada vez espera mais antes de desistir
  if (peer) peer.destroy();
  con = null; falhou = false; estado();
  const p = peer = new Peer();
  registrar('conexão: tentativa', t);
  p.on('error', (e) => {
    registrar('conexão: erro', e.type);
    if (t !== tentativa || conectado()) return;
    if (e.type === 'peer-unavailable') naoLigou('osni', 5000);
    else if (/^(network|server-error|socket-error|socket-closed)$/.test(e.type) && !con) naoLigou('servidor', 5000);
  });
  p.on('open', () => {
    if (t !== tentativa) return;
    const c = con = p.connect('legenda-' + sala, { reliable: true });
    c.on('open', () => {
      if (t !== tentativa) return;
      registrar('conexão: pronta');
      visto = Date.now(); motivo = ''; lentas = 0; estado();
      c.send({ t: 'oi', nome });
      for (const m of pendentes.values()) c.send(m);
    });
    c.on('data', (m) => {
      visto = Date.now();
      if (m?.t === 'ok') { pendentes.delete(m.id); envio(); if (!pendentes.size) esvaziarCaixa(); }
      if (m?.t === 'chamou') rotuloBip({ mudo: 'Sem som lá', desligado: 'Desligado lá', vibrou: '✓ Vibrou' }[m.como] || '✓ Tocou');
      if (m?.t === 'voz') mostrarVozLa(m.on, !!m.trava);
      if (m?.t === 'lendo' || m?.t === 'pong') esperarTablet(!!m.on);
    });
    c.on('error', (e) => { registrar('conexão: erro na ligação', e.type); if (t === tentativa && !c.open) naoLigou('rede', 3000); });
    c.on('close', () => { if (t === tentativa) { registrar('conexão: caiu'); refazer = Math.min(refazer, Date.now() + 3000); con = null; estado(); esperarTablet(false); mostrarVozLa(null); } });
  });
}
setInterval(() => {
  if (!peer) return;
  if (conectado() && Date.now() - visto < 15000) con.send({ t: 'ping', nome });
  else if (Date.now() > refazer) {
    if (!falhou && !peer.open) { lentas++; naoLigou('servidor', 0); } // passou do tempo sem erro nenhum
    else if (!falhou && con && !con.open) { lentas++; naoLigou('rede', 0); }
    conectar();
  }
}, 4000);
// Caixinha "Bip ao enviar": desmarcada, as mensagens daqui chegam ao Osni sem o bip. Fica guardada neste celular.
$('combip').checked = localStorage.semBip !== '1';
$('combip').onchange = () => { localStorage.semBip = $('combip').checked ? '0' : '1'; registrar('bip ao enviar', $('combip').checked ? 'ligado' : 'desligado'); };
// Caixinhas "Voz ligada" e "Travar voz": mudam o aparelho do Osni e só marcam o que ele confirmar.
// Travada, ele não consegue desligar a voz nem parar a leitura; aqui sempre dá para soltar.
let vozLa = null, travaLa = false; // vozLa null: ainda não se sabe
function mostrarVozLa(on, trava = false) {
  clearTimeout(mostrarVozLa.t);
  vozLa = on; travaLa = trava;
  $('vozla').checked = !!on; $('travala').checked = trava;
  $('vozla').disabled = $('travala').disabled = on === null;
}
for (const [id, t] of [['vozla', 'voz'], ['travala', 'trava']]) $(id).onchange = () => {
  const on = $(id).checked;
  registrar(t + ' do Osni', on ? 'pediu para ligar' : 'pediu para desligar');
  if (!conectado()) return mostrarVozLa(null);
  $('vozla').disabled = $('travala').disabled = true; con.send({ t, on, nome });
  mostrarVozLa.t = setTimeout(() => mostrarVozLa(vozLa, travaLa), 4000); // sem resposta: volta ao que era
};
mostrarVozLa(null);
// Botão "Bip": toca o bip e vibra o aparelho do Osni, para ele olhar.
function rotuloBip(texto) {
  $('bip').textContent = texto; $('bip').disabled = true;
  clearTimeout(rotuloBip.t); rotuloBip.t = setTimeout(() => { $('bip').textContent = '🔔 Bip'; $('bip').disabled = false; }, 3000);
}
$('bip').addEventListener('mousedown', (e) => e.preventDefault()); // não fecha o teclado do iPhone no meio do ditado
$('bip').onclick = () => {
  registrar('chamar', conectado() ? 'enviado' : 'sem conexão');
  if (!conectado()) return rotuloBip('Sem conexão');
  rotuloBip('Enviando…'); con.send({ t: 'chamar', nome });
  clearTimeout(rotuloBip.t); rotuloBip.t = setTimeout(() => rotuloBip('Não chegou'), 4000); // sem resposta do outro lado
};
// Botão "pergunta": a entonação não chega ao app, então quem fala avisa. Vale antes, durante ou logo depois da fala.
let pergunta = false, falando = false, ultimaFala = null, prazo = 0, parcial = null, tocouPergunta = 0;
function rotuloPergunta() {
  $('pergunta').querySelector('b').textContent = pergunta ? '✓ Pergunta' : 'Pergunta';
  $('pergunta').querySelector('small').textContent = pergunta ? 'toque para desfazer' : !falando && ultimaFala ? 'toque se a última foi pergunta' : 'toque se for pergunta';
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
  const p = pergunta, msg = { t: 'fala', quem, nome, v: VERSAO, p, sb: !$('combip').checked, ...m };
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
  if (fixo) return;
  clearTimeout(soltando); soltando = 0;
  clearTimeout(travado); travado = setTimeout(() => voz.parar(), 3000);
  $('segurar').textContent = 'Continue falando (toque para parar)';
}
// Cadeado, como no WhatsApp: segurando, o dedo desliza até ele e a fala segue sem segurar, até tocar para enviar. Um toque nele já começa travado.
const TRAVADO = 'Fale à vontade. Toque para enviar', ESQUECEU = 60000;
let fixo = false, quieto = 0;
function rotuloCadeado() {
  $('cadeado').classList.toggle('cheio', fixo);
  $('cadeado').classList.toggle('chama', !fixo && $('segurar').classList.contains('on') && !livre); // segurando: mostra para onde deslizar
  $('cadeado').setAttribute('aria-pressed', fixo);
  $('cadeado').querySelector('b').textContent = fixo ? '🔒 Travado' : '🔒 Travar';
  $('cadeado').querySelector('small').textContent = fixo ? 'toque para enviar' : $('cadeado').classList.contains('chama') ? 'deslize até aqui' : 'fale sem segurar';
}
function vigiarSilencio() { clearTimeout(quieto); quieto = setTimeout(() => { if (fixo) { registrar('cadeado: 1 min sem fala'); voz.parar(); } }, ESQUECEU); } // esqueceu travado
function fixar(como) {
  if (fixo) return;
  clearTimeout(soltando); clearTimeout(travado); soltando = travado = 0;
  if (livre) voz.parar();
  esperando = false; erro('');
  fixo = true; registrar('cadeado: travou', como);
  navigator.vibrate?.(40);
  voz.comecar(); // se já estava segurando, só continua
  $('segurar').textContent = TRAVADO;
  vigiarSilencio(); rotuloCadeado();
}
function soltou() { clearTimeout(soltando); soltando = setTimeout(() => { soltando = 0; voz.parar(); }, 700); }
// Em mãos livres, pausa enquanto o tablet lê em voz alta, para não transcrever a voz dele.
function esperarTablet(on) {
  if (direto) return; // o tablet reconhece a própria voz e ignora
  if (on && livre) { voz.parar(); esperando = true; $('livre').textContent = 'Esperando a leitura em voz alta…'; }
  else if (!on && esperando) { esperando = false; ligarLivre(); }
}
function ligarLivre() { erro(''); livre = true; voz.comecar({ porFrase: true }); }
const voz = criarVoz({
  aoTexto: (m) => { enviar(m); if (fixo) vigiarSilencio(); if (travado && !m.final) travar(); },
  aoErro: (c) => { falando = false; rotuloPergunta(); erro(textoErroVoz(c)); },
  aoEstado: (on) => {
    if (!on) { livre = fixo = false; clearTimeout(quieto); clearTimeout(soltando); clearTimeout(travado); soltando = travado = 0; }
    else if (!livre) { ultimaFala = parcial = null; falando = true; rotuloPergunta(); } // o botão passa a valer para esta fala
    $('segurar').classList.toggle('on', on);
    $('segurar').textContent = on ? 'Espere…' : PARADO;
    $('livre').textContent = livre ? 'Parar mãos livres' : 'Mãos livres';
    rotuloCadeado();
  },
  aoPronto: () => { if (!travado) $('segurar').textContent = fixo ? TRAVADO : livre ? 'Fale agora (toque para parar)' : 'Fale agora e solte no fim'; },
});
const b = $('segurar');
b.addEventListener('contextmenu', (e) => e.preventDefault());
b.addEventListener('pointerdown', (e) => {
  if (livre || travado || fixo) { voz.parar(); return; }
  clearTimeout(soltando); soltando = 0;
  b.setPointerCapture(e.pointerId); erro(''); voz.comecar();
});
b.addEventListener('pointermove', (e) => { // para cima, do lado do cadeado
  if (fixo || livre || travado || soltando || !b.classList.contains('on')) return;
  const c = $('cadeado').getBoundingClientRect();
  if (e.clientX >= c.left - 8 && e.clientY <= c.bottom + 4) fixar('deslizou');
});
$('cadeado').addEventListener('contextmenu', (e) => e.preventDefault());
$('cadeado').onclick = () => { if (fixo) voz.parar(); else fixar('tocou'); };
for (const ev of ['pointerup', 'pointercancel']) b.addEventListener(ev, (e) => {
  if (livre || travado || fixo || !$('segurar').classList.contains('on')) return;
  soltou();
  if (ev === 'pointerup' && document.elementFromPoint(e.clientX, e.clientY)?.closest('#pergunta')) marcarPergunta(); // deslizou o dedo até lá
});
$('livre').onclick = () => {
  if (soltando || travado || fixo) voz.parar();
  if (livre) voz.parar();
  else if (esperando) { esperando = false; $('livre').textContent = 'Mãos livres'; }
  else ligarLivre();
};
document.addEventListener('visibilitychange', () => { if (document.hidden && voz) { esperando = false; voz.parar(); } });

// ---------- iPhone: ditado do teclado ----------
// O reconhecimento de voz do Safari funciona uma vez e depois só ouve silêncio; o ditado do teclado não passa por ele.
// A caixa guarda até onde já foi enviado e só se esvazia quando a mensagem aparece na tela do Osni.
const PAUSA = 3000;
let enviadas = [], idFala = null, relogio = 0, apagou = 0; // enviadas: palavras da caixa que já foram
const palavrasCaixa = () => $('fala').value.trim().split(/\s+/).filter(Boolean);
// O ditado às vezes apaga e reescreve a caixa inteira; por isso compara palavras, e não tamanho de texto.
function novas() {
  const w = palavrasCaixa(), s = enviadas;
  if (!s.length) return w;
  const j = acharLugar(w, s.slice(-2), s.length);
  if (j >= 0) return w.slice(j);
  if (w.length > s.length) return w.slice(s.length);
  const iguais = w.filter((x, i) => limpa(x) === limpa(s[i])).length;
  if (iguais >= w.length * 0.6) return []; // ainda reescrevendo, ou só corrigiu
  return w;
}
// O ditado não avisa as pausas: um intervalo sem palavras novas vira quebra de linha.
const RESPIRO = 1800, SOPRO = 800; // pausa longa: linha nova; curta: vírgula (ver pontuar.js)
let cortes = [], ditas = [], ultima = 0, tamanho = 0;
function notarPausa(w) {
  const total = $('fala').value.length;
  const ditado = total - tamanho > 1; // digitando à mão entra uma letra por vez
  if (w.length > ditas.length) {
    const parou = Date.now() - ultima;
    if (ditas.length && ditado && parou > SOPRO) cortes.push({ i: ditas.length, antes: ditas.slice(-2), sinal: parou > RESPIRO ? '\n' : '\t' });
    ultima = Date.now();
  }
  if (w.length >= ditas.length) ditas = w;
  tamanho = total;
}
// Chegou na tela do Osni: sai da caixa e fica só no quadro de baixo. Se já começou outra fala, espera a próxima.
let esvaziou = false;
function esvaziarCaixa() {
  if (direto || !enviadas.length || idFala || novas().length) return;
  $('fala').value = ''; tamanho = 0; esvaziou = true;
}
function mudouFala(e) {
  if (esvaziou && $('fala').value.trim()) {
    // O ditado pode devolver de uma vez o texto antigo inteiro; fora isso, é uma fala nova, mesmo que comece igual.
    esvaziou = false;
    const w = palavrasCaixa();
    if (enviadas.length < 3 || !enviadas.every((x, i) => limpa(x) === limpa(w[i]))) enviadas = [];
    else registrar('ditado: devolveu o texto antigo');
  }
  clearTimeout(apagou);
  // Apagou à mão: se não voltar logo, não era o ditado reescrevendo.
  if (/^delete/.test(e?.inputType || '')) apagou = setTimeout(() => { enviadas = enviadas.slice(0, palavrasCaixa().length); }, 700);
  clearTimeout(relogio);
  const w = novas();
  notarPausa(w);
  if (!w.length && !idFala) return;
  if (!idFala) { idFala = 't' + Date.now().toString(36); registrar('ditado: começou'); }
  if (w.length) enviar({ id: idFala, texto: porPausas(w, cortes), final: false });
  relogio = setTimeout(fecharFala, PAUSA);
}
function fecharFala() {
  clearTimeout(relogio);
  const texto = porPausas(novas(), cortes);
  if (texto) { enviar({ id: idFala || 't' + Date.now().toString(36), texto, final: true }); registrar('ditado: enviado', resumoPausas(texto) + ', pausas notadas ' + cortes.length); idFala = null; }
  enviadas = palavrasCaixa();
  cortes = []; ditas = [];
  if (direto && escuta) virarPagina();
}
// O ditado ainda aberto pode devolver o texto que acabou de ir: lembra dele para não mandar duas vezes.
function limparFala(esquece) {
  fecharFala(); $('fala').value = ''; tamanho = 0;
  if (esquece) enviadas = [];
  esvaziou = !!enviadas.length;
}
function usarDitado() {
  for (const id of ['segurar', 'livre', 'digitar', 'acoes']) $(id).hidden = true;
  const lado = document.createElement('div');
  lado.id = 'lado'; lado.append($('pergunta'), $('pronto'));
  $('ditado').after(lado); // perto da caixa, para não ficar atrás do teclado
  $('defeito').textContent = 'Ver e mandar o registro'; $('defeito').href += '#registro';
  $('ditado').hidden = $('pronto').hidden = false;
  $('fala').oninput = mudouFala;
  $('fala').onblur = () => {
    if (Date.now() - tocouPergunta < 600) setTimeout(() => $('fala').focus()); // foi o toque em "pergunta": a fala continua
    else { limparFala(); setTimeout(() => { if (esvaziou && document.activeElement !== $('fala')) { enviadas = []; esvaziou = false; } }, 3000); } // teclado fechado: o próximo ditado é outro
  };
  $('pronto').onclick = () => setTimeout(() => (direto ? fecharFala() : limparFala()), 800); // a última palavra ainda pode estar chegando
  if (window.webkitSpeechRecognition) { $('direto').hidden = false; $('direto').onclick = () => (direto ? pararDireto() : falarDireto()); }
}

// ---------- iPhone: sem usar as mãos, em teste ----------
// Defeito do iOS 27 (bugs.webkit.org 321436): depois da primeira escuta, as outras abrem o microfone e só ouvem silêncio.
// Contorno: o celular fala algo curto, e só então abre UMA escuta contínua, que fica aberta a conversa toda.
// Ela nunca é cortada enquanto se conversa: um stop() ou abort() pode deixar surdas as escutas seguintes.
let escuta = null; // escuta do Safari em andamento; em pausa, continua aberta por um minuto
let resultados = [], base = 0, soltarMic = 0; // base: resultados da escuta que já foram enviados
// Marca tudo o que já foi ouvido como passado. O trecho ainda não fechado pelo Safari pode crescer, então fica lembrado.
function virarPagina() {
  const aberto = resultados.length && !resultados[resultados.length - 1].isFinal;
  base = resultados.length - (aberto ? 1 : 0);
  $('fala').value = textoOuvido(); enviadas = palavrasCaixa(); tamanho = $('fala').value.length; esvaziou = false;
}
const textoOuvido = () => Array.from(resultados).slice(base).map((x) => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim();
const rotuloDireto = (x) => { $('direto').textContent = x; };
function falarDireto() {
  erro(''); $('fala').blur(); limparFala(true);
  direto = { vazias: 0 };
  $('direto').classList.add('cheio'); $('ditado').hidden = true;
  registrar('direto: começar', escuta ? 'reaproveitou a escuta aberta' : '');
  clearTimeout(soltarMic); $('micpausa').hidden = true;
  if (escuta) { virarPagina(); rotuloDireto('Ouvindo… Toque para parar'); } else avisarEEscutar();
}
function avisarEEscutar() {
  const eu = direto, u = eu.u = new SpeechSynthesisUtterance('Fale'), t0 = Date.now();
  let foi = false;
  const abre = (como) => {
    if (foi) return;
    foi = true; clearTimeout(limite);
    registrar('direto: aviso falado', como + ' +' + (Date.now() - t0) + 'ms');
    if (direto === eu && !escuta) escutar();
  };
  const limite = setTimeout(() => abre('sem fim'), 4000);
  rotuloDireto('Espere ouvir “fale”…');
  u.lang = 'pt-BR'; u.rate = 1.2;
  u.onend = () => abre('ok'); u.onerror = (e) => abre('erro ' + e.error);
  speechSynthesis.speak(u);
}
function escutar() {
  const rec = escuta = new webkitSpeechRecognition();
  let ouviu = false, vigia = 0;
  const abriu = Date.now();
  resultados = []; base = 0;
  rec.lang = 'pt-BR'; rec.interimResults = true; rec.continuous = true;
  vigiarVoz(rec, 'direto');
  rec.onaudiostart = () => {
    if (direto) rotuloDireto('Ouvindo… Toque para parar');
    vigia = setTimeout(() => {
      if (ouviu || !direto) return;
      registrar('direto: 15 s sem ouvir nada');
      erro('Não estou ouvindo. Se você já falou, feche o Safari por completo e abra de novo, ou use o microfone do teclado.');
    }, 15000);
  };
  rec.onresult = (e) => {
    if (escuta !== rec) return;
    resultados = e.results;
    if (base > resultados.length) base = 0;
    if (!direto) return; // em pausa: nada é mostrado nem enviado
    if (!ouviu) erro('');
    ouviu = true;
    $('fala').value = textoOuvido();
    $('fala').scrollTop = $('fala').scrollHeight;
    mudouFala();
  };
  rec.onerror = (e) => { if (direto && e.error === 'not-allowed') { pararDireto(); erro(textoErroVoz('not-allowed')); } };
  rec.onend = () => {
    clearTimeout(vigia);
    if (escuta === rec) escuta = null;
    clearTimeout(soltarMic); $('micpausa').hidden = true;
    registrar('direto: escuta terminou', Math.round((Date.now() - abriu) / 1000) + ' s aberta, ' + resultados.length + ' resultados');
    if (!direto) return;
    limparFala(true); // manda o que faltou e prepara a próxima
    direto.vazias = ouviu ? 0 : direto.vazias + 1;
    if (direto.vazias < 2) return avisarEEscutar();
    pararDireto(); // ninguém falou: não fica repetindo "fale"
    erro('Parei de ouvir porque ninguém falou. Toque para começar de novo.');
  };
  try { rec.start(); } catch (e) { registrar('direto: start falhou', e.name); escuta = null; pararDireto(); erro('O microfone não abriu. Use o microfone do teclado.'); }
}
function pararDireto() {
  if (!direto) return;
  registrar('direto: parar', escuta ? 'escuta em pausa' : '');
  limparFala(true); direto = null;
  if (escuta) { // cortar agora poderia deixar o Safari surdo se a pessoa voltar logo; depois de um minuto, solta o microfone
    const rec = escuta;
    $('micpausa').hidden = false;
    clearTimeout(soltarMic);
    soltarMic = setTimeout(() => { if (direto || escuta !== rec) return; registrar('direto: soltou o microfone'); rec.stop(); }, 60000);
  }
  $('ditado').hidden = false; $('direto').classList.remove('cheio'); rotuloDireto('Falar sem usar as mãos (teste)');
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
    b.hidden = $('livre').hidden = $('cadeado').hidden = true;
    erro('Este navegador não reconhece voz. Use o Chrome ou digite abaixo.');
    return;
  }
  // Pede o microfone agora, para o aviso de permissão não atrapalhar o "segure para falar".
  try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop()); registrar('permissão: ok'); }
  catch (e) { registrar('permissão: negada', e.name); erro(textoErroVoz('not-allowed')); }
};
if (!sala) { $('entrada').hidden = true; $('semsala').hidden = false; }
