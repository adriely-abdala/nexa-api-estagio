import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { criarApp, dadosDeTeste, tokenPara, auth, IDS } from "./helpers/fixtures.js";
import type { DadosFake } from "./helpers/prismaFake.js";

// Nenhum teste aqui deveria chegar na IA; se algum chegar, quebra alto em vez
// de sair batendo na API de verdade.
vi.mock("../src/services/deepseek.js", () => ({
  gerarTextoRelatorio: vi.fn(async () => "texto gerado (mock)"),
}));

let app: FastifyInstance;
let dados: DadosFake;

beforeEach(async () => {
  dados = dadosDeTeste();
  ({ app } = await criarApp(dados));
});

afterEach(async () => {
  await app.close();
});

function relatorio(id: string) {
  return dados.relatorios.find((r) => r.id === id);
}

describe("exclusão de relatório — estagiária", () => {
  it("não exclui relatório de outra pessoa, mesmo recém-postado", async () => {
    const resposta = await app.inject({
      method: "DELETE",
      url: `/relatorios/${IDS.brunaPostadoRecente}`,
      headers: auth(tokenPara(app, IDS.ana, dados)),
    });

    expect(resposta.statusCode).toBe(403);
    // e o relatório da Bruna continua intacto
    expect(relatorio(IDS.brunaPostadoRecente)?.status).toBe("POSTADO");
  });

  it("não exclui relatório de outra pessoa nem quando está só GERADO", async () => {
    const resposta = await app.inject({
      method: "DELETE",
      url: `/relatorios/${IDS.brunaGerado}`,
      headers: auth(tokenPara(app, IDS.ana, dados)),
    });

    expect(resposta.statusCode).toBe(403);
    expect(relatorio(IDS.brunaGerado)?.status).toBe("GERADO");
  });

  it("exclui o próprio relatório dentro dos 15 minutos", async () => {
    const resposta = await app.inject({
      method: "DELETE",
      url: `/relatorios/${IDS.anaPostadoRecente}`,
      headers: auth(tokenPara(app, IDS.ana, dados)),
    });

    expect(resposta.statusCode).toBe(200);
    expect(relatorio(IDS.anaPostadoRecente)?.status).toBe("EXCLUIDO");
  });

  it("não exclui o próprio relatório depois dos 15 minutos", async () => {
    const resposta = await app.inject({
      method: "DELETE",
      url: `/relatorios/${IDS.anaPostadoAntigo}`,
      headers: auth(tokenPara(app, IDS.ana, dados)),
    });

    expect(resposta.statusCode).toBe(403);
    expect(resposta.json().erro).toMatch(/15 minutos/);
    expect(relatorio(IDS.anaPostadoAntigo)?.status).toBe("POSTADO");
  });

  it("a janela vira exatamente aos 15 minutos, não antes", async () => {
    // 14min59s ainda passa; 15min01s já não passa. Blinda a comparação de
    // borda em minutosDesdePostagem > JANELA_EXCLUSAO_MINUTOS.
    relatorio(IDS.anaPostadoRecente)!.postadoEm = new Date(Date.now() - (15 * 60_000 - 1_000));
    const dentro = await app.inject({
      method: "DELETE",
      url: `/relatorios/${IDS.anaPostadoRecente}`,
      headers: auth(tokenPara(app, IDS.ana, dados)),
    });
    expect(dentro.statusCode).toBe(200);

    relatorio(IDS.anaGerado)!.status = "POSTADO";
    relatorio(IDS.anaGerado)!.postadoEm = new Date(Date.now() - (15 * 60_000 + 1_000));
    const fora = await app.inject({
      method: "DELETE",
      url: `/relatorios/${IDS.anaGerado}`,
      headers: auth(tokenPara(app, IDS.ana, dados)),
    });
    expect(fora.statusCode).toBe(403);
  });

  it("não exclui o próprio relatório que ainda não foi postado", async () => {
    const resposta = await app.inject({
      method: "DELETE",
      url: `/relatorios/${IDS.anaGerado}`,
      headers: auth(tokenPara(app, IDS.ana, dados)),
    });

    expect(resposta.statusCode).toBe(409);
    expect(relatorio(IDS.anaGerado)?.status).toBe("GERADO");
  });

  it("exclusão é sempre soft delete — o registro continua no banco", async () => {
    const antes = dados.relatorios.length;

    await app.inject({
      method: "DELETE",
      url: `/relatorios/${IDS.anaPostadoRecente}`,
      headers: auth(tokenPara(app, IDS.ana, dados)),
    });

    expect(dados.relatorios.length).toBe(antes);
    const excluido = relatorio(IDS.anaPostadoRecente);
    expect(excluido?.status).toBe("EXCLUIDO");
    expect(excluido?.excluidoEm).toBeInstanceOf(Date);
    expect(excluido?.excluidoPorId).toBe(IDS.ana);
  });
});

