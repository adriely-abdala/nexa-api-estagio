# Subir o projeto numa máquina nova (Windows)

Testado no Windows 11. Todos os comandos são pro **Prompt de Comando (cmd)**,
não pro PowerShell — se você estiver no PowerShell, digite `cmd` e Enter antes
de começar.

Versões que sabidamente funcionam: Node 24.19, npm 11.17, Git 2.55,
PostgreSQL 16.15, GitHub CLI 2.97.

---

## 1. Instalar os programas

Um de cada vez. O `winget` já vem no Windows 11.

```cmd
winget install OpenJS.NodeJS.LTS
```

```cmd
winget install Git.Git
```

```cmd
winget install PostgreSQL.PostgreSQL.16
```

```cmd
winget install GitHub.cli
```

Opcional, se o editor não estiver na máquina:

```cmd
winget install Microsoft.VisualStudioCode
```

> **O instalador do PostgreSQL pede uma senha** para o superusuário `postgres`.
> **Anote.** Você vai precisar dela no passo 3, e recuperá-la depois dá bem
> mais trabalho do que anotar agora.

**Docker não é necessário** para desenvolver. Ele só entra no deploy, e exige
WSL2 mais reinício da máquina.

## 2. FECHE E ABRA O TERMINAL

Sem isso, `node`, `git` e `gh` não são reconhecidos — o terminal aberto não
enxerga o PATH novo. É a causa nº 1 de "o comando não funciona".

Confira:

```cmd
node --version && npm --version && git --version && gh --version
```

## 3. Criar o banco

O instalador do PostgreSQL não coloca o `psql` no PATH, então vai o caminho
completo. Ele pede a senha do `postgres` que você anotou no passo 1 — a
digitação fica invisível, é normal.

Troque `ESCOLHA_UMA_SENHA` por uma senha sua (anote também, vai no `.env`):

```cmd
"C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres -c "CREATE ROLE estagio WITH LOGIN PASSWORD 'ESCOLHA_UMA_SENHA';" -c "CREATE DATABASE estagio_nexa OWNER estagio;" -c "ALTER ROLE estagio CREATEDB;"
```

> **O `ALTER ROLE ... CREATEDB` não é opcional.** Sem ele o
> `prisma migrate dev` falha com o erro **P3014**: ele cria um banco sombra
> temporário para detectar mudanças de schema. É exigência só de
> desenvolvimento — em produção roda `migrate deploy`, que não precisa disso.

## 4. Baixar o projeto

O repositório é privado, então autentique primeiro:

```cmd
gh auth login
```

Responda: **GitHub.com** → **HTTPS** → **Yes** (autenticar o Git) →
**Login with a web browser**. Copie o código, autorize no navegador e
**volte ao terminal**: o fluxo só termina quando aparecer
`Logged in as ...`. Fechar a janela antes disso não salva nada.

```cmd
cd %USERPROFILE%\Documents
```

```cmd
gh repo clone mauriciobalboa/estagio-nexa-api
```

```cmd
cd estagio-nexa-api
```

## 5. Criar o `.env`

**O `.env` não está no repositório** (tem segredos). Precisa ser criado.

```cmd
copy .env.example .env
```

Gere um `JWT_SECRET` novo:

```cmd
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Agora abra o `.env` (`notepad .env`) e preencha:

| Campo | O quê |
|---|---|
| `DATABASE_URL` | troque a senha pela que você escolheu no passo 3 |
| `JWT_SECRET` | cole o valor gerado acima |
| `DEEPSEEK_API_KEY` | pegue em https://platform.deepseek.com/api_keys |
| `APP_URL` | deixe `http://localhost:5173` |

A `DATABASE_URL` fica assim:

```
DATABASE_URL="postgresql://estagio:ESCOLHA_UMA_SENHA@localhost:5432/estagio_nexa"
```

Os campos `SMTP_*` podem ficar vazios: sem eles, os links de convite e de
recuperação de senha são **impressos no terminal da API** em vez de enviados.
É o suficiente para desenvolver.

## 6. Instalar dependências e preparar o banco

```cmd
npm install
```

```cmd
npx prisma generate
```

```cmd
npx prisma migrate dev
```

```cmd
npm run seed
```

Depois o front:

```cmd
cd web && npm install && cd ..
```

## 7. Conferir que está tudo de pé

```cmd
npm test
```

Devem passar **90 testes**. Se passarem, o backend está inteiro — eles não
precisam de banco nem de internet.

## 8. Rodar

Precisa de **dois terminais**, cada um com um processo.

Terminal 1 — a API:

```cmd
npm run dev
```

Terminal 2 — o front:

```cmd
cd web && npm run dev
```

Abra **http://localhost:5173**.

Entre com `estagiaria@nexa.local` e a senha `troque-esta-senha`. O sistema
obriga a trocar no primeiro acesso — **anote a senha nova**.

---

## Se der problema

**"node não é reconhecido"** — o terminal é anterior à instalação. Feche e
abra de novo (passo 2).

**Erro P3014 no migrate** — faltou o `ALTER ROLE estagio CREATEDB` do passo 3.

**"autenticação do tipo senha falhou"** — a senha no `DATABASE_URL` não bate
com a que você deu no `CREATE ROLE`.

**`npm install` avisa sobre "install scripts"** — pode ignorar. As aprovações
do Prisma e do esbuild já estão fixadas no `package.json`, no campo
`allowScripts`.

**Esqueceu a senha de algum usuário** — é banco local, dá pra resetar:

```cmd
npm run resetar-senhas
```

Todas as contas voltam para `troque-esta-senha`, com troca obrigatória no
próximo acesso. Para uma conta só, passe o e-mail:

```cmd
npm run resetar-senhas -- estagiaria@nexa.local
```

**Esqueceu (ou nunca soube) a senha do superusuário `postgres`** — acontece
se o Postgres já estava instalado na máquina. Não dá pra ler a senha: ela é
guardada como hash. Mas dá pra redefinir.

Primeiro, inspecione sem mexer em nada (não precisa de administrador):

```cmd
powershell -ExecutionPolicy Bypass -File scripts\recuperar-senha-postgres.ps1 -Verificar
```

Ele mostra a versão instalada, o nome do serviço e o método de autenticação.
Para redefinir de fato, abra o **PowerShell como Administrador** e rode sem
o `-Verificar`:

```cmd
powershell -ExecutionPolicy Bypass -File scripts\recuperar-senha-postgres.ps1
```

Ele pede a senha nova do `postgres` e a da role `estagio`, e já cria a role,
o banco e o `CREATEDB` — ou seja, substitui o passo 3 inteiro.

Como funciona, para você saber o que está autorizando: o `pg_hba.conf` passa
a aceitar conexão local sem senha por alguns segundos, a senha é trocada, e o
arquivo **original é restaurado a partir de um backup**. A restauração está
num bloco `finally` e é conferida no fim, então acontece mesmo se algo falhar
no meio. A janela dura uns 10 segundos e o Postgres só escuta em `localhost`.

Se preferir não mexer nisso numa máquina compartilhada, a alternativa é
desinstalar e reinstalar o PostgreSQL definindo uma senha nova — você perde
os bancos existentes, o que pode não ser aceitável se a máquina for de
trabalho.
