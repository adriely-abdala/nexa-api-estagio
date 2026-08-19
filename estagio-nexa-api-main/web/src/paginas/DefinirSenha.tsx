import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, ErroApi, guardarToken } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";

const MINIMO = 8;

/**
 * Tela do link do e-mail. Atende os dois casos — convite (primeiro acesso) e
 * recuperação — porque o backend trata ambos com o mesmo token; só a mensagem
 * muda.
 *
 * O link é conferido ANTES de mostrar o formulário: fazer a pessoa digitar a
 * senha duas vezes pra só então descobrir que expirou é frustrante à toa.
 */
export function DefinirSenha() {
  const [params] = useSearchParams();
  const navegar = useNavigate();
  const token = params.get("token") ?? "";

  const [conferindo, setConferindo] = useState(true);
  const [convite, setConvite] = useState<{ tipo: string; primeiroNome: string } | null>(null);
  const [linkInvalido, setLinkInvalido] = useState(false);

  const [novaSenha, setNovaSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!token) {
      setLinkInvalido(true);
      setConferindo(false);
      return;
    }

    let cancelado = false;
    api
      .conferirToken(token)
      .then((dados) => {
        if (!cancelado) setConvite({ tipo: dados.tipo, primeiroNome: dados.primeiroNome });
      })
      .catch(() => {
        if (!cancelado) setLinkInvalido(true);
      })
      .finally(() => {
        if (!cancelado) setConferindo(false);
      });

    return () => {
      cancelado = true;
    };
  }, [token]);

  const naoConfere = confirmacao.length > 0 && novaSenha !== confirmacao;
  const curta = novaSenha.length > 0 && novaSenha.length < MINIMO;
  const podeEnviar = !enviando && novaSenha.length >= MINIMO && novaSenha === confirmacao;

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setEnviando(true);

    try {
      // O backend já devolve a pessoa logada — provou acesso ao e-mail e
      // escolheu a senha, não faz sentido pedir login em seguida.
      const { token: jwt, usuario } = await api.definirSenha(token, novaSenha);
      guardarToken(jwt);
      localStorage.setItem("estagio-nexa:usuario", JSON.stringify(usuario));
      // Recarrega pra o contexto de auth reler o que acabou de ser gravado.
      window.location.assign("/relatorios");
    } catch (e) {
      if (e instanceof ErroApi && e.codigo === "TOKEN_INVALIDO") {
        setLinkInvalido(true);
      } else {
        setErro(e instanceof ErroApi ? e.message : "Não consegui falar com o servidor.");
      }
      setEnviando(false);
    }
  }

  if (conferindo) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 px-6">
        <Card className="w-full max-w-sm">
          <CardContent className="space-y-3 py-8">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (linkInvalido) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 px-6">
        <Card className="w-full max-w-sm">
          <CardHeader>
            <CardTitle>Link inválido ou expirado</CardTitle>
            <CardDescription>
              Links valem por tempo limitado e só podem ser usados uma vez.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button className="w-full" onClick={() => navegar("/esqueci-senha")}>
              Pedir um link novo
            </Button>
            <Link
              to="/login"
              className="text-muted-foreground hover:text-foreground block text-center text-sm"
            >
              Voltar para o login
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const ehConvite = convite?.tipo === "CONVITE";

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            {ehConvite ? `Olá, ${convite?.primeiroNome}` : "Escolha uma senha nova"}
          </CardTitle>
          <CardDescription>
            {ehConvite
              ? "Sua conta foi criada. Escolha uma senha para ativar o acesso."
              : `Sua nova senha precisa ter ao menos ${MINIMO} caracteres.`}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={enviar} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="nova">Senha</Label>
              <Input
                id="nova"
                type="password"
                autoComplete="new-password"
                required
                autoFocus
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
              />
              {curta && (
                <p className="text-destructive text-xs">
                  Precisa de pelo menos {MINIMO} caracteres.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmacao">Repita a senha</Label>
              <Input
                id="confirmacao"
                type="password"
                autoComplete="new-password"
                required
                value={confirmacao}
                onChange={(e) => setConfirmacao(e.target.value)}
              />
              {naoConfere && (
                <p className="text-destructive text-xs">As duas senhas não são iguais.</p>
              )}
            </div>

            {erro && (
              <Alert variant="destructive">
                <AlertDescription>{erro}</AlertDescription>
              </Alert>
            )}

            <Button type="submit" className="w-full" disabled={!podeEnviar}>
              {enviando ? "Salvando…" : ehConvite ? "Ativar acesso" : "Salvar senha"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
