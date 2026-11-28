/** One matching passage from a book's text. */
export interface Passage {
  /** Character offset of the passage start in the markdown. */
  offset: number;
  text: string;
}

/**
 * Splits a search into the words worth looking for: lower case, three letters or more, no duplicates.
 */
export function searchWords(query: string): string[] {
  const words = query.toLowerCase().match(/[\p{L}\p{N}']{3,}/gu) ?? [];
  return [...new Set(words)].slice(0, 12);
}

/**
 * Finds up to `max` passages of a text that match a search. The whole phrase is tried first,
 * then each word. Passages do not overlap, are about `width` characters long, and come in text order.
 */
export function findPassages(text: string, query: string, max = 3, width = 400): Passage[] {
  const lower = text.toLowerCase();
  const phrase = query.trim().toLowerCase();
  const needles = [...(phrase.length >= 3 ? [phrase] : []), ...searchWords(query).filter((w) => w !== phrase)];
  const hits: number[] = [];
  for (const needle of needles) {
    let from = 0;
    while (hits.length < max * 4) {
      const at = lower.indexOf(needle, from);
      if (at < 0) break;
      hits.push(at);
      from = at + needle.length;
    }
    if (hits.length >= max) break;
  }
  const passages: Passage[] = [];
  // Hits are in order of preference: the whole phrase first, then each word.
  for (const hit of hits) {
    const start = Math.max(0, hit - Math.floor(width / 3));
    const overlaps = passages.some((p) => start < p.offset + width && p.offset < start + width);
    if (overlaps) continue;
    passages.push({ offset: start, text: text.slice(start, start + width) });
    if (passages.length >= max) break;
  }
  return passages.sort((a, b) => a.offset - b.offset);
}
