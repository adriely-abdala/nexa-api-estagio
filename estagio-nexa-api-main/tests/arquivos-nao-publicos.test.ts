import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { criarApp, dadosDeTeste, auth, tokenPara, IDS } from "./helpers/fixtures.js";
import type { DadosFake } from "./helpers/prismaFake.js";

/**
 * A pasta output/ guarda os .docx exportados. Ela NÃO pode ter rota pública:
 * o nome do arquivo é relatorio-<id>.docx e o id aparece em qualquer resposta
 * da API, então uma rota estática aberta entregaria o documento de qualquer
 * pessoa a quem souber o id — passando por cima de todo o RBAC.
 *
 * O acesso legítimo é só via GET /relatorios/:id/exportar-docx, que autentica
 * e confere a posse antes de chamar reply.sendFile.
 */

const ISCA = "relatorio-isca-de-teste.txt";
const caminhoIsca = path.resolve("output", ISCA);

let app: FastifyInstance;
let dados: DadosFake;

beforeEach(async () => {
  fs.mkdirSync(path.resolve("output"), { recursive: true });
  fs.writeFileSync(caminhoIsca, "conteudo que nao deveria vazar");

  dados = dadosDeTeste();
  ({ app } = await criarApp(dados));
});

afterEach(async () => {
  await app.close();
  fs.rmSync(caminhoIsca, { force: true });
});

describe("a pasta output/ não é servida publicamente", () => {
  for (const url of [
    `/arquivos/${ISCA}`,
    `/output/${ISCA}`,
    `/${ISCA}`,
  ]) {
    it(`GET ${url} não entrega o arquivo`, async () => {
      const resposta = await app.inject({ method: "GET", url });
      expect(resposta.statusCode).not.toBe(200);
      expect(resposta.body).not.toContain("nao deveria vazar");
    });
  }

  it("nem com um token válido de estagiária", async () => {
    const resposta = await app.inject({
      method: "GET",
      url: `/arquivos/${ISCA}`,
      headers: auth(tokenPara(app, IDS.ana, dados)),
    });

    expect(resposta.statusCode).not.toBe(200);
  });

  it("travessia de caminho não escapa pra fora de output/", async () => {
    const resposta = await app.inject({
      method: "GET",
      url: "/arquivos/../package.json",
    });

    expect(resposta.statusCode).not.toBe(200);
    expect(resposta.body).not.toContain("estagio-nexa-api");
  });
});
