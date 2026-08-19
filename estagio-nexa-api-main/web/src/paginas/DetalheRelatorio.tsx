import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "@/lib/api";
import { useTratarErro } from "@/auth/AuthContext";
import type {
  ConteudoGeral,
  ConteudoRelatorioProjeto,
  EntradaGeral,
  EntradaProjeto,
  Relatorio,
} from "@/lib/tipos";
import { ConteudoGeralView, ConteudoProjetoView } from "@/componentes/ConteudoGerado";
import { ContadorJanela, useJanelaExclusao } from "@/componentes/JanelaExclusao";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function DetalheRelatorio() {
  const { id } = useParams<{ id: string }>();
  const navegar = useNavigate();
  const tratarErro = useTratarErro();

  const [relatorio, setRelatorio] = useState<Relatorio | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);

  const { restante, dentroDaJanela } = useJanelaExclusao(relatorio);

  const carregar = useCallback(async () => {
    if (!id) return;
    try {
      setRelatorio(await api.buscarRelatorio(id));
      setErro(null);
    } catch (e) {
      setErro(tratarErro(e));
    }
  }, [id, tratarErro]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function confirmar() {
    if (!id) return;
    setOcupado(true);
    setErro(null);
    try {
      setRelatorio(await api.confirmarRelatorio(id));
      setAviso("Relatório postado. Este é o documento final.");
    } catch (e) {
      setErro(tratarErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function excluir() {
    if (!id) return;
    setOcupado(true);
    setErro(null);
    try {
      await api.excluirRelatorio(id);
      navegar("/relatorios", { replace: true });
    } catch (e) {
      // O backend reconfere a janela: se ela fechou entre a tela e o clique,
      // o 403 chega aqui e a mensagem dele é a que vale.
      setErro(tratarErro(e));
      setConfirmandoExclusao(false);
      void carregar();
    } finally {
      setOcupado(false);
    }
  }

  async function exportar() {
    if (!relatorio) return;
    setOcupado(true);
    setErro(null);
    try {
      const nome = `${relatorio.aba.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}.docx`;
      await api.baixarDocx(relatorio.id, nome);
    } catch (e) {
      setErro(tratarErro(e));
    } finally {
      setOcupado(false);
    }
  }

  if (erro && !relatorio) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{erro}</AlertDescription>
      </Alert>
    );
  }

  if (!relatorio) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const rascunho = relatorio.status === "GERADO";
  const postado = relatorio.status === "POSTADO";
  const excluido = relatorio.status === "EXCLUIDO";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{relatorio.aba}</h1>
            <Badge variant={postado ? "default" : excluido ? "outline" : "secondary"}>
              {rascunho ? "Rascunho" : postado ? "Postado" : "Excluído"}
            </Badge>
          </div>
          <p className="text-muted-foreground text-sm">
            {relatorio.tipoPadrao === "GERAL" ? "Relatório semanal" : "Relatório de projeto"}
          </p>
        </div>
      </div>

      {aviso && (
        <Alert>
          <AlertDescription>{aviso}</AlertDescription>
        </Alert>
      )}

      {erro && (
        <Alert variant="destructive">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}

      {rascunho && (
        <Card className="border-foreground/20">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div>
              <p className="font-medium">Confira antes de postar</p>
              <p className="text-muted-foreground text-sm">
                Depois de confirmar, isto vira o documento final — não passa por
                aprovação de mais ninguém.
              </p>
            </div>
            <Button onClick={confirmar} disabled={ocupado}>
              {ocupado ? "Postando…" : "Confirmar e postar"}
            </Button>
          </CardContent>
        </Card>
      )}

      {postado && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div>
              <p className="font-medium">Documento final</p>
              {dentroDaJanela ? (
                <p className="text-muted-foreground text-sm">
                  Você ainda pode excluir por <ContadorJanela ms={restante} />. Depois
                  disso, só monitor ou gestor.
                </p>
              ) : (
                <p className="text-muted-foreground text-sm">
                  A janela para excluir já passou. Fale com monitor ou gestor.
                </p>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={exportar} disabled={ocupado}>
                Baixar .docx
              </Button>
              {dentroDaJanela && (
                <Button
                  variant="destructive"
                  onClick={() => setConfirmandoExclusao(true)}
                  disabled={ocupado}
                >
                  Excluir
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {excluido && (
        <Alert>
          <AlertDescription>
            Este relatório foi excluído. O registro fica guardado para histórico.
          </AlertDescription>
        </Alert>
      )}

      {relatorio.tipoPadrao === "GERAL" ? (
        <ConteudoGeralView
          entrada={relatorio.entrada as EntradaGeral}
          conteudo={relatorio.conteudoGerado as ConteudoGeral}
        />
      ) : (
        <ConteudoProjetoView
          entrada={relatorio.entrada as EntradaProjeto}
          conteudo={relatorio.conteudoGerado as ConteudoRelatorioProjeto}
        />
      )}

      <Dialog open={confirmandoExclusao} onOpenChange={setConfirmandoExclusao}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir este relatório?</DialogTitle>
            <DialogDescription>
              Ele sai da sua lista, mas o registro fica guardado para histórico.
              Não dá para desfazer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmandoExclusao(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={excluir} disabled={ocupado}>
              {ocupado ? "Excluindo…" : "Excluir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
