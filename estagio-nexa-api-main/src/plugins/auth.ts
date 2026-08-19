import fp from "fastify-plugin";
import fastifyJwt from "@fastify/jwt";
import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { Role } from "@prisma/client";

export interface JwtPayload {
  sub: string; // user id
  role: Role;
  nome: string;
  /**
   * Espelha User.senhaTemporaria no momento em que o token foi emitido.
   * Fica no token pra não custar um SELECT por request; quem troca a senha
   * recebe um token novo na resposta de /auth/trocar-senha.
   */
  senhaTemporaria: boolean;
}

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: JwtPayload;
    user: JwtPayload;
  }
}

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

/**
 * Únicas rotas que um usuário com senha temporária consegue chamar. Tudo o
 * mais devolve 403 SENHA_TEMPORARIA — a checagem mora aqui dentro do
 * `authenticate` de propósito: qualquer rota nova já nasce protegida, sem
 * ninguém precisar lembrar de plugar mais um preHandler.
 */
const ROTAS_LIBERADAS_COM_SENHA_TEMPORARIA = new Set([
  "/auth/me",
  "/auth/trocar-senha",
]);

export default fp(async (fastify: FastifyInstance) => {
  const segredo = process.env.JWT_SECRET;
  if (!segredo) {
    // Sem isso o @fastify/jwt sobe assinando com "undefined" e todo token
    // emitido vira forjável — melhor não deixar a API subir.
    throw new Error("JWT_SECRET não configurada");
  }

  await fastify.register(fastifyJwt, {
    secret: segredo,
    sign: { expiresIn: "8h" },
  });

  fastify.decorate(
    "authenticate",
    async (req: FastifyRequest, reply: FastifyReply) => {
      try {
        await req.jwtVerify();
      } catch {
        return reply.code(401).send({ erro: "Token inválido ou expirado" });
      }

      const rota = req.routeOptions?.url ?? "";
      if (req.user.senhaTemporaria && !ROTAS_LIBERADAS_COM_SENHA_TEMPORARIA.has(rota)) {
        return reply.code(403).send({
          erro: "Troque a senha temporária antes de usar o sistema.",
          codigo: "SENHA_TEMPORARIA",
        });
      }
    }
  );
});
