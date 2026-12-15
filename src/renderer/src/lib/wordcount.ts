const CJK_PATTERN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu
const HAS_LETTER_OR_NUMBER = /[\p{L}\p{N}]/u

export interface TextCount {
  chars: number
  words: number
}

export function countText(markdown: string): TextCount {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_~|-]+/g, ' ')

  const cjk = plain.match(CJK_PATTERN)?.length ?? 0
  const words = plain
    .replace(CJK_PATTERN, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => HAS_LETTER_OR_NUMBER.test(token)).length

  return {
    chars: cjk + words,
    words
  }
}
