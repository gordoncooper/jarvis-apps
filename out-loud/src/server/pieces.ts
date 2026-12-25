// Cuts an answer, as it's being written, into pieces to speak one at a time. The voice sends nothing until a piece is
// whole, so the first is a clause, cut as soon as one can stand alone; the rest are sentences, which sound better.

const SHORT = /(?:^|\s)(?:Dr|Mr|Mrs|Ms|St|No|vs|approx|e\.g|i\.e|etc|[A-Z])\.$/;
const JOINT = /^(?:and|but|so|or|because|which|that|when|if|while|with|from|for|to|in|at|on|as|than)$/i;

function sentenceEnd(text: string): number {
  for (const match of text.matchAll(/[.!?…]+["'”’)]*(?=\s)|\n/g)) {
    const end = match.index! + match[0].length;
    if (match[0] === "\n" ? !/^\s*(?:[-*•]|\d{1,2}[.)]|#+)?\s*$/.test(text.slice(0, end)) : !SHORT.test(text.slice(0, end)) && !/^\s*\d{1,2}\.$/.test(text.slice(0, end))) return end;
  }
  return 0;
}

function clauseEnd(text: string, least: number): number {
  for (const match of text.matchAll(/(?:[,;:]|\s[—–-])(?=\s)/g)) {
    const end = match.index! + match[0].length;
    if (text.slice(0, end).trim().length >= least && /\S\s+\S/.test(text.slice(0, end).trim())) return end;
  }
  return 0;
}

// No comma in sight: stop before a word that starts something new, or at the last before it gets too long.
function wordEnd(text: string, words: number, most: number): number {
  let count = 0, end = 0;
  for (const match of text.matchAll(/\S+(?=\s)/g)) {
    if (count >= words && JOINT.test(match[0])) return match.index!;
    end = match.index! + match[0].length;
    if (++count >= most) return end;
  }
  return 0;
}

// `pace` is how long the voice works on a second of speech. A piece no longer than what's being said meanwhile leaves
// no gap: with a slow voice they start short and grow, with a quick one they're whole sentences from the second on.
const TAIL = 14;
export function createPieces(emit: (piece: string) => void, pace = 0.4) {
  let text = "", said = 0, opening = 0;
  const cut = (end: number) => {
    const piece = text.slice(0, end).trim();
    text = text.slice(end);
    if (!/[\p{L}\p{N}]/u.test(piece)) return;
    said += piece.length; opening ||= piece.length;
    emit(piece);
  };
  return {
    push(more: string) {
      text += more;
      for (;;) {
        const end = sentenceEnd(text), most = said ? Math.min(150, Math.max(30, (said - pace * (said - opening)) / pace)) : 0;
        let at = end;
        if (!said) { const clause = clauseEnd(text, 9) || wordEnd(text, 3, 9); at = end && clause ? Math.min(end, clause) : end || clause; }
        // A word or two too long is better than a word or two left over.
        else if ((end || text.length) > most + TAIL) { at = clauseEnd(text, 16) || wordEnd(text, 5, Math.max(6, most / 5)); if (end && end - at < TAIL) at = end; }
        if (!at) return;
        cut(at);
      }
    },
    end() { cut(text.length); },
  };
}
