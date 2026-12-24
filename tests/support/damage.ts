const LETTERS = '{}[]",:0123456789-eE.\\aux ';

/** The text with one letter put in, changed or taken out at any place. */
export function damaged(text: string): string {
  const at = random(text.length);
  return text.slice(0, at) + LETTERS.charAt(random(LETTERS.length + 1)) + text.slice(at + random(2));
}

function random(end: number): number {
  return Math.floor(Math.random() * end);
}
