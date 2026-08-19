/**
 * Manutenção dos templates .docx.
 *
 *   npx tsx scripts/ajustar-templates.ts
 *
 * Faz duas coisas que o Word não deixa fácil de padronizar na mão:
 *
 * 1. Troca o nome da instituição no rodapé (e em qualquer outra parte).
 * 2. Declara a fonte do documento.
 *
 * O item 2 existe porque os templates chegaram SEM fonte declarada: nada em
 * docDefaults, fontTable.xml vazio, nenhum estilo nomeado com rFonts. Nessa
 * situação cada Word usa o padrão da própria máquina, e o mesmo relatório sai
 * com uma cara diferente em cada computador.
 *
 * Rode de novo sempre que substituir um template pelo arquivo original.
 */
import fs from "node:fs";
import path from "node:path";
import PizZip from "pizzip";

/** Nome da instituição, como deve aparecer no documento. */
const INSTITUICAO = "Software House - Univag";

/** Nomes antigos que devem ser substituídos onde aparecerem. */
const NOMES_ANTIGOS = ["NEXA Software House", "NEXA"];

/** Fonte aplicada ao documento inteiro. */
const FONTE = "Calibri";

/** Cor dos títulos. O padrão do Word é um azul (2E74B5) que destoa. */
const COR_TITULOS = "1F1F1F";

const TEMPLATES = [
  "templates/relatorio-padrao-geral.docx",
  "templates/relatorio-padrao-projetos.docx",
];

/** Corpo do texto, em meio-pontos (22 = 11pt, o padrão do Word). */
const TAMANHO_CORPO = 22;

/**
 * Injeta fonte e tamanho no docDefaults, que valem pro documento todo.
 *
 * Estes templates vieram com `<w:rPrDefault/>` vazio e auto-fechado, não na
 * forma expandida — daí tratar os dois casos. Sem isso a substituição passa
 * silenciosamente e o documento continua sem fonte declarada.
 */
function aplicarFontePadrao(styles: string): string {
  const rFonts =
    `<w:rFonts w:ascii="${FONTE}" w:hAnsi="${FONTE}" ` +
    `w:eastAsia="${FONTE}" w:cs="${FONTE}"/>`;
  const tamanho = `<w:sz w:val="${TAMANHO_CORPO}"/><w:szCs w:val="${TAMANHO_CORPO}"/>`;
  const rPrDefaultCompleto = `<w:rPrDefault><w:rPr>${rFonts}${tamanho}</w:rPr></w:rPrDefault>`;

  // Caso 1: vazio e auto-fechado — troca o elemento inteiro.
  if (/<w:rPrDefault\s*\/>/.test(styles)) {
    return styles.replace(/<w:rPrDefault\s*\/>/, rPrDefaultCompleto);
  }

  // Caso 2: já tem rFonts declarado — substitui no lugar.
  if (/<w:docDefaults>[\s\S]*?<w:rFonts[^>]*\/>/.test(styles)) {
    return styles.replace(/(<w:docDefaults>[\s\S]*?)<w:rFonts[^>]*\/>/, `$1${rFonts}`);
  }

  // Caso 3: rPr existe mas sem rFonts — insere na abertura.
  if (/<w:docDefaults>\s*<w:rPrDefault>\s*<w:rPr>/.test(styles)) {
    return styles.replace(
      /(<w:docDefaults>\s*<w:rPrDefault>\s*<w:rPr>)/,
      `$1${rFonts}${tamanho}`
    );
  }

  // Caso 4: rPrDefault existe mas sem rPr dentro.
  return styles.replace(
    /<w:rPrDefault>\s*<\/w:rPrDefault>/,
    rPrDefaultCompleto
  );
}

/** Declara a fonte no fontTable, que o Word usa pra resolver substituições. */
function registrarNoFontTable(fontTable: string): string {
  if (fontTable.includes(`w:name="${FONTE}"`)) return fontTable;
  const entrada =
    `<w:font w:name="${FONTE}">` +
    `<w:panose1 w:val="020F0502020204030204"/>` +
    `<w:family w:val="swiss"/>` +
    `<w:pitch w:val="variable"/>` +
    `</w:font>`;
  return fontTable.replace(/(<w:fonts[^>]*>)/, `$1${entrada}`);
}

/** Tira o azul padrão do Word dos títulos. */
function ajustarCorDosTitulos(styles: string): string {
  return styles
    .replace(/<w:color w:val="2E74B5"([^/]*)\/>/g, `<w:color w:val="${COR_TITULOS}"$1/>`)
    .replace(/<w:color w:val="1F4D78"([^/]*)\/>/g, `<w:color w:val="${COR_TITULOS}"$1/>`);
}

function trocarNomes(texto: string): string {
  let saida = texto;
  for (const antigo of NOMES_ANTIGOS) {
    saida = saida.split(antigo).join(INSTITUICAO);
  }
  return saida;
}

for (const relativo of TEMPLATES) {
  const caminho = path.resolve(relativo);
  if (!fs.existsSync(caminho)) {
    console.log(`  pulando (nao existe): ${relativo}`);
    continue;
  }

  const zip = new PizZip(fs.readFileSync(caminho));
  const mudancas: string[] = [];

  // Texto: document, cabeçalhos, rodapés
  for (const nome of Object.keys(zip.files)) {
    if (!/^word\/(document|header\d*|footer\d*)\.xml$/.test(nome)) continue;
    const antes = zip.file(nome)!.asText();
    const depois = trocarNomes(antes);
    if (antes !== depois) {
      zip.file(nome, depois);
      mudancas.push(`nome da instituicao em ${nome}`);
    }
  }

  // Fonte e cores
  const styles = zip.file("word/styles.xml");
  if (styles) {
    const antes = styles.asText();
    const depois = ajustarCorDosTitulos(aplicarFontePadrao(antes));
    if (antes !== depois) {
      zip.file("word/styles.xml", depois);
      mudancas.push(`fonte ${FONTE} + cor dos titulos`);
    }
    // Confere de verdade, em vez de confiar que o replace casou: já aconteceu
    // de o regex não bater e a mudança passar silenciosamente.
    if (!/<w:docDefaults>[\s\S]*?<w:rFonts[^>]*\/>/.test(depois)) {
      throw new Error(
        `${relativo}: nao consegui declarar a fonte no docDefaults. ` +
          "A estrutura do styles.xml mudou — ajuste aplicarFontePadrao()."
      );
    }
  }

  const fontTable = zip.file("word/fontTable.xml");
  if (fontTable) {
    const antes = fontTable.asText();
    const depois = registrarNoFontTable(antes);
    if (antes !== depois) {
      zip.file("word/fontTable.xml", depois);
      mudancas.push("fonte registrada no fontTable");
    }
  }

  fs.writeFileSync(caminho, zip.generate({ type: "nodebuffer" }));
  console.log(`${relativo}:`);
  console.log(mudancas.length ? mudancas.map((m) => `  - ${m}`).join("\n") : "  (nada a mudar)");
}
