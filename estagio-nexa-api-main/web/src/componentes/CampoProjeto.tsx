import { MINIMO_ANOTACAO, type ProjetoEntrada } from "@/lib/tipos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

interface Props {
  indice: number;
  projeto: ProjetoEntrada;
  podeRemover: boolean;
  aoMudar: (projeto: ProjetoEntrada) => void;
  aoRemover: () => void;
}

/**
 * Um projeto dentro do relatório semanal.
 *
 * A separação visual segue a regra do backend: os campos de cima são factuais
 * (vão direto pro documento como você digitou) e a caixa de anotações é o que
 * a IA lê pra escrever. O aviso existe pra deixar isso explícito na tela.
 */
export function CampoProjeto({ indice, projeto, podeRemover, aoMudar, aoRemover }: Props) {
  const atualizar = (campos: Partial<ProjetoEntrada>) => aoMudar({ ...projeto, ...campos });

  const historico = projeto.historicoAtividades ?? [];

  // Espelha o mínimo do backend. Com anotação curta demais a IA não tem o que
  // reescrever e preenche os campos com frase genérica — melhor barrar aqui,
  // com o contador à vista, do que devolver erro depois de enviar.
  const escritos = projeto.entradaBruta.trim().length;
  const curta = escritos < MINIMO_ANOTACAO;

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex items-center justify-between">
          <h3 className="font-medium">Projeto {indice + 1}</h3>
          {podeRemover && (
            <Button type="button" variant="ghost" size="sm" onClick={aoRemover}>
              Remover
            </Button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={`nome-${indice}`}>Nome do projeto</Label>
            <Input
              id={`nome-${indice}`}
              required
              value={projeto.nome}
              onChange={(e) => atualizar({ nome: e.target.value })}
              placeholder="Clubbix"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor={`status-${indice}`}>Status</Label>
            <Input
              id={`status-${indice}`}
              required
              value={projeto.status}
              onChange={(e) => atualizar({ status: e.target.value })}
              placeholder="Em andamento"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor={`inicio-${indice}`}>
              Início <span className="text-muted-foreground">(opcional)</span>
            </Label>
            <Input
              id={`inicio-${indice}`}
              type="date"
              value={projeto.dataInicio ?? ""}
              onChange={(e) => atualizar({ dataInicio: e.target.value || undefined })}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor={`atualizacao-${indice}`}>
              Última atualização <span className="text-muted-foreground">(opcional)</span>
            </Label>
            <Input
              id={`atualizacao-${indice}`}
              type="date"
              value={projeto.dataAtualizacao ?? ""}
              onChange={(e) => atualizar({ dataAtualizacao: e.target.value || undefined })}
            />
          </div>
        </div>

        <Separator />

        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <Label htmlFor={`notas-${indice}`}>Suas anotações</Label>
            {curta && (
              <span className="text-muted-foreground text-xs tabular-nums">
                {escritos}/{MINIMO_ANOTACAO}
              </span>
            )}
          </div>
          <p className="text-muted-foreground text-xs">
            Escreva solto, do jeito que vier. É só isto que a IA lê — ela não
            inventa data nem status, esses vêm dos campos acima.
          </p>
          <Textarea
            id={`notas-${indice}`}
            required
            minLength={MINIMO_ANOTACAO}
            rows={6}
            value={projeto.entradaBruta}
            onChange={(e) => atualizar({ entradaBruta: e.target.value })}
            placeholder={
              "fiz a tela de listagem de eventos, integrei com o GET /eventos\n" +
              "falta o filtro por data, o design ja ta no figma\n" +
              "travada na paginação, nao sei se vem cursor ou offset"
            }
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>
              Histórico datado <span className="text-muted-foreground">(opcional)</span>
            </Label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                atualizar({ historicoAtividades: [...historico, { data: "", descricao: "" }] })
              }
            >
              Adicionar data
            </Button>
          </div>

          {historico.length === 0 ? (
            <p className="text-muted-foreground text-xs">
              Sem histórico, essa seção simplesmente não aparece no documento.
            </p>
          ) : (
            <div className="space-y-2">
              {historico.map((item, i) => (
                <div key={i} className="flex gap-2">
                  <Input
                    type="date"
                    required
                    className="w-40"
                    value={item.data}
                    onChange={(e) => {
                      const novo = [...historico];
                      novo[i] = { ...item, data: e.target.value };
                      atualizar({ historicoAtividades: novo });
                    }}
                  />
                  <Input
                    required
                    placeholder="O que aconteceu nesse dia"
                    value={item.descricao}
                    onChange={(e) => {
                      const novo = [...historico];
                      novo[i] = { ...item, descricao: e.target.value };
                      atualizar({ historicoAtividades: novo });
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      atualizar({
                        historicoAtividades: historico.filter((_, j) => j !== i),
                      })
                    }
                  >
                    ×
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
