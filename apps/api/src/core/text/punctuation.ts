/**
 * Texto para o aluno sem travessão (decisão do Rodrigo, 2026-11-29): o "—" e o "–" usado
 * como travessão deixam a mensagem com cara de texto gerado. A troca é por pontuação comum:
 *  - " — " entre trechos vira ", ";
 *  - "— item" no começo da linha vira "- item";
 *  - "palavra—palavra" vira "palavra, palavra";
 *  - um "—" sozinho (ex.: "Ritmo: —") vira "-".
 * Faixas numéricas com meia-risca colada ("4–6") ficam como estão.
 */
export function withoutEmDash(text: string): string {
  return text
    .replace(/[ \t]+[—–][ \t]+/g, ', ')
    .replace(/^([ \t]*)[—–][ \t]*/gm, '$1- ')
    .replace(/([\p{L}\p{N}])—([\p{L}\p{N}])/gu, '$1, $2')
    .replace(/—/g, '-')
    .replace(/,\s*([,.;:!?])/g, '$1');
}
