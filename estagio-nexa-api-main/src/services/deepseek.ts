import {
  conteudoProjetoSchema,
  conteudoRelatorioProjetoSchema,
  type ConteudoGeral,
  type ConteudoProjeto,
  type ConteudoRelatorioProjeto,
  type EntradaGeral,
  type EntradaProjeto,
  type ProjetoEntrada,
} from "../schemas/relatorio.js";

const DEEPSEEK_URL = "https://api.deepseek.com/chat/completions";

/** Teto por chamada. A rota devolve 502 quando estoura. */
const TIMEOUT_MS = 60_000;

/**
 * Regras de redação. Cada uma corrige um comportamento observado do modelo:
 * ele emitia Markdown (que apareceria literal no Word), abria com "Aqui está
 * o relatório", narrava em terceira pessoa avaliando a estagiária, e atribuía
 * cargo a colegas. Ver scripts/testar-prompts.ts pra reproduzir.
 *
 * Nada de data, status ou nome de projeto sai daqui — isso é factual e vem do
 * formulário. O modelo só escreve texto.
 */
const REGRAS = `
REGRAS DE REDAÇÃO (valem pra todo campo de texto):
- Escreva em primeira pessoa, como a própria estagiária relatando o que fez
  ("configurei", "aprendi", "fiquei travada em"). Nunca escreva sobre ela em
  terceira pessoa e nunca avalie o desempenho dela.
- Texto puro. Nada de Markdown: sem #, sem *, sem **, sem crase. O texto vai
  direto pra dentro de um documento Word.
- Use somente o que está nas anotações. Não atribua cargo ou senioridade a
  ninguém, não acrescente elogio, recomendação nem conclusão que não esteja lá.
- Não invente data, prazo, número, versão nem status. Se as anotações não
  disserem, simplesmente não mencione.
- Português formal e direto. Corrija a gramática e a informalidade das
  anotações sem inflar o texto.
- Itens de lista são frases curtas, uma ação por item, sem numerar.

O TAMANHO DO TEXTO SEGUE O TAMANHO DA ANOTAÇÃO. Anotação de uma linha vira
texto de uma linha. Preencher campo com frase genérica só pra ele não ficar
curto é o pior erro que você pode cometer aqui. Estas frases, e qualquer
outra parecida, estão proibidas porque não dizem nada:
  "frente de trabalho dedicada ao projeto em questão"
  "com foco em testes e validação de funcionalidades"
  "a semana transcorreu de maneira produtiva"
  "estabelecendo a base para os próximos registros"

CAMPO VAZIO É MELHOR QUE CAMPO INVENTADO. Se a anotação não sustentar um
campo, devolva string vazia ("") ou lista vazia ([]). O documento sabe omitir
seção vazia. Ninguém vai reclamar de um relatório curto; vão reclamar de um
relatório que afirma coisas que não aconteceram.

Você está relatando o trabalho real de uma pessoa, que vai assinar isto. Não
escreva nada que ela não conseguiria confirmar olhando as próprias anotações.`;

interface DeepSeekResponse {
  choices: { message: { content: string } }[];
}

/**
 * Uma chamada ao DeepSeek em modo JSON. O modo exige a palavra "json" no
 * prompt — daí ela aparecer explicitamente nas instruções de cada chamada.
 */
async function pedirJson(promptSistema: string, promptUsuario: string): Promise<unknown> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) throw new Error("DEEPSEEK_API_KEY não configurada");

  let resposta: Response;
  try {
    resposta = await fetch(DEEPSEEK_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "deepseek-chat",
        messages: [
          { role: "system", content: promptSistema },
          { role: "user", content: promptUsuario },
        ],
        temperature: 0.3,
        response_format: { type: "json_object" },
      }),
      // Sem timeout, uma chamada travada segura o request do Fastify pra
      // sempre e a estagiária fica num spinner que nunca resolve.
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new Error(`DeepSeek não respondeu em ${TIMEOUT_MS / 1000}s`);
    }
    throw err;
  }

  if (!resposta.ok) {
    const texto = await resposta.text();
    throw new Error(`Erro na API do DeepSeek (${resposta.status}): ${texto}`);
  }

  const dados = (await resposta.json()) as DeepSeekResponse;
  const conteudo = dados.choices?.[0]?.message?.content;
  if (!conteudo) throw new Error("DeepSeek retornou resposta vazia");

  try {
    return JSON.parse(conteudo);
  } catch {
    throw new Error("DeepSeek devolveu um JSON inválido");
  }
}

// ---------------------------------------------------------------------------
// Relatório semanal (GERAL)
// ---------------------------------------------------------------------------

