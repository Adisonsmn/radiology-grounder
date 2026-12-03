/**
 * Split a pasted radiology report into sentences for grounding.
 *
 * Rules:
 * - Every line break ends a sentence.
 * - Within a line, ".", "?" or "!" followed by whitespace (or the end of the line) ends a sentence;
 *   the punctuation stays on the sentence. Closing quotes/brackets after it are allowed (`kiri.)`).
 * - A period does not end a sentence after an abbreviation: a known short form ("dr.", "Ny.", "No."),
 *   a dotted form ("a.n.", "s.d.", "Sp.Rad.", "e.g.") or a single-letter initial ("A."). Decimals such as
 *   "0.5 cm" are never split because their period is not followed by whitespace.
 * - List markers ("-", "*", "•", "1.", "2)") at the start of a sentence are removed, also mid-paragraph.
 * - Inner whitespace is collapsed. Parts shorter than 3 characters (final punctuation not counted) or
 *   without letters/digits are dropped.
 */

/** Short forms (lowercase, without dots) that are followed by a name or number, never ending a sentence. */
const ABBREVIATIONS = new Set([
  'dr', 'drg', 'dra', 'drs', 'prof', 'ny', 'tn', 'nn', 'sdr', 'yth', 'sp', 'no', 'jl', 'tgl', 'vs', 'kab', 'kec',
])

const MIN_SENTENCE_CHARS = 3

const LIST_MARKER = /^(?:[-*•]|\d+[.)])$/u
/** Sentence-final punctuation, optionally followed by closing quotes/brackets. */
const SENTENCE_END = /([.?!])["'”’)\]]*$/u

function isAbbreviation(token: string): boolean {
  // Drop opening brackets/quotes and the final period: "(dr." -> "dr", "a.n." -> "a.n"
  const core = token.replace(/^["'“‘([]+/u, '').replace(/\.$/u, '')
  if (/^\p{L}$/u.test(core)) return true // initial
  if (/\p{L}\.\p{L}/u.test(core)) return true // dotted form
  return ABBREVIATIONS.has(core.toLowerCase())
}

function endsSentence(token: string): boolean {
  const match = SENTENCE_END.exec(token)
  if (!match) return false
  return match[1] !== '.' || !isAbbreviation(token.slice(0, match.index + 1))
}

/** Length without the final punctuation, so "Ok." counts as 2 and "Cor." as 3. */
function textLength(part: string): number {
  return part.replace(/[.?!"'”’)\]]+$/u, '').length
}

function splitLine(line: string): string[] {
  const sentences: string[] = []
  let current: string[] = []
  for (const token of line.split(/\s+/u).filter(Boolean)) {
    if (current.length === 0 && LIST_MARKER.test(token)) continue
    current.push(token)
    if (endsSentence(token)) {
      sentences.push(current.join(' '))
      current = []
    }
  }
  if (current.length > 0) sentences.push(current.join(' '))
  return sentences
}

/**
 * Line under the report textarea. The sentence count is shown whenever there is text, also before an
 * image is uploaded ("3 kalimat akan dianalisis. Unggah gambar ..."); other problems replace it.
 */
export function sentenceHint(count: number, problem: string | null, hasImage: boolean): string {
  const preview = `${count} kalimat akan dianalisis.`
  if (problem === null) return preview
  if (!hasImage && count > 0) return `${preview} ${problem}`
  return problem
}

export function splitSentences(text: string): string[] {
  return text
    .split(/\r?\n/u)
    .flatMap(splitLine)
    .filter((part) => textLength(part) >= MIN_SENTENCE_CHARS && /[\p{L}\p{N}]/u.test(part))
}