describe("exclusão de relatório — monitor e gestor", () => {
  for (const [papel, id] of [
    ["monitor", IDS.monitor],
    ["gestor", IDS.gestor],
  ] as const) {
    it(`${papel} exclui relatório de outra pessoa ainda em GERADO`, async () => {
      const resposta = await app.inject({
        method: "DELETE",
        url: `/relatorios/${IDS.brunaGerado}`,
        headers: auth(tokenPara(app, id, dados)),
      });

      expect(resposta.statusCode).toBe(200);
      expect(relatorio(IDS.brunaGerado)?.status).toBe("EXCLUIDO");
      expect(relatorio(IDS.brunaGerado)?.excluidoPorId).toBe(id);
    });

    it(`${papel} exclui relatório postado há 3 dias (sem janela de tempo)`, async () => {
      const resposta = await app.inject({
        method: "DELETE",
        url: `/relatorios/${IDS.brunaPostadoTresDias}`,
        headers: auth(tokenPara(app, id, dados)),
      });

      expect(resposta.statusCode).toBe(200);
      expect(relatorio(IDS.brunaPostadoTresDias)?.status).toBe("EXCLUIDO");
    });
  }

  it("nem staff exclui duas vezes o mesmo relatório", async () => {
    const headers = auth(tokenPara(app, IDS.monitor, dados));
    const url = `/relatorios/${IDS.anaPostadoRecente}`;

    expect((await app.inject({ method: "DELETE", url, headers })).statusCode).toBe(200);
    expect((await app.inject({ method: "DELETE", url, headers })).statusCode).toBe(409);
  });
});

