# node:20 saiu de suporte em 2026-04-30 (sem patch de segurança do runtime).
# 24 é LTS até 2028-04-30 e é a mesma linha usada no desenvolvimento.
FROM node:24-slim AS base
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install

COPY . .
RUN npx prisma generate
RUN npm run build

EXPOSE 3333
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
