import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { useTratarErro } from "@/auth/AuthContext";
import type { Relatorio, StatusRelatorio } from "@/lib/tipos";
// buttonVariants em vez de <Button asChild>: este Button é construído sobre
// ButtonPrimitive e não expõe asChild.
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";

const CORES: Record<StatusRelatorio, "default" | "secondary" | "outline"> = {
  GERADO: "secondary",
  POSTADO: "default",
  EXCLUIDO: "outline",
};

const ROTULOS: Record<StatusRelatorio, string> = {
  GERADO: "Rascunho",
  POSTADO: "Postado",
  EXCLUIDO: "Excluído",
};

function formatarData(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function ListaRelatorios() {
  const tratarErro = useTratarErro();
  const [relatorios, setRelatorios] = useState<Relatorio[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      setRelatorios(await api.listarRelatorios());
      setErro(null);
    } catch (e) {
      setErro(tratarErro(e));
    }
  }, [tratarErro]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Meus relatórios</h1>
          <p className="text-muted-foreground text-sm">
            Rascunhos ficam guardados até você confirmar.
          </p>
        </div>
        <Link to="/relatorios/novo" className={buttonVariants()}>
          Novo relatório
        </Link>
      </div>

      {erro && (
        <Alert variant="destructive">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}

      {relatorios === null && !erro && (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      )}

      {relatorios?.length === 0 && (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-muted-foreground">
              Você ainda não escreveu nenhum relatório.
            </p>
            <Link to="/relatorios/novo" className={`${buttonVariants()} mt-4`}>
              Escrever o primeiro
            </Link>
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        {relatorios?.map((relatorio) => (
          <Link key={relatorio.id} to={`/relatorios/${relatorio.id}`} className="block">
            <Card className="transition-colors hover:border-foreground/20">
              <CardContent className="flex items-center justify-between gap-4 py-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{relatorio.aba}</span>
                    <Badge variant={CORES[relatorio.status]}>
                      {ROTULOS[relatorio.status]}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground mt-1 text-sm">
                    {relatorio.tipoPadrao === "GERAL" ? "Semanal" : "Projeto"}
                    {" · criado em "}
                    {formatarData(relatorio.createdAt)}
                    {relatorio.postadoEm && ` · postado em ${formatarData(relatorio.postadoEm)}`}
                  </p>
                </div>
                <span className="text-muted-foreground shrink-0 text-sm">Abrir →</span>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
