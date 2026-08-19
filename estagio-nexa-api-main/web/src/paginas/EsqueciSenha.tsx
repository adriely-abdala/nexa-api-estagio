import { useState } from "react";
import { Link } from "react-router-dom";
import { api, ErroApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";

export function EsqueciSenha() {
  const [email, setEmail] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    setEnviando(true);

    try {
      await api.esqueciSenha(email.trim());
      setEnviado(true);
    } catch (e) {
      // Só chega aqui em falha de rede ou rate limit: o backend responde 200
      // mesmo pra e-mail inexistente, de propósito.
      setErro(e instanceof ErroApi ? e.message : "Não consegui falar com o servidor.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Esqueci minha senha</CardTitle>
          <CardDescription>
            {enviado
              ? "Confira sua caixa de entrada."
              : "Informe seu e-mail e enviaremos um link para criar uma senha nova."}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {enviado ? (
            <>
              {/* Mensagem propositalmente vaga: confirmar que o endereço tem
                  conta transformaria esta tela num verificador de e-mails. */}
              <Alert>
                <AlertDescription>
                  Se houver uma conta com esse e-mail, o link chegará em instantes.
                  Ele vale por 1 hora e só pode ser usado uma vez.
                </AlertDescription>
              </Alert>
              <Button variant="outline" className="w-full" onClick={() => setEnviado(false)}>
                Enviar para outro e-mail
              </Button>
            </>
          ) : (
            <form onSubmit={enviar} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">E-mail</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              {erro && (
                <Alert variant="destructive">
                  <AlertDescription>{erro}</AlertDescription>
                </Alert>
              )}

              <Button type="submit" className="w-full" disabled={enviando}>
                {enviando ? "Enviando…" : "Enviar link"}
              </Button>
            </form>
          )}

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
