import { describe, it, expect, beforeEach, afterEach } from "vitest";
import bcrypt from "bcryptjs";
import type { FastifyInstance } from "fastify";
import { criarApp, dadosDeTeste, definirSenha, tokenPara, auth, IDS } from "./helpers/fixtures.js";
import type { DadosFake } from "./helpers/prismaFake.js";
import { SENHA_PADRAO_SEED } from "../src/constants.js";

/**
 * O seed cria os 3 papéis com a mesma senha conhecida. Enquanto o usuário não
 * trocar, o token dele não abre nada além de /auth/me e /auth/trocar-senha.
 */

const SENHA_NOVA = "uma-senha-de-verdade-123";

let app: FastifyInstance;
let dados: DadosFake;

beforeEach(async () => {
  dados = dadosDeTeste();
  // Ana no estado em que o seed a deixa: senha conhecida e flag ligada.
  const ana = await definirSenha(dados, IDS.ana, SENHA_PADRAO_SEED);
  ana.senhaTemporaria = true;

  ({ app } = await criarApp(dados));
});

afterEach(async () => {
  await app.close();
});

async function logar(email: string, senha: string) {
  return app.inject({ method: "POST", url: "/auth/login", payload: { email, senha } });
}

describe("login com senha temporária", () => {
  it("autentica e sinaliza senhaTemporaria pro front", async () => {
    const resposta = await logar("ana@nexa.local", SENHA_PADRAO_SEED);

    expect(resposta.statusCode).toBe(200);
    expect(resposta.json().usuario.senhaTemporaria).toBe(true);
    expect(resposta.json().token).toBeTruthy();
  });

  it("o token emitido não abre as rotas do sistema", async () => {
    const token = (await logar("ana@nexa.local", SENHA_PADRAO_SEED)).json().token;

    const resposta = await app.inject({
      method: "GET",
      url: "/relatorios",
      headers: auth(token),
    });

    expect(resposta.statusCode).toBe(403);
    expect(resposta.json().codigo).toBe("SENHA_TEMPORARIA");
  });

  it("bloqueia também criação e exclusão de relatório", async () => {
    const token = (await logar("ana@nexa.local", SENHA_PADRAO_SEED)).json().token;

    const criacao = await app.inject({
      method: "POST",
      url: "/relatorios",
      headers: auth(token),
      payload: { aba: "Geral", tipoPadrao: "GERAL", entradaBruta: "algo" },
    });
    expect(criacao.statusCode).toBe(403);
    expect(criacao.json().codigo).toBe("SENHA_TEMPORARIA");

    const exclusao = await app.inject({
      method: "DELETE",
      url: `/relatorios/${IDS.anaPostadoRecente}`,
      headers: auth(token),
    });
    expect(exclusao.statusCode).toBe(403);
    expect(dados.relatorios.find((r) => r.id === IDS.anaPostadoRecente)?.status).toBe("POSTADO");
  });

  it("vale pra staff também — monitor com senha temporária não entra", async () => {
    const token = tokenPara(app, IDS.monitor, dados, { senhaTemporaria: true });

    const resposta = await app.inject({
      method: "GET",
      url: "/estagiarios",
      headers: auth(token),
    });

    expect(resposta.statusCode).toBe(403);
    expect(resposta.json().codigo).toBe("SENHA_TEMPORARIA");
  });

  it("deixa passar /auth/me, pro front saber quem é antes da troca", async () => {
    const token = (await logar("ana@nexa.local", SENHA_PADRAO_SEED)).json().token;

    const resposta = await app.inject({ method: "GET", url: "/auth/me", headers: auth(token) });

    expect(resposta.statusCode).toBe(200);
    expect(resposta.json().senhaTemporaria).toBe(true);
  });
});

describe("POST /auth/trocar-senha", () => {
  async function tokenTemporario() {
    return (await logar("ana@nexa.local", SENHA_PADRAO_SEED)).json().token;
  }

  it("recusa senha atual errada", async () => {
    const resposta = await app.inject({
      method: "POST",
      url: "/auth/trocar-senha",
      headers: auth(await tokenTemporario()),
      payload: { senhaAtual: "chute-errado", novaSenha: SENHA_NOVA },
    });

    expect(resposta.statusCode).toBe(401);
    expect(dados.users.find((u) => u.id === IDS.ana)?.senhaTemporaria).toBe(true);
  });

  it("recusa nova senha curta demais", async () => {
    const resposta = await app.inject({
      method: "POST",
      url: "/auth/trocar-senha",
      headers: auth(await tokenTemporario()),
      payload: { senhaAtual: SENHA_PADRAO_SEED, novaSenha: "curta" },
    });

    expect(resposta.statusCode).toBe(400);
    expect(dados.users.find((u) => u.id === IDS.ana)?.senhaTemporaria).toBe(true);
  });

  it("recusa trocar a senha padrão por ela mesma", async () => {
    const resposta = await app.inject({
      method: "POST",
      url: "/auth/trocar-senha",
      headers: auth(await tokenTemporario()),
      payload: { senhaAtual: SENHA_PADRAO_SEED, novaSenha: SENHA_PADRAO_SEED },
    });

    expect(resposta.statusCode).toBe(400);
    expect(dados.users.find((u) => u.id === IDS.ana)?.senhaTemporaria).toBe(true);
  });

  it("exige autenticação", async () => {
    const resposta = await app.inject({
      method: "POST",
      url: "/auth/trocar-senha",
      payload: { senhaAtual: SENHA_PADRAO_SEED, novaSenha: SENHA_NOVA },
    });

    expect(resposta.statusCode).toBe(401);
  });

  it("troca a senha, limpa a flag e devolve token que já abre o sistema", async () => {
    const troca = await app.inject({
      method: "POST",
      url: "/auth/trocar-senha",
      headers: auth(await tokenTemporario()),
      payload: { senhaAtual: SENHA_PADRAO_SEED, novaSenha: SENHA_NOVA },
    });

    expect(troca.statusCode).toBe(200);
    expect(troca.json().usuario.senhaTemporaria).toBe(false);

    const ana = dados.users.find((u) => u.id === IDS.ana)!;
    expect(ana.senhaTemporaria).toBe(false);
    expect(await bcrypt.compare(SENHA_NOVA, ana.senhaHash)).toBe(true);

    // O token novo já passa pelo portão
    const listagem = await app.inject({
      method: "GET",
      url: "/relatorios",
      headers: auth(troca.json().token),
    });
    expect(listagem.statusCode).toBe(200);
  });

  it("depois da troca, a senha antiga não loga mais", async () => {
    await app.inject({
      method: "POST",
      url: "/auth/trocar-senha",
      headers: auth(await tokenTemporario()),
      payload: { senhaAtual: SENHA_PADRAO_SEED, novaSenha: SENHA_NOVA },
    });

    expect((await logar("ana@nexa.local", SENHA_PADRAO_SEED)).statusCode).toBe(401);
    expect((await logar("ana@nexa.local", SENHA_NOVA)).statusCode).toBe(200);
  });
});
