# Sistema de Relatórios de Estágio — Software House - Univag

Backend em Fastify + TypeScript + Prisma + PostgreSQL. A estagiária escreve
anotações brutas, escolhe um padrão, o DeepSeek gera o texto do relatório,
ela confere e confirma — isso já é o documento final. Monitor e gestor têm
o mesmo nível de acesso: veem tudo e podem excluir a qualquer momento.

## Papéis e fluxo

- **ESTAGIARIA**
  - Cria relatório: escolhe `aba` (texto livre, ex: "Semana 33"), `tipoPadrao`
    (`GERAL` ou `PROJETOS`) e preenche `entrada` — os dados factuais (período,
    status, projetos com suas datas) mais as anotações cruas de cada projeto
  - A API chama o DeepSeek, que escreve **só os textos**, e devolve
    `conteudoGerado` — status fica `GERADO`
  - Pode `PATCH /:id/regenerar` quantas vezes quiser antes de confirmar
  - `PATCH /:id/confirmar` → vira `POSTADO`, isso é o documento final
  - Pode excluir o próprio relatório postado **só nos 15 minutos seguintes**
  - Só vê os próprios relatórios (não vê de ninguém mais — hoje só tem uma)

- **MONITOR / GESTOR** (mesmo nível de acesso)
  - Veem todos os relatórios de todo mundo
  - Podem excluir qualquer relatório, em qualquer status, a qualquer hora
  - Gerenciam o cadastro de estagiários (`/estagiarios`)
  - Registram notas de acompanhamento por estagiário (`/estagiarios/:id/acompanhamentos`)
    — histórico, não sobrescreve; usado pra "como está indo, interesses, suporte dado"

**Não tem aprovação em cadeia.** O post da estagiária já é o documento
final — não passa por revisão de terceiro antes disso. Se quiser adicionar
uma camada de comentário do gestor depois de postado (sem bloquear o post),
dá pra encaixar sem redesenhar o resto.

## Autenticação

- `POST /auth/login` → `{ token, usuario: { ..., senhaTemporaria } }`.
  Limitado a **10 tentativas por IP a cada 15 minutos** (`@fastify/rate-limit`);
  estourou, responde `429`. Atrás do Nginx isso só conta o IP certo porque a
  app sobe com `trustProxy` — mantenha o `X-Forwarded-For` do
  `nginx.conf.example`.
- `POST /auth/trocar-senha` → `{ senhaAtual, novaSenha }`, devolve **token novo**.
- `GET /auth/me` → quem está logado.

**Troca obrigatória no 1º login.** O seed cria os 3 usuários com a mesma senha
conhecida, então eles nascem com `senhaTemporaria: true`. Enquanto essa flag
estiver ligada, o token só abre `/auth/me` e `/auth/trocar-senha` — qualquer
outra rota responde `403` com `{ "codigo": "SENHA_TEMPORARIA" }`, e o front usa
esse código pra mandar direto pra tela de troca. A checagem mora dentro do
`fastify.authenticate` (`src/plugins/auth.ts`), então rota nova já nasce
protegida sem ninguém precisar lembrar de plugar nada.

## Contas de acesso, convite e "esqueci a senha"

Contas nascem por **convite**, não por senha combinada. Monitor ou gestor
chama `POST /usuarios/convidar` com nome, e-mail e papel; a conta é criada
**sem senha utilizável** e um link vai pro e-mail. Quem abre o link escolhe a
senha e entra — e isso já prova que o endereço é dele
(`emailVerificadoEm`).

| Rota | Quem | O quê |
|---|---|---|
| `POST /usuarios/convidar` | staff | cria a conta e manda o convite |
| `POST /usuarios/:id/reenviar-convite` | staff | novo link; invalida o anterior |
| `DELETE /usuarios/:id` | staff | desativa (soft) e derruba links pendentes |
| `POST /auth/esqueci-senha` | público | manda o link de recuperação |
| `GET /auth/token/:token` | público | confere o link antes do formulário |
| `POST /auth/definir-senha` | público | define a senha e já devolve logado |

