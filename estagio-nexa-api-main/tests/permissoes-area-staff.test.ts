import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { FastifyInstance } from "fastify";
import { criarApp, dadosDeTeste, tokenPara, auth, IDS } from "./helpers/fixtures.js";
import type { DadosFake } from "./helpers/prismaFake.js";

/**
 * /estagiarios e /estagiarios/:id/acompanhamentos são área de staff.
 * A estagiária só posta relatório — não gerencia cadastro nem lê as notas
 * que monitor/gestor escrevem sobre ela.
 */

let app: FastifyInstance;
let dados: DadosFake;

beforeEach(async () => {
  dados = dadosDeTeste();
  ({ app } = await criarApp(dados));
});

afterEach(async () => {
  await app.close();
});

const rotasDeEstagiarios = [
  { method: "GET" as const, url: "/estagiarios" },
  { method: "GET" as const, url: `/estagiarios/${IDS.estagiario}` },
  { method: "POST" as const, url: "/estagiarios", payload: { nome: "Alguém Novo" } },
  { method: "PUT" as const, url: `/estagiarios/${IDS.estagiario}`, payload: { nome: "Renomeado" } },
  { method: "DELETE" as const, url: `/estagiarios/${IDS.estagiario}` },
];

const rotasDeAcompanhamentos = [
  { method: "GET" as const, url: `/estagiarios/${IDS.estagiario}/acompanhamentos` },
  {
    method: "POST" as const,
    url: `/estagiarios/${IDS.estagiario}/acompanhamentos`,
    payload: { conteudo: "nota que a estagiária não deveria conseguir escrever" },
  },
];

describe("estagiária não acessa o CRUD de estagiários", () => {
  for (const rota of rotasDeEstagiarios) {
    it(`${rota.method} ${rota.url} → 403`, async () => {
      const resposta = await app.inject({
        method: rota.method,
        url: rota.url,
        headers: auth(tokenPara(app, IDS.ana, dados)),
        payload: (rota as any).payload,
      });

      expect(resposta.statusCode).toBe(403);
    });
  }

  it("nada foi criado ou alterado apesar das tentativas", async () => {
    for (const rota of rotasDeEstagiarios) {
      await app.inject({
        method: rota.method,
        url: rota.url,
        headers: auth(tokenPara(app, IDS.ana, dados)),
        payload: (rota as any).payload,
      });
    }

    expect(dados.estagiarios).toHaveLength(1);
    expect(dados.estagiarios[0].nome).toBe("Ana");
    expect(dados.estagiarios[0].ativo).toBe(true);
  });
});

describe("estagiária não acessa os acompanhamentos", () => {
  for (const rota of rotasDeAcompanhamentos) {
    it(`${rota.method} ${rota.url} → 403`, async () => {
      const resposta = await app.inject({
        method: rota.method,
        url: rota.url,
        headers: auth(tokenPara(app, IDS.ana, dados)),
        payload: (rota as any).payload,
      });

      expect(resposta.statusCode).toBe(403);
      expect(dados.acompanhamentos).toHaveLength(0);
    });
  }
});

describe("monitor e gestor têm o mesmo nível de acesso", () => {
  for (const [papel, id] of [
    ["monitor", IDS.monitor],
    ["gestor", IDS.gestor],
  ] as const) {
    it(`${papel} lista estagiários`, async () => {
      const resposta = await app.inject({
        method: "GET",
        url: "/estagiarios",
        headers: auth(tokenPara(app, id, dados)),
      });

      expect(resposta.statusCode).toBe(200);
      expect(resposta.json()).toHaveLength(1);
    });

    it(`${papel} registra acompanhamento`, async () => {
      const resposta = await app.inject({
        method: "POST",
        url: `/estagiarios/${IDS.estagiario}/acompanhamentos`,
        headers: auth(tokenPara(app, id, dados)),
        payload: { conteudo: "Está indo bem, demonstrou interesse em infra." },
      });

      expect(resposta.statusCode).toBe(201);
      expect(resposta.json().autorId).toBe(id);
    });

    it(`${papel} lê o histórico de acompanhamentos`, async () => {
      const resposta = await app.inject({
        method: "GET",
        url: `/estagiarios/${IDS.estagiario}/acompanhamentos`,
        headers: auth(tokenPara(app, id, dados)),
      });

      expect(resposta.statusCode).toBe(200);
    });
  }
});
