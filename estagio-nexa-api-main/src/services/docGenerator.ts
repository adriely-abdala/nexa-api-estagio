import fs from "node:fs";
import path from "node:path";
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import { Relatorio, TipoPadrao } from "@prisma/client";
import {
  lerConteudoGeral,
  lerConteudoRelatorioProjeto,
  lerEntradaGeral,
  lerEntradaProjeto,
} from "../schemas/relatorio.js";

const TEMPLATES: Record<TipoPadrao, string> = {
  GERAL: path.resolve("templates/relatorio-padrao-geral.docx"),
  PROJETOS: path.resolve("templates/relatorio-padrao-projetos.docx"),
};

const OUTPUT_DIR = path.resolve("output");

/** Fuso da Software House - Univag. Fixo de propósito: a VPS pode rodar em UTC, e aí um
 *  relatório postado às 21h apareceria com a data do dia seguinte. */
const FUSO = "America/Sao_Paulo";

/**
 * Data de calendário (período, início de projeto, histórico) — formatada em
 * UTC de propósito.
 *
 * "2026-08-10" vira meia-noite UTC no construtor do Date. Formatar isso no
 * fuso de São Paulo (UTC-3) devolveria 09/08/2026, um dia a menos, em toda
 * data que a estagiária digitar. Como aqui o valor representa um dia do
 * calendário e não um instante, ler os componentes em UTC é o correto.
 */
function formatarDataCalendario(d: Date | string | null | undefined): string {
  if (!d) return "";
  const data = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(data.getTime())) return "";
  return data.toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

/**
 * Instante de verdade (postadoEm) — esse sim vai pro fuso da Software House - Univag, senão o
 * documento mostraria a data em UTC.
 */
function formatarInstante(d: Date | string | null | undefined): string {
  if (!d) return "";
  const data = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(data.getTime())) return "";
  return data.toLocaleDateString("pt-BR", { timeZone: FUSO });
}

/**
 * Monta o objeto que o docxtemplater injeta no template. As chaves aqui têm
 * que casar 1:1 com as tags do .docx correspondente — conferir com
 * `scripts/inspecionar-templates.ts` antes de mexer.
 *
 * O que é factual (datas, status, nomes) vem de `entrada`; o que é texto vem
 * de `conteudoGerado`. No semanal os dois se cruzam por índice: a chamada à
 * IA é feita uma por projeto, na ordem de `entrada.projetos`.
 */
function montarDados(relatorio: Relatorio & { autor: { nome: string } }) {
  const dataRelatorio = formatarInstante(relatorio.postadoEm ?? new Date());
  const autor = relatorio.autor.nome;

  if (relatorio.tipoPadrao === "GERAL") {
    const entrada = lerEntradaGeral(relatorio.entrada);
    const conteudo = lerConteudoGeral(relatorio.conteudoGerado);

    const projetos = entrada.projetos.map((projeto, i) => {
      const texto = conteudo.projetos[i];
      const historico = projeto.historicoAtividades ?? [];
      const consolidadas = texto?.funcionalidadesConsolidadas ?? [];

      return {
        nome: projeto.nome,
        status: projeto.status,
        dataInicio: formatarDataCalendario(projeto.dataInicio),
        dataAtualizacao: formatarDataCalendario(projeto.dataAtualizacao),

        // As flags tem* existem no template pra omitir a seção inteira.
        // Melhor sumir com o bloco do que imprimir um título vazio.
        temVisaoGeral: Boolean(texto?.visaoGeral?.trim()),
        visaoGeral: texto?.visaoGeral ?? "",

        temHistorico: historico.length > 0,
        historicoAtividades: historico.map((h) => ({
          data: formatarDataCalendario(h.data),
          descricao: h.descricao,
        })),

        atividadesRealizadas: texto?.atividadesRealizadas ?? [],

        temFuncionalidadesConsolidadas: consolidadas.length > 0,
        funcionalidadesConsolidadas: consolidadas,

        proximosPassos: texto?.proximosPassos ?? [],
      };
    });

    return {
      periodoInicio: formatarDataCalendario(entrada.periodoInicio),
      periodoFim: formatarDataCalendario(entrada.periodoFim),
      dataRelatorio,
      statusGeral: entrada.statusGeral,
      autor,
      sumarioExecutivo: conteudo.sumarioExecutivo,
      projetos,
      resumoSprint: entrada.projetos.map((projeto, i) => ({
        projeto: projeto.nome,
        principaisEntregas: conteudo.projetos[i]?.principaisEntregas ?? "",
        status: projeto.status,
      })),
    };
  }

  const entrada = lerEntradaProjeto(relatorio.entrada);
  const conteudo = lerConteudoRelatorioProjeto(relatorio.conteudoGerado);

  return {
    nomeProjeto: entrada.nomeProjeto,
    subtitulo: entrada.subtitulo ?? "",
    dataRelatorio,
    autor,
    visaoGeral: conteudo.visaoGeral,
    secoes: conteudo.secoes,
    consideracoesFinais: conteudo.consideracoesFinais,
  };
}

export async function exportarDocxRelatorio(
  relatorio: Relatorio & { autor: { nome: string } }
): Promise<string> {
  const templatePath = TEMPLATES[relatorio.tipoPadrao];

  if (!fs.existsSync(templatePath)) {
    throw new Error(
      `Template não encontrado em ${templatePath}. Coloque o .docx padrão da Software House - Univag nesse caminho.`
    );
  }
  if (relatorio.status !== "POSTADO") {
    throw new Error("Só é possível exportar relatório já postado (confirmado).");
  }

  const content = fs.readFileSync(templatePath, "binary");
  const zip = new PizZip(content);
  const doc = new Docxtemplater(zip, { paragraphLoop: true, linebreaks: true });

  doc.render(montarDados(relatorio));

  const buffer = doc.getZip().generate({ type: "nodebuffer" });

  if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const nomeArquivo = `relatorio-${relatorio.id}.docx`;
  const outputPath = path.join(OUTPUT_DIR, nomeArquivo);
  fs.writeFileSync(outputPath, buffer);

  return outputPath;
}
