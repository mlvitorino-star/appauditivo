// Teste de voz em duas partes.
// Parte 1, preferência: toca duas opções, a pessoa diz qual entendeu melhor, e a vencedora enfrenta a próxima.
// Parte 2, acerto: a voz fala sem mostrar o texto, e a pessoa toca na frase que ouviu. Na calibração, dois erros
// trocam para um ajuste bem diferente, até um passar com folga. Na comparação, todas falam a mesma quantidade.
const FRASES_TESTE = [
  'Amanhã vai chover bastante.', 'O cachorro dormiu no sofá.', 'Vamos passear depois do almoço.',
  'Trouxe pão quente da padaria.', 'Sua neta ligou hoje cedo.', 'O ônibus passa às dez e quinze.',
  'Hoje faz muito calor na rua.', 'A visita chega no sábado.', 'O telefone tocou duas vezes.',
  'Seu óculos está na estante.', 'A novela já vai começar.', 'O vizinho viajou de avião.',
];
// Cada modelo tem duas trocas possíveis, o que dá quatro frases parecidas para escolher.
const MODELOS = [
  ['A # fecha às # horas.', ['farmácia', 'padaria'], ['seis', 'dez']],
  ['O # está na #.', ['gato', 'pato'], ['cama', 'grama']],
  ['Sua # chega na #.', ['neta', 'tia'], ['terça', 'sexta']],
  ['Traz a # que está na #.', ['faca', 'jaca'], ['mesa', 'cesta']],
  ['O # está muito #.', ['café', 'chá'], ['quente', 'doce']],
  ['Põe o # perto da #.', ['copo', 'bolo'], ['porta', 'torta']],
  ['O # começa às #.', ['filme', 'jogo'], ['três', 'seis']],
  ['Vai fazer # no #.', ['sol', 'frio'], ['sábado', 'feriado']],
  ['O # ligou de #.', ['médico', 'mecânico'], ['manhã', 'tarde']],
  ['Fecha a # da #.', ['janela', 'panela'], ['cozinha', 'vizinha']],
  ['Comprei # na #.', ['limão', 'mamão'], ['feira', 'loja']],
  ['Toma o remédio # do #.', ['antes', 'depois'], ['almoço', 'jantar']],
];
const POR_VOZ = 8, DESEMPATE = 4;
// Ponto de partida: tom natural, calmo e pausado, como as locutoras de aviso que ele entende bem.
const INICIO = { tom: 1, vel: 0.85, pausa: 0.3 };
// Extremos bem diferentes, para dar para ouvir a diferença: [característica, um extremo, o outro]. O meio é o INICIO.
const ETAPAS = [['tom', 0.6, 1.6], ['vel', 0.55, 1.2]];
const NATURAL = { tom: 1, vel: 1, pausa: 0 };
const MAX_VOZES = 4;
// Vozes neurais gravadas com as frases do teste, para saber se vale a pena colocá-las no app.
const NATURAIS = ['dora', 'faber', 'cadu'].map((n) => 'gravada:' + n);

const embaralha = (l) => l.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const palavrasDe = (m, alvo) => [MODELOS[m][1][alvo >> 1], MODELOS[m][2][alvo & 1]];
const fraseDe = (m, alvo) => { const p = palavrasDe(m, alvo); return MODELOS[m][0].replace('#', p[0]).replace('#', p[1]); };

