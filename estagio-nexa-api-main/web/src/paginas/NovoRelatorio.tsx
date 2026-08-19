import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { useTratarErro } from "@/auth/AuthContext";
import {
  MINIMO_ANOTACAO,
  type EntradaGeral,
  type EntradaProjeto,
  type ProjetoEntrada,
  type TipoPadrao,
} from "@/lib/tipos";
import { CampoProjeto } from "@/componentes/CampoProjeto";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";

function projetoVazio(): ProjetoEntrada {
  return { nome: "", status: "Em andamento", entradaBruta: "" };
}

export function NovoRelatorio() {
  const navegar = useNavigate();
  const tratarErro = useTratarErro();

  const [tipoPadrao, setTipoPadrao] = useState<TipoPadrao>("GERAL");
  const [aba, setAba] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);

  // GERAL
  const [periodoInicio, setPeriodoInicio] = useState("");
  const [periodoFim, setPeriodoFim] = useState("");
  const [statusGeral, setStatusGeral] = useState("Em andamento");
  const [projetos, setProjetos] = useState<ProjetoEntrada[]>([projetoVazio()]);

  // PROJETOS
  const [nomeProjeto, setNomeProjeto] = useState("");
  const [subtitulo, setSubtitulo] = useState("");
  const [entradaBruta, setEntradaBruta] = useState("");

  const periodoInvertido =
    Boolean(periodoInicio) && Boolean(periodoFim) && periodoInicio > periodoFim;

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    if (periodoInvertido) return;

    setErro(null);
    setGerando(true);

    const entrada: EntradaGeral | EntradaProjeto =
      tipoPadrao === "GERAL"
        ? {
            periodoInicio,
            periodoFim,
            statusGeral,
            // Histórico vazio some do payload: o backend só aceita item
            // completo, e a seção some do documento sem ele.
            projetos: projetos.map((p) => ({
              ...p,
              historicoAtividades: p.historicoAtividades?.length
                ? p.historicoAtividades
                : undefined,
            })),
          }
        : {
            nomeProjeto,
            subtitulo: subtitulo.trim() || undefined,
            entradaBruta,
          };

    try {
      const relatorio = await api.criarRelatorio({ aba: aba.trim(), tipoPadrao, entrada });
      navegar(`/relatorios/${relatorio.id}`, { replace: true });
    } catch (e) {
      setErro(tratarErro(e));
      setGerando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Novo relatório</h1>
        <p className="text-muted-foreground text-sm">
          Você preenche os dados e as anotações; a IA escreve o texto. Nada é
          publicado até você conferir e confirmar.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Que relatório é este?</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setTipoPadrao("GERAL")}
              className={`rounded-lg border p-4 text-left transition-colors ${
                tipoPadrao === "GERAL" ? "border-foreground bg-muted/50" : "hover:bg-muted/30"
              }`}
            >
              <div className="font-medium">Semanal</div>
              <div className="text-muted-foreground text-sm">
                Cobre o período inteiro e pode juntar vários projetos.
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTipoPadrao("PROJETOS")}
              className={`rounded-lg border p-4 text-left transition-colors ${
                tipoPadrao === "PROJETOS" ? "border-foreground bg-muted/50" : "hover:bg-muted/30"
              }`}
            >
              <div className="font-medium">De projeto</div>
              <div className="text-muted-foreground text-sm">
                Um projeto só, aprofundado em seções.
              </div>
            </button>
          </div>

          <div className="space-y-2">
            <Label htmlFor="aba">Nome do relatório</Label>
            <Input
              id="aba"
              required
              maxLength={120}
              value={aba}
              onChange={(e) => setAba(e.target.value)}
              placeholder={tipoPadrao === "GERAL" ? "Semana 33" : "Clubbix — sprint 3"}
            />
            <p className="text-muted-foreground text-xs">
              É só pra você achar depois na lista.
            </p>
          </div>
        </CardContent>
      </Card>

      {tipoPadrao === "GERAL" ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Período</CardTitle>
              <CardDescription>
                Estas datas vão para o documento exatamente como você digitar.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="inicio">Início</Label>
                <Input
                  id="inicio"
                  type="date"
                  required
                  value={periodoInicio}
                  onChange={(e) => setPeriodoInicio(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="fim">Fim</Label>
                <Input
                  id="fim"
                  type="date"
                  required
                  value={periodoFim}
                  onChange={(e) => setPeriodoFim(e.target.value)}
                />
                {periodoInvertido && (
                  <p className="text-destructive text-xs">
                    O fim não pode ser antes do início.
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="statusGeral">Status geral</Label>
                <Input
                  id="statusGeral"
                  required
                  value={statusGeral}
                  onChange={(e) => setStatusGeral(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          <div className="space-y-4">
            {projetos.map((projeto, i) => (
              <CampoProjeto
                key={i}
                indice={i}
                projeto={projeto}
                podeRemover={projetos.length > 1}
                aoMudar={(novo) =>
                  setProjetos((atual) => atual.map((p, j) => (j === i ? novo : p)))
                }
                aoRemover={() => setProjetos((atual) => atual.filter((_, j) => j !== i))}
              />
            ))}

            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => setProjetos((atual) => [...atual, projetoVazio()])}
            >
              Adicionar outro projeto
            </Button>
          </div>
        </>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">O projeto</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="nomeProjeto">Nome do projeto</Label>
                <Input
                  id="nomeProjeto"
                  required
                  value={nomeProjeto}
                  onChange={(e) => setNomeProjeto(e.target.value)}
                  placeholder="Clubbix"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="subtitulo">
                  Escopo <span className="text-muted-foreground">(opcional)</span>
                </Label>
                <Input
                  id="subtitulo"
                  value={subtitulo}
                  onChange={(e) => setSubtitulo(e.target.value)}
                  placeholder="Módulo de eventos"
                />
              </div>
            </div>

            <Separator />

            <div className="space-y-2">
              <Label htmlFor="notas">Suas anotações</Label>
              <p className="text-muted-foreground text-xs">
                Escreva solto. A IA organiza em seções a partir disto.
              </p>
              <Textarea
                id="notas"
                required
                minLength={MINIMO_ANOTACAO}
                rows={8}
                value={entradaBruta}
                onChange={(e) => setEntradaBruta(e.target.value)}
              />
              {entradaBruta.trim().length < MINIMO_ANOTACAO && (
                <p className="text-muted-foreground text-xs tabular-nums">
                  {entradaBruta.trim().length}/{MINIMO_ANOTACAO} caracteres —
                  com pouco texto a IA acaba inventando pra preencher.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {erro && (
        <Alert variant="destructive">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={gerando || periodoInvertido}>
          {gerando ? "A IA está escrevendo…" : "Gerar relatório"}
        </Button>
        {gerando && (
          <span className="text-muted-foreground text-sm">
            Costuma levar alguns segundos.
          </span>
        )}
      </div>
    </form>
  );
}
