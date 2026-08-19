import type {
  ConteudoGeral,
  ConteudoRelatorioProjeto,
  EntradaGeral,
  EntradaProjeto,
} from "@/lib/tipos";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";

function Lista({ titulo, itens }: { titulo: string; itens: string[] }) {
  if (!itens.length) return null;
  return (
    <div className="space-y-1">
      <h4 className="text-sm font-medium">{titulo}</h4>
      <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-sm">
        {itens.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function formatarData(iso?: string) {
  if (!iso) return null;
  // Data de calendário: lida em UTC pra não escorregar um dia, igual ao
  // backend faz na hora de montar o .docx.
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

export function ConteudoGeralView({
  entrada,
  conteudo,
}: {
  entrada: EntradaGeral;
  conteudo: ConteudoGeral;
}) {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Sumário executivo</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm leading-relaxed">{conteudo.sumarioExecutivo}</p>
        </CardContent>
      </Card>

      {entrada.projetos.map((projeto, i) => {
        const texto = conteudo.projetos[i];
        const inicio = formatarData(projeto.dataInicio);
        const atualizacao = formatarData(projeto.dataAtualizacao);

        return (
          <Card key={i}>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base">{projeto.nome}</CardTitle>
                <Badge variant="secondary">{projeto.status}</Badge>
              </div>
              {(inicio || atualizacao) && (
                <p className="text-muted-foreground text-xs">
                  {inicio && `Início: ${inicio}`}
                  {inicio && atualizacao && " · "}
                  {atualizacao && `Atualização: ${atualizacao}`}
                </p>
              )}
            </CardHeader>

            <CardContent className="space-y-4">
              {texto?.visaoGeral && (
                <p className="text-sm leading-relaxed">{texto.visaoGeral}</p>
              )}

              {projeto.historicoAtividades?.length ? (
                <div className="space-y-1">
                  <h4 className="text-sm font-medium">Histórico de atividades</h4>
                  <ul className="text-muted-foreground space-y-1 text-sm">
                    {projeto.historicoAtividades.map((h, j) => (
                      <li key={j}>
                        {formatarData(h.data)} — {h.descricao}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <Lista titulo="Atividades realizadas" itens={texto?.atividadesRealizadas ?? []} />
              <Lista
                titulo="Funcionalidades já consolidadas"
                itens={texto?.funcionalidadesConsolidadas ?? []}
              />
              <Lista titulo="Próximos passos" itens={texto?.proximosPassos ?? []} />

              {texto?.principaisEntregas && (
                <>
                  <Separator />
                  <p className="text-muted-foreground text-xs">
                    <span className="font-medium">Na tabela de resumo: </span>
                    {texto.principaisEntregas}
                  </p>
                </>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export function ConteudoProjetoView({
  entrada,
  conteudo,
}: {
  entrada: EntradaProjeto;
  conteudo: ConteudoRelatorioProjeto;
}) {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{entrada.nomeProjeto}</CardTitle>
          {entrada.subtitulo && (
            <p className="text-muted-foreground text-sm">{entrada.subtitulo}</p>
          )}
        </CardHeader>
        <CardContent>
          <p className="text-sm leading-relaxed">{conteudo.visaoGeral}</p>
        </CardContent>
      </Card>

      {conteudo.secoes.map((secao, i) => (
        <Card key={i}>
          <CardHeader>
            <CardTitle className="text-base">{secao.titulo}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed">{secao.descricao}</p>
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Considerações finais</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm leading-relaxed">{conteudo.consideracoesFinais}</p>
        </CardContent>
      </Card>
    </div>
  );
}