Decisões de segurança que não devem ser afrouxadas sem pensar:

- **O banco guarda o SHA-256 do token, nunca o token.** Vazamento do banco não
  permite redefinir senha de ninguém.
- **`/auth/esqueci-senha` responde 200 sempre**, exista o e-mail ou não. Como
  os endereços agora são reais, diferenciar a resposta transformaria a rota
  num verificador de quem tem conta.
- **Link é de uso único e expira** — 7 dias no convite, 1 hora na recuperação.
  Usar um token derruba todos os outros pendentes da pessoa.
- **Emitir um token invalida o anterior do mesmo tipo**, pra link velho
  esquecido na caixa de entrada não continuar valendo.

### Configurar o envio

**Sem `SMTP_HOST`, nenhum e-mail sai pela rede: o link é impresso no terminal
da API.** Dá pra desenvolver e testar o fluxo inteiro assim, sem credencial e
sem escolher fornecedor.

Pra valer, preencha o bloco SMTP do `.env` (ver `.env.example`). Qualquer
serviço transacional — Resend, Brevo, SendGrid, SES — expõe SMTP, então o
mesmo adaptador atende tanto eles quanto um servidor institucional. Não há
código a mudar.

O `APP_URL` é o endereço do **front**, porque é lá que mora a tela de definir
senha. Errar isso manda a pessoa pra lugar nenhum.

## Setup local

```bash
cp .env.example .env    # edite DATABASE_URL, JWT_SECRET, DB_PASSWORD, DEEPSEEK_API_KEY
docker compose up -d db  # sobe só o Postgres
npm install
npm run prisma:generate
npm run prisma:migrate  # cria as tabelas
npm run seed             # cria monitor@nexa.local, estagiaria@nexa.local, gestor@nexa.local
npm run dev
```

### Usando um Postgres já instalado, sem Docker

Crie a role e o banco, e **dê `CREATEDB` pra role**:

```sql
CREATE ROLE estagio WITH LOGIN PASSWORD 'a-senha-do-seu-.env';
CREATE DATABASE estagio_nexa OWNER estagio;
ALTER ROLE estagio CREATEDB;
```

Sem o `CREATEDB` o `prisma migrate dev` falha com **P3014**: ele cria um banco
sombra temporário pra detectar drift de schema. É exigência só de
desenvolvimento — em produção o `Dockerfile` roda `prisma migrate deploy`, que
aplica migrations prontas e não precisa desse privilégio.

### Sobre o `npm install`

O npm 11 bloqueia scripts de postinstall por padrão. Prisma e esbuild dependem
deles pra baixar os binários de plataforma — sem isso o `prisma generate` e o
Vitest não rodam. As aprovações já estão fixadas no campo `allowScripts` do
`package.json`, então um `npm install` limpo funciona sem passo manual.

Teste o fluxo completo:

```bash
# 1. login como estagiária — vem com senhaTemporaria: true
curl -X POST http://localhost:3333/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"estagiaria@nexa.local","senha":"troque-esta-senha"}'

# 2. troca obrigatória — sem isso o resto da API responde 403 SENHA_TEMPORARIA.
#    Guarde o token DESTA resposta, não o do passo 1.
curl -X POST http://localhost:3333/auth/trocar-senha \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN_DO_LOGIN>" \
  -d '{"senhaAtual":"troque-esta-senha","novaSenha":"uma-senha-de-verdade"}'

# 3. agora sim, com o token novo
curl -X POST http://localhost:3333/relatorios \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN_NOVO>" \
  -d '{
    "aba": "Semana 33",
    "tipoPadrao": "GERAL",
    "entrada": {
      "periodoInicio": "2026-08-10",
      "periodoFim": "2026-08-14",
      "statusGeral": "Em andamento",
      "projetos": [{
        "nome": "Clubbix",
        "status": "Em andamento",
        "entradaBruta": "fiz a tela de listagem de eventos, integrei com o GET /eventos..."
      }]
    }
  }'

# 4. confirma (troque <ID> pelo id retornado acima)
curl -X PATCH http://localhost:3333/relatorios/<ID>/confirmar \
  -H "Authorization: Bearer <TOKEN_NOVO>"
```

