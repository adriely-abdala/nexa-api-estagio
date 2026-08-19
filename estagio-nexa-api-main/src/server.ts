import "dotenv/config";
import { buildApp } from "./app.js";

async function main() {
  const fastify = await buildApp();
  const port = Number(process.env.PORT ?? 3333);

  try {
    await fastify.listen({ port, host: "0.0.0.0" });
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
