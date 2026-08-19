import { describe, it, expect, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import PizZip from "pizzip";
import { exportarDocxRelatorio } from "../src/services/docGenerator.js";

/**
 * Renderiza os templates .docx de verdade da NEXA com dados montados à mão.
 * É o teste que pega descompasso entre o que o docGenerator monta e as tags
 * que os templates pedem — sem gastar chamada de IA.
 *
 * Se um template novo for colocado em templates/ com tags diferentes, é aqui
 * que a quebra aparece, e não na frente da estagiária.
 */

const autor = { nome: "Estagiária" };
const postadoEm = new Date("2026-08-14T12:00:00Z");
const gerados: string[] = [];

function base(id: string) {
  return {
    id,
    abaNormalizada: "x",
    status: "POSTADO" as const,
    docxPath: null,
    autorId: "u-1",
    postadoEm,
    excluidoEm: null,
    excluidoPorId: null,
    createdAt: postadoEm,
    updatedAt: postadoEm,
    autor,
  };
}

function textoDo(caminho: string): string {
  const xml = new PizZip(fs.readFileSync(caminho)).file("word/document.xml")!.asText();
  return xml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function tagsRemanescentes(caminho: string): string[] {
  const xml = new PizZip(fs.readFileSync(caminho)).file("word/document.xml")!.asText();
  return [...xml.matchAll(/\{([^{}]{1,40})\}/g)].map((m) => m[1]);
}

afterAll(() => {
  for (const g of gerados) fs.rmSync(g, { force: true });
});

const temTemplates =
  fs.existsSync(path.resolve("templates/relatorio-padrao-geral.docx")) &&
  fs.existsSync(path.resolve("templates/relatorio-padrao-projetos.docx"));

describe.skipIf(!temTemplates)("exportação para .docx", () => {
  it("relatório semanal (GERAL) com dois projetos", async () => {
    const relatorio = {
      ...base("r-geral"),
      aba: "Semana 33",
      tipoPadrao: "GERAL" as const,
      entrada: {
        periodoInicio: "2026-08-10",
        periodoFim: "2026-08-14",
        statusGeral: "Em andamento",
        projetos: [
          {
            nome: "Clubbix",
            status: "Em andamento",
            dataInicio: "2026-07-01",
            dataAtualizacao: "2026-08-14",
            entradaBruta: "notas",
            historicoAtividades: [{ data: "2026-08-12", descricao: "Integração com a API" }],
          },
          {
            nome: "Deploy interno",
            status: "Concluído",
            entradaBruta: "notas",
          },
        ],
      },
      conteudoGerado: {
        sumarioExecutivo: "Semana de infraestrutura e front-end.",
        projetos: [
          {
            visaoGeral: "Front-end do módulo de eventos.",
            atividadesRealizadas: ["Tela de listagem", "Integração com GET /eventos"],
            funcionalidadesConsolidadas: ["Listagem responsiva"],
            proximosPassos: ["Filtro por data"],
            principaisEntregas: "Listagem de eventos",
          },
          {
            visaoGeral: "",
            atividadesRealizadas: ["Deploy na VPS"],
            funcionalidadesConsolidadas: [],
            proximosPassos: ["Automatizar"],
            principaisEntregas: "Deploy concluído",
          },
        ],
      },
    };

    const caminho = await exportarDocxRelatorio(relatorio as never);
    gerados.push(caminho);

    expect(tagsRemanescentes(caminho)).toEqual([]);

    const texto = textoDo(caminho);
    expect(texto).toContain("10/08/2026");
    expect(texto).toContain("14/08/2026");
    expect(texto).toContain("Em andamento");
    expect(texto).toContain("Estagiária");
    expect(texto).toContain("Semana de infraestrutura");
    expect(texto).toContain("Clubbix");
    expect(texto).toContain("Deploy interno");
    expect(texto).toContain("Integração com a API"); // histórico do 1º projeto
    expect(texto).toContain("Listagem responsiva"); // consolidadas do 1º
    expect(texto).toContain("Deploy concluído"); // tabela de resumo
  });

  it("omite as seções condicionais quando não há dado — sem título órfão", async () => {
    const relatorio = {
      ...base("r-magro"),
      aba: "Semana magra",
      tipoPadrao: "GERAL" as const,
      entrada: {
        periodoInicio: "2026-08-10",
        periodoFim: "2026-08-14",
        statusGeral: "Em andamento",
        projetos: [{ nome: "Sozinho", status: "Em andamento", entradaBruta: "notas" }],
      },
      conteudoGerado: {
        sumarioExecutivo: "Resumo.",
        projetos: [
          {
            visaoGeral: "",
            atividadesRealizadas: ["Fiz algo"],
            funcionalidadesConsolidadas: [],
            proximosPassos: [],
            principaisEntregas: "Algo",
          },
        ],
      },
    };

    const caminho = await exportarDocxRelatorio(relatorio as never);
    gerados.push(caminho);

    const texto = textoDo(caminho);
    expect(tagsRemanescentes(caminho)).toEqual([]);
    // Os títulos dessas seções não podem sobrar sozinhos no documento
    expect(texto).not.toContain("Histórico de Atividades");
    expect(texto).not.toContain("Funcionalidades já Consolidadas");
  });

  it("relatório de projeto (PROJETOS)", async () => {
    const relatorio = {
      ...base("r-projeto"),
      aba: "Clubbix",
      tipoPadrao: "PROJETOS" as const,
      entrada: {
        nomeProjeto: "Clubbix",
        subtitulo: "Módulo de eventos",
        entradaBruta: "notas",
      },
      conteudoGerado: {
        visaoGeral: "Frente de front-end do módulo de eventos.",
        secoes: [
          { titulo: "Listagem", descricao: "Tela responsiva integrada." },
          { titulo: "Paginação", descricao: "Bloqueada aguardando definição." },
        ],
        consideracoesFinais: "Próxima sprint: tela de detalhe.",
      },
    };

    const caminho = await exportarDocxRelatorio(relatorio as never);
    gerados.push(caminho);

    expect(tagsRemanescentes(caminho)).toEqual([]);

    const texto = textoDo(caminho);
    expect(texto).toContain("Clubbix");
    expect(texto).toContain("Módulo de eventos");
    expect(texto).toContain("14/08/2026");
    expect(texto).toContain("Paginação");
    expect(texto).toContain("Próxima sprint");
  });

  it("data de calendário não escorrega um dia por causa de fuso", async () => {
    // "2026-08-10" é meia-noite UTC. Formatado no fuso de São Paulo viraria
    // 09/08/2026 — um dia a menos em toda data digitada pela estagiária.
    // Data de calendário tem que ser lida em UTC; só postadoEm é instante.
    const relatorio = {
      ...base("r-fuso"),
      aba: "Fuso",
      tipoPadrao: "GERAL" as const,
      entrada: {
        periodoInicio: "2026-01-01",
        periodoFim: "2026-12-31",
        statusGeral: "Em andamento",
        projetos: [
          {
            nome: "P",
            status: "Em andamento",
            dataInicio: "2026-03-01",
            entradaBruta: "notas",
            historicoAtividades: [{ data: "2026-06-15", descricao: "Marco" }],
          },
        ],
      },
      conteudoGerado: {
        sumarioExecutivo: "Resumo.",
        projetos: [
          {
            visaoGeral: "V",
            atividadesRealizadas: ["A"],
            funcionalidadesConsolidadas: [],
            proximosPassos: [],
            principaisEntregas: "E",
          },
        ],
      },
    };

    const caminho = await exportarDocxRelatorio(relatorio as never);
    gerados.push(caminho);

    const texto = textoDo(caminho);
    expect(texto).toContain("01/01/2026");
    expect(texto).toContain("31/12/2026");
    expect(texto).toContain("01/03/2026");
    expect(texto).toContain("15/06/2026");
    // As datas do ano anterior/seguinte denunciariam o escorregão
    expect(texto).not.toContain("31/12/2025");
    expect(texto).not.toContain("30/12/2026");
  });

  it("recusa exportar relatório que não foi postado", async () => {
    const relatorio = {
      ...base("r-rascunho"),
      status: "GERADO" as const,
      aba: "Rascunho",
      tipoPadrao: "PROJETOS" as const,
      entrada: { nomeProjeto: "X", entradaBruta: "notas" },
      conteudoGerado: { visaoGeral: "", secoes: [], consideracoesFinais: "" },
    };

    await expect(exportarDocxRelatorio(relatorio as never)).rejects.toThrow(/postado/i);
  });
});
