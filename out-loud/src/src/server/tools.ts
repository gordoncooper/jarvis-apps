// Everything Jarvis can do besides talk. A tool is one entry in this list: the model is told of it, and picks it.
import type { Cluster } from "./cluster.ts";
import { clock } from "./say.ts";

export interface Tool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  aside?: "look";                       // a recorded line that fills the wait, if nothing has been said yet
  asks?: RegExp;                        // what's plainly asked of this tool isn't looked for in the home's library
  brief?(signal: AbortSignal): Promise<string>;   // static background loaded once per conversation into the system prompt
  fits?(said: string, followUp: boolean): boolean; // when omitted, the tool is always offered; when present, offered only on relevant turns
  run(args: Record<string, unknown>, about: { now: Date; signal: AbortSignal }): Promise<string>;
}

export function createTools({ cluster }: { cluster: Cluster | null }): Tool[] {
  const tools: Tool[] = [
    {
      name: "time_elsewhere",
      description: "The time and day now in another place.",
      parameters: { type: "object", properties: { zone: { type: "string", description: "IANA time zone, like Asia/Tokyo" } }, required: ["zone"] },
      fits: (said) => /\b(?:time|clock|hour|minute|morning|afternoon|evening|night|late|early|day|date|today|tomorrow|yesterday|zone|utc|gmt|pst|pdt|est|edt|cst|mst|cet|bst|jst|aest)\b/i.test(said),
      async run({ zone }, { now }) {
        try {
          const parts = new Intl.DateTimeFormat("en-GB", { timeZone: String(zone), weekday: "long", hour: "numeric", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
          const part = (type: string) => parts.find((each) => each.type === type)!.value, hour = Number(part("hour"));
          return `${part("weekday")}, ${clock(hour, Number(part("minute")), hour < 12 ? "am" : "pm")}`;
        } catch {
          return `There is no time zone ${zone}.`;
        }
      },
    },
  ];
  if (cluster) {
    tools.push({
      name: "look_at_machines",
      description: "Inspect this cluster's live health, load, machines, graphics cards, installed apps and what they do, versions, updates, storage, backups, or problems. Always call this for live cluster, machine, or app facts rather than guessing.",
      parameters: {
        type: "object",
        properties: {
          about: {
            type: "string",
            description: "Leave empty for a cluster overview, or pass a machine (like node7), an app (like paperless, hermes-factory, atlas, out-loud), or a topic: apps, graphics, backups, storage, updates, problems, memory, traffic.",
          },
        },
      },
      aside: "look",
      asks: /\b(?<!washing )(?:machines|nodes|servers|cluster)\b/i,
      ...(cluster.brief ? { brief: cluster.brief } : {}),
      ...(cluster.fits ? { fits: cluster.fits } : {}),
      run: ({ about }, { signal }) => cluster(typeof about === "string" ? about : "", signal),
    });
  }
  return tools;
}

// Writing down and forgetting. The conversation does these itself: they wait for the end of the turn, and what's said of them is what was done.
const itself = async () => "";
export const WRITES: Tool[] = [
  { name: "remember", description: "Write down what you were asked to remember.", parameters: { type: "object", properties: { line: { type: "string", description: "One whole sentence in their own words, with nothing added, and with the real date for a day like tomorrow. Such as: The bins go out on Wednesday." }, instead: { type: "integer", description: "The number of the written line that no longer holds now, whose place this one takes. 0 if they all still hold." } }, required: ["line", "instead"] }, run: itself },
  { name: "forget", description: "Take away a line that's written down.", parameters: { type: "object", properties: { number: { type: "integer", description: "The number of the line. 0 if it's none of them." } }, required: ["number"] }, run: itself },
];
