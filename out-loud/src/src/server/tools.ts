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
  run(args: Record<string, unknown>, about: { now: Date; signal: AbortSignal }): Promise<string>;
}

export function createTools({ cluster }: { cluster: Cluster | null }): Tool[] {
  const tools: Tool[] = [
    {
      name: "time_elsewhere",
      description: "The time and day now in another place.",
      parameters: { type: "object", properties: { zone: { type: "string", description: "IANA time zone, like Asia/Tokyo" } }, required: ["zone"] },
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
      description: "Inspect this cluster's live health, load, machines, graphics cards, installed apps and what they do, versions, updates, storage, backups, or problems. Always call this for live cluster, machine, or app facts rather than guessing. Never use it for stories, the people here, the home, or to read, list, or save notes in Recall.",
      parameters: {
        type: "object",
        properties: {
          about: {
            type: "string",
            description: "Leave empty for a cluster overview, or pass a machine's name, an app's name, or a topic: apps, graphics, backups, storage, updates, problems, memory, traffic.",
          },
        },
      },
      aside: "look",
      asks: /\b(?<!washing )(?:machines|nodes|servers|cluster)\b/i,
      ...(cluster.brief ? { brief: cluster.brief } : {}),
      run: ({ about }, { signal }) => cluster(typeof about === "string" ? about : "", signal),
    });
  }
  return tools;
}

// Writing down and forgetting. The conversation does these itself: they wait for the end of the turn, and what's said of them is what was done.
const itself = async () => "";
export const WRITES: Tool[] = [
  {
    name: "remember",
    description:
      "Save a note, fact, or reminder directly into Recall (this home's shared 'The house' shelf, under Told to Jarvis). Call this whenever they ask you to save, note, remember, record, log, keep track of, add to a list, set a reminder, save to Recall, or correct something (or when they are answering your own question asking what to write down). If they ask to take a note without giving the content yet, ask what to write down instead of calling this. Do not call this for ordinary chat, feelings, complaints, stories, passing observations, or questions asking whether you know something.",
    parameters: {
      type: "object",
      properties: {
        line: {
          type: "string",
          description: "One whole, self-contained sentence in their own words, with nothing added, and with the real date for a day like tomorrow. Such as: The bins go out on Wednesday.",
        },
        instead: {
          type: "integer",
          description: "The number of a previously shown written line that this replaces or corrects, or 0 if it is a new note.",
        },
      },
      required: ["line", "instead"],
    },
    run: itself,
  },
  {
    name: "forget",
    description:
      "Delete a previously saved note or reminder from Recall (Told to Jarvis) ONLY when they ask you to forget, delete, erase, scratch, or remove something that was written down.",
    parameters: {
      type: "object",
      properties: {
        about: {
          type: "string",
          description: "Key words from the note they want forgotten, such as 'the drill' or 'the wellies'.",
        },
        number: {
          type: "integer",
          description: "The number of the line if a numbered list was shown, or 0 if none.",
        },
      },
      required: ["number"],
    },
    run: itself,
  },
];
