import { FastifyInstance } from "fastify";
import path from "node:path";
import { z } from "zod";
import { requireRole } from "../middleware/rbac.js";
import { gerarConteudoGeral, gerarConteudoProjeto } from "../services/deepseek.js";
import { exportarDocxRelatorio } from "../services/docGenerator.js";
import { entradaGeralSchema, entradaProjetoSchema } from "../schemas/relatorio.js";
import { mensagemDeValidacao } from "../schemas/mensagens.js";

const JANELA_EXCLUSAO_MINUTOS = 15;

/**
 * A entrada muda conforme o padrão: o semanal (GERAL) agrega vários projetos
 * com suas datas; o de projeto (PROJETOS) é um só, aprofundado. Os campos
 * espelham as tags dos templates .docx — ver src/schemas/relatorio.ts.
 */
const criarRelatorioSchema = z.discriminatedUnion("tipoPadrao", [
  z.object({
    aba: z.string().min(1).max(120),
    tipoPadrao: z.literal("GERAL"),
    entrada: entradaGeralSchema,
  }),
  z.object({
    aba: z.string().min(1).max(120),
    tipoPadrao: z.literal("PROJETOS"),
    entrada: entradaProjetoSchema,
  }),
]);

function normalizarAba(aba: string) {
  return aba.trim().toLowerCase();
}

/** Chama a IA de acordo com o padrão. Só texto sai daqui; datas e status não. */
async function gerarConteudo(
  tipoPadrao: "GERAL" | "PROJETOS",
  entrada: unknown
): Promise<object> {
  return tipoPadrao === "GERAL"
    ? gerarConteudoGeral(entradaGeralSchema.parse(entrada))
    : gerarConteudoProjeto(entradaProjetoSchema.parse(entrada));
}

