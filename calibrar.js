// Teste de voz em duas partes.
// Parte 1, preferência: toca duas opções, a pessoa diz qual entendeu melhor, e a vencedora enfrenta a próxima.
// Parte 2, acerto: três finalistas falam frases sem mostrar o texto, e a pessoa toca na frase que ouviu.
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
const LIMITES = { tom: [0.6, 1.8], vel: [0.5, 1.3], pausa: [0, 0.9] };
// O que afinar, com que passo, para que lado tentar primeiro e quantos passos no máximo.
const ETAPAS = [['pausa', 0.3, 1, 2], ['vel', 0.2, -1, 2], ['tom', 0.25, -1, 1]];
const MAX_VOZES = 6;

const arredonda = (x) => Math.round(x * 100) / 100;
const embaralha = (l) => l.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const palavrasDe = (m, alvo) => [MODELOS[m][1][alvo >> 1], MODELOS[m][2][alvo & 1]];
const fraseDe = (m, alvo) => { const p = palavrasDe(m, alvo); return MODELOS[m][0].replace('#', p[0]).replace('#', p[1]); };

// Gera os desafios da parte 1; recebe de volta true quando o desafiante venceu. Cada um traz [melhor, desafiante, vice].
function* desafios(vozes, inicio) {
  let melhor = { ...inicio }, vice = null;
  for (const v of vozes) {
    if (v === melhor.voz) continue;
    const novo = { ...melhor, voz: v };
    if (yield [melhor, novo, vice]) { vice = melhor.voz; melhor = novo; } else vice = vice ?? v;
  }
  for (const [k, passo, lado, vezes] of ETAPAS) {
    for (const sentido of [lado, -lado]) {
      let ganhou = false;
      for (let i = 0; i < vezes; i++) {
        const x = arredonda(melhor[k] + sentido * passo);
        if (x < LIMITES[k][0] || x > LIMITES[k][1]) break;
        const novo = { ...melhor, [k]: x };
        if (!(yield [melhor, novo, vice])) break;
        melhor = novo; ganhou = true;
      }
      if (ganhou) break;
    }
  }
  return [melhor, vice];
}
// Finalistas: a preferida, a mesma mais lenta e pausada, e a segunda voz (ou outro tom, se só houver uma voz).
function finalistas(melhor, vice) {
  const outroTom = { ...melhor, tom: arredonda(melhor.tom + (melhor.tom - 0.25 >= LIMITES.tom[0] ? -0.25 : 0.25)) };
  const calma = { ...melhor, vel: Math.max(LIMITES.vel[0], arredonda(melhor.vel - 0.2)), pausa: Math.min(LIMITES.pausa[1], arredonda(melhor.pausa + 0.3)) };
  const igual = calma.vel === melhor.vel && calma.pausa === melhor.pausa;
  const lista = [melhor, igual ? { ...melhor, vel: arredonda(melhor.vel + 0.2) } : calma];
  lista.push(vice && vice !== melhor.voz ? { ...melhor, voz: vice } : outroTom);
  return lista;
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
  let passo, atual, par, frase, rodada, ordem, resultado, uris = [], tempos = [0, 0], repetiu = 0, frases = [];
  let prova = null, quando = 0, vez = 0; // vez muda a cada tela, para sons atrasados não mexerem na tela seguinte
  const desc = (c) => 'V' + (uris.indexOf(c.voz) + 1) + ' tom' + c.tom + ' vel' + c.vel + ' pausa' + c.pausa;
  const tela = (qual) => { vez++; for (const t of ['cteste', 'cintro', 'cprova', 'cfim']) $(t).hidden = t !== qual; $('calibrar').scrollTop = 0; };
  const dizer = (num, titulo, dica) => { $('cnum').textContent = num; $('ctitulo').textContent = titulo; $('cdica').textContent = dica; };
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
  // "Iguais" e "nenhuma" mantêm a voz atual.
  const escolher = (n, nenhuma) => {
    anotar(nenhuma ? 'NÃO ENTENDEU NENHUMA' : n ? 'escolheu ' + n + 'ª' : 'iguais');
    rodar(n !== 0 && (n === 2) === ordem);
  };

  // ---------- parte 2 ----------
  function prepararProva(melhor, vice) {
    const modelos = embaralha(MODELOS.map((_, i) => i));
    prova = { vozes: finalistas(melhor, vice), pos: 0, reserva: modelos.slice(POR_VOZ, POR_VOZ + DESEMPATE), provas: montarProvas([0, 1, 2], modelos.slice(0, POR_VOZ)) };
    guardarProva();
    anotarTeste('finalistas: ' + prova.vozes.map((c, i) => 'ABC'[i] + '=' + desc(c)).join('; '));
    apresentar(false);
  }
  function apresentar(voltando) {
    leitor.parar(); tela('cintro');
    dizer('Parte 2 de 2', voltando ? 'Vamos continuar?' : 'Agora, o que você ouviu?',
      voltando ? 'Você parou na frase ' + (prova.pos + 1) + ' de ' + prova.provas.length + '.'
        : 'Uma voz fala uma frase. Depois, toque na frase que você ouviu. São ' + prova.provas.length + ' frases, e você pode parar quando quiser.');
    $('ccomecar').textContent = voltando ? 'Continuar' : 'Começar';
    $('czerar').hidden = !voltando;
  }
  function perguntar() {
    leitor.parar();
    if (prova.pos >= prova.provas.length) return apurar();
    const p = prova.provas[prova.pos], cfg = prova.vozes[p.v];
    tela('cprova');
    const eu = vez;
    dizer('Parte 2 de 2, frase ' + (prova.pos + 1) + ' de ' + prova.provas.length, 'Escute com atenção…', '');
    $('copcoes').replaceChildren(); $('cnao').hidden = $('cproxima').hidden = true;
    setTimeout(() => {
      if (eu !== vez) return;
      leitor.ler(fraseDe(p.m, p.alvo), null, { cfg, fim: () => { if (eu === vez) opcoes(p); } });
    }, 500);
  }
  function opcoes(p) {
    $('ctitulo').textContent = 'Qual frase você ouviu?';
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
    anotarTeste('frase ' + (prova.pos + 1) + ' voz ' + 'ABC'[p.v] + ' | "' + fraseDe(p.m, p.alvo) + '" | '
      + (certo ? 'ACERTOU' : r < 0 ? 'não entendeu' : 'trocou ' + quis.map((w, i) => (w === ouviu[i] ? '' : w + ' por ' + ouviu[i])).filter(Boolean).join(' e '))
      + ' | respondeu em ' + ((Date.now() - quando) / 1000).toFixed(1) + 's');
    prova.pos++; guardarProva();
    $('ctitulo').textContent = certo ? 'Isso mesmo!' : 'A frase era esta:';
    for (const b of $('copcoes').children) { b.disabled = true; const e = Number(b.dataset.a) === p.alvo; b.hidden = !e; b.classList.toggle('cheio', e); }
    $('cnao').hidden = true; $('cproxima').hidden = false;
    leitor.ler(fraseDe(p.m, p.alvo), null, { cfg: prova.vozes[p.v] });
  }
  function apurar() {
    const d = decidir(prova);
    if (d.extra) {
      prova.duelo = d.extra;
      prova.provas.push(...montarProvas(d.extra, prova.reserva));
      guardarProva();
      anotarTeste('quase empate entre ' + d.extra.map((v) => 'ABC'[v]).join(' e ') + ', mais ' + (prova.provas.length - prova.pos) + ' frases');
      return perguntar();
    }
    resultado = prova.vozes[d.vencedora];
    const placar = prova.vozes.map((_, v) => {
      const dela = prova.provas.filter((x) => x.v === v);
      return [dela.filter((x) => x.r === x.alvo).length, dela.length];
    });
    const linhas = placar.map(([a, n], v) => 'Voz ' + 'ABC'[v] + ': acertou ' + a + ' de ' + n);
    anotarTeste('resultado: ' + linhas.join('; ') + ' | ficou ' + 'ABC'[d.vencedora] + ' = ' + desc(resultado));
    const [a, n] = placar[d.vencedora];
    prova = null; guardarProva();
    tela('cfim');
    dizer('', 'Pronto! Esta é a sua voz.', a * 2 < n ? 'Ainda ficou difícil. Confira o volume e o aparelho auditivo e tente outro dia.' : 'Se gostar, é só guardar.');
    $('cplacar').replaceChildren(...linhas.map((t, v) => {
      const p = document.createElement('p');
      p.textContent = t + (v === d.vencedora ? ' ✓' : '');
      if (v === d.vencedora) p.className = 'venceu';
      return p;
    }));
    amostra();
  }

  const amostra = () => { leitor.parar(); leitor.ler('Oi! O almoço fica pronto daqui a pouco.', null, { cfg: resultado }); };
  function comecar() {
    const nomes = leitor.vozes();
    const clara = (v) => /maria|francisca|luciana|female|feminin|google/i.test(v.name) ? 0 : 1;
    nomes.sort((a, b) => clara(a) - clara(b));
    uris = nomes.slice(0, MAX_VOZES).map((v) => v.voiceURI);
    resultado = null; $('calibrar').hidden = false;
    try { prova = JSON.parse(localStorage.prova || 'null'); } catch { prova = null; }
    if (prova) { anotarTeste('voltou ao teste, na frase ' + (prova.pos + 1)); return apresentar(true); }
    zerar(nomes);
  }
  function zerar(nomes = leitor.vozes()) {
    prova = null; guardarProva(); resultado = null;
    frases = embaralha(FRASES_TESTE);
    passo = desafios(uris, { voz: uris[0] || '', ...INICIO });
    rodada = 0;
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
  $('cparar').onclick = () => { anotarTeste('pulou para a parte 2 na comparação ' + rodada); prepararProva(atual[0], atual[2]); };
  $('ccomecar').onclick = perguntar;
  $('czerar').onclick = () => zerar();
  $('cproxima').onclick = perguntar;
  $('camostra').onclick = amostra;
  $('crefazer').onclick = () => zerar();
  $('csair').onclick = () => {
    anotarTeste(resultado ? 'saiu SEM guardar' : prova ? 'parou na frase ' + (prova.pos + 1) + ', para continuar depois' : 'saiu no meio, na comparação ' + rodada);
    fechar();
  };
  $('cusar').onclick = () => { anotarTeste('guardou'); fechar(); aoTerminar(resultado); };
  return { comecar };
}
