// Registro para achar defeitos. Fica só neste aparelho e nunca guarda o que foi falado, só o tamanho.
const VERSAO = 52;
const IPHONE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const registro = (() => { try { return JSON.parse(localStorage.registro || '[]'); } catch { return []; } })();
let gravarDepois = 0;
function registrar(evento, extra = '') {
  const d = new Date();
  registro.push(d.toLocaleTimeString('pt-BR') + '.' + String(d.getMilliseconds()).padStart(3, '0') + ' ' + evento + (extra === '' ? '' : ' ' + extra));
  if (registro.length > 400) registro.splice(0, registro.length - 400);
  clearTimeout(gravarDepois);
  gravarDepois = setTimeout(gravarRegistro, 300);
}
// Testes de voz: lista à parte, para as mensagens de conexão não empurrarem os testes para fora.
const testes = (() => { try { return JSON.parse(localStorage.testes || '[]'); } catch { return []; } })();
function anotarTeste(linha) {
  testes.push(new Date().toLocaleString('pt-BR') + ' ' + linha);
  if (testes.length > 300) testes.splice(0, testes.length - 300);
  try { localStorage.testes = JSON.stringify(testes); } catch {}
}
function gravarRegistro() { try { localStorage.registro = JSON.stringify(registro); } catch {} }
addEventListener('pagehide', gravarRegistro);
addEventListener('error', (e) => registrar('ERRO', e.message + ' ' + String(e.filename || '').split('/').pop() + ':' + e.lineno));
addEventListener('unhandledrejection', (e) => registrar('ERRO promessa', String(e.reason && e.reason.name || e.reason)));

// Anota todos os eventos de um reconhecedor. Devolve a função que diz há quantos ms ele começou.
function vigiarVoz(rec, nome) {
  const t0 = Date.now();
  const ms = () => '+' + (Date.now() - t0) + 'ms';
  for (const ev of ['start', 'audiostart', 'soundstart', 'speechstart', 'speechend', 'soundend', 'audioend', 'nomatch', 'end'])
    rec.addEventListener?.(ev, () => registrar(nome + ' ' + ev, ms()));
  rec.addEventListener?.('error', (e) => registrar(nome + ' error', ms() + ' ' + e.error + ' ' + (e.message || '')));
  let vistos = 0;
  rec.addEventListener?.('result', (e) => { // escuta longa: só os primeiros, os finais e um a cada 20
    const r = e.results[e.results.length - 1];
    if (++vistos <= 10 || r?.isFinal || vistos % 20 === 0) registrar(nome + ' result', ms() + ' nº' + e.results.length + ' ' + (r?.isFinal ? 'final:' : 'parcial:') + (r?.[0].transcript.length || 0) + 'letras');
  });
}
function dadosAparelho() {
  return [
    'AppAuditivo v' + VERSAO, new Date().toString(), navigator.userAgent,
    'idioma=' + navigator.language + ' online=' + navigator.onLine + ' atalho=' + matchMedia('(display-mode: standalone)').matches,
    'tela=' + screen.width + 'x' + screen.height + ' voz guardada=' + (localStorage.leitor || 'nenhuma') + ' letra=' + (localStorage.tam || 'padrão'),
    'SpeechRecognition=' + !!window.SpeechRecognition + ' webkit=' + !!window.webkitSpeechRecognition + ' microfone=' + !!navigator.mediaDevices?.getUserMedia,
  ].join('\n');
}

// Uma tela que fica aberta continua na versão antiga: mostra qual é e oferece a nova, sem recarregar sozinha
// (recarregar no meio da conversa desligaria a voz até alguém tocar na tela).
document.body.insertAdjacentHTML('beforeend', '<small id="canto" aria-hidden="true">v' + VERSAO + '</small>');
for (const el of document.querySelectorAll('.versao')) el.textContent = 'Versão ' + VERSAO;
async function procurarVersao() {
  if (document.hidden || document.getElementById('atualizar')) return;
  try {
    const nova = Number((await (await fetch('log.js?t=' + Date.now(), { cache: 'no-store' })).text()).match(/VERSAO = (\d+)/)?.[1]);
    if (!(nova > VERSAO)) return;
    const b = document.createElement('button');
    b.id = 'atualizar'; b.className = 'cheio'; b.textContent = 'Atualizar o app';
    b.onclick = () => { location.href = location.pathname + '?v=' + nova + location.hash; };
    document.body.prepend(b);
    registrar('versão nova disponível', nova);
  } catch {}
}
setTimeout(procurarVersao, 5000);
setInterval(procurarVersao, 5 * 60 * 1000);
document.addEventListener('visibilitychange', procurarVersao);
