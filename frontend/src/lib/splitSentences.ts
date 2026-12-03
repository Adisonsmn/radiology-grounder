/**
 * Split a pasted radiology report into sentences for grounding.
 *
 * Rules:
 * - Every line break starts a new sentence.
 * - A period ends a sentence only when followed by whitespace or the end of the text,
 *   so decimals such as "1.5 cm" stay intact. The period is kept on the sentence.
 * - Leading list markers ("-", "*", "•", "1.", "2)") are removed.
 * - Parts are trimmed (including inner runs of whitespace); empty parts and parts with
 *   no letters or digits (e.g. a stray ".") are dropped.
 */
export function splitSentences(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ''))
    .flatMap((line) => line.split(/(?<=\.)\s+/))
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter((part) => /[\p{L}\p{N}]/u.test(part))
}
