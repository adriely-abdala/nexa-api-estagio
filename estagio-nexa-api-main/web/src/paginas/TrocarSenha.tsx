import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { ErroApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";

const MINIMO = 8;

export function TrocarSenha() {
  const { usuario, trocarSenha, sair } = useAuth();
  const navegar = useNavigate();

  const obrigatoria = usuario?.senhaTemporaria ?? false;

  const [senhaAtual, setSenhaAtual] = useState("");
  const [novaSenha, setNovaSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  // Conferido aqui só pra dar retorno imediato; o backend valida de novo.
  const naoConfere = confirmacao.length > 0 && novaSenha !== confirmacao;
  const curta = novaSenha.length > 0 && novaSenha.length < MINIMO;
  const podeEnviar = !enviando && novaSenha.length >= MINIMO && novaSenha === confirmacao;

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setEnviando(true);

    try {
      await trocarSenha(senhaAtual, novaSenha);
      navegar("/relatorios", { replace: true });
    } catch (e) {
      setErro(
        e instanceof ErroApi ? e.message : "Não consegui falar com o servidor."
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{obrigatoria ? "Troque sua senha" : "Trocar senha"}</CardTitle>
          <CardDescription>
            {obrigatoria
              ? "Sua senha atual foi definida por outra pessoa. Escolha uma nova para liberar o sistema."
              : `Sua nova senha precisa ter ao menos ${MINIMO} caracteres.`}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={enviar} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="atual">Senha atual</Label>
              <Input
                id="atual"
                type="password"
                autoComplete="current-password"
                required
                value={senhaAtual}
                onChange={(e) => setSenhaAtual(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="nova">Nova senha</Label>
              <Input
                id="nova"
                type="password"
                autoComplete="new-password"
                required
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
              <Label htmlFor="confirmacao">Repita a nova senha</Label>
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
              {enviando ? "Salvando…" : "Salvar e entrar"}
            </Button>

            {obrigatoria && (
              <Button type="button" variant="ghost" className="w-full" onClick={sair}>
                Sair
              </Button>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