// Gera os desafios da parte 1: [opção, opção, segunda melhor voz, melhor até agora].
// Recebe true se a segunda opção venceu, false se foi a primeira e null se não houve preferência.
function* desafios(vozes, inicio, etapas = ETAPAS) {
  let melhor = { ...inicio }, vice = null;
  for (const v of vozes) {
    if (v === melhor.voz) continue;
    const novo = { ...melhor, voz: v };
    if (yield [melhor, novo, vice, melhor]) { vice = melhor.voz; melhor = novo; } else vice = vice ?? v;
  }
  for (const [k, a, b] of etapas) { // um extremo contra o outro; quem ganhar enfrenta o meio
    const r = yield [{ ...melhor, [k]: a }, { ...melhor, [k]: b }, vice, melhor];
    if (r === null) continue;
    const novo = { ...melhor, [k]: r ? b : a };
    if (yield [melhor, novo, vice, melhor]) melhor = novo;
  }
  return [melhor, vice];
}
// Ajustes a tentar na calibração: começa pela pista da parte 1 e vai para mudanças cada vez maiores.
const LENTA = 0.55, ACERTOS = 6, MAX_FRASES = 30;
function candidatas(melhor, vice) {
  const tons = [0.6, 1.6, 1].filter((x) => x !== melhor.tom).sort((a, b) => Math.abs(b - melhor.tom) - Math.abs(a - melhor.tom));
  const lista = [melhor, { ...melhor, vel: LENTA }, { ...melhor, tom: tons[0] }, { ...melhor, tom: tons[0], vel: LENTA }];
  if (vice && vice !== melhor.voz) lista.push({ ...melhor, voz: vice }, { ...melhor, voz: vice, vel: LENTA });
  lista.push({ ...melhor, tom: tons[1] }, { ...NATURAL, voz: melhor.voz });
  const chave = (c) => [c.voz, c.tom, c.vel].join('|');
  return lista.filter((c, i) => lista.findIndex((x) => chave(x) === chave(c)) === i);
}
const pontos = (p) => p.vozes.map((_, v) => {
  const dela = p.provas.filter((x) => x.v === v && x.r !== undefined), ok = dela.filter((x) => x.r === x.alvo).length;
  return { ok, erros: dela.length - ok, n: dela.length };
});
const passou = (s) => s.ok >= ACERTOS && s.erros <= 1;
// Qual ajuste fala a próxima frase; null quando já dá para concluir.
function proximaVoz(p) {
  const st = pontos(p), v = p.provas.length ? p.provas[p.provas.length - 1].v : 0;
  if (passou(st[v]) || p.provas.length >= MAX_FRASES) return null;
  if (st[v].erros < 2) return v;
  const nova = st.findIndex((s) => !s.n);
  return nova < 0 ? null : nova;
}
// O que passou; se nenhum passou, o de maior taxa de acerto, descontando quem falou poucas frases.
function escolhida(p) {
  const st = pontos(p), taxa = (s) => (s.n ? (s.ok + 1) / (s.n + 2) : 0);
  const v = st.findIndex(passou);
  return v >= 0 ? v : st.reduce((m, s, i) => (taxa(s) > taxa(st[m]) ? i : m), 0);
}
// Frases sorteadas sem repetir: percorre todos os modelos antes de voltar a um deles.
function sortearFrases() {
  const alvos = MODELOS.map(() => embaralha([0, 1, 2, 3])), lista = [];
  for (let volta = 0; volta < 4; volta++) for (const m of embaralha(MODELOS.map((_, i) => i))) lista.push({ m, alvo: alvos[m][volta] });
  return lista.filter((x, i) => !i || x.m !== lista[i - 1].m).slice(0, MAX_FRASES);
}
// Todas as vozes recebem os mesmos modelos, com respostas diferentes, para a comparação ser justa.
function montarProvas(vozes, modelos) {
  const alvos = modelos.map(() => embaralha([0, 1, 2, 3])), provas = [], n = modelos.length;
  for (let i = 0; i < n; i++) {
    for (const j of embaralha(vozes.map((_, x) => x))) {
      const m = (i + j * (n > 4 ? 3 : 2)) % n;
      provas.push({ v: vozes[j], m: modelos[m], alvo: alvos[m][j] });
    }
  }
  return provas;
}
// Devolve { extra: [duas vozes] } quando está quase empatado, ou { vencedora }.
function decidir(p) {
  const pts = p.vozes.map((_, v) => p.provas.filter((x) => x.v === v && x.r === x.alvo).length);
  if (p.duelo) {
    const [a, b] = p.duelo; // a é a preferida das duas
    return { vencedora: pts[b] - pts[a] > 1 ? b : a };
  }
  const o = pts.map((_, v) => v).sort((a, b) => pts[b] - pts[a] || a - b);
  return pts[o[0]] - pts[o[1]] <= 1 ? { extra: [o[0], o[1]].sort() } : { vencedora: o[0] };
}

