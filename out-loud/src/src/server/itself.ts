// What Jarvis runs on: who answers each of its needs, on which machine, at which version, whether that's well, and what it
// leans on in turn. All of it is read from the cluster, so a second copy knows itself too.
import type { Shape } from "./cluster.ts";

export type Need = "model" | "voice" | "knowledge" | "cluster";
/** What it knows of itself besides: its own namespace, which of its needs don't answer just now, and the model it was given. */
export interface Me { namespace: string; out(): Need[]; model(): string }

const DOES: Record<Need, string> = { model: "think with", voice: "hear and speak with", knowledge: "keep what's written down in", cluster: "see the machines through" };
const NEEDS = Object.keys(DOES) as Need[];

interface Link { need: string; app: string; version: string; nodes: string[]; wrong: string; last: string; outside: boolean; on: Link[] }
/** Who answers the needs of the app in this namespace, as far down as it goes. */
export function links(s: Shape, namespace: string, seen: string[] = []): Link[] {
  if (seen.includes(namespace)) return [];
  return s.grants.filter((grant) => grant.namespace === namespace).map(({ need, to }) => {
    const [at = "", name] = to.split("/"), service = s.services.find((each) => each.namespace === at && each.name === name), picks = Object.entries(service?.picks ?? {});
    const pods = s.pods.filter((pod) => pod.namespace === at && picks.every(([key, value]) => pod.labels[key] === value)), well = pods.filter((pod) => pod.well), app = at.startsWith("app-") ? at.slice(4) : name ?? "";
    const gone = pods[0] && s.nodesMeta.get(pods[0].node)?.issues.some((issue) => issue.startsWith("not ready"));
    return {
      need, app, version: s.appsMeta.get(app)?.version ?? "", outside: !to, nodes: [...new Set((well.length ? well : pods).map(({ node }) => node).filter(Boolean))],
      wrong: !to || well.length ? "" : gone ? "its machine is down" : pods[0]?.wrong || "not running", last: well.length ? "" : pods[0]?.lastReason ?? "", on: at ? links(s, at, [...seen, namespace]) : [],
    };
  });
}
const listed = (all: string[]) => (all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0] ?? "");

/** For the model to answer from. */
export function itself(s: Shape, me: Me, short: (node: string) => string): string[] {
  const all = links(s, me.namespace), cards = (nodes: string[], app: string) => s.gpus.filter((gpu) => gpu.by === app && nodes.includes(gpu.node)).map(({ what }) => ` with its ${what}`).join("");
  const one = ({ app, version, nodes, wrong, last, outside, on }: Link): string =>
    outside ? "a server outside this cluster, which can't be seen from here" : `${app}${version && ` ${version}`}, ${wrong ? `which is not well: ${wrong}${last && ` (last exit: ${last})`}` : "running"}${nodes.length ? ` on ${listed(nodes.map(short))}${cards(nodes, app)}` : ""}${on.filter(({ need }) => need !== "cluster").map((link) => `; that in turn leans, for its ${link.need}, on ${one(link)}`).join("")}`;
  return NEEDS.map((need) => {
    const mine = all.filter((link) => link.need === need);
    if (!mine.length) return `You've been given nothing to ${DOES[need]}.`;
    return `You ${DOES[need]} ${mine.map(one).join(", or ")}.${need === "model" && me.model() ? ` The model it has for you is ${me.model()}.` : ""}${me.out().includes(need) ? " It isn't answering you right now." : ""}`;
  });
}
/** Whether that app is one Jarvis has a line to, for what the model says it could do there. */
export const line = (s: Shape, me: Me, app: string) => {
  const found = links(s, me.namespace).filter((link) => link.app === app).map(({ need }) => DOES[need as Need]).filter(Boolean);
  return found.length ? `It's what you ${listed(found)}.` : "You have no line to it: you can see that it's there, and can't use it or look inside.";
};

// ---- said without the model, when that's what is out

const ASKED: [Need, RegExp][] = [["voice", /\b(?:voice|speak|speaking|talk|talking|hear|hearing|ears?|listen|sound|mute|silent)\b/i], ["model", /\b(?:think|thinking|model|brain|mind|head|answer|answering)\b/i], ["knowledge", /\b(?:remember|notes?|library|memory)\b/i], ["cluster", /\b(?:machines?|cluster)\b/i]];
const TROUBLE = /\b(?:why|wrong|matter|happened|trouble|problem|broken|down|out|working|okay|ok|up with)\b/i, YOU = /\byou(?:r|rs|rself|'re)?\b/i;
const SAYS: Record<string, string> = { "keeps crashing": "it keeps crashing", "can't fetch its image": "it can't fetch its image", starting: "it's still starting", "waiting for a place to run": "it's waiting for a machine with room for it", "not running": "it isn't running", "its machine is down": "that machine is down" };
/** "Why is your voice out?": the true answer, as it says it. Nothing for any other question. It's asked only when the model
    hasn't answered, so that one is out, whatever the last look at it said. */
export function why(s: Shape, me: Me, question: string, short: (node: string) => string): string {
  const text = question.replace(/[\u2018\u2019]/g, "'");
  if (!TROUBLE.test(text) || !YOU.test(text)) return "";
  const out = NEEDS.filter((need) => need === "model" || me.out().includes(need)), asked = ASKED.filter(([, words]) => words.test(text)).map(([need]) => need), all = links(s, me.namespace), place = ({ app, nodes }: Link) => `${app}${nodes.length ? `, on ${listed(nodes.map(short))}` : ""}`;
  const wrong = (link: Link): string => `${SAYS[link.wrong] ?? "it isn't ready"}${link.last ? `. The last time it stopped, it was this: ${link.last}` : ""}`;
  const below = (link: Link): Link | undefined => link.on.find((each) => each.wrong) ?? link.on.map(below).find(Boolean);
  return (asked.length ? asked : out).flatMap((need) => {
    const link = all.find((each) => each.need === need), deep = link && below(link);
    if (!link) return `I've been given nothing to ${DOES[need]}.`;
    if (link.outside) return `What I ${DOES[need]} is a server outside this cluster, so I can't see what's wrong with it.`;
    const mine = `I ${DOES[need]} ${place(link)}`;
    if (link.wrong) return `${mine}, and ${wrong(link)}.`;
    if (deep) return `${mine}. That runs, but it leans on ${place(deep)}, and ${wrong(deep)}.`;
    return out.includes(need) ? `${mine}. It looks well from here, and still it doesn't answer me.` : `${mine}, and as far as I can see that's fine.`;
  }).join(" ");
}