describe("confirmação de relatório", () => {
  it("estagiária não confirma relatório que não é dela", async () => {
    const resposta = await app.inject({
      method: "PATCH",
      url: `/relatorios/${IDS.brunaGerado}/confirmar`,
      headers: auth(tokenPara(app, IDS.ana, dados)),
    });

    expect(resposta.statusCode).toBe(403);
    expect(relatorio(IDS.brunaGerado)?.status).toBe("GERADO");
    expect(relatorio(IDS.brunaGerado)?.postadoEm).toBeNull();
  });

  it("estagiária confirma o próprio relatório", async () => {
    const resposta = await app.inject({
      method: "PATCH",
      url: `/relatorios/${IDS.anaGerado}/confirmar`,
      headers: auth(tokenPara(app, IDS.ana, dados)),
    });

    expect(resposta.statusCode).toBe(200);
    expect(relatorio(IDS.anaGerado)?.status).toBe("POSTADO");
    expect(relatorio(IDS.anaGerado)?.postadoEm).toBeInstanceOf(Date);
  });

  it("staff não confirma relatório de estagiária — confirmar é ato do autor", async () => {
    // Não existe aprovação de terceiro: quem posta é quem escreveu.
    const resposta = await app.inject({
      method: "PATCH",
      url: `/relatorios/${IDS.anaGerado}/confirmar`,
      headers: auth(tokenPara(app, IDS.monitor, dados)),
    });

    expect(resposta.statusCode).toBe(403);
    expect(relatorio(IDS.anaGerado)?.status).toBe("GERADO");
  });

  it("estagiária não regenera relatório que não é dela", async () => {
    const resposta = await app.inject({
      method: "PATCH",
      url: `/relatorios/${IDS.brunaGerado}/regenerar`,
      headers: auth(tokenPara(app, IDS.ana, dados)),
      payload: {
        entrada: {
          periodoInicio: "2026-08-10",
          periodoFim: "2026-08-14",
          statusGeral: "Sequestrado",
          projetos: [{ nome: "Invadido", status: "x", entradaBruta: "texto de outra pessoa" }],
        },
      },
    });

    expect(resposta.statusCode).toBe(403);
    // A entrada da Bruna continua intacta
    expect(relatorio(IDS.brunaGerado)?.entrada?.statusGeral).toBe("Em andamento");
  });

  it("posse é checada antes do formato do corpo — corpo inválido de terceiro dá 403, não 400", async () => {
    // Se validasse o corpo primeiro, um 400 já contaria pra quem não é dono
    // que o relatório existe e qual formato ele espera.
    const resposta = await app.inject({
      method: "PATCH",
      url: `/relatorios/${IDS.brunaGerado}/regenerar`,
      headers: auth(tokenPara(app, IDS.ana, dados)),
      payload: { lixo: true },
    });

    expect(resposta.statusCode).toBe(403);
  });
});

describe("leitura de relatório", () => {
  it("estagiária não abre relatório de outra pessoa", async () => {
    const resposta = await app.inject({
      method: "GET",
      url: `/relatorios/${IDS.brunaGerado}`,
      headers: auth(tokenPara(app, IDS.ana, dados)),
    });

    expect(resposta.statusCode).toBe(403);
  });

  it("listagem da estagiária traz só os relatórios dela", async () => {
    const resposta = await app.inject({
      method: "GET",
      url: "/relatorios",
      headers: auth(tokenPara(app, IDS.ana, dados)),
    });

    expect(resposta.statusCode).toBe(200);
    const autores = resposta.json().map((r: any) => r.autorId);
    expect(autores.length).toBeGreaterThan(0);
    expect(new Set(autores)).toEqual(new Set([IDS.ana]));
  });

  it("listagem do monitor traz relatório de todo mundo", async () => {
    const resposta = await app.inject({
      method: "GET",
      url: "/relatorios",
      headers: auth(tokenPara(app, IDS.monitor, dados)),
    });

    expect(resposta.statusCode).toBe(200);
    expect(new Set(resposta.json().map((r: any) => r.autorId))).toEqual(
      new Set([IDS.ana, IDS.bruna])
    );
  });

  it("estagiária não exporta docx de relatório de outra pessoa", async () => {
    const resposta = await app.inject({
      method: "GET",
      url: `/relatorios/${IDS.brunaPostadoRecente}/exportar-docx`,
      headers: auth(tokenPara(app, IDS.ana, dados)),
    });

    expect(resposta.statusCode).toBe(403);
  });
});

describe("sem token", () => {
  it("rota de relatório rejeita request sem Authorization", async () => {
    const resposta = await app.inject({ method: "GET", url: "/relatorios" });
    expect(resposta.statusCode).toBe(401);
  });

  it("token assinado com outro segredo não vale", async () => {
    const forjado =
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9." +
      "eyJzdWIiOiJ1LWFuYSIsInJvbGUiOiJHRVNUT1IiLCJub21lIjoiaGFja2VyIn0." +
      "assinatura-invalida";

    const resposta = await app.inject({
      method: "DELETE",
      url: `/relatorios/${IDS.brunaPostadoTresDias}`,
      headers: auth(forjado),
    });

    expect(resposta.statusCode).toBe(401);
    expect(relatorio(IDS.brunaPostadoTresDias)?.status).toBe("POSTADO");
  });
});
