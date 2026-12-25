// What a stretch of speech was, from its words: something to answer, a nod while Jarvis talks, a "stop", or nothing.
// And whether it sounds finished, which decides how long a silence ends the turn.

export type Kind = "words" | "nod" | "hush" | "nothing";
export type Reply = "yes" | "anytime" | "night" | null;       // answered with a recorded line, without the model
export interface Heard { kind: Kind; wait: number; finished: boolean; reply: Reply; bye: boolean }

const list = (words: string) => new Set(words.split("|"));
const NOD = list("mm|mmm|mhm|mm hmm|mhmm|mmhmm|mm hm|uh huh|ah|oh|ooh|okay|ok|k|right|cool|nice|great|good|lovely|perfect|alright|all right|got it|i see|yeah|yep|yup|ha|haha|hmm|hm|huh|wow");
const NOD_OVER = list("yes|sure|really|oh really|oh wow|of course|exactly|true|thanks|thank you|interesting|fair enough|no way|oh nice|oh good|oh great|oh okay|oh i see|ah okay|that's good|that's great|sounds good");
const HUSH = list("stop|stop it|stop talking|stop there|please stop|okay stop|ok stop|no stop|quiet|be quiet|hush|shush|shh|shhh|sh|shut up|enough|that's enough|okay that's enough|never mind|nevermind|oh never mind|forget it|cancel|cancel that|wait|hold on|hang on|one second|one sec|one moment|just a second|pause");
const BYE = list("that's all|that is all|that'll be all|that's it|thanks that's all|thank you that's all|thanks that's it|no thanks that's all|no that's all|no that's it|goodbye|good bye|bye|bye bye|see you|see you later|go to sleep|go back to sleep");
const NIGHT = list("good night|goodnight|night|night night");
const THANKS = list("thanks|thank you|thank you very much|thanks a lot|many thanks|cheers|great thanks|okay thanks|ok thanks|perfect thanks|perfect thank you|great thank you|okay thank you");
// However a recogniser spells a hum: "Mm-hmm", "mhm", "MMHMS".
const HUM = /^(?:m+ ?h*u?m*s?|a+ ?ha|u+h? hu+h)$/;
const FILLER = /^(?:u+m+|u+h+|e+r+m*|a+h+|mm+|hmm*|so|well|like|and|but|oh)$/;
// What a recogniser makes of the name Jarvis. "Travis" may be somebody's, so only where someone is being called.
const NAME = "(?:jarvis|jervis|jarvus|jarvas|jarves|garvis|jarvin|charvis)", TRAVIS = /^(?:(?:hey|hi|hello|okay|ok),? )?travis(?=[,.?!]|$)/i;
const HANGING = list("and|but|or|so|because|cause|if|when|while|then|than|the|a|an|my|your|his|her|our|their|this|these|some|any|to|of|for|with|in|on|at|from|by|into|about|between|is|are|was|were|be|do|does|did|can|could|would|should|will|what|what's|which|who|how|where|why|whether|um|uh|er|erm|like|maybe|also|not|i|i'm|i'd|we|you|it's|there's|let's|tell|give|show|very|really|more|per");

// Even with the question mark a recogniser may put after them.
const HALF_ASKED = list("and|but|or|because|if|the|a|an|my|your|his|her|our|their|of|is|are|was|were");

export const bare = (text: string) => text.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim();

// Someone calling it: its name first, or last. "I told Jarvis about it" isn't a call.
export function called(text: string): boolean {
  const said = bare(text.trim().replace(TRAVIS, "jarvis"));
  return new RegExp(`^(?:(?:hey|hi|hello|okay|ok|oh|um|uh|so|good|morning|evening|afternoon|night|yo|excuse me|please) ){0,3}${NAME}\\b`).test(said) || new RegExp(`\\b${NAME}(?: please)?$`).test(said);
}

export function understand(text: string, { over = false, asleep = false, asked = false } = {}): Heard {
  const nothing: Heard = { kind: "nothing", wait: 0, finished: true, reply: null, bye: false };
  const words = (more: Partial<Heard>): Heard => ({ kind: "words", wait: 480, finished: true, reply: null, bye: false, ...more });
  const all = bare(text.trim().replace(TRAVIS, "jarvis"));
  if (!all || all.split(" ").every((word) => FILLER.test(word) && !NOD.has(word))) return nothing;
  if (asleep && !called(text)) return nothing;
  const said = all.replace(new RegExp(`^(?:(?:hey|hi|hello|okay|ok) )?${NAME}\\b ?|(?: |^)${NAME}$`, "g"), "").trim();
  if (!said) return words({ wait: 640, reply: "yes" });
  if (HUSH.has(said)) return { ...nothing, kind: "hush" };
  if (BYE.has(said)) return words({ reply: "anytime", bye: true });
  if (NIGHT.has(said)) return words({ reply: "night", bye: true });
  if (!asked && (NOD.has(said) || HUM.test(said) || (over && NOD_OVER.has(said)) || /^(\w+)( \1)+$/.test(said) && NOD.has(said.split(" ")[0]))) return { ...nothing, kind: "nod" };
  if (THANKS.has(said)) return words({ reply: "anytime" });

  const last = said.split(" ").at(-1)!, end = text.trim().at(-1)!;
  if (/^(?:u+m+|u+h+|e+r+m*)$/.test(last)) return words({ wait: 1900, finished: false });
  if (HANGING.has(last) && end !== "?") return words({ wait: 1500, finished: false });
  if (end === "," || end === "-" || /\.\.\.$|…$/.test(text.trim())) return words({ wait: 1300, finished: false });
  if (HALF_ASKED.has(last)) return words({ wait: 900, finished: false });
  return end === "?" ? words({ wait: 448 }) : /[.!]/.test(end) ? words({ wait: 512 }) : words({ wait: 800, finished: false });
}
