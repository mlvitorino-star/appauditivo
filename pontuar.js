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
const LIGACAO = { mas: 3, porque: 3, então: 4, e: 5, quando: 5, se: 5 }; // vírgula, depois de tantas palavras
const PERGUNTA = /^(qual|quais|cadê|quer|você quer|vocês querem|será que|que horas|por que)( |$)|^(oi|olá|bom dia|boa tarde|boa noite)(,| ).*tudo (bem|bom)$/i;
const limpa = (w) => (w || '').toLowerCase().replace(/[^\p{L}]/gu, '');

function pontuarTrecho(t) {
  const w = t.split(' '), frases = [];
  let g = [], desde = 0; // desde: onde começou o pedaço depois da última vírgula
  const virgula = () => { if (!/,$/.test(g[g.length - 1])) g[g.length - 1] += ','; desde = g.length; };
  const fecha = () => { if (g.length) frases.push(g.join(' ')); g = []; desde = 0; };
  w.forEach((palavra, i) => {
    const p = limpa(palavra), antes = limpa(w[i - 1]), n = g.length - desde, resta = w.length - i;
    const agente = p === 'a' && limpa(w[i + 1]) === 'gente';
    const eDepois = /^(depois|aí|então)$/.test(antes) && limpa(w[i - 2]) === 'e'; // "e depois eu passo" anda junto
    if (n && !PRENDE.has(antes) && !eDepois && resta > 1) {
      const condicao = /^(quando|se)$/.test(limpa(g[desde])) && n >= 3;
      const nova = IDEIA.has(p) || agente;
      const saudacao = p === 'tudo' && /^(oi|olá|bom|boa)$/.test(limpa(g[0])) && /^(bem|bom)$/.test(limpa(w[i + 1]));
      const oi = nova && n <= 3 && /^(oi|olá|olha)$/.test(limpa(g[desde]));
      // "banana, laranja e uva" não leva vírgula; "fui lá, e ele não estava" leva.
      const depois = limpa(w[i + 1]), ligou = p === 'e' ? (n >= 3 && (IDEIA.has(depois) || /^(depois|aí)$/.test(depois))) || (n >= 5 && /^(o|a)$/.test(depois)) : n >= LIGACAO[p];
      if (saudacao || oi || (nova && condicao) || ligou) virgula();
      else if (nova && n >= 4) fecha();
    }
    g.push(palavra);
    if (antes === 'tudo' && /^(oi|olá|bom|boa)$/.test(limpa(g[0])) && /^(bem|bom)$/.test(p) && resta > 2) fecha();
  });
  fecha();
  return frases;
}
// Quem dita "vírgula" ou "ponto final" quer o sinal, não a palavra. "Ponto" sozinho fica, por causa de "ponto de ônibus".
const FALADOS = [[/ ponto de interrogação(?= |$)/gi, '?'], [/ ponto de exclamação(?= |$)/gi, '!'], [/ ponto final(?= |$)/gi, '.'], [/ vírgula(?= |$)/gi, ',']];
function pontuar(texto) {
  for (const [dito, sinal] of FALADOS) texto = texto.replace(dito, sinal);
  texto = texto.replace(/([.!?]) (\p{Ll})/gu, (_, s, l) => s + ' ' + l.toUpperCase());
  const linhas = [];
  for (const l of texto.split(/\n+/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
    const ant = linhas[linhas.length - 1], primeira = limpa(l.split(' ')[0]);
    if (ant && !/[.!?…,;:]$/.test(ant)) {
      if (CONTINUA.has(primeira) || ABERTA.has(limpa(ant.split(' ').pop()))) { linhas[linhas.length - 1] += ' ' + l; continue; }
      if (primeira in LIGACAO && !/^(quando|se)$/.test(primeira)) { linhas[linhas.length - 1] += ', ' + l; continue; }
    }
    linhas.push(l);
  }
  return linhas.flatMap((l) => (/[.!?…,;:](\s|$)/.test(l) && !/^[^,]*, (e|mas|porque|então) [^.!?…;:,]*$/i.test(l) ? [l] : pontuarTrecho(l)))
    .map((f) => {
      f = f[0].toUpperCase() + f.slice(1);
      if (/[.!?…,;:]$/.test(f) || ABERTA.has(limpa(f.split(' ').pop()))) return f; // fala cortada no meio fica aberta
      return f + (PERGUNTA.test(f) ? '?' : '.');
    }).join('\n');
}
