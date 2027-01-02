// The Model Context Protocol, for the doors other programs come in by (doors.ts). Written for revision 2026-07-28, which
// has no handshake; clients of the revisions before it are answered as they expect.

import { VERSION } from "./config.ts";

const NOW = "2026-07-28";
const BEFORE = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const META = "io.modelcontextprotocol/";

/** What a tool says to a model, and the same as data for a program that wants to look through it itself. */
export type Said = string | { text: string; data: object };
export type Tool = { name: string; title: string; description: string; inputSchema: object; annotations: object; /** `from` is the address the connection comes from. */ run: (args: Record<string, unknown>, from: string) => Promise<Said> };
export type Door = { instructions: string; tools: Tool[]; /** Why nobody gets in just now, or "". */ shut: () => string };
/** Something wrong with what was asked, told to the program that asked. */
export class Asked extends Error {}

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: { name?: string; arguments?: Record<string, unknown>; protocolVersion?: string; _meta?: Record<string, unknown> } };

export async function mcp(req: Request, door: Door, from: string): Promise<Response> {
  // No page in a browser has business here, and one that tries may be somebody else's.
  if (req.headers.has("origin")) return new Response("This door isn't for web pages.", { status: 403 });
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  let body: Rpc | Rpc[];
  try { body = (await req.json()) as Rpc | Rpc[]; } catch { return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "That isn't JSON." } }, { status: 400 }); }
  if (Array.isArray(body)) {
    if (body.length > 20) return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "At most 20 requests at once." } }, { status: 400 });
    const all: object[] = [];
    for (const one of body) { const { body: said } = await answer(one, req.headers, door, from); if (said) all.push(said); }
    return all.length ? Response.json(all) : new Response(null, { status: 202 });
  }
  const { status, body: out } = await answer(body, req.headers, door, from);
  return out ? Response.json(out, { status }) : new Response(null, { status });
}

async function answer(rpc: Rpc, headers: Headers, { instructions, tools, shut }: Door, from: string): Promise<{ status: number; body?: object }> {
  const { id, method, params } = rpc ?? {};
  const fail = (status: number, code: number, message: string, data?: object) => ({ status, body: { jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data && { data }) } } });
  if (rpc?.jsonrpc !== "2.0" || typeof method !== "string") return fail(400, -32600, "That isn't a JSON-RPC request.");
  if (id === undefined || id === null) return { status: 202 };

  const says = params?._meta?.[META + "protocolVersion"], header = headers.get("mcp-protocol-version");
  const modern = says !== undefined || (header !== null && !BEFORE.includes(header)) || method === "server/discover";
  if (modern) {
    const named = headers.get("mcp-name")?.replace(/^=\?base64\?(.*)\?=$/, (_, b) => Buffer.from(b, "base64").toString());
    if (header !== says) return fail(400, -32020, `Header mismatch: MCP-Protocol-Version is ${header ?? "missing"}, and the request says ${says ?? "nothing"}.`);
    if (says !== NOW) return fail(400, -32022, `This server speaks ${NOW}.`, { supported: [NOW], requested: says });
    if (headers.get("mcp-method") !== method) return fail(400, -32020, `Header mismatch: Mcp-Method is ${headers.get("mcp-method") ?? "missing"}, and the request is ${method}.`);
    if (method === "tools/call" && named !== params?.name) return fail(400, -32020, `Header mismatch: Mcp-Name is ${named ?? "missing"}, and the request names ${params?.name}.`);
  }
  const me = { name: "recall", title: "Recall", version: VERSION };
  const done = (result: object) => ({ status: 200, body: { jsonrpc: "2.0", id, result: modern ? { resultType: "complete", ...result, _meta: { [META + "serverInfo"]: me } } : result } });
  const keep = modern ? { ttlMs: 3600_000, cacheScope: "public" } : {};

  if (method === "initialize" && !modern) return done({ protocolVersion: BEFORE.includes(params?.protocolVersion ?? "") ? params!.protocolVersion : BEFORE[0], capabilities: { tools: {} }, serverInfo: me, instructions });
  if (method === "ping" && !modern) return done({});
  if (method === "server/discover") return done({ supportedVersions: [NOW], capabilities: { tools: {} }, instructions, ...keep });
  if (method === "tools/list") return done({ tools: tools.map(({ run, ...tool }) => tool), ...keep });
  if (method === "tools/call") {
    const tool = tools.find(({ name }) => name === params?.name), names = tools.map(({ name }) => name), says = (text: string, more = {}) => done({ content: [{ type: "text", text }], ...more });
    if (!tool) return fail(modern ? 400 : 200, -32602, `There's no tool called ${params?.name}. There are ${names.slice(0, -1).join(", ")} and ${names.at(-1)}.`);
    try {
      const why = shut();
      if (why) throw new Asked(why);
      const said = await tool.run(params?.arguments ?? {}, from);
      return typeof said === "string" ? says(said) : says(said.text, { structuredContent: said.data });
    } catch (error) {
      if (!(error instanceof Asked)) console.error("mcp:", error);
      return says(error instanceof Asked ? error.message : "Recall couldn't do that just now. Try again in a moment.", { isError: true });
    }
  }
  return fail(modern ? 404 : 200, -32601, `Method not found: ${method}`);
}
