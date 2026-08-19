/**
 * Harness pra afinar os prompts do DeepSeek.
 *
 *   npx tsx scripts/testar-prompts.ts           # os dois padrões
 *   npx tsx scripts/testar-prompts.ts GERAL     # só um
 *
 * Chama o serviço de verdade (src/services/deepseek.ts), então o que sai aqui
 * é exatamente o que vai parar no .docx. Depois de editar os prompts, rode de
 * novo e compare.
 *
 * As anotações são propositalmente bagunçadas — sem pontuação, abreviadas,
 * fora de ordem. Testar com texto limpo esconde o quanto o prompt trabalha.
 *
 * Não faz parte do build (tsconfig só inclui src/).
 */
import "dotenv/config";
import { gerarConteudoGeral, gerarConteudoProjeto } from "../src/services/deepseek.js";
import type { EntradaGeral, EntradaProjeto } from "../src/schemas/relatorio.js";

const ENTRADA_GERAL: EntradaGeral = {
  periodoInicio: new Date("2026-08-10"),
  periodoFim: new Date("2026-08-14"),
  statusGeral: "Em andamento",
  projetos: [
    {
      nome: "Clubbix",
      status: "Em andamento",
      dataInicio: new Date("2026-07-01"),
      dataAtualizacao: new Date("2026-08-14"),
      entradaBruta: `fiz a tela de listagem de eventos (react + tailwind), ficou responsiva
integrei com o endpoint GET /eventos que o joão fez
bug: quando nao tem evento a tela fica em branco em vez de mostrar mensagem, ainda nao arrumei
tô travada na paginação pq nao sei se o back vai mandar cursor ou offset, perguntei no grupo e ninguem respondeu
proxima sprint acho que vou pegar a tela de detalhe do evento`,
    },
    {
      nome: "Infra e deploy",
      status: "Concluído",
      dataInicio: new Date("2026-08-05"),
      dataAtualizacao: new Date("2026-08-11"),
      entradaBruta: `ajudei o joão a configurar o deploy na vps, deu erro de permissao no nginx mas resolvemos
fiquei estudando docker compose pq nao tinha entendido os volumes
quebrei o banco de dev sem querer kkkk mas o joão me ensinou a resetar
documentei o processo de deploy no notion, ficou bom`,
    },
  ],
};

const ENTRADA_PROJETO: EntradaProjeto = {
  nomeProjeto: "Clubbix",
  subtitulo: "Módulo de eventos",
  entradaBruta: `sprint 3 do clubbix
fiz a tela de listagem de eventos em react com tailwind, ficou responsiva
integrei com o GET /eventos
bug: sem evento a tela fica branca em vez de mostrar mensagem
falta o filtro por data, design ja ta no figma
travada na paginação, nao sei se vem cursor ou offset
proxima sprint: tela de detalhe`,
};

function separador(titulo: string) {
  console.log(`\n${"=".repeat(70)}\n${titulo}\n${"=".repeat(70)}`);
}

/** Imprime o JSON de forma legível, pra dar pra julgar o tom de cada campo. */
function mostrar(valor: unknown, recuo = "") {
  if (Array.isArray(valor)) {
    if (!valor.length) console.log(recuo + "(vazio)");
    valor.forEach((v, i) => {
      if (typeof v === "object" && v !== null) {
        console.log(`${recuo}[${i}]`);
        mostrar(v, recuo + "  ");
      } else {
        console.log(`${recuo}- ${v}`);
      }
    });
    return;
  }
  if (typeof valor === "object" && valor !== null) {
    for (const [chave, v] of Object.entries(valor)) {
      if (typeof v === "object" && v !== null) {
        console.log(`${recuo}${chave}:`);
        mostrar(v, recuo + "  ");
      } else {
        console.log(`${recuo}${chave}: ${v}`);
      }
    }
    return;
  }
  console.log(recuo + String(valor));
}

const alvo = process.argv[2]?.toUpperCase();
const rodarGeral = !alvo || alvo === "GERAL";
const rodarProjeto = !alvo || alvo === "PROJETOS";

if (rodarGeral) {
  separador("GERAL (semanal) — 2 projetos, chamadas em paralelo");
  const inicio = Date.now();
  try {
    const conteudo = await gerarConteudoGeral(ENTRADA_GERAL);
    console.log(`(${((Date.now() - inicio) / 1000).toFixed(1)}s)\n`);
    mostrar(conteudo);
  } catch (err) {
    console.error(`!! FALHOU: ${(err as Error).message}`);
  }
}

if (rodarProjeto) {
  separador("PROJETOS — relatório aprofundado de um projeto");
  const inicio = Date.now();
  try {
    const conteudo = await gerarConteudoProjeto(ENTRADA_PROJETO);
    console.log(`(${((Date.now() - inicio) / 1000).toFixed(1)}s)\n`);
    mostrar(conteudo);
  } catch (err) {
    console.error(`!! FALHOU: ${(err as Error).message}`);
  }
}

console.log();
