import { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireRole } from "../middleware/rbac.js";

const estagiarioSchema = z.object({
  nome: z.string().min(2),
  curso: z.string().optional(),
  telefone: z.string().optional(),
  email: z.string().email().optional(),
  dataInicio: z.coerce.date().optional(),
  dataFim: z.coerce.date().optional(),
  cargaHoraria: z.number().int().positive().optional(),
});
// Observações/histórico de acompanhamento agora vivem em Acompanhamento (ver acompanhamentos.routes.ts),
// não mais num campo JSON aqui — evita sobrescrever histórico anterior.

export default async function estagiariosRoutes(fastify: FastifyInstance) {
  // Só staff — a estagiária não gerencia essa área, só posta relatórios
  fastify.get(
    "/",
    { preHandler: [fastify.authenticate, requireRole("MONITOR", "GESTOR")] },
    async () => {
      return fastify.prisma.estagiario.findMany({
        where: { ativo: true },
        orderBy: { nome: "asc" },
      });
    }
  );

  fastify.get(
    "/:id",
    { preHandler: [fastify.authenticate, requireRole("MONITOR", "GESTOR")] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const estagiario = await fastify.prisma.estagiario.findUnique({ where: { id } });
      if (!estagiario) return reply.code(404).send({ erro: "Não encontrado" });
      return estagiario;
    }
  );

  // Só monitor e gestor podem criar/editar/desativar
  fastify.post(
    "/",
    { preHandler: [fastify.authenticate, requireRole("MONITOR", "GESTOR")] },
    async (req, reply) => {
      const parse = estagiarioSchema.safeParse(req.body);
      if (!parse.success) {
        return reply.code(400).send({ erro: "Dados inválidos", detalhes: parse.error.flatten() });
      }
      const criado = await fastify.prisma.estagiario.create({ data: parse.data });
      return reply.code(201).send(criado);
    }
  );

  fastify.put(
    "/:id",
    { preHandler: [fastify.authenticate, requireRole("MONITOR", "GESTOR")] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parse = estagiarioSchema.partial().safeParse(req.body);
      if (!parse.success) {
        return reply.code(400).send({ erro: "Dados inválidos", detalhes: parse.error.flatten() });
      }
      const atualizado = await fastify.prisma.estagiario.update({
        where: { id },
        data: parse.data,
      });
      return atualizado;
    }
  );

  fastify.delete(
    "/:id",
    { preHandler: [fastify.authenticate, requireRole("MONITOR", "GESTOR")] },
    async (req) => {
      const { id } = req.params as { id: string };
      // soft delete — mantém histórico de relatórios íntegro
      await fastify.prisma.estagiario.update({ where: { id }, data: { ativo: false } });
      return { ok: true };
    }
  );
}
