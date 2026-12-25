// Avisos de mensagem nova no aparelho do Osni: vibrar, bip, piscar a tela e piscar a lanterna. Cada um liga e desliga em Opções gerais.
const DURA_BIP = 160;
const avisos = Object.assign({ vibrar: true, bip: true, tom: 3000, tela: true, luz: true }, JSON.parse(localStorage.avisos || '{}'));
const guardarAvisos = () => { localStorage.avisos = JSON.stringify(avisos); };

let somAviso = null;
// O navegador só deixa tocar som depois de um toque na tela; o primeiro toque de cada abertura já libera.
function liberarSom() {
  somAviso = somAviso || new (window.AudioContext || window.webkitAudioContext)();
  if (somAviso.state !== 'running') somAviso.resume().catch(() => {});
}
document.addEventListener('pointerup', liberarSom);
function tocarBip() {
  if (somAviso?.state !== 'running') { registrar('aviso: bip sem som', 'falta um toque na tela'); return false; }
  const o = somAviso.createOscillator(), g = somAviso.createGain(), t = somAviso.currentTime, fim = t + DURA_BIP / 1000;
  o.frequency.value = avisos.tom;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.8, t + 0.01); // sobe e desce suave, sem estalo
  g.gain.setValueAtTime(0.8, fim - 0.02); g.gain.linearRampToValueAtTime(0, fim);
  o.connect(g).connect(somAviso.destination); o.start(t); o.stop(fim);
  return true;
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

let bipAte = 0; // a leitura em voz alta espera o bip terminar
function avisarChegada(el) {
  registrar('aviso: mensagem nova', ['tela', 'vibrar', 'bip', 'luz'].filter((k) => avisos[k] && (k !== 'luz' || cameraLiberada)).join(' ') || 'tudo desligado');
  if (avisos.tela && el) { el.classList.add('nova'); setTimeout(() => el.classList.remove('nova'), 3000); }
  if (avisos.vibrar) navigator.vibrate?.([250, 120, 250]);
  if (avisos.bip && tocarBip()) bipAte = Date.now() + DURA_BIP + 250;
  if (avisos.luz && cameraLiberada && !document.hidden) piscarLanterna();
}

// Alguém tocou em "Chamar": faixa grande por cima de tudo, com os mesmos avisos e três bipes.
let chamadaEm = 0;
function chamarOsni(nome) {
  if (Date.now() - chamadaEm < 2000) return;
  chamadaEm = Date.now();
  const faixa = document.getElementById('chamada');
  faixa.textContent = '🔔 ' + nome + ' está chamando você';
  faixa.hidden = false;
  faixa.onclick = () => { faixa.hidden = true; };
  clearTimeout(chamarOsni.t); chamarOsni.t = setTimeout(() => { faixa.hidden = true; }, 6000);
  avisarChegada(faixa);
  if (avisos.bip) for (const ms of [300, 600]) setTimeout(tocarBip, ms);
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
  const bip = () => { liberarSom(); setTimeout(tocarBip, 80); };
  troca('gvibrar', 'vibrar', () => navigator.vibrate?.([250, 120, 250]));
  troca('gbip', 'bip', bip);
  troca('gtela', 'tela');
  el('gtom').onchange = () => { avisos.tom = Number(el('gtom').value); guardarAvisos(); bip(); };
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
  el('gtestar').onclick = () => { dizer(''); liberarSom(); setTimeout(() => avisarChegada(el('gexemplo')), 80); };
  mostrarAvisos();
}
