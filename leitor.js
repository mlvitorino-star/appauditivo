// Lê as frases em voz alta no tablet, com voz clara e pausada (estilo aviso de metrô).
// Não aumenta o volume: isso fica com o tablet e com o aparelho auditivo.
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
  // Divide a frase em grupos curtos que fazem sentido juntos ("A farmácia fecha | às seis horas").
  const LIGA = /^(a|o|as|os|um|uma|de|da|do|das|dos|em|no|na|nos|nas|ao|à|às|aos|para|pra|pro|por|pelo|pela|com|sem|e|ou|que|se|mas|porque|quando|depois|antes|até)$/i;
  const COMECA = /^(de|da|do|das|dos|em|no|na|nos|nas|ao|à|às|aos|para|pra|pro|por|pelo|pela|com|sem|e|ou|que|se|mas|porque|quando|depois|antes|até)$/i;
  function grupos(t) {
    const saida = [];
    let g = [];
    for (const w of t.split(' ')) {
      const solto = g.length && LIGA.test(g[g.length - 1]); // não termina um grupo em "de", "a", "que"...
      if (!solto && ((g.length >= 2 && COMECA.test(w)) || g.length >= 4)) { saida.push(g.join(' ')); g = []; }
      g.push(w);
      if (/[,;:]$/.test(w)) { saida.push(g.join(' ')); g = []; }
    }
    if (g.length) saida.push(g.join(' '));
    return saida;
  }
  // Pausa leve: vírgulas numa frase só, para não quebrar a entonação. Pausas maiores separam a fala em pedaços.
  const LEVE = 0.3;
  const comVirgulas = (t) => grupos(t).reduce((a, g) => a + (/[,;:]$/.test(a) ? ' ' : ', ') + g);
  function proximo() {
    clearTimeout(guarda);
    const antes = atual;
    atual = fila.shift() || null;
    if (!atual) { if (antes) aoFalar(null); return; }
    aoFalar(atual.el);
    atual.inicio?.();
    const c = atual.cfg || cfg;
    const u = atual.u = new SpeechSynthesisUtterance(atual.texto);
    u.lang = 'pt-BR'; u.pitch = c.tom; u.rate = c.vel; u.volume = 1;
    const v = vozes().find((x) => x.voiceURI === c.voz);
    if (v) u.voice = v;
    const eu = atual;
    const segue = () => { if (atual === eu) { proximo(); eu.fim?.(); } };
    const fim = () => {
      if (atual !== eu) return;
      clearTimeout(guarda);
      if (eu.pausa && fila.length) guarda = setTimeout(segue, eu.pausa * 1000); else segue();
    };
    u.onend = fim;
    u.onerror = (e) => {
      if (atual !== eu) return;
      if (e.error !== 'canceled' && e.error !== 'interrupted') { fila.length = 0; aoErro(e.error); }
      fim();
    };
    guarda = setTimeout(() => { if (atual === eu) { s.cancel(); fim(); } }, 6000 + atual.texto.length * 250);
    s.speak(u);
  }
  return {
    cfg, vozes, ocupado: () => !!atual,
    salvar() { localStorage.leitor = JSON.stringify(cfg); },
    // opc: cfg (só para esta frase), inicio e fim (avisos; fim não é chamado se for interrompida)
    ler(texto, el = null, opc = {}) {
      const nivel = Number((opc.cfg || cfg).pausa) || 0, pausa = nivel > LEVE ? nivel : 0;
      const ps = pausa ? partes(texto).flatMap(grupos) : nivel ? partes(texto).map(comVirgulas) : partes(texto);
      ps.forEach((p, i) => fila.push({ texto: p, el, pausa, cfg: opc.cfg, inicio: i ? null : opc.inicio, fim: i === ps.length - 1 ? opc.fim : null }));
      if (!atual) proximo();
    },
    parar() { fila.length = 0; if (atual) { s.cancel(); proximo(); } },
  };
}
