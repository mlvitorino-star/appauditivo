// Avisos de mensagem nova no aparelho do Osni: vibrar, bip, piscar a tela e piscar a lanterna. Cada um liga e desliga em Opções gerais.
const avisos = Object.assign({ vibrar: true, bip: true, tom: 3000, tela: true, luz: true }, JSON.parse(localStorage.avisos || '{}'));
const guardarAvisos = () => { localStorage.avisos = JSON.stringify(avisos); };

// O bip é um arquivo de som montado aqui: 300 ms de silêncio, para o alto-falante e o aparelho auditivo acordarem, e depois um toque curto.
const ESPERA_BIP = 300, TOQUE_BIP = 120, DURA_BIP = ESPERA_BIP + TOQUE_BIP + 80;
const arquivosBip = {};
function arquivoBip(tom) {
  if (arquivosBip[tom]) return arquivosBip[tom];
  const taxa = 44100, n = Math.round(taxa * DURA_BIP / 1000), d = new DataView(new ArrayBuffer(44 + n * 2));
  const escreve = (p, s) => { for (let i = 0; i < s.length; i++) d.setUint8(p + i, s.charCodeAt(i)); };
  escreve(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); escreve(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, taxa, true); d.setUint32(28, taxa * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); escreve(36, 'data'); d.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const ms = i / taxa * 1000 - ESPERA_BIP;
    const forca = ms < 0 || ms > TOQUE_BIP ? 0 : Math.min(1, ms / 10, (TOQUE_BIP - ms) / 10); // sobe e desce suave, sem estalo
    d.setInt16(44 + i * 2, Math.sin(2 * Math.PI * tom * i / taxa) * forca * 31000, true);
  }
  return (arquivosBip[tom] = URL.createObjectURL(new Blob([d.buffer], { type: 'audio/wav' })));
}
const somBip = new Audio();
let bipAte = 0; // a leitura em voz alta espera o bip terminar
async function tocarBip() { // devolve se o som começou mesmo
  bipAte = Date.now() + DURA_BIP + 100;
  try {
    somBip.src = arquivoBip(avisos.tom);
    await somBip.play();
    registrar('aviso: bip', 'tocou');
    return true;
  } catch (e) {
    if (e.name === 'AbortError') return true; // outro bip entrou no lugar
    bipAte = 0;
    registrar('aviso: bip sem som', e.name === 'NotAllowedError' ? 'falta um toque na tela' : e.name + ' ' + e.message);
    return false;
  }
}

// A lanterna só acende com a câmera aberta: abre, pisca três vezes e fecha. Nenhuma imagem é usada nem guardada.
let cameraLiberada = false, piscando = false;
navigator.permissions?.query({ name: 'camera' }).then((p) => {
  const ver = () => { cameraLiberada = p.state === 'granted'; mostrarAvisos(); };
  p.onchange = ver; ver();
}).catch(() => {});
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function piscarLanterna() { // devolve 'ok', 'ocupada', 'negada', 'sem lanterna' ou o erro
  if (piscando) return 'ocupada';
  piscando = true;
  let camera, como = 'ok';
  try {
    camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } });
    const faixa = camera.getVideoTracks()[0];
    for (let i = 0; i < 5 && !faixa.getCapabilities?.().torch; i++) await espera(100); // alguns aparelhos demoram a informar
    if (!faixa.getCapabilities?.().torch) como = 'sem lanterna';
    else for (let i = 0; i < 3; i++) {
      await faixa.applyConstraints({ advanced: [{ torch: true }] }); await espera(200);
      await faixa.applyConstraints({ advanced: [{ torch: false }] }); await espera(200);
    }
  } catch (e) { como = e.name === 'NotAllowedError' ? 'negada' : e.name === 'NotFoundError' ? 'sem lanterna' : e.name || 'erro'; }
  camera?.getTracks().forEach((f) => f.stop()); // fechar a câmera também apaga a luz
  piscando = false;
  registrar('aviso: lanterna', como);
  return como;
}

function avisarChegada(el, semBip = false) { // semBip: quem mandou desmarcou o bip no celular dele
  registrar('aviso: mensagem nova', ['tela', 'vibrar', 'bip', 'luz'].filter((k) => avisos[k] && (k !== 'luz' || cameraLiberada) && (k !== 'bip' || !semBip)).join(' ') || 'tudo desligado');
  if (avisos.tela && el) { el.classList.add('nova'); setTimeout(() => el.classList.remove('nova'), 3000); }
  if (avisos.vibrar) navigator.vibrate?.([250, 120, 250]);
  if (avisos.bip && !semBip) tocarBip();
  if (avisos.luz && cameraLiberada && !document.hidden) piscarLanterna();
}

// Alguém tocou no botão "Bip": bip e vibração, sem nada na tela. Devolve o que contar para quem apertou.
async function bipDeChamada() {
  const vibrou = avisos.vibrar && !!navigator.vibrate?.([250, 120, 250]);
  if (!avisos.bip) return vibrou ? 'vibrou' : 'desligado';
  return (await tocarBip()) ? 'tocou' : 'mudo';
}

function mostrarAvisos() {
  const chave = (id, on, texto) => {
    const b = document.getElementById(id);
    b.classList.toggle('cheio', on); b.setAttribute('aria-pressed', on);
    b.querySelector('small').textContent = texto || (on ? 'Ligado' : 'Desligado');
  };
  chave('gvibrar', avisos.vibrar); chave('gbip', avisos.bip); chave('gtela', avisos.tela);
  chave('gluz', avisos.luz && cameraLiberada, avisos.luz && !cameraLiberada ? 'Toque para permitir' : '');
  document.getElementById('gtom').value = avisos.tom;
}
function iniciarAvisos() {
  const el = (id) => document.getElementById(id), dizer = (t) => { el('gaviso').textContent = t; el('gaviso').hidden = !t; };
  const troca = (id, k, experimenta) => { el(id).onclick = () => { dizer(''); avisos[k] = !avisos[k]; guardarAvisos(); mostrarAvisos(); if (avisos[k]) experimenta?.(); }; };
  troca('gvibrar', 'vibrar', () => navigator.vibrate?.([250, 120, 250]));
  troca('gbip', 'bip', () => tocarBip());
  troca('gtela', 'tela');
  el('gtom').onchange = () => { avisos.tom = Number(el('gtom').value); guardarAvisos(); tocarBip(); };
  el('gluz').onclick = async () => {
    dizer('');
    if (avisos.luz && cameraLiberada) { avisos.luz = false; guardarAvisos(); mostrarAvisos(); return; }
    const como = await piscarLanterna();
    if (como === 'ocupada') return;
    avisos.luz = como === 'ok'; if (como === 'ok') cameraLiberada = true;
    guardarAvisos(); mostrarAvisos();
    if (como === 'negada') dizer('A câmera está bloqueada. Para usar a lanterna, permita a câmera para este site nas configurações do navegador.');
    else if (como !== 'ok') dizer('Não consegui acender a lanterna neste aparelho.');
  };
  el('gtestar').onclick = () => { dizer(''); avisarChegada(el('gexemplo')); };
  mostrarAvisos();
}
