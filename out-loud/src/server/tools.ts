// Everything Jarvis can do besides talk. A tool is one entry in this list: the model is told of it, and picks it.
import type { createCluster } from "./cluster.ts";

export interface Tool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  aside?: "look";                       // a recorded line that fills the wait, if nothing has been said yet
  run(args: Record<string, unknown>, about: { now: Date; signal: AbortSignal }): Promise<string>;
}

export function createTools({ cluster }: { cluster: ReturnType<typeof createCluster> | null }): Tool[] {
  const tools: Tool[] = [
    {
      name: "time_elsewhere",
      description: "The time and day now in another place.",
      parameters: { type: "object", properties: { zone: { type: "string", description: "IANA time zone, like Asia/Tokyo" } }, required: ["zone"] },
      async run({ zone }, { now }) {
        try {
          return new Intl.DateTimeFormat("en-GB", { timeZone: String(zone), weekday: "long", hour: "numeric", minute: "2-digit", hour12: true }).format(now);
        } catch {
          return `There is no time zone ${zone}.`;
        }
      },
    },
  ];
  if (cluster) {
    tools.push({
      name: "look_at_machines",
      description: "How this home's machines, graphics cards and apps are doing right now. Name one to hear more about it.",
      parameters: { type: "object", properties: { about: { type: "string", description: "one machine or app; leave out for all" } } },
      aside: "look",
      run: ({ about }, { signal }) => cluster(typeof about === "string" ? about : "", signal),
    });
  }
  return tools;
}