## Como o relatório é montado

Os dois `.docx` da Software House - Univag não pedem um bloco de texto — pedem **dados
estruturados**: lista de projetos, atividades, próximos passos, tabela de
resumo. Então a geração é dividida em duas metades, e a divisória é
proposital:

| | vem de | exemplos |
|---|---|---|
| **Factual** | a estagiária, no formulário | período, status, nome e datas dos projetos |
| **Texto** | o DeepSeek, a partir das anotações | sumário, visão geral, atividades, próximos passos |

**A IA nunca escreve data, status nem nome de projeto.** Foi a decisão de
fundo: um relatório oficial com data inventada é pior que um campo vazio. Os
formatos exatos estão em `src/schemas/relatorio.ts`, validados por Zod tanto
na entrada quanto na resposta da IA.

No relatório semanal, a IA é chamada **uma vez por projeto, em paralelo**, mais
uma pro sumário. Pedir tudo num JSON só faria o modelo ter que preservar a
ordem dos projetos — e um desalinhamento colocaria o texto de um projeto
embaixo do nome de outro, erro caro e silencioso.

### Os dois padrões

- **`GERAL`** → `templates/relatorio-padrao-geral.docx` — o semanal, que
  **agrega vários projetos** num documento, com tabela de resumo da sprint.
- **`PROJETOS`** → `templates/relatorio-padrao-projetos.docx` — um projeto só,
  aprofundado em seções.

As tags de cada template estão espelhadas em `src/services/docGenerator.ts`.
**Trocar um template exige conferir as tags** — `tests/exportar-docx.test.ts`
renderiza os dois com dados de mentira e falha se sobrar tag por substituir.

## Frontend (`web/`)

React + Vite + TypeScript, Tailwind e shadcn/ui. Cobre o fluxo da estagiária:
login, troca de senha obrigatória, listagem, criação, revisão, confirmação,
exclusão dentro da janela e download do `.docx`.

```bash
cd web
npm install
npm run dev     # http://localhost:5173
```

Precisa da API rodando em paralelo (`npm run dev` na raiz). O Vite faz proxy de
`/api` pra `localhost:3333`, então em desenvolvimento tudo sai da mesma origem
— sem preflight de CORS e sem depender do `CORS_ORIGIN` estar certo. Em
produção, defina `VITE_API_URL` com a origem da API.

Pontos que valem saber antes de mexer:

- **O portão da senha temporária é espelhado, não reimplementado.** O
  `RotaProtegida` redireciona pra `/trocar-senha` quando a flag está ligada,
  mas quem manda continua sendo o backend — o front só evita navegar pra telas
  que dariam 403.
- **O download do `.docx` passa por `fetch` + blob**, não por um `<a href>`: a
  rota é autenticada e um link simples iria sem o header.
- **O contador da janela de 15 minutos é decorativo.** O backend reconfere no
  DELETE; se a janela fechar entre a tela e o clique, a mensagem dele é a que
  vale.
- **`src/lib/tipos.ts` espelha `src/schemas/relatorio.ts` à mão.** Mudou o
  contrato lá, tem que mudar aqui — não há geração automática.

## Testes

```bash
npm test
```

Vitest rodando contra a app de verdade via `app.inject()` — mesmas rotas,
mesmo RBAC, mesmos preHandlers. O Prisma é substituído por um dublê em
memória (`tests/helpers/prismaFake.ts`), então **não precisa de Postgres de pé**
pra rodar. O `buildApp()` em `src/app.ts` aceita um client injetado justamente
pra isso.

O foco é a regra de permissão, que é o que quebra sem ninguém notar:

