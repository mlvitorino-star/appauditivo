// O reconhecimento de voz não põe pontuação em português. Aqui as pausas de quem falou (quebras de linha) e
// algumas palavras que começam uma ideia nova viram ponto e vírgula, para o texto ser lido com respiro.
// Na dúvida, não corta: uma pausa no lugar errado atrapalha mais do que a falta dela.
const listaDe = (t) => new Set(t.split(' '));
// Palavras que pedem continuação: nunca há pausa logo depois delas.
const PRENDE = listaDe('o a os as um uma uns umas de do da dos das em no na nos nas ao à aos às por pelo pela para pra pro com sem sobre até que se e ou mas porque quando como não já só muito mais menos bem tão meu minha seu sua nosso nossa esse essa este esta aquele aquela isso eu você vocês ele ela eles elas nós gente é foi era está tá vai vou vamos quer quero tem tenho me te lhe');
// Terminar numa destas é sinal de fala cortada no meio.
const ABERTA = listaDe('o a os as um uma uns umas de do da dos das em no na nos nas ao à aos às por pelo pela para pra pro com sem e ou mas porque que meu minha seu sua');
// Começos que completam a frase anterior: uma pausa antes deles foi só hesitação.
const CONTINUA = listaDe('de do da dos das em no na nos nas ao à aos às por pelo pela para pra pro com sem sobre até');
const IDEIA = listaDe('eu você vocês ele ela eles elas nós vou vamos olha oi quer qual cadê será obrigado obrigada tchau'); // frase nova
const LIGACAO = { mas: 2, porque: 3, então: 3, aí: 4, depois: 4, quando: 5, se: 5 }; // vírgula, depois de tantas palavras
const CHAMADO = listaDe('pai papai vô vovô osni'); // quem está ouvindo: "obrigado, pai"
const RESPOSTA = listaDe('sim não claro olha ah bom certo'); // "sim, eu vou"
const PEDIDO = listaDe('me liga avisa vem traz pega fala'); // "quando chegar, me liga"
const CUMPRIMENTO = /^(oi|olá|bom|boa)$/;
// Só o que é quase sempre pergunta. "Você vai", "você tem" e "está tudo bem" ficam de fora: podem ser afirmação.
const PERGUNTAS = [
  /^((e|mas|pai|osni|oi pai|oi),? )?(qual|quais|cadê|quer|será que|que horas|que dia|por que|(o )?que (você|vocês|é isso|foi|houve|aconteceu)|de quem|com quem|para onde|pra onde)( |$)/i,
  /^((e|mas|pai|osni|oi pai|oi),? )?(você|vocês|cê) (quer|querem|já|viu|viram|tomou|comeu|dormiu|lembra|lembram|sabe|sabem|pode|podem|consegue|conseguem|gosta|gostou|gostaram|entendeu|ouviu|precisa de|está bem|tá bem|está ouvindo|tá ouvindo|está me ouvindo|tá me ouvindo)( |$)/i,
  /^((e|mas|pai|osni|oi pai|oi),? )?(onde|como|quem|quanto|quantos|quantas) (você|vocês|é|está|tá|foi|fica|vai|custa|que é|que está|que foi)( [^ ,]+){0,4}$/i,
  /^quando (você|vocês|é|vai|foi)(?!.* \S+[aei]r( |$))( [^ ,]+){0,4}$/i,
  /^(já|vamos) (tomou|comeu|almoçou|jantou|dormiu|chegou)( [^ ,]+){0,4}$/i,
  /^(oi|olá|bom dia|boa tarde|boa noite)(,| ).*tudo (bem|bom)( com .*|, \S+)?$/i,
  /(, né| hein| não é| ou não)$/i,
];
const PERGUNTA = { test: (f) => PERGUNTAS.some((r) => r.test(f)) };
// Para o registro: só quantidades, nunca o texto.
const resumoPausas = (t) => t.trim().split(/\s+/).length + ' palavras, pausas longas ' + (t.match(/\n/g) || []).length + ' curtas ' + (t.match(/\t/g) || []).length +
  ', vírgulas ' + (t.match(/,/g) || []).length + ' pontos ' + (t.match(/[.!?](?=\s|$)/g) || []).length;
