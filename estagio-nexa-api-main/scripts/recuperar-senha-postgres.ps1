<#
.SINOPSE
  Redefine a senha do superusuário "postgres" quando ela foi esquecida, e
  opcionalmente já cria a role e o banco da aplicação.

.COMO FUNCIONA
  Não existe jeito de "ler" a senha: ela é guardada como hash. O caminho é
  mandar o Postgres aceitar conexão local sem senha por alguns segundos
  (pg_hba.conf em modo "trust"), trocar a senha, e devolver o arquivo ao
  que era.

  A restauração está num bloco finally e é conferida no fim, então acontece
  mesmo se algum passo do meio falhar. A janela sem senha dura uns 10
  segundos e o servidor só escuta em localhost.

.USO
  Verificar o ambiente sem mudar nada:
    powershell -ExecutionPolicy Bypass -File scripts\recuperar-senha-postgres.ps1 -Verificar

  Redefinir de fato (pede as senhas novas, digitação oculta):
    powershell -ExecutionPolicy Bypass -File scripts\recuperar-senha-postgres.ps1

  Só a senha do superusuário, sem tocar na role da aplicação:
    powershell -ExecutionPolicy Bypass -File scriptsecuperar-senha-postgres.ps1 -PularRoleDaApp
#>
param(
    # Só inspeciona e relata. Não altera arquivo nem serviço.
    [switch]$Verificar,
    # Pula a criação da role/banco da aplicação. Use quando a role "estagio" já
    # funciona e só a senha do superusuário se perdeu — evita o risco de
    # digitar uma senha diferente da que está na DATABASE_URL do .env.
    #
    # É switch, não [bool], de propósito: pela linha de comando um [bool]
    # receberia a STRING "$false", que converte para true.
    [switch]$PularRoleDaApp
)

$ErrorActionPreference = "Stop"

# --- localizar a instalação, seja qual for a versão ------------------------

$instalacao = Get-ChildItem "C:\Program Files\PostgreSQL" -Directory -ErrorAction SilentlyContinue |
    Sort-Object { [int]($_.Name -replace '\D', '0') } -Descending |
    Select-Object -First 1

if (-not $instalacao) { throw "PostgreSQL não encontrado em C:\Program Files\PostgreSQL" }

$versao   = $instalacao.Name
$hba      = Join-Path $instalacao.FullName "data\pg_hba.conf"
$psql     = Join-Path $instalacao.FullName "bin\psql.exe"
$servico  = (Get-Service | Where-Object { $_.Name -like "postgresql*$versao*" } | Select-Object -First 1).Name

foreach ($caminho in @($hba, $psql)) {
    if (-not (Test-Path $caminho)) { throw "não encontrei: $caminho" }
}
if (-not $servico) { throw "não encontrei o serviço do PostgreSQL $versao" }

$estado = (Get-Service $servico).Status
$metodos = (Get-Content $hba | Where-Object { $_ -match '^\s*(host|local)\s' } |
            ForEach-Object { ($_ -split '\s+')[-1] } | Sort-Object -Unique) -join ", "

Write-Host ""
Write-Host "PostgreSQL $versao" -ForegroundColor Cyan
Write-Host "  serviço:      $servico ($estado)"
Write-Host "  pg_hba.conf:  $hba"
Write-Host "  autenticação: $metodos"
Write-Host ""

# A elevação só é exigida quando o script vai MEXER: o modo -Verificar
# apenas lê arquivo e serviço, e travá-lo atrás de admin tiraria justamente
# a checagem segura que se quer rodar antes de decidir.
function Testar-Admin {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    return (New-Object Security.Principal.WindowsPrincipal($id)).IsInRole(
        [Security.Principal.WindowsBuiltInRole]::Administrator)
}

if ($Verificar) {
    Write-Host "Modo verificação: nada foi alterado." -ForegroundColor Green
    Write-Host "Para redefinir de fato, rode o script sem -Verificar." -ForegroundColor Green
    Write-Host ""
    return
}

if (-not (Testar-Admin)) {
    throw "Este script precisa de PowerShell como Administrador para redefinir a senha. " +
          "Para só inspecionar, rode com -Verificar."
}

# --- senhas novas -----------------------------------------------------------

Write-Host "Escolha a NOVA senha do superusuário postgres." -ForegroundColor Cyan
Write-Host "Anote: é ela que abre qualquer manutenção futura do banco." -ForegroundColor Cyan
$novaSenha = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR((Read-Host "Nova senha do postgres" -AsSecureString)))

if ([string]::IsNullOrWhiteSpace($novaSenha)) { throw "senha vazia, abortando" }
if ($novaSenha -match "'") { throw "evite aspas simples na senha (quebra o SQL deste script)" }

