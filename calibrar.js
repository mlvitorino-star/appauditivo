// Teste de voz por comparação: toca duas opções, a pessoa diz qual entendeu melhor, e a vencedora
// enfrenta a próxima. Afina primeiro quem fala, depois as pausas, a velocidade e o tom.
const FRASES_TESTE = [
  'A farmácia fecha às seis horas.', 'O café já está na mesa.', 'Amanhã vai chover bastante.',
  'Sua consulta é na sexta-feira.', 'O cachorro dormiu no sofá.', 'Vamos passear depois do almoço.',
  'A chave ficou em cima da geladeira.', 'O filme começa às oito.', 'Trouxe pão quente da padaria.',
  'Sua neta ligou hoje cedo.', 'Fecha a janela, por favor.', 'O ônibus passa às dez e quinze.',
  'Comprei laranja e mamão na feira.', 'O remédio é depois do jantar.', 'Hoje faz muito calor na rua.',
  'A visita chega no sábado.',
];
// Ponto de partida: tom natural, calmo e pausado, como as locutoras de aviso que ele entende bem.
const INICIO = { tom: 1, vel: 0.85, pausa: 0.3 };
const LIMITES = { tom: [0.6, 1.8], vel: [0.5, 1.3], pausa: [0, 0.9] };
// O que afinar, com que passos e para que lado tentar primeiro.
const ETAPAS = [['pausa', [0.3], 1], ['vel', [0.2, 0.1], -1], ['tom', [0.25], -1]];
const MAX_VOZES = 6;

// Gera os desafios; recebe de volta true quando o desafiante venceu.
function* desafios(vozes, inicio) {
  let melhor = { ...inicio };
  for (const v of vozes) {
    if (v === melhor.voz) continue;
    const novo = { ...melhor, voz: v };
    if (yield [melhor, novo]) melhor = novo;
  }
  for (const [k, passos, lado] of ETAPAS) {
    for (const passo of passos) {
      for (const sentido of [lado, -lado]) {
        let ganhou = false;
        for (let i = 0; i < 2; i++) {
          const x = Math.round((melhor[k] + sentido * passo) * 100) / 100;
          if (x < LIMITES[k][0] || x > LIMITES[k][1]) break;
          const novo = { ...melhor, [k]: x };
          if (!(yield [melhor, novo])) break;
          melhor = novo; ganhou = true;
        }
        if (ganhou) break;
      }
    }
  }
  return melhor;
}

