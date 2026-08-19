import { describe, it, expect, beforeEach, afterEach } from "vitest";
import bcrypt from "bcryptjs";
import type { FastifyInstance } from "fastify";
import { criarApp, dadosDeTeste, definirSenha, tokenPara, auth, IDS } from "./helpers/fixtures.js";
import type { DadosFake } from "./helpers/prismaFake.js";
import { definirEnviador, type Mensagem } from "../src/services/email/index.js";

/**
 * Convite e "esqueci a senha".
 *
 * O que este arquivo protege são as propriedades de segurança do fluxo, que
 * são silenciosas quando quebram: link de uso único, expiração, não vazar
 * quais e-mails existem, e a conta convidada não abrir sem o link.
 */

const enviados: Mensagem[] = [];

let app: FastifyInstance;
let dados: DadosFake;

beforeEach(async () => {
  enviados.length = 0;
  definirEnviador({
    descricao: "teste",
    enviar: async (m) => {
      enviados.push(m);
    },
  });

  dados = dadosDeTeste();
  ({ app } = await criarApp(dados));
});

afterEach(async () => {
  await app.close();
  definirEnviador(null);
});

/** Extrai o token do link que foi pro e-mail. */
function tokenDoEmail(mensagem: Mensagem): string {
  const achado = mensagem.texto.match(/definir-senha\?token=([^\s]+)/);
  if (!achado?.[1]) throw new Error("nenhum link de definir-senha no e-mail");
  return decodeURIComponent(achado[1]);
}

const staff = () => auth(tokenPara(app, IDS.monitor, dados));

async function convidar(email = "nova@univag.edu.br") {
  return app.inject({
    method: "POST",
    url: "/usuarios/convidar",
    headers: staff(),
    payload: { nome: "Pessoa Nova", email, role: "ESTAGIARIA" },
  });
}

describe("convite de acesso", () => {
  it("staff convida e o e-mail sai com um link", async () => {
    const resposta = await convidar();

    expect(resposta.statusCode).toBe(201);
    expect(enviados).toHaveLength(1);
    expect(enviados[0]!.para).toBe("nova@univag.edu.br");
    expect(() => tokenDoEmail(enviados[0]!)).not.toThrow();
  });

  it("a conta nasce sem senha utilizável — só o link abre", async () => {
    await convidar();
    const criado = dados.users.find((u) => u.email === "nova@univag.edu.br")!;

    expect(criado.senhaTemporaria).toBe(true);
    expect(criado.emailVerificadoEm ?? null).toBeNull();

    // Nem a senha do seed nem vazio entram nessa conta.
    for (const tentativa of ["troque-esta-senha", "", "123456"]) {
      const login = await app.inject({
        method: "POST",
        url: "/auth/login",
        payload: { email: "nova@univag.edu.br", senha: tentativa },
      });
      expect(login.statusCode).not.toBe(200);
    }
  });

  it("estagiária não convida ninguém", async () => {
    const resposta = await app.inject({
      method: "POST",
      url: "/usuarios/convidar",
      headers: auth(tokenPara(app, IDS.ana, dados)),
      payload: { nome: "X", email: "x@univag.edu.br", role: "GESTOR" },
    });

    expect(resposta.statusCode).toBe(403);
    expect(enviados).toHaveLength(0);
  });

  it("recusa e-mail já cadastrado", async () => {
    const resposta = await app.inject({
      method: "POST",
      url: "/usuarios/convidar",
      headers: staff(),
      payload: { nome: "Outra", email: "ana@nexa.local", role: "ESTAGIARIA" },
    });

    expect(resposta.statusCode).toBe(409);
  });

  it("abrir o link define a senha, verifica o e-mail e já loga", async () => {
    await convidar();
    const token = tokenDoEmail(enviados[0]!);

    const resposta = await app.inject({
      method: "POST",
      url: "/auth/definir-senha",
      payload: { token, novaSenha: "senha-escolhida-por-mim" },
    });

    expect(resposta.statusCode).toBe(200);
    expect(resposta.json().token).toBeTruthy();
    expect(resposta.json().usuario.senhaTemporaria).toBe(false);

    const criado = dados.users.find((u) => u.email === "nova@univag.edu.br")!;
    expect(criado.senhaTemporaria).toBe(false);
    expect(criado.emailVerificadoEm).toBeInstanceOf(Date);
    expect(await bcrypt.compare("senha-escolhida-por-mim", criado.senhaHash)).toBe(true);

    // E o token devolvido abre o sistema de verdade.
    const listagem = await app.inject({
      method: "GET",
      url: "/relatorios",
      headers: auth(resposta.json().token),
    });
    expect(listagem.statusCode).toBe(200);
  });

  it("reenviar o convite invalida o link anterior", async () => {
    await convidar();
    const primeiro = tokenDoEmail(enviados[0]!);
    const id = dados.users.find((u) => u.email === "nova@univag.edu.br")!.id;

    await app.inject({ method: "POST", url: `/usuarios/${id}/reenviar-convite`, headers: staff() });
    const segundo = tokenDoEmail(enviados[1]!);
    expect(segundo).not.toBe(primeiro);

    const antigo = await app.inject({
      method: "POST",
      url: "/auth/definir-senha",
      payload: { token: primeiro, novaSenha: "tentando-com-o-link-velho" },
    });
    expect(antigo.statusCode).toBe(400);

    const novo = await app.inject({
      method: "POST",
      url: "/auth/definir-senha",
      payload: { token: segundo, novaSenha: "com-o-link-novo-funciona" },
    });
    expect(novo.statusCode).toBe(200);
  });
});