const limpa = (w) => (w || '').toLowerCase().replace(/[^\p{L}]/gu, '');

function pontuarTrecho(t) {
  const w = t.split(' '), frases = [];
  let g = [], desde = 0; // desde: onde começou o pedaço depois da última vírgula
  const virgula = () => { if (!/,$/.test(g[g.length - 1])) g[g.length - 1] += ','; desde = g.length; };
  const fecha = () => { if (g.length) frases.push(g.join(' ')); g = []; desde = 0; };
  w.forEach((palavra, i) => {
    const p = limpa(palavra), antes = limpa(w[i - 1]), depois = limpa(w[i + 1]), n = g.length - desde, resta = w.length - i;
    const inicio = limpa(g[desde]), primeira = limpa(g[0]);
    const eDepois = /^(depois|aí|então)$/.test(antes) && limpa(w[i - 2]) === 'e'; // "e depois eu passo" anda junto
    // Respirou e começou outra ideia: ponto, menos depois de "quando..." e "se...".
    if (!n && g.length >= 4 && resta > 1 && IDEIA.has(p) && !/^(quando|se)$/.test(primeira)) { g.push(g.pop().replace(/[,;:]$/, '')); fecha(); }
    else if (n && g.length === 1 && (CHAMADO.has(antes) || (RESPOSTA.has(antes) && (IDEIA.has(p) || CHAMADO.has(p))))) virgula();
    else if (n && !PRENDE.has(antes) && !eDepois) {
      const nova = IDEIA.has(p) || (p === 'a' && depois === 'gente');
      const porfavor = p === 'por' && depois === 'favor';
      if ((CHAMADO.has(p) && resta === 1) || (p === 'né' && resta === 1) || (porfavor && resta === 2)) virgula();
      else if (resta > 1) {
        const condicao = /^(quando|se)$/.test(inicio) && n >= 3 && (nova || PEDIDO.has(p));
        const saudacao = p === 'tudo' && /^(bem|bom)$/.test(depois) && CUMPRIMENTO.test(primeira);
        const oi = nova && n <= 3 && /^(oi|olá|olha)$/.test(inicio);
        const depoisDoChamado = nova && CHAMADO.has(antes) && n <= 3;
        // "banana, laranja e uva" não leva vírgula; "fui lá, e ele não estava" leva. "Passo aí para te ver" não.
        const ligou = p === 'e' ? (n >= 3 && (IDEIA.has(depois) || /^(depois|aí)$/.test(depois))) || (n >= 5 && /^(o|a)$/.test(depois))
          : /^(aí|depois)$/.test(p) && IDEIA.has(depois) ? n >= 2 : n >= LIGACAO[p] && !(/^(aí|depois)$/.test(p) && CONTINUA.has(depois));
        if (saudacao || oi || depoisDoChamado || condicao || ligou) virgula();
        else if (nova && n >= 4) fecha();
      }
    }
    g.push(palavra);
    if (/[,;:]$/.test(palavra)) desde = g.length;
    if (antes === 'tudo' && /^(bem|bom)$/.test(p) && CUMPRIMENTO.test(primeira) && resta > 1 && !CONTINUA.has(depois) && !CHAMADO.has(depois)) fecha();
  });
  fecha();
  return frases;
}
// Depois de uma pausa longa há quase sempre um sinal: vírgula, ou nada (e aí vira ponto) se é ideia nova.
// Não depende de quantas palavras já vieram depois, senão a vírgula aparece e some enquanto a pessoa fala.
function juntaLinhas(ant, l) {
  const a = ant.split(' '), w = l.split(' '), p = limpa(w[0]), inicio = limpa(a[0]);
  if (limpa(a[a.length - 1]) === 'não' && a.length > 1) return ''; // "falou que não / vai chover": não arrisca
  if (p === 'ou' || CONTINUA.has(p)) return ' '; // "comprei limão / na feira": só hesitou
  if (p === 'e') return ', ';
  if (PERGUNTA.test(ant)) return '';
  if (/^(quando|se)$/.test(inicio) && !ant.includes(',')) return ', ';
  if (a.length <= 2) return ', '; // "oi pai", "sim", "então"
  if (PERGUNTA.test(l) || IDEIA.has(p) || (p === 'a' && limpa(w[1]) === 'gente')) return '';
  if (/^(quando|se)$/.test(p)) return '';
  return a.length - a.findLastIndex((x) => /,$/.test(x)) > 15 ? '' : ', '; // frase já comprida: melhor um ponto
}
// Quem dita "vírgula" ou "ponto final" quer o sinal, não a palavra. "Ponto" sozinho fica, por causa de "ponto de ônibus".
const FALADOS = [[/ ponto de interrogação(?= |$)/gi, '?'], [/ ponto de exclamação(?= |$)/gi, '!'], [/ ponto final(?= |$)/gi, '.'], [/ vírgula(?= |$)/gi, ',']];
function pontuar(texto) {
  for (const [dito, sinal] of FALADOS) texto = texto.replace(dito, sinal);
  texto = texto.replace(/([.!?]) (\p{Ll})/gu, (_, s, l) => s + ' ' + l.toUpperCase());
  // Pausa curta de quem fala (tabulação): vírgula, menos onde ela partiria uma expressão.
  texto = texto.replace(/(\S+) *\t\s*(?=(\S+))/g, (_, a, b) =>
    a + (/[.!?…,;:]$/.test(a) || PRENDE.has(limpa(a)) || CONTINUA.has(limpa(b)) || /^(ou|que)$/.test(limpa(b)) ? ' ' : ', '));
  const linhas = [];
  for (const l of texto.split(/\n+/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
    const ant = linhas[linhas.length - 1];
    if (ant && !/[.!?…,;:]$/.test(ant)) {
      if (ABERTA.has(limpa(ant.split(' ').pop()))) { linhas[linhas.length - 1] += ' ' + l; continue; }
      const emenda = juntaLinhas(ant, l);
      if (emenda) { linhas[linhas.length - 1] += emenda + l; continue; }
    }
    linhas.push(l);
  }
  return linhas.flatMap((l) => (/[.!?…](\s|$)/.test(l) ? [l] : pontuarTrecho(l)))
    .map((f, i, todas) => {
      f = f[0].toUpperCase() + f.slice(1);
      if (/[.!?…,;:]$/.test(f) || ABERTA.has(limpa(f.split(' ').pop()))) return f; // fala cortada no meio fica aberta
      // "falou que não / vai chover": um ponto aqui poderia inverter o sentido, então fica só a quebra de linha.
      if (/ não$/i.test(f) && i < todas.length - 1) return f;
      return f + (PERGUNTA.test(f) ? '?' : '.');
    }).join('\n');
}
// Enquanto a pessoa ainda fala, mostra a pontuação do meio, mas não fecha a última frase.
const pontuarParcial = (texto) => pontuar(texto).replace(/[.?]$/, '');
// Quem fala avisou que é pergunta: vale para a última frase.
const comoPergunta = (texto) => texto.replace(/[\s.!?…,;:]*$/, '?');
// O reconhecimento corrige e reescreve o que já ouviu, então a posição de uma pausa não pode ser só um número.
// Procura em w, perto da posição i, o ponto que vem depois das mesmas palavras (antes: as duas últimas). -1 se não achar.
function acharLugar(w, antes, i) {
  const [a2, a1] = [antes[antes.length - 2], antes[antes.length - 1]].map(limpa);
  let melhor = -1, nota = 0;
  for (let j = Math.max(1, i - 5); j <= Math.min(w.length, i + 5); j++) {
    if (limpa(w[j - 1]) !== a1) continue;
    const n = 2 + (j > 1 && a2 && limpa(w[j - 2]) === a2 ? 1 : 0) - Math.abs(j - i) * 0.15;
    if (n > nota) { nota = n; melhor = j; }
  }
  return melhor;
}
// cortes: [{ i, antes, sinal }]. Devolve o texto com as pausas no lugar.
function porPausas(w, cortes) {
  const sinais = new Map();
  for (const c of cortes) {
    const j = acharLugar(w, c.antes, c.i), k = j < 0 ? c.i : j;
    if (k > 0 && k < w.length && sinais.get(k) !== '\n') sinais.set(k, c.sinal);
  }
  return w.map((x, i) => (i ? sinais.get(i) || ' ' : '') + x).join('');
}
