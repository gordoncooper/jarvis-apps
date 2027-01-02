// Cuts an answer, as it's being written, into pieces to speak one at a time. Some voices send nothing until a piece is
// whole, so the first is a clause, cut as soon as one can stand alone; the rest are sentences, which sound better.

// A full stop after these ends no sentence.
const SHORT = /(?:^|\s)(?:Dr|Mr|Mrs|Ms|St|Mt|No|Prof|Jr|Sr|Inc|vs|approx|etc|Jan|Feb|Mar|Apr|Aug|Sept?|Oct|Nov|Dec|(?:[A-Za-z]\.)*[A-Za-z])\.$/;

// "6 ft. tall" goes on, and "6 ft. The door" doesn't.
const UNIT = /\d ?(?:sq |fl )?[a-z]{1,4}\.$/, NEW = /^\s+[^\sa-z]/;

function sentenceEnd(text: string): number {
  for (const match of text.matchAll(/[.!?…]+["'”’)]*(?=\s)|\n/g)) {
    const end = match.index! + match[0].length, before = text.slice(0, end);
    // The mark of a list isn't a sentence, with its line's end or without.
    if (match[0] === "\n" ? !/^\s*(?:[-*•]|\d{1,2}[.)]|#+)?\s*$/.test(before) : !SHORT.test(before) && !/^\s*\d{1,2}\.$/.test(before) && (!UNIT.test(before) || NEW.test(text.slice(end)))) return end;
  }
  return 0;
}

// The comma of "December 28, 2026" ends nothing. Whether it's that one shows in what comes after it.
const MONTH = "(?:Jan|Feb|Mar|Apr|May|June?|July?|Aug|Sept?|Oct|Nov|Dec)(?:uary|ruary|ch|il|ust|ember|ober)?\\.?", DATE = new RegExp(`\\b${MONTH} \\d{1,2}(?:st|nd|rd|th)?,(?=\\s+(?:\\d{4}\\b|\\d*$))`, "g");
function clauseEnd(text: string, least: number): number {
  const dates = [...text.matchAll(DATE)].map((match) => match.index! + match[0].length);
  for (const match of text.matchAll(/(?:[,;:]|\s[—–-])(?=\s)/g)) {
    const end = match.index! + match[0].length;
    if (!dates.includes(end) && text.slice(0, end).trim().length >= least && /\S\s+\S/.test(text.slice(0, end).trim())) return end;
  }
  return 0;
}

// No comma in sight: stop before a word that starts something new, or at the last before it gets too long, but never
// after a number ("twenty | to twenty-five") or a word that leans on the next ("runs out of | fuel").
const FRESH = /^(?:and|but|so|or|because|which|when|if|while)$/i, JOINT = /^(?:that|with|from|for|to|in|at|on|as|than)$/i;
const OPENS = /^\s+(?:the|an?|my|your|his|her|our|their|its|this|these|those|it|you|we|they|he|she|there|\d+)\s/i;
const NUMBER = /(?:\d\S*|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+teen|\w+ty(?:-\w+)?|hundred|thousand|half))\s+$/i;
const LEANS = new RegExp(`\\b(?:the|an?|my|your|his|her|our|their|its|this|these|of|to|for|with|from|in|at|on|as|by|and|or|very|about|node|machine|version|part|step|line|number|${MONTH})$`, "i");
function wordEnd(text: string, words: number, most: number): number {
  let count = 0, end = 0;
  for (const match of text.matchAll(/\S+(?=\s)/g)) {
    const at = match.index!, before = text.slice(0, at);
    if (count >= words && !NUMBER.test(before)) {
      if (FRESH.test(match[0])) return at;
      // Whether "for" starts something shows in the word after it.
      if (JOINT.test(match[0])) { if (!/^\s+\S+\s/.test(text.slice(at + match[0].length))) return 0; if (OPENS.test(text.slice(at + match[0].length))) return at; }
    }
    if (!LEANS.test(text.slice(0, at + match[0].length)) && !NUMBER.test(`${text.slice(0, at + match[0].length)} `)) end = at + match[0].length;
    if (++count >= most && end) return end;
  }
  return 0;
}

// `pace` is how long a second of speech is waited for. A piece no longer than what's being said meanwhile leaves
// no gap: with a slow voice they start short and grow, with a quick one they're whole sentences from the second on.
// The first is as few words as a slow voice needs to be heard in about a second; and the slower it is, the less a piece
// may run over. One that `flows` speaks while it still works on the rest: its first piece is cut at a comma, or not at all,
// since a cut anywhere else is heard as the end of a sentence that isn't one.
const TAIL = 14;
export function createPieces(emit: (piece: string) => void, { pace = 0.4, flows = false } = {}) {
  const few = Math.min(9, Math.max(4, Math.round(2.5 / pace))), spare = Math.max(0, Math.min(TAIL, (0.72 - pace) * 45));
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
        const end = sentenceEnd(text), most = said ? Math.min(150, Math.max(few * 4, (said - pace * (said - opening)) / pace)) : 0;
        let at = end;
        if (!said) { const ends = [end, clauseEnd(text, 9), flows ? wordEnd(text, 9, 14) : wordEnd(text, 3, few)].filter(Boolean); at = ends.length ? Math.min(...ends) : 0; if (end && end - at < TAIL) at = end; }
        // A word or two too long is better than a word or two left over.
        else if ((end || text.length) > most + spare) { at = clauseEnd(text, 16) || wordEnd(text, 5, Math.max(6, most / 5)); if (end && end - at < TAIL) at = end; }
        if (!at) return;
        cut(at);
      }
    },
    end() { cut(text.length); },
  };
}