describe("esqueci a senha", () => {
  const EMAIL = "ana@nexa.local";

  it("não revela se o e-mail existe", async () => {
    const existe = await app.inject({
      method: "POST",
      url: "/auth/esqueci-senha",
      payload: { email: EMAIL },
    });
    const naoExiste = await app.inject({
      method: "POST",
      url: "/auth/esqueci-senha",
      payload: { email: "ninguem@univag.edu.br" },
    });
    const invalido = await app.inject({
      method: "POST",
      url: "/auth/esqueci-senha",
      payload: { email: "nem-e-um-email" },
    });

    // Mesmo status e mesmo corpo — a única diferença é o e-mail que sai.
    expect(existe.statusCode).toBe(200);
    expect(naoExiste.statusCode).toBe(200);
    expect(invalido.statusCode).toBe(200);
    expect(naoExiste.body).toBe(existe.body);
    expect(invalido.body).toBe(existe.body);
    expect(enviados).toHaveLength(1);
  });

  it("o link redefine a senha e a antiga para de valer", async () => {
    await definirSenha(dados, IDS.ana, "senha-antiga-da-ana");

    await app.inject({ method: "POST", url: "/auth/esqueci-senha", payload: { email: EMAIL } });
    const token = tokenDoEmail(enviados[0]!);

    const resposta = await app.inject({
      method: "POST",
      url: "/auth/definir-senha",
      payload: { token, novaSenha: "senha-nova-da-ana" },
    });
    expect(resposta.statusCode).toBe(200);

    const antiga = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: EMAIL, senha: "senha-antiga-da-ana" },
    });
    expect(antiga.statusCode).toBe(401);

    const nova = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: EMAIL, senha: "senha-nova-da-ana" },
    });
    expect(nova.statusCode).toBe(200);
  });

  it("o link é de uso único", async () => {
    await app.inject({ method: "POST", url: "/auth/esqueci-senha", payload: { email: EMAIL } });
    const token = tokenDoEmail(enviados[0]!);

    const primeira = await app.inject({
      method: "POST",
      url: "/auth/definir-senha",
      payload: { token, novaSenha: "primeira-tentativa-ok" },
    });
    expect(primeira.statusCode).toBe(200);

    const segunda = await app.inject({
      method: "POST",
      url: "/auth/definir-senha",
      payload: { token, novaSenha: "reusando-o-mesmo-link" },
    });
    expect(segunda.statusCode).toBe(400);
    expect(segunda.json().codigo).toBe("TOKEN_INVALIDO");
  });

  it("link expirado não vale", async () => {
    await app.inject({ method: "POST", url: "/auth/esqueci-senha", payload: { email: EMAIL } });
    const token = tokenDoEmail(enviados[0]!);

    // Empurra a expiração pro passado, como faria o relógio.
    dados.tokensAcesso[0]!.expiraEm = new Date(Date.now() - 1000);

    const resposta = await app.inject({
      method: "POST",
      url: "/auth/definir-senha",
      payload: { token, novaSenha: "depois-de-expirar" },
    });
    expect(resposta.statusCode).toBe(400);
  });

  it("token inventado não vale", async () => {
    const resposta = await app.inject({
      method: "POST",
      url: "/auth/definir-senha",
      payload: { token: "isto-nao-e-um-token-de-verdade", novaSenha: "senha-qualquer-1" },
    });

    expect(resposta.statusCode).toBe(400);
  });

  it("o banco guarda o hash do token, nunca o token", async () => {
    await app.inject({ method: "POST", url: "/auth/esqueci-senha", payload: { email: EMAIL } });
    const token = tokenDoEmail(enviados[0]!);

    const guardado = dados.tokensAcesso[0]!;
    expect(guardado.tokenHash).not.toBe(token);
    expect(guardado.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(dados.tokensAcesso)).not.toContain(token);
  });

  it("conta desativada não recebe link", async () => {
    dados.users.find((u) => u.id === IDS.ana)!.ativo = false;

    const resposta = await app.inject({
      method: "POST",
      url: "/auth/esqueci-senha",
      payload: { email: EMAIL },
    });

    expect(resposta.statusCode).toBe(200);
    expect(enviados).toHaveLength(0);
  });

  it("desativar a conta derruba o link pendente", async () => {
    await app.inject({ method: "POST", url: "/auth/esqueci-senha", payload: { email: EMAIL } });
    const token = tokenDoEmail(enviados[0]!);

    await app.inject({ method: "DELETE", url: `/usuarios/${IDS.ana}`, headers: staff() });

    const resposta = await app.inject({
      method: "POST",
      url: "/auth/definir-senha",
      payload: { token, novaSenha: "depois-de-desativar" },
    });
    expect(resposta.statusCode).toBe(400);
  });

  it("recusa senha curta demais", async () => {
    await app.inject({ method: "POST", url: "/auth/esqueci-senha", payload: { email: EMAIL } });
    const token = tokenDoEmail(enviados[0]!);

    const resposta = await app.inject({
      method: "POST",
      url: "/auth/definir-senha",
      payload: { token, novaSenha: "curta" },
    });
    expect(resposta.statusCode).toBe(400);
  });
});

