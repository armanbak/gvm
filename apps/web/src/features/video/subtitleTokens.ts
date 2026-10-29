export interface WordToken {
  key: string
  leading: string
  word: string
  trailing: string
}

/** Splits cue text into clickable words, keeping punctuation unclickable. */
export function tokenize(text: string): WordToken[] {
  const tokens: WordToken[] = []
  let index = 0
  for (const chunk of text.split(/(\s+)/)) {
    if (!chunk) continue
    if (/^\s+$/.test(chunk)) {
      tokens.push({ key: `s${index}`, leading: '', word: '', trailing: chunk })
      index += 1
      continue
    }
    const match = /^([^\p{L}\p{N}]*)([\p{L}\p{N}][\p{L}\p{N}'’-]*)([^\p{L}\p{N}]*)$/u.exec(chunk)
    if (match) {
      tokens.push({
        key: `w${index}`,
        leading: match[1] ?? '',
        word: match[2] ?? '',
        trailing: match[3] ?? '',
      })
    } else {
      tokens.push({ key: `p${index}`, leading: '', word: '', trailing: chunk })
    }
    index += 1
  }
  return tokens
}