- estagiária não exclui relatório de outra pessoa (nem POSTADO, nem GERADO)
- estagiária não exclui o próprio depois dos 15 minutos — com teste de borda
  nos 14min59s / 15min01s
- estagiária não confirma nem regenera relatório que não é dela
- monitor e gestor excluem qualquer relatório, em qualquer status, a qualquer hora
- estagiária leva 403 em todo o `/estagiarios` e `/acompanhamentos`
- exclusão é sempre soft delete — o registro continua na tabela
- senha temporária barra o sistema inteiro até a troca
- rate limit do login corta na 11ª tentativa e não vaza pras outras rotas
- posse é checada **antes** do formato do corpo no `/regenerar` — um 400 já
  contaria a quem não é dono que o relatório existe
- `output/` não é servida publicamente, nem com travessia de caminho
- os dois templates renderizam sem sobrar tag, as seções condicionais somem
  quando não há dado, e data de calendário não escorrega um dia por fuso

## Templates do docx

Os arquivos reais da Software House - Univag estão versionados em `templates/`. Exportação é sob
demanda: `GET /relatorios/:id/exportar-docx`, só de relatório já `POSTADO`, e
**a pasta `output/` não tem rota pública** — o download passa obrigatoriamente
por essa rota autenticada, que confere a posse.

Uma armadilha registrada: datas de calendário (`periodoInicio`, `dataInicio`,
histórico) são formatadas em **UTC** de propósito. `"2026-08-10"` vira
meia-noite UTC, e formatar isso no fuso de São Paulo devolve `09/08/2026` — um
dia a menos em toda data digitada. Só `postadoEm`, que é instante de verdade,
vai pro fuso `America/Sao_Paulo`.

## Deploy (VPS + Docker)

```bash
cp .env.example .env    # preencha com valores de produção
docker compose up -d --build
```

Depois:
1. Aponte o DNS do subdomínio pro IP da VPS
2. Configure o Nginx com base em `nginx.conf.example`
3. Rode `certbot --nginx -d estagio.seudominio.com.br` pra SSL

## Próximos passos sugeridos

- [x] Endpoint de troca de senha (seed cria senha fixa — forçar troca no 1º login)
- [x] Rate limit no `/auth/login` (`@fastify/rate-limit`)
- [x] Testes das regras de permissão (`npm test`)
- [x] Prompt do DeepSeek em `src/services/deepseek.ts` — ajustar o tom pro padrão real da Software House - Univag
- [x] Colocar os 2 templates .docx de verdade e testar a geração
- [x] Frontend React — fluxo da estagiária (`web/`)
- [ ] Frontend: área de staff (CRUD de estagiários, acompanhamentos)

## Ajustando os prompts do DeepSeek

```bash
npx tsx scripts/testar-prompts.ts          # os dois padrões
npx tsx scripts/testar-prompts.ts GERAL    # só um
```

Chama o serviço de verdade com anotações brutas propositalmente bagunçadas, do
jeito que a entrada chega na prática. Edite `PROMPTS_SISTEMA` em
`src/services/deepseek.ts` e rode de novo pra comparar.

As regras em `REGRAS_DE_SAIDA` não são decorativas — cada uma corrige um
comportamento observado do modelo antes delas existirem:

| Regra | Sem ela, o modelo... |
|---|---|
| sem Markdown | emitia `###` e `**`, que apareceriam literais no Word |
| sem preâmbulo/fecho | abria com "Aqui está o relatório" e fechava com "é só avisar" |
| primeira pessoa | narrava em terceira pessoa, avaliando a estagiária |
| só o que está nas anotações | inventava cargo de colega e emitia recomendações |

Geração leva de 3 a 6 segundos. O `fetch` tem timeout de 60s — estourou, a
rota devolve 502 em vez de pendurar a requisição.

## Trabalhar noutra máquina

Ver [docs/maquina-nova.md](docs/maquina-nova.md) — instalação passo a passo
pelo cmd do Windows, com os erros que já apareceram e como sair deles.
