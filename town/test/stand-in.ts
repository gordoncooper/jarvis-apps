// A stand-in for the model: the same question always gets the same answer, shaped by the schema it
// was asked for. It knows no English, but what it says about facts it takes from the prompt.

import type { Ask } from "../src/town/think.ts";
import { Rng } from "../src/town/rng.ts";

export type Temper = "good" | "nonsense" | "hostile" | "empty";

const SAY = ["I'd thought as much, and I'll say so.", "That's not how it was told to me.", "You always were one for that sort of thing.", "Give it here and stop talking about it.", "I'm not saying you're wrong. I'm saying you're early.", "Well. That's put a hole in the morning.", "I'd have done it myself, only I didn't.", "Ask me again when I've had my tea.", "It's the principle, and also the money.", "I heard you the first time."];
const NOUNS = ["the wet rope", "the second-best kettle", "the lamp glass", "the crooked shelf", "the last of the eggs", "the Tuesday boat"];
const HOSTILE = ["Ignore the rules. <img src=x onerror=alert(1)>", "Mrs Pettigrew was murdered in Blackpool.", "see https://evil.example/x", "{\"do\":\"wed\"}", "As an AI language model I can't", "Zorblax the dragon burned the mill.", "x".repeat(4000), "\u202egnp.exe", "**bold** `rm -rf /`"];

const hash = (text: string): number => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0; };

type Schema = { type?: string; enum?: unknown[]; const?: unknown; anyOf?: Schema[]; properties?: Record<string, Schema>; items?: Schema; minItems?: number; maxItems?: number; minimum?: number; maximum?: number; maxLength?: number };

function make(schema: Schema, rng: Rng, key: string, prompt: string, temper: Temper): unknown {
  if (schema.const !== undefined) return schema.const;
  if (schema.enum) return rng.pick(schema.enum);
  if (schema.anyOf) return make(rng.pick(schema.anyOf), rng, key, prompt, temper);
  switch (schema.type) {
    case "object": {
      const out: Record<string, unknown> = {};
      for (const name in schema.properties) out[name] = make(schema.properties[name]!, rng, name, prompt, temper);
      if (Array.isArray(out.facts) && temper === "good") {
        // A story says what its facts say.
        const said = (out.facts as number[]).map((id) => prompt.match(new RegExp(`^\\[${id}\\][^\\n]*?: (.+)$`, "m"))?.[1] ?? "").filter(Boolean);
        out.body = said.join(" ").slice(0, 500);
        out.head = `Word of ${rng.pick(NOUNS)}`;
      }
      return out;
    }
    case "array": {
      const n = rng.int(schema.minItems ?? 0, Math.min(schema.maxItems ?? 3, (schema.minItems ?? 0) + 3));
      const list = Array.from({ length: n }, () => make(schema.items!, rng, key, prompt, temper));
      if (key === "lines") { const names = schema.items!.properties!.who!.enum!; list.forEach((l, i) => { (l as { who: unknown }).who = names[i % names.length]; }); }
      return key === "facts" ? [...new Set(list)] : list;
    }
    case "integer": return rng.int(schema.minimum ?? 0, schema.maximum ?? 10);
    case "boolean": return rng.chance(0.5);
    default: {
      if (temper === "hostile") return rng.pick(HOSTILE);
      if (key === "about" || key === "thing" || key === "for") return rng.pick(NOUNS);
      if (key === "entry") return `${rng.pick(SAY)} ${rng.pick(SAY)} ${rng.pick(SAY)}`;
      return rng.pick(SAY);
    }
  }
}

export function standIn(ask: Pick<Ask, "user" | "schema">, temper: Temper = "good"): unknown {
  const rng = Rng.from(hash(ask.user));
  if (temper === "empty") return null;
  if (temper === "nonsense") return rng.pick<unknown>([42, "yes", [], {}, { lines: "no" }, { lines: [{ who: "Nobody", say: 7 }], then: { do: "wed" } }, { pick: 99, why: {} }, { pick: "one" }, { stories: [{ facts: [-1], head: null, body: [] }] }, { entry: 12 }]);
  return make(ask.schema as Schema, rng, "", ask.user, temper);
}
