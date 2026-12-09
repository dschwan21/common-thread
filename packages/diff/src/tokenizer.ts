import type { Token } from './types.js';

/**
 * Lossless Unicode-aware tokenizer splitting text into:
 * 1. `word`:
 *    - Grouped/decimal numbers (e.g. `1,200.50`, `3.5`, `10,000`) so trailing
 *      sentence periods or commas stay separate punctuation tokens.
 *    - Alphanumeric words with internal straight or curly apostrophes
 *      (e.g. `don't`, `Calloway’s`, `3rd`, `café`) so surrounding quotation
 *      marks and punctuation never corrupt word matches.
 * 2. `whitespace`:
 *    - Individual line breaks (`\r\n`, `\r`, `\n`) and horizontal whitespace runs.
 * 3. `punctuation`:
 *    - Single Unicode code points for any remaining punctuation or symbol.
 *
 * Concatenating all emitted token values always reproduces the exact input string.
 */
const TOKEN_REGEX =
  /(\p{N}+(?:[.,]\p{N}+)+|[\p{L}\p{N}]+(?:['\u2019][\p{L}\p{N}]+)*)|(\r\n|\r|\n|[^\S\r\n]+)|([\s\S])/gu;

export function tokenize(text: string): Token[] {
  if (text.length === 0) {
    return [];
  }

  const tokens: Token[] = [];
  TOKEN_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = TOKEN_REGEX.exec(text)) !== null) {
    if (match[1] !== undefined) {
      tokens.push({ kind: 'word', value: match[1] });
    } else if (match[2] !== undefined) {
      tokens.push({ kind: 'whitespace', value: match[2] });
    } else if (match[3] !== undefined) {
      tokens.push({ kind: 'punctuation', value: match[3] });
    }
  }

  return tokens;
}

export function countWordTokens(tokens: readonly Token[]): number {
  let count = 0;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i]!.kind === 'word') {
      count++;
    }
  }
  return count;
}