$senhaApp = $null
if (-not $PularRoleDaApp) {
    Write-Host ""
    Write-Host "Agora a senha da role da aplicação (role 'estagio')." -ForegroundColor Cyan
    Write-Host "Tem que ser a MESMA que está na DATABASE_URL do seu .env." -ForegroundColor Cyan
    $senhaApp = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
        [Runtime.InteropServices.Marshal]::SecureStringToBSTR((Read-Host "Senha da role estagio" -AsSecureString)))
    if ([string]::IsNullOrWhiteSpace($senhaApp)) { throw "senha vazia, abortando" }
    if ($senhaApp -match "'") { throw "evite aspas simples na senha" }
}

# --- backup antes de tocar em qualquer coisa --------------------------------

$backup = "$hba.bak-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
Copy-Item $hba $backup
Write-Host ""
Write-Host "Backup do pg_hba.conf: $backup" -ForegroundColor Green

try {
    # -Encoding ascii de propósito: UTF-8 com BOM faz o Postgres recusar o arquivo.
    (Get-Content $hba) -replace '(^\s*(?:local|host)\s+.*?)(scram-sha-256|md5)\s*$', '${1}trust' |
        Set-Content $hba -Encoding ascii

    Write-Host "Modo trust temporário. Reiniciando o serviço..." -ForegroundColor Yellow
    Restart-Service $servico
    Start-Sleep -Seconds 4

    & $psql -U postgres -h localhost -d postgres -c "ALTER USER postgres WITH PASSWORD '$novaSenha';"
    if ($LASTEXITCODE -ne 0) { throw "falhou ao redefinir a senha do postgres" }
    Write-Host "-> senha do postgres redefinida" -ForegroundColor Green

    if (-not $PularRoleDaApp) {
        & $psql -U postgres -h localhost -d postgres -c "CREATE ROLE estagio WITH LOGIN PASSWORD '$senhaApp';" 2>$null
        if ($LASTEXITCODE -ne 0) {
            & $psql -U postgres -h localhost -d postgres -c "ALTER ROLE estagio WITH LOGIN PASSWORD '$senhaApp';"
            Write-Host "-> role estagio já existia, senha sincronizada" -ForegroundColor Green
        } else {
            Write-Host "-> role estagio criada" -ForegroundColor Green
        }

        # Sem CREATEDB o prisma migrate dev falha com P3014 (banco sombra).
        & $psql -U postgres -h localhost -d postgres -c "ALTER ROLE estagio CREATEDB;" | Out-Null
        Write-Host "-> role estagio com CREATEDB (exigido pelo prisma migrate dev)" -ForegroundColor Green

        & $psql -U postgres -h localhost -d postgres -c "CREATE DATABASE estagio_nexa OWNER estagio;" 2>$null
        if ($LASTEXITCODE -ne 0) {
            Write-Host "-> banco estagio_nexa já existia" -ForegroundColor Green
        } else {
            Write-Host "-> banco estagio_nexa criado" -ForegroundColor Green
        }
    }
}
finally {
    Copy-Item $backup $hba -Force
    Restart-Service $servico
    Start-Sleep -Seconds 4
    Write-Host ""
    Write-Host "pg_hba.conf ORIGINAL restaurado e serviço reiniciado." -ForegroundColor Green
}

# --- conferir que a porta voltou a exigir senha -----------------------------

$sobrouTrust = Get-Content $hba | Where-Object { $_ -match '^\s*(host|local)\s.*\btrust\b' }
if ($sobrouTrust) {
    Write-Host ""
    Write-Host "ATENÇÃO: ainda há linha em modo trust no pg_hba.conf!" -ForegroundColor Red
    Write-Host "Restaure manualmente a partir de: $backup" -ForegroundColor Red
    exit 1
}
Write-Host "Conferido: nenhuma linha em modo trust sobrou." -ForegroundColor Green

if (-not $PularRoleDaApp) {
    Write-Host ""
    Write-Host "Verificando a conexão da aplicação..." -ForegroundColor Cyan
    $env:PGPASSWORD = $senhaApp
    & $psql -U estagio -h localhost -d estagio_nexa -c "SELECT current_user, current_database();"
    $ok = ($LASTEXITCODE -eq 0)
    Remove-Item Env:\PGPASSWORD
    Write-Host ""
    if ($ok) {
        Write-Host "TUDO CERTO. Use essa senha da role na DATABASE_URL do .env." -ForegroundColor Green
    } else {
        Write-Host "A role não conectou. Copie a saída acima e peça ajuda." -ForegroundColor Red
    }
}
Write-Host ""