function criarCalibragem({ leitor, aoTerminar }) {
  const $ = (id) => document.getElementById(id);
  let passo, atual, par, frase, rodada, ordem, resultado, nota, uris = [], tempos = [0, 0], repetiu = 0, frases = [];
  let prova = null, quando = 0, vez = 0; // vez muda a cada tela, para sons atrasados não mexerem na tela seguinte
  const LETRAS = 'ABCDEFGH';
// Som de acerto (duas notas subindo) e de erro (uma nota grave descendo), em notas médias, mais fáceis de ouvir.
let audio = null;
function tocarSom(certo) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
    const nota = (hz, ate, em, dura) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + em;
      o.type = 'triangle';
      o.frequency.setValueAtTime(hz, t); o.frequency.linearRampToValueAtTime(ate, t + dura);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.02);
      g.gain.setValueAtTime(0.35, t + dura * 0.6); g.gain.linearRampToValueAtTime(0, t + dura);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dura);
    };
    if (certo) { nota(523, 523, 0, 0.16); nota(784, 784, 0.17, 0.32); } else nota(330, 220, 0, 0.45);
  } catch (e) { registrar('som falhou', e.name); }
}
  let comparando = false;
  const desc = (c) => gravada(c.voz) ? 'NEURAL ' + c.voz.slice(8) : 'V' + (uris.indexOf(c.voz) + 1) + ' tom' + c.tom + ' vel' + c.vel + ' pausa' + c.pausa;
  const tela = (qual) => { vez++; for (const t of ['cteste', 'cintro', 'cprova', 'cfim']) $(t).hidden = t !== qual; $('calibrar').scrollTop = 0; };
  const dizer = (num, titulo, dica) => { $('cnum').textContent = num; $('ctitulo').textContent = titulo; $('ctitulo').className = ''; $('cdica').textContent = dica; };
  const guardarProva = () => { try { if (prova) localStorage.prova = JSON.stringify(prova); else delete localStorage.prova; } catch {} };

  // ---------- parte 1 ----------
  const marcar = (n) => { $('c1').classList.toggle('cheio', n === 1); $('c2').classList.toggle('cheio', n === 2); };
  const liberar = (on) => { for (const b of ['c1', 'c2', 'cigual', 'cnenhuma', 'cdenovo']) $(b).disabled = !on; };
  // Mede quanto cada voz demorou: tempos iguais com velocidades diferentes mostram que o aparelho ignora o ajuste.
  function anotar(resposta) {
    const muda = ['voz', 'tom', 'vel', 'pausa'].filter((k) => par[0][k] !== par[1][k]).join();
    anotarTeste('#' + rodada + ' muda ' + muda + ' | 1ª ' + desc(par[0]) + ' ' + tempos[0] + 'ms | 2ª ' + desc(par[1]) + ' ' + tempos[1] + 'ms | '
      + resposta + (repetiu ? ' | ouviu ' + (repetiu + 1) + ' vezes' : '') + ' | "' + frase + '"');
  }
  function tocar() {
    leitor.parar(); liberar(false); marcar(0);
    const eu = ++vez;
    $('cdica').textContent = 'Escute as duas vozes…';
    leitor.ler(frase, null, { cfg: par[0], inicio: () => { marcar(1); tempos[0] = Date.now(); }, fim: () => {
      if (eu !== vez) return;
      marcar(0); tempos[0] = Date.now() - tempos[0];
      setTimeout(() => {
        if (eu !== vez) return;
        leitor.ler(frase, null, { cfg: par[1], inicio: () => { marcar(2); tempos[1] = Date.now(); }, fim: () => {
          if (eu !== vez) return;
          marcar(0); tempos[1] = Date.now() - tempos[1]; liberar(true);
          $('cdica').textContent = 'Toque na que você entendeu melhor.';
        } });
      }, 700);
    } });
  }
  function rodar(venceu) {
    const r = passo.next(venceu);
    if (r.done) return prepararProva(...r.value);
    atual = r.value;
    rodada++; repetiu = 0;
    // A ordem é sorteada, porque a segunda vez que se ouve uma frase é sempre mais fácil.
    ordem = Math.random() < 0.5;
    par = ordem ? [atual[0], atual[1]] : [atual[1], atual[0]];
    frase = frases[(rodada - 1) % frases.length];
    dizer('Parte 1 de 2, comparação ' + rodada, 'Qual você entendeu melhor?', '');
    tocar();
  }
  // "Iguais" e "nenhuma" mantêm o que já estava escolhido.
  const escolher = (n, nenhuma) => {
    anotar(nenhuma ? 'NÃO ENTENDEU NENHUMA' : n ? 'escolheu ' + n + 'ª' : 'iguais');
    rodar(n === 0 ? null : (n === 2) === ordem);
  };

  // ---------- parte 2 ----------
  function prepararProva(melhor, vice) {
    if (comparando) {
      const modelos = embaralha(MODELOS.map((_, i) => i));
      const vozes = [melhor, ...uris.filter((v) => v !== melhor.voz).map((voz) => ({ ...melhor, voz }))];
      prova = { comparando, vozes, pos: 0, reserva: modelos.slice(POR_VOZ, POR_VOZ + DESEMPATE), provas: montarProvas(vozes.map((_, i) => i), modelos.slice(0, POR_VOZ)) };
    } else prova = { adapta: true, vozes: candidatas(melhor, vice), pos: 0, frases: sortearFrases(), provas: [] };
    guardarProva();
    anotarTeste('vozes a testar: ' + prova.vozes.map((c, i) => LETRAS[i] + '=' + desc(c)).join('; '));
    apresentar(false);
  }
  function apresentar(voltando) {
    leitor.parar(); tela('cintro');
    dizer('Parte 2 de 2', voltando ? 'Vamos continuar?' : 'Agora, o que você ouviu?',
      voltando ? 'Você parou na frase ' + (prova.pos + 1) + '.'
        : 'Uma voz fala uma frase. Depois, toque na frase que você ouviu. São ' + (prova.adapta ? 'no máximo ' + MAX_FRASES : prova.provas.length) + ' frases, e você pode parar quando quiser.');
    $('ccomecar').textContent = voltando ? 'Continuar' : 'Começar';
    $('czerar').hidden = !voltando;
  }
  function perguntar() {
    leitor.parar();
    let trocou = false;
    if (prova.pos >= prova.provas.length) {
      const v = prova.adapta ? proximaVoz(prova) : null;
      if (v === null) return apurar();
      trocou = prova.pos > 0 && v !== prova.provas[prova.pos - 1].v;
      if (trocou) anotarTeste('dois erros: mudou para ' + LETRAS[v] + ' = ' + desc(prova.vozes[v]));
      prova.provas.push({ v, ...prova.frases[prova.pos] });
      guardarProva();
    }
    const p = prova.provas[prova.pos], cfg = prova.vozes[p.v];
    tela('cprova');
    const eu = vez;
    dizer('Parte 2 de 2, frase ' + (prova.pos + 1) + (prova.adapta ? '' : ' de ' + prova.provas.length), 'Escute com atenção…', trocou ? 'Agora com uma voz diferente.' : '');
    $('copcoes').replaceChildren(); $('cnao').hidden = $('cproxima').hidden = true;
    setTimeout(() => {
      if (eu !== vez) return;
      leitor.ler(fraseDe(p.m, p.alvo), null, { cfg, fim: () => { if (eu === vez) opcoes(p); } });
    }, 500);
  }
  function opcoes(p) {
    $('ctitulo').textContent = 'Qual frase você ouviu?'; $('cdica').textContent = '';
    $('copcoes').replaceChildren(...embaralha([0, 1, 2, 3]).map((a) => {
      const b = document.createElement('button');
      b.textContent = fraseDe(p.m, a); b.dataset.a = a;
      b.onclick = () => responder(p, a);
      return b;
    }));
    $('cnao').hidden = false; $('cnao').onclick = () => responder(p, -1);
    quando = Date.now();
  }
  function responder(p, r) {
    if (p.r !== undefined) return;
    p.r = r;
    const certo = r === p.alvo, quis = palavrasDe(p.m, p.alvo), ouviu = r < 0 ? null : palavrasDe(p.m, r);
    anotarTeste('frase ' + (prova.pos + 1) + ' voz ' + LETRAS[p.v] + ' | "' + fraseDe(p.m, p.alvo) + '" | '
      + (certo ? 'ACERTOU' : r < 0 ? 'não entendeu' : 'trocou ' + quis.map((w, i) => (w === ouviu[i] ? '' : w + ' por ' + ouviu[i])).filter(Boolean).join(' e '))
      + ' | respondeu em ' + ((Date.now() - quando) / 1000).toFixed(1) + 's');
    prova.pos++; guardarProva();
    $('ctitulo').textContent = certo ? '✓ Acertou!' : r < 0 ? 'A frase era esta:' : '✗ Não foi essa';
    if (r >= 0) tocarSom(certo);
    $('ctitulo').className = certo ? 'certo' : r < 0 ? '' : 'errado';
    for (const b of $('copcoes').children) {
      const a = Number(b.dataset.a), boa = a === p.alvo;
      b.disabled = true; b.hidden = !boa && a !== r;
      b.classList.add(boa ? 'certo' : 'errado');
      b.textContent = (boa ? '✓ ' : '✗ ') + b.textContent;
    }
    $('cnao').hidden = true; $('cproxima').hidden = false;
    leitor.ler(fraseDe(p.m, p.alvo), null, { cfg: prova.vozes[p.v] });
  }
  function apurar() {
    const d = prova.adapta ? { vencedora: escolhida(prova) } : decidir(prova);
    if (d.extra) {
      prova.duelo = d.extra;
      prova.provas.push(...montarProvas(d.extra, prova.reserva));
      guardarProva();
      anotarTeste('quase empate entre ' + d.extra.map((v) => LETRAS[v]).join(' e ') + ', mais ' + (prova.provas.length - prova.pos) + ' frases');
      return perguntar();
    }
    resultado = prova.vozes[d.vencedora];
    const placar = prova.vozes.map((_, v) => {
      const dela = prova.provas.filter((x) => x.v === v);
      return [dela.filter((x) => x.r === x.alvo).length, dela.length];
    });
    const linhas = placar.map(([a, n], v) => 'Voz ' + LETRAS[v] + ': ' + (n ? 'acertou ' + a + ' de ' + n : 'não precisou testar'));
    anotarTeste('resultado: ' + linhas.join('; ') + ' | ficou ' + LETRAS[d.vencedora] + ' = ' + desc(resultado));
    const [a, n] = placar[d.vencedora];
    nota = { ok: a, n };
    prova = null; guardarProva();
    tela('cfim');
    // As vozes neurais ainda não leem mensagens novas, então só a do aparelho pode ser guardada.
    $('cusar').hidden = gravada(resultado.voz); $('cregistro').hidden = !comparando;
    dizer('', comparando ? 'Pronto! Você entendeu melhor a voz ' + LETRAS[d.vencedora] + '.' : 'Pronto! Esta é a sua voz.', comparando ? 'Agora mande o registro para quem cuida do app.' : a * 2 < n ? 'Ainda ficou difícil. Confira o volume e o aparelho auditivo e tente outro dia.' : 'Se gostar, é só guardar.');
    $('cplacar').replaceChildren(...linhas.map((t, v) => {
      const p = document.createElement('p');
      p.hidden = !placar[v][1];
      p.textContent = t + (v === d.vencedora ? ' ✓' : '');
      if (v === d.vencedora) p.className = 'venceu';
      return p;
    }));
    amostra();
  }

  const amostra = () => { leitor.parar(); leitor.ler('Oi! O almoço fica pronto daqui a pouco.', null, { cfg: resultado }); };
  // Compara a voz do aparelho, com o ajuste guardado, contra as neurais: preferência e depois acerto.
  async function comparar() {
    comparando = true; resultado = null; $('calibrar').hidden = false;
    const eu = vez + 1;
    tela('');
    dizer('', 'Preparando as vozes…', '');
    try { await Promise.all(NATURAIS.map(leitor.carregar)); }
    catch { if (eu === vez) $('cdica').textContent = 'Não consegui baixar as vozes. Confira a internet e tente de novo.'; return; }
    if (eu !== vez) return;
    const minha = leitor.cfg.voz;
    uris = [minha, ...NATURAIS];
    try { prova = JSON.parse(localStorage.prova || 'null'); } catch { prova = null; }
    if (prova?.comparando) { anotarTeste('voltou à comparação, na frase ' + (prova.pos + 1)); return apresentar(true); }
    zerar();
  }
  function comecar() {
    comparando = false;
    const nomes = leitor.vozes();
    const clara = (v) => /maria|francisca|luciana|female|feminin|google/i.test(v.name) ? 0 : 1;
    nomes.sort((a, b) => clara(a) - clara(b));
    uris = nomes.slice(0, MAX_VOZES).map((v) => v.voiceURI);
    resultado = null; $('calibrar').hidden = false;
    try { prova = JSON.parse(localStorage.prova || 'null'); } catch { prova = null; }
    if (prova?.adapta) { anotarTeste('voltou ao teste, na frase ' + (prova.pos + 1)); return apresentar(true); }
    zerar(nomes);
  }
  function zerar(nomes = leitor.vozes()) {
    prova = null; guardarProva(); resultado = null;
    frases = embaralha(FRASES_TESTE);
    rodada = 0;
    if (comparando) {
      passo = desafios(uris, { ...leitor.cfg }, []);
      anotarTeste('=== comparação v' + VERSAO + ': voz do aparelho (V1 tom' + leitor.cfg.tom + ' vel' + leitor.cfg.vel + ') contra as neurais');
      tela('cteste'); return rodar();
    }
    passo = desafios(uris, { voz: uris[0] || '', ...INICIO });
    anotarTeste('=== teste de voz v' + VERSAO + ', ' + nomes.length + ' vozes em português: '
      + (nomes.map((v) => 'V' + (uris.indexOf(v.voiceURI) + 1) + '=' + v.name + ' [' + v.voiceURI + (v.localService ? '' : ', internet') + ']').join('; ') || 'nenhuma'));
    tela('cteste'); rodar();
  }
  function fechar() { vez++; leitor.parar(); $('calibrar').hidden = true; }
  $('c1').onclick = () => escolher(1);
  $('c2').onclick = () => escolher(2);
  $('cigual').onclick = () => escolher(0);
  $('cnenhuma').onclick = () => escolher(0, true);
  $('cdenovo').onclick = () => { repetiu++; tocar(); };
  $('cparar').onclick = () => { anotarTeste('pulou para a parte 2 na comparação ' + rodada); prepararProva(atual[3], atual[2]); };
  $('ccomecar').onclick = perguntar;
  $('czerar').onclick = () => zerar();
  $('cproxima').onclick = perguntar;
  $('camostra').onclick = amostra;
  $('crefazer').onclick = () => zerar();
  $('csair').onclick = () => {
    anotarTeste(resultado ? 'saiu SEM guardar' : prova ? 'parou na frase ' + (prova.pos + 1) + ', para continuar depois' : 'saiu no meio, na comparação ' + rodada);
    fechar();
  };
  $('cusar').onclick = () => { anotarTeste('guardou'); fechar(); aoTerminar(resultado, nota); };
  $('cregistro').onclick = () => { fechar(); location.href = 'diagnostico.html?v=56#registro'; };
  return { comecar, comparar };
}
