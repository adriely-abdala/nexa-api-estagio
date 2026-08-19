import { FastifyRequest, FastifyReply } from "fastify";
import { Role } from "@prisma/client";

/**
 * Uso nas rotas:
 *   fastify.get("/rota", { preHandler: [fastify.authenticate, requireRole("MONITOR", "GESTOR")] }, handler)
 *
 * Precisa rodar DEPOIS de fastify.authenticate (que popula req.user via JWT).
 */
export function requireRole(...rolesPermitidos: Role[]) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const { role } = req.user;

    if (!rolesPermitidos.includes(role)) {
      return reply.code(403).send({
        erro: "Acesso negado para o seu perfil",
        seuRole: role,
        permitido: rolesPermitidos,
      });
    }
  };
}
