// Lê as frases em voz alta no tablet, com voz clara e pausada (estilo aviso de metrô).
// Não aumenta o volume: isso fica com o tablet e com o aparelho auditivo.
const gravada = (voz) => /^gravada:/.test(voz || '');
function criarLeitor({ aoFalar, aoErro }) {
  const s = window.speechSynthesis;
  if (!s) return null;
  const cfg = Object.assign({ voz: '', tom: 1, vel: 0.85, pausa: 0.3 }, JSON.parse(localStorage.leitor || '{}'));
  const fila = [];
  let atual = null, guarda = 0;
  const vozes = () => s.getVoices().filter((v) => /^pt[-_]BR/i.test(v.lang));

  function partes(t) { // frases longas travam a voz do Chrome
    const saida = [];
    let p = '';
    for (const w of t.replace(/\n+/g, ' \n ').split(/ +/)) {
      if (w === '\n') { if (p) saida.push(p); p = ''; continue; }
      if ((p + ' ' + w).length > 160) { saida.push(p); p = w; } else p = (p + ' ' + w).trim();
      if (/[.!?]$/.test(p)) { saida.push(p); p = ''; }
    }
    if (p) saida.push(p);
    return saida.filter(Boolean);
  }
  // Pausas só onde uma pessoa respiraria: na pontuação e, em trecho comprido sem ela, antes de "e", "mas", "com", "para"...
  const RESPIRA = /^(e|mas|porque|quando|que|então|depois|se)$/i;
  const EMENDA = /^(com|para|pra|na|no|em|de|do|da)$/i;
  function grupos(t, respira) {
    const saida = [];
    let g = [];
    const palavras = t.split(' ');
    for (const [i, w] of palavras.entries()) {
      if (respira && ((g.length >= 6 && RESPIRA.test(w)) || (g.length >= 8 && EMENDA.test(w) && palavras.length - i >= 3))) { saida.push(g.join(' ')); g = []; }
      g.push(w);
      if (/[,;:]$/.test(w)) { saida.push(g.join(' ')); g = []; }
    }
    if (g.length) saida.push(g.join(' '));
    return saida;
  }
  // Vozes já gravadas (voz-*.json), usadas só para comparar: frase do teste -> mp3 em base64.
  const arquivo = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  let som = null;
  const pacotes = {};
  const pacote = (nome) => pacotes[nome] || (pacotes[nome] = fetch('voz-' + nome + '.json')
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .catch((e) => { delete pacotes[nome]; throw e; }));
  const calar = () => { s.cancel(); if (som) { som.onended = som.onerror = null; som.pause(); } };
  function proximo() {
    clearTimeout(guarda);
    const antes = atual;
    atual = fila.shift() || null;
    if (!atual) { if (antes) aoFalar(null); return; }
    aoFalar(atual.el);
    atual.inicio?.();
    const c = atual.cfg || cfg;
    const eu = atual;
    const segue = () => { if (atual === eu) { proximo(); eu.fim?.(); } };
    const fim = () => {
      if (atual !== eu) return;
      clearTimeout(guarda);
      if (eu.pausa && fila.length) guarda = setTimeout(segue, eu.pausa * 1000); else segue();
    };
    guarda = setTimeout(() => { if (atual === eu) { calar(); fim(); } }, 6000 + eu.texto.length * 250);
    if (gravada(c.voz)) {
      som = som || new Audio(); // o mesmo elemento sempre, para o navegador não bloquear o som
      som.onended = fim;
      som.onerror = () => { if (atual === eu) { fila.length = 0; aoErro('gravação não carregou'); fim(); } };
      pacote(c.voz.slice(8)).then((p) => {
        if (atual !== eu) return;
        som.src = 'data:audio/mpeg;base64,' + p[arquivo(eu.texto)];
        return som.play();
      }).catch((e) => { if (e.name !== 'AbortError') { registrar('gravação falhou', e.name + ' ' + e.message); som.onerror?.(); } });
      return;
    }
    const u = eu.u = new SpeechSynthesisUtterance(eu.texto);
    u.lang = 'pt-BR'; u.pitch = c.tom; u.rate = c.vel; u.volume = 1;
    const v = vozes().find((x) => x.voiceURI === c.voz);
    if (v) u.voice = v;
    u.onend = fim;
    u.onerror = (e) => {
      if (atual !== eu) return;
      if (e.error !== 'canceled' && e.error !== 'interrupted') { fila.length = 0; aoErro(e.error); }
      fim();
    };
    s.speak(u);
  }
  return {
    cfg, vozes, carregar: (voz) => pacote(voz.slice(8)), ocupado: () => !!atual,
    salvar() { localStorage.leitor = JSON.stringify(cfg); },
    // opc: cfg (só para esta frase), inicio e fim (avisos; fim não é chamado se for interrompida)
    ler(texto, el = null, opc = {}) {
      const usa = opc.cfg || cfg, pausa = Number(usa.pausa) || 0;
      // Pausa de verdade no ponto e na vírgula, mesmo com "Pausa: nenhuma"; o ajuste só aumenta.
      const noPonto = Math.max(1, pausa * 2.5), naVirgula = Math.max(0.5, pausa * 1.5);
      const ps = gravada(usa.voz) ? [{ texto, pausa: noPonto }] : partes(texto).flatMap((frase) => grupos(frase, pausa > 0)
        .map((g, i, todos) => ({ texto: g, pausa: i === todos.length - 1 ? noPonto : /[,;:]$/.test(g) ? naVirgula : pausa })));
      if (el) registrar('leitura', ps.length + ' trechos, pausas ' + ps.map((p) => p.pausa.toFixed(1)).join(' ') + ' | vel' + usa.vel + ' pausa' + pausa);
      ps.forEach((p, i) => fila.push({ ...p, el, cfg: opc.cfg, inicio: i ? null : opc.inicio, fim: i === ps.length - 1 ? opc.fim : null }));
      if (!atual) proximo();
    },
    // Interrompe só a mensagem que está sendo lida; se houver outra esperando, passa para ela.
    pular() { if (!atual) return; while (fila.length && fila[0].el === atual.el) fila.shift(); calar(); proximo(); },
    parar() { fila.length = 0; if (atual) { calar(); proximo(); } },
  };
}
