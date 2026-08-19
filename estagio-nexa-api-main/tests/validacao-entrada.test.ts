import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { criarApp, dadosDeTeste, tokenPara, auth, IDS } from "./helpers/fixtures.js";
import type { DadosFake } from "./helpers/prismaFake.js";
import { MINIMO_ANOTACAO } from "../src/schemas/relatorio.js";

/**
 * A anotação curta demais é barrada ANTES de chegar na IA.
 *
 * O motivo é concreto: de "testando so" o modelo devolveu "frente de trabalho
 * dedicada ao projeto em questão" e afirmou que a semana "transcorreu de
 * maneira produtiva" — nada disso estava nas anotações. Com pouco texto ele
 * preenche o formulário com genérico, e isso vira documento oficial assinado.
 */

const gerarConteudoGeral = vi.fn();
const gerarConteudoProjeto = vi.fn();

vi.mock("../src/services/deepseek.js", () => ({
  gerarConteudoGeral: (...args: unknown[]) => gerarConteudoGeral(...args),
  gerarConteudoProjeto: (...args: unknown[]) => gerarConteudoProjeto(...args),
}));

let app: FastifyInstance;
let dados: DadosFake;

beforeEach(async () => {
  gerarConteudoGeral.mockReset();
  gerarConteudoProjeto.mockReset();
  dados = dadosDeTeste();
  ({ app } = await criarApp(dados));
});

afterEach(async () => {
  await app.close();
});

const ANOTACAO_BOA =
  "mexi na tela de listagem de eventos e integrei com o endpoint de eventos";

function corpoGeral(entradaBruta: string) {
  return {
    aba: "Semana 33",
    tipoPadrao: "GERAL",
    entrada: {
      periodoInicio: "2026-08-10",
      periodoFim: "2026-08-14",
      statusGeral: "Em andamento",
      projetos: [{ nome: "Clubbix", status: "Em andamento", entradaBruta }],
    },
  };
}

async function criar(corpo: unknown) {
  return app.inject({
    method: "POST",
    url: "/relatorios",
    headers: auth(tokenPara(app, IDS.ana, dados)),
    payload: corpo as never,
  });
}

describe("anotação curta demais não chega na IA", () => {
  it("recusa o caso real que motivou a regra ('testando so')", async () => {
    const resposta = await criar(corpoGeral("testando so"));

    expect(resposta.statusCode).toBe(400);
    expect(gerarConteudoGeral).not.toHaveBeenCalled();
  });

  it("a mensagem diz qual projeto e qual campo, não só 'dados inválidos'", async () => {
    const resposta = await criar(corpoGeral("testando so"));

    const erro = resposta.json().erro as string;
    expect(erro).toMatch(/Projetos 1/);
    expect(erro).toMatch(/Anotações/);
    expect(erro).toMatch(new RegExp(String(MINIMO_ANOTACAO)));
  });

  it("espaço em branco não conta como texto", async () => {
    const resposta = await criar(corpoGeral(" ".repeat(MINIMO_ANOTACAO + 20)));

    expect(resposta.statusCode).toBe(400);
    expect(gerarConteudoGeral).not.toHaveBeenCalled();
  });

  it("aponta o projeto certo quando só o segundo está curto", async () => {
    const resposta = await criar({
      aba: "Semana 33",
      tipoPadrao: "GERAL",
      entrada: {
        periodoInicio: "2026-08-10",
        periodoFim: "2026-08-14",
        statusGeral: "Em andamento",
        projetos: [
          { nome: "Clubbix", status: "Em andamento", entradaBruta: ANOTACAO_BOA },
          { nome: "Outro", status: "Em andamento", entradaBruta: "nada" },
        ],
      },
    });

    expect(resposta.statusCode).toBe(400);
    expect(resposta.json().erro).toMatch(/Projetos 2/);
  });

  it("vale também pro relatório de projeto", async () => {
    const resposta = await criar({
      aba: "Clubbix",
      tipoPadrao: "PROJETOS",
      entrada: { nomeProjeto: "Clubbix", entradaBruta: "testando so" },
    });

    expect(resposta.statusCode).toBe(400);
    expect(gerarConteudoProjeto).not.toHaveBeenCalled();
  });

  it("anotação de tamanho normal passa e chega na IA", async () => {
    gerarConteudoGeral.mockResolvedValue({
      sumarioExecutivo: "Resumo.",
      projetos: [
        {
          visaoGeral: "",
          atividadesRealizadas: ["Mexi na listagem"],
          funcionalidadesConsolidadas: [],
          proximosPassos: [],
          principaisEntregas: "Listagem",
        },
      ],
    });

    const resposta = await criar(corpoGeral(ANOTACAO_BOA));

    expect(resposta.statusCode).toBe(201);
    expect(gerarConteudoGeral).toHaveBeenCalledOnce();
  });
});

describe("a exportação não herda a régua da entrada", () => {
  it("relatório antigo com anotação curta continua exportável", async () => {
    // Se a leitura usasse o schema de entrada, subir o mínimo tornaria
    // inexportável todo relatório escrito antes da mudança.
    const { lerEntradaGeral } = await import("../src/schemas/relatorio.js");

    expect(() =>
      lerEntradaGeral({
        periodoInicio: "2026-08-10",
        periodoFim: "2026-08-14",
        statusGeral: "Em andamento",
        projetos: [{ nome: "Antigo", status: "Concluído", entradaBruta: "curto" }],
      })
    ).not.toThrow();
  });
});