const PROMPT_PROJETO_DO_SEMANAL = `Você redige a seção de um projeto dentro do
relatório semanal de estágio da Software House - Univag, a partir das anotações
cruas da estagiária sobre aquele projeto.

Responda em json, exatamente com estas chaves:
{
  "visaoGeral": "um parágrafo curto sobre o que é a frente de trabalho",
  "atividadesRealizadas": ["o que foi feito no período"],
  "funcionalidadesConsolidadas": ["o que já está pronto e funcionando"],
  "proximosPassos": ["o que vem a seguir"],
  "principaisEntregas": "no máximo 12 palavras, só o que foi entregue"
}

Se as anotações não sustentarem uma das listas, devolva ela vazia ([]) em vez
de inventar item. "funcionalidadesConsolidadas" costuma ficar vazia quando a
estagiária não disser que algo já está pronto.

"principaisEntregas" vai numa célula de tabela: cita só o que foi concluído,
sem bloqueio, sem estudo, sem enumerar tudo que aconteceu. Uma frase.

Bloqueio e bug em aberto são "proximosPassos", não "atividadesRealizadas" —
lá vai só o que de fato foi feito.
${REGRAS}`;

const PROMPT_SUMARIO = `Você escreve o sumário executivo do relatório semanal
de estágio da Software House - Univag. Receberá as anotações de todos os projetos
do período.

Responda em json, exatamente com esta chave:
{ "sumarioExecutivo": "no máximo 4 frases amarrando a semana como um todo" }

É síntese, não resumo item a item: diga em que a semana se concentrou e como
ela foi, sem repetir a lista de atividades — ela já aparece adiante no
documento, projeto por projeto. Não cite bug nem detalhe técnico específico.
${REGRAS}`;

function descreverProjeto(projeto: ProjetoEntrada): string {
  return `Projeto: ${projeto.nome}\nAnotações:\n${projeto.entradaBruta}`;
}

export async function gerarConteudoGeral(entrada: EntradaGeral): Promise<ConteudoGeral> {
  // Uma chamada por projeto, em paralelo. Pedir tudo num JSON só faria o
  // modelo ter que manter a ordem dos projetos — e um desalinhamento colocaria
  // o texto de um projeto embaixo do nome de outro, erro caro e silencioso.
  const [sumario, ...projetos] = await Promise.all([
    pedirJson(
      PROMPT_SUMARIO,
      entrada.projetos.map(descreverProjeto).join("\n\n---\n\n")
    ),
    ...entrada.projetos.map((p) => pedirJson(PROMPT_PROJETO_DO_SEMANAL, descreverProjeto(p))),
  ]);

  const sumarioExecutivo = (() => {
    const valor = (sumario as { sumarioExecutivo?: unknown })?.sumarioExecutivo;
    if (typeof valor !== "string" || !valor.trim()) {
      throw new Error("DeepSeek não devolveu o sumário executivo");
    }
    return valor;
  })();

  return {
    sumarioExecutivo,
    projetos: projetos.map((bruto, i) => {
      const parse = conteudoProjetoSchema.safeParse(bruto);
      if (!parse.success) {
        throw new Error(
          `DeepSeek devolveu um formato inesperado para "${entrada.projetos[i]!.nome}": ${parse.error.message}`
        );
      }
      return parse.data;
    }),
  };
}

// ---------------------------------------------------------------------------
// Relatório de um projeto (PROJETOS)
// ---------------------------------------------------------------------------

const PROMPT_RELATORIO_PROJETO = `Você redige o relatório aprofundado de um
projeto no padrão da Software House - Univag, a partir das anotações cruas da
estagiária.

Responda em json, exatamente com estas chaves:
{
  "visaoGeral": "um a três períodos situando o projeto e o trabalho nele",
  "secoes": [{ "titulo": "nome curto do assunto", "descricao": "o texto da seção" }],
  "consideracoesFinais": "fechamento curto: onde o projeto está e o que vem"
}

Cada seção é um assunto distinto que as anotações sustentem (uma frente de
trabalho, um bloqueio, uma entrega). Use de duas a cinco seções. Não crie
seção pra assunto que as anotações não citam.
${REGRAS}`;

export async function gerarConteudoProjeto(
  entrada: EntradaProjeto
): Promise<ConteudoRelatorioProjeto> {
  const bruto = await pedirJson(
    PROMPT_RELATORIO_PROJETO,
    `Projeto: ${entrada.nomeProjeto}${
      entrada.subtitulo ? `\nEscopo: ${entrada.subtitulo}` : ""
    }\nAnotações:\n${entrada.entradaBruta}`
  );

  const parse = conteudoRelatorioProjetoSchema.safeParse(bruto);
  if (!parse.success) {
    throw new Error(`DeepSeek devolveu um formato inesperado: ${parse.error.message}`);
  }
  return parse.data;
}

/** Exportado só pra tipagem em quem consome. */
export type { ConteudoProjeto };