export default async function relatoriosRoutes(fastify: FastifyInstance) {
  // Staff (monitor/gestor) vê tudo. Estagiária vê só o que ela mesma autorou.
  fastify.get("/", { preHandler: [fastify.authenticate] }, async (req) => {
    const { role, sub } = req.user;
    const isStaff = role === "MONITOR" || role === "GESTOR";

    return fastify.prisma.relatorio.findMany({
      where: isStaff ? {} : { autorId: sub },
      orderBy: { createdAt: "desc" },
      include: { autor: { select: { nome: true, role: true } } },
    });
  });

  // Lista de abas já usadas, pra autocomplete no front (mitiga o texto livre bagunçado)
  fastify.get("/abas", { preHandler: [fastify.authenticate] }, async () => {
    const relatorios = await fastify.prisma.relatorio.findMany({
      distinct: ["abaNormalizada"],
      select: { aba: true, abaNormalizada: true },
      orderBy: { aba: "asc" },
    });
    return relatorios;
  });

  fastify.get("/:id", { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { role, sub } = req.user;
    const isStaff = role === "MONITOR" || role === "GESTOR";

    const relatorio = await fastify.prisma.relatorio.findUnique({
      where: { id },
      include: { autor: { select: { nome: true, role: true } } },
    });
    if (!relatorio) return reply.code(404).send({ erro: "Não encontrado" });
    if (!isStaff && relatorio.autorId !== sub) {
      return reply.code(403).send({ erro: "Acesso negado" });
    }
    return relatorio;
  });

  // Estagiária cria: manda entrada bruta, IA gera o texto, fica em GERADO aguardando confirmação
  fastify.post(
    "/",
    { preHandler: [fastify.authenticate, requireRole("ESTAGIARIA")] },
    async (req, reply) => {
      const parse = criarRelatorioSchema.safeParse(req.body);
      if (!parse.success) {
        return reply
          .code(400)
          .send({ erro: mensagemDeValidacao(parse.error), detalhes: parse.error.flatten() });
      }
      const { aba, tipoPadrao, entrada } = parse.data;

      let conteudoGerado: object;
      try {
        conteudoGerado = await gerarConteudo(tipoPadrao, entrada);
      } catch (err) {
        req.log.error(err);
        return reply.code(502).send({ erro: "Falha ao gerar texto com a IA. Tente novamente." });
      }

      const relatorio = await fastify.prisma.relatorio.create({
        data: {
          aba,
          abaNormalizada: normalizarAba(aba),
          tipoPadrao,
          entrada,
          conteudoGerado,
          autorId: req.user.sub,
        },
      });

      return reply.code(201).send(relatorio);
    }
  );

  // Regenera o texto (ela editou a entrada bruta e quer gerar de novo) — só antes de postar
  fastify.patch(
    "/:id/regenerar",
    { preHandler: [fastify.authenticate, requireRole("ESTAGIARIA")] },
    async (req, reply) => {
      const { id } = req.params as { id: string };

      // Checa posse e status ANTES de validar o corpo: quem não é dono não
      // deve nem descobrir se o formato que mandou estava certo.
      const relatorio = await fastify.prisma.relatorio.findUnique({ where: { id } });
      if (!relatorio) return reply.code(404).send({ erro: "Não encontrado" });
      if (relatorio.autorId !== req.user.sub) {
        return reply.code(403).send({ erro: "Só o autor pode editar" });
      }
      if (relatorio.status !== "GERADO") {
        return reply.code(409).send({ erro: "Só dá pra regenerar antes de postar" });
      }

      // O padrão do relatório não muda na regeneração — só a entrada.
      const schema = relatorio.tipoPadrao === "GERAL" ? entradaGeralSchema : entradaProjetoSchema;
      const parse = z.object({ entrada: schema }).safeParse(req.body);
      if (!parse.success) {
        return reply
          .code(400)
          .send({ erro: mensagemDeValidacao(parse.error), detalhes: parse.error.flatten() });
      }

      let conteudoGerado: object;
      try {
        conteudoGerado = await gerarConteudo(relatorio.tipoPadrao, parse.data.entrada);
      } catch (err) {
        req.log.error(err);
        return reply.code(502).send({ erro: "Falha ao gerar texto com a IA. Tente novamente." });
      }

      const atualizado = await fastify.prisma.relatorio.update({
        where: { id },
        data: { entrada: parse.data.entrada, conteudoGerado },
      });
      return atualizado;
    }
  );

  // Ela lê o texto gerado e confirma — isso posta e vira o documento final
  fastify.patch(
    "/:id/confirmar",
    { preHandler: [fastify.authenticate, requireRole("ESTAGIARIA")] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const relatorio = await fastify.prisma.relatorio.findUnique({ where: { id } });
      if (!relatorio) return reply.code(404).send({ erro: "Não encontrado" });
      if (relatorio.autorId !== req.user.sub) {
        return reply.code(403).send({ erro: "Só o autor pode confirmar" });
      }
      if (relatorio.status !== "GERADO") {
        return reply.code(409).send({ erro: "Relatório já foi postado ou excluído" });
      }

      const atualizado = await fastify.prisma.relatorio.update({
        where: { id },
        data: { status: "POSTADO", postadoEm: new Date() },
      });
      return atualizado;
    }
  );

  // Exclusão: estagiária só nos 15min após postar E só o próprio; staff exclui qualquer um a qualquer hora
  fastify.delete("/:id", { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { role, sub } = req.user;
    const isStaff = role === "MONITOR" || role === "GESTOR";

    const relatorio = await fastify.prisma.relatorio.findUnique({ where: { id } });
    if (!relatorio) return reply.code(404).send({ erro: "Não encontrado" });
    if (relatorio.status === "EXCLUIDO") {
      return reply.code(409).send({ erro: "Já está excluído" });
    }

    if (!isStaff) {
      if (relatorio.autorId !== sub) {
        return reply.code(403).send({ erro: "Acesso negado" });
      }
      if (relatorio.status !== "POSTADO" || !relatorio.postadoEm) {
        return reply.code(409).send({ erro: "Só dá pra excluir relatório já postado" });
      }
      const minutosDesdePostagem = (Date.now() - relatorio.postadoEm.getTime()) / 60000;
      if (minutosDesdePostagem > JANELA_EXCLUSAO_MINUTOS) {
        return reply.code(403).send({
          erro: `Janela de ${JANELA_EXCLUSAO_MINUTOS} minutos pra excluir já passou. Fale com monitor ou gestor.`,
        });
      }
    }

    const atualizado = await fastify.prisma.relatorio.update({
      where: { id },
      data: { status: "EXCLUIDO", excluidoEm: new Date(), excluidoPorId: sub },
    });
    return atualizado;
  });

  // Exporta o docx final — só de relatório postado
  fastify.get("/:id/exportar-docx", { preHandler: [fastify.authenticate] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { role, sub } = req.user;
    const isStaff = role === "MONITOR" || role === "GESTOR";

    const relatorio = await fastify.prisma.relatorio.findUnique({
      where: { id },
      include: { autor: { select: { nome: true } } },
    });
    if (!relatorio) return reply.code(404).send({ erro: "Não encontrado" });
    if (!isStaff && relatorio.autorId !== sub) {
      return reply.code(403).send({ erro: "Acesso negado" });
    }

    try {
      const caminho = await exportarDocxRelatorio(relatorio);
      await fastify.prisma.relatorio.update({ where: { id }, data: { docxPath: caminho } });
      // sendFile resolve a partir do root do @fastify/static (a pasta output),
      // então o que vai aqui é só o nome do arquivo. Fazer split("/output/")
      // não funcionaria no Windows, onde o separador é "\".
      return reply.sendFile(path.basename(caminho));
    } catch (err) {
      req.log.error(err);
      return reply.code(400).send({ erro: (err as Error).message });
    }
  });
}