describe("consulta do link antes de mostrar o formulário", () => {
  it("devolve o primeiro nome, sem e-mail nem papel", async () => {
    await convidar();
    const token = tokenDoEmail(enviados[0]!);

    const resposta = await app.inject({ method: "GET", url: `/auth/token/${token}` });

    expect(resposta.statusCode).toBe(200);
    expect(resposta.json().valido).toBe(true);
    expect(resposta.json().primeiroNome).toBe("Pessoa");
    expect(resposta.body).not.toContain("univag.edu.br");
    expect(resposta.body).not.toContain("ESTAGIARIA");
  });

  it("404 pra link que não vale", async () => {
    const resposta = await app.inject({ method: "GET", url: "/auth/token/qualquer-coisa" });
    expect(resposta.statusCode).toBe(404);
  });
});

describe("desativação de conta", () => {
  it("staff não desativa a própria conta", async () => {
    const resposta = await app.inject({
      method: "DELETE",
      url: `/usuarios/${IDS.monitor}`,
      headers: staff(),
    });

    expect(resposta.statusCode).toBe(409);
    expect(dados.users.find((u) => u.id === IDS.monitor)!.ativo).toBe(true);
  });

  it("desativar é soft — a conta continua na tabela", async () => {
    const antes = dados.users.length;

    await app.inject({ method: "DELETE", url: `/usuarios/${IDS.ana}`, headers: staff() });

    expect(dados.users).toHaveLength(antes);
    expect(dados.users.find((u) => u.id === IDS.ana)!.ativo).toBe(false);
  });

  it("estagiária não lista nem desativa contas", async () => {
    const naoStaff = auth(tokenPara(app, IDS.ana, dados));

    expect((await app.inject({ method: "GET", url: "/usuarios", headers: naoStaff })).statusCode).toBe(403);
    expect(
      (await app.inject({ method: "DELETE", url: `/usuarios/${IDS.bruna}`, headers: naoStaff })).statusCode
    ).toBe(403);
  });

  it("a listagem de staff nunca devolve hash de senha", async () => {
    const resposta = await app.inject({ method: "GET", url: "/usuarios", headers: staff() });

    expect(resposta.statusCode).toBe(200);
    expect(resposta.body).not.toContain("senhaHash");
    expect(resposta.body).not.toContain("$2a$");
  });
});
