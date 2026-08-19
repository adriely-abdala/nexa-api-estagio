import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { FastifyInstance } from "fastify";
import { criarApp, dadosDeTeste, definirSenha, tokenPara, auth, IDS } from "./helpers/fixtures.js";
import type { DadosFake } from "./helpers/prismaFake.js";

const SENHA_CERTA = "a-senha-correta-da-ana";

/**
 * /auth/login é a porta mais previsível do sistema (os e-mails são @nexa.local
 * e vêm do seed). O rate limit é o que impede alguém de ficar chutando senha.
 */

const LIMITE = 10;

let app: FastifyInstance;
let dados: DadosFake;

beforeEach(async () => {
  dados = dadosDeTeste();
  await definirSenha(dados, IDS.ana, SENHA_CERTA);
  ({ app } = await criarApp(dados));
});

afterEach(async () => {
  await app.close();
});

function tentarLogin(senha = "chute-errado") {
  return app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { email: "ana@nexa.local", senha },
  });
}

describe("rate limit no /auth/login", () => {
  it(`corta a partir da tentativa ${LIMITE + 1}`, async () => {
    for (let i = 0; i < LIMITE; i++) {
      const resposta = await tentarLogin();
      expect(resposta.statusCode).toBe(401); // ainda passando pela checagem de senha
    }

    const bloqueada = await tentarLogin();
    expect(bloqueada.statusCode).toBe(429);
    expect(bloqueada.json().erro).toMatch(/tentativas/i);
  });

  it("responde com Retry-After pra quem levou o bloqueio", async () => {
    for (let i = 0; i <= LIMITE; i++) await tentarLogin();

    const bloqueada = await tentarLogin();
    expect(bloqueada.statusCode).toBe(429);
    expect(bloqueada.headers["retry-after"]).toBeDefined();
  });

  it("o balde não abre pra quem acerta a senha depois de estourar o limite", async () => {
    // Sanidade: com essa senha o login funciona antes do limite.
    expect((await tentarLogin(SENHA_CERTA)).statusCode).toBe(200);

    for (let i = 1; i < LIMITE; i++) await tentarLogin();

    const resposta = await tentarLogin(SENHA_CERTA);
    expect(resposta.statusCode).toBe(429);
  });

  it("não vaza pras outras rotas — o limite é só do login", async () => {
    for (let i = 0; i <= LIMITE; i++) await tentarLogin();

    const listagem = await app.inject({
      method: "GET",
      url: "/relatorios",
      headers: auth(tokenPara(app, IDS.ana, dados)),
    });

    expect(listagem.statusCode).toBe(200);
  });
});