function criarCalibragem({ leitor, aoTerminar }) {
  const $ = (id) => document.getElementById(id);
  let passo, melhor, par, frase, rodada, ordem, resultado, uris = [], tempos = [0, 0], repetiu = 0;
  const desc = (c) => 'V' + (uris.indexOf(c.voz) + 1) + ' tom' + c.tom + ' vel' + c.vel + ' pausa' + c.pausa;
  // Mede quanto cada voz demorou: tempos iguais com velocidades diferentes mostram que o aparelho ignora o ajuste.
  function anotar(resposta) {
    const muda = ['voz', 'tom', 'vel', 'pausa'].filter((k) => par[0][k] !== par[1][k]).join();
    anotarTeste('#' + rodada + ' muda ' + muda + ' | 1ª ' + desc(par[0]) + ' ' + tempos[0] + 'ms | 2ª ' + desc(par[1]) + ' ' + tempos[1] + 'ms | '
      + resposta + (repetiu ? ' | ouviu ' + (repetiu + 1) + ' vezes' : '') + ' | "' + frase + '"');
  }
  const marcar = (n) => { $('c1').classList.toggle('cheio', n === 1); $('c2').classList.toggle('cheio', n === 2); };
  const liberar = (on) => { for (const b of ['c1', 'c2', 'cigual', 'cnenhuma', 'cdenovo']) $(b).disabled = !on; };

  function tocar() {
    leitor.parar(); liberar(false); marcar(0);
    $('cdica').textContent = 'Escute as duas vozes…';
    leitor.ler(frase, null, { cfg: par[0], inicio: () => { marcar(1); tempos[0] = Date.now(); }, fim: () => {
      marcar(0); tempos[0] = Date.now() - tempos[0];
      setTimeout(() => {
        if ($('calibrar').hidden || resultado) return;
        leitor.ler(frase, null, { cfg: par[1], inicio: () => { marcar(2); tempos[1] = Date.now(); }, fim: () => {
          marcar(0); tempos[1] = Date.now() - tempos[1]; liberar(true); $('cdica').textContent = 'Toque na que você entendeu melhor.';
        } });
      }, 700);
    } });
  }
  function rodar(venceu) {
    const r = passo.next(venceu);
    if (r.done) return terminar(r.value);
    melhor = r.value[0];
    rodada++; repetiu = 0;
    // A ordem é sorteada, porque a segunda vez que se ouve uma frase é sempre mais fácil.
    ordem = Math.random() < 0.5;
    par = ordem ? r.value : [r.value[1], r.value[0]];
    frase = frases[(rodada - 1) % frases.length];
    $('ctitulo').textContent = 'Qual você entendeu melhor?';
    $('cnum').textContent = 'Comparação ' + rodada;
    tocar();
  }
  function terminar(r) {
    resultado = r;
    anotarTeste('resultado: ' + desc(resultado));
    $('ctitulo').textContent = 'Pronto! Esta é a sua voz.';
    $('cdica').textContent = 'Se gostar, é só guardar.';
    $('cteste').hidden = true; $('cfim').hidden = false;
    amostra();
  }
  let frases = [];
  const amostra = () => { leitor.parar(); leitor.ler('Oi! O almoço fica pronto daqui a pouco.', null, { cfg: resultado }); };
  // "Iguais" mantém a voz atual.
  const escolher = (n, nenhuma) => {
    anotar(nenhuma ? 'NÃO ENTENDEU NENHUMA' : n ? 'escolheu ' + n + 'ª' : 'iguais');
    rodar(n !== 0 && (n === 2) === ordem);
  };
  function comecar() {
    const nomes = leitor.vozes();
    const clara = (v) => /maria|francisca|luciana|female|feminin|google/i.test(v.name) ? 0 : 1;
    nomes.sort((a, b) => clara(a) - clara(b));
    uris = nomes.slice(0, MAX_VOZES).map((v) => v.voiceURI);
    frases = FRASES_TESTE.map((f) => [Math.random(), f]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    passo = desafios(uris, { voz: uris[0] || '', ...INICIO });
    rodada = 0; resultado = null;
    anotarTeste('=== teste de voz v' + VERSAO + ', ' + nomes.length + ' vozes em português: '
      + (nomes.map((v, i) => 'V' + (i + 1) + '=' + v.name + ' [' + v.voiceURI + (v.localService ? '' : ', internet') + ']').join('; ') || 'nenhuma'));
    $('cteste').hidden = false; $('cfim').hidden = true; $('calibrar').hidden = false;
    rodar();
  }
  $('c1').onclick = () => escolher(1);
  $('c2').onclick = () => escolher(2);
  $('cparar').onclick = () => { leitor.parar(); anotarTeste('parou na comparação ' + rodada + ' e ficou com a melhor até ali'); terminar(melhor); };
  $('cigual').onclick = () => escolher(0);
  $('cnenhuma').onclick = () => escolher(0, true);
  $('cdenovo').onclick = () => { repetiu++; tocar(); };
  $('camostra').onclick = amostra;
  $('crefazer').onclick = comecar;
  $('csair').onclick = () => { anotarTeste(resultado ? 'saiu SEM guardar' : 'saiu no meio, na comparação ' + rodada); leitor.parar(); $('calibrar').hidden = true; };
  $('cusar').onclick = () => { anotarTeste('guardou'); leitor.parar(); $('calibrar').hidden = true; aoTerminar(resultado); };
  return { comecar };
}
