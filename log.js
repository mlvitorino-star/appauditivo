// Registro para achar defeitos. Fica só neste aparelho e nunca guarda o que foi falado, só o tamanho.
const VERSAO = 10;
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
  rec.addEventListener?.('result', (e) => registrar(nome + ' result', ms() + ' ' +
    Array.from(e.results, (r) => (r.isFinal ? 'final:' : 'parcial:') + r[0].transcript.length + 'letras').join(',')));
}
function dadosAparelho() {
  return [
    'AppAuditivo v' + VERSAO, new Date().toString(), navigator.userAgent,
    'idioma=' + navigator.language + ' online=' + navigator.onLine + ' atalho=' + matchMedia('(display-mode: standalone)').matches,
    'tela=' + screen.width + 'x' + screen.height + ' voz guardada=' + (localStorage.leitor || 'nenhuma') + ' letra=' + (localStorage.tam || 'padrão'),
    'SpeechRecognition=' + !!window.SpeechRecognition + ' webkit=' + !!window.webkitSpeechRecognition + ' microfone=' + !!navigator.mediaDevices?.getUserMedia,
  ].join('\n');
}
