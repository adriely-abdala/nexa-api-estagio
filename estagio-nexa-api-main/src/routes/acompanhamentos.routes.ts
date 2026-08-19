import { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireRole } from "../middleware/rbac.js";

const acompanhamentoSchema = z.object({
  conteudo: z.string().min(1),
});

// Notas de staff sobre cada estagiário — como está indo, interesses, suporte dado.
// Histórico (não sobrescreve), visível só pra monitor/gestor.
export default async function acompanhamentosRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/:estagiarioId/acompanhamentos",
    { preHandler: [fastify.authenticate, requireRole("MONITOR", "GESTOR")] },
    async (req) => {
      const { estagiarioId } = req.params as { estagiarioId: string };
      return fastify.prisma.acompanhamento.findMany({
        where: { estagiarioId },
        orderBy: { createdAt: "desc" },
        include: { autor: { select: { nome: true, role: true } } },
      });
    }
  );

  fastify.post(
    "/:estagiarioId/acompanhamentos",
    { preHandler: [fastify.authenticate, requireRole("MONITOR", "GESTOR")] },
    async (req, reply) => {
      const { estagiarioId } = req.params as { estagiarioId: string };
      const parse = acompanhamentoSchema.safeParse(req.body);
      if (!parse.success) {
        return reply.code(400).send({ erro: "Dados inválidos", detalhes: parse.error.flatten() });
      }

      const estagiario = await fastify.prisma.estagiario.findUnique({ where: { id: estagiarioId } });
      if (!estagiario) return reply.code(404).send({ erro: "Estagiário não encontrado" });

      const criado = await fastify.prisma.acompanhamento.create({
        data: {
          estagiarioId,
          autorId: req.user.sub,
          conteudo: parse.data.conteudo,
        },
      });
      return reply.code(201).send(criado);
    }
  );
}
