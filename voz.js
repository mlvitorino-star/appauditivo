// Reconhecimento de voz do navegador, compartilhado pelo tablet e pelos celulares.
// Usa sessões curtas (continuous=false) porque no Android o modo contínuo repete palavras.
function criarVoz({ aoTexto, aoErro, aoEstado, aoPronto }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  let falhouAgora = false, querendo = false, porFrase = false, umaVez = false, rec = null;
  let id = null, pronto = '', atual = '';
  // Um intervalo sem palavras novas é uma pausa de quem fala: longa vira quebra de linha; curta, tabulação (vírgula em pontuar.js).
  const RESPIRO_FALA = 1400, SOPRO_FALA = 600;
  let maiorIntervalo = 0, cortesFala = [], ditas = [], ultimaPalavra = 0; // ditas: a versão mais comprida até agora
  function comCortes(t) {
    const w = t.split(' '), agora = Date.now();
    if (w.length > ditas.length) {
      const parou = agora - ultimaPalavra, i = ditas.length;
      if (i) maiorIntervalo = Math.max(maiorIntervalo, parou);
      if (i && parou > SOPRO_FALA) cortesFala.push({ i, antes: ditas.slice(-2), sinal: parou > RESPIRO_FALA ? '\n' : '\t' });
      ultimaPalavra = agora;
    }
    if (w.length >= ditas.length) ditas = w;
    return porPausas(w, cortesFala);
  }

  const junta = () => (pronto + '\n' + atual).trim(); // cada pausa vira uma linha nova
  function fecha() {
    const t = junta();
    registrar('frase pronta', t.length + 'letras, ' + resumoPausas(t) + ', maior intervalo ' + maiorIntervalo + 'ms');
    maiorIntervalo = 0;
    if (t) aoTexto({ id, texto: t, final: true });
    else if (!porFrase && !falhouAgora) aoErro('vazio');
    id = null; pronto = ''; atual = '';
  }
  function sessao() {
    if (!id) id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const eu = rec = new SR();
    rec.lang = 'pt-BR'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    let falhou = false;
    falhouAgora = false; cortesFala = []; ditas = [];
    vigiarVoz(rec, 'voz');
    rec.onstart = rec.onaudiostart = () => { if (querendo && rec === eu) aoPronto?.(); };
    rec.onresult = (e) => {
      if (rec !== eu) return; // resultado atrasado de uma escuta já encerrada voltaria como mensagem repetida
      const dito = Array.from(e.results, (r) => r[0].transcript).join(' ').replace(/\s+/g, ' ').trim();
      atual = dito && comCortes(dito);
      if (junta()) aoTexto({ id, texto: junta(), final: false });
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      falhou = falhouAgora = true; querendo = false; aoErro(e.error);
    };
    rec.onend = () => {
      if (rec !== eu) return;
      rec = null;
      if (umaVez) querendo = false; // no iPhone, uma pausa encerra a fala
      pronto = junta(); atual = '';
      if (!querendo || porFrase) fecha();
      if (querendo && !falhou) setTimeout(() => {
        if (querendo && !rec) sessao(); else if (!querendo && !rec) fecha();
      }, 150);
      else aoEstado(false);
    };
    try { rec.start(); } catch (err) {
      registrar('start falhou', String(err.name || err));
      rec = null; querendo = false; aoErro(String(err.name || err)); aoEstado(false); }
  }
  return {
    // porFrase: cada pausa vira uma mensagem (mãos livres). Sem isso, tudo vira uma só até parar.
    comecar(opcoes = {}) {
      if (querendo) return;
      registrar('botão: começar', opcoes.umaVez ? 'uma fala' : opcoes.porFrase ? 'mãos livres' : 'segurar');
      querendo = true; porFrase = !!opcoes.porFrase; umaVez = !!opcoes.umaVez; aoEstado(true);
      if (!rec) sessao();
    },
    parar() {
      if (!querendo) return;
      registrar('botão: parar');
      querendo = false; aoEstado(false);
      const r = rec;
      if (!r) return fecha();
      r.stop();
      setTimeout(() => { // se o navegador nunca avisar que terminou, não deixa o botão preso
        if (rec !== r) return;
        registrar('sem aviso de fim, encerrando');
        try { r.abort(); } catch {}
        r.onend?.();
      }, 3000);
    },
  };
}
const ERROS_VOZ = {
  'vazio': 'Não entendi nenhuma palavra. Espere aparecer “Fale agora” e tente de novo.',
  'not-allowed': 'O microfone está bloqueado. Libere nas permissões do navegador.',
  'service-not-allowed': IPHONE ? 'O iPhone não liberou o reconhecimento de voz. Abra no Safari e ligue o Ditado em Ajustes, Geral, Teclado.' : 'Este navegador não permite reconhecer voz. Use o Chrome.',
  'audio-capture': 'Nenhum microfone encontrado.',
  'network': 'Sem conexão com o serviço de voz. Verifique a internet.',
  'language-not-supported': 'O português não está disponível neste navegador.',
};
const textoErroVoz = (c) => ERROS_VOZ[c] || 'O microfone falhou (' + c + '). Tente de novo.';

async function manterTelaLigada() {
  const pede = async () => { try { await navigator.wakeLock?.request('screen'); } catch {} };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pede(); });
  document.addEventListener('pointerdown', pede, { once: true });
  pede();
}
