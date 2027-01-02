// The real MCP clients, the older one and the current one, against the real server:
//   npm install && node clients.mjs        BUN=<path to bun> where it isn't on the PATH
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as current from "@modelcontextprotocol/client";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const recall = spawn(process.env.BUN ?? "bun", [join(dirname(fileURLToPath(import.meta.url)), "serve.ts")], { stdio: ["ignore", "pipe", "inherit"] });
const address = new URL(await new Promise((done) => { let out = ""; recall.stdout.on("data", (part) => { out += part; const line = out.split("\n").find((l) => l.endsWith("}")); if (line) done(JSON.parse(line).apps); }); }));

let failed = 0;
async function reads(name, client, transport) {
  try {
    await client.connect(transport);
    const { tools } = await client.listTools(), { content } = await client.callTool({ name: "search", arguments: { query: "nylon tucks" } });
    if (tools.map((t) => t.name).sort().join() !== "about,list,read,search") throw new Error(`its tools: ${tools.map((t) => t.name)}`);
    if (!content[0].text.includes("Nylon and polyester are slippery")) throw new Error(content[0].text.slice(0, 300));
    console.log(`ok    ${name}`, client.getNegotiatedProtocolVersion?.() ?? "");
    await client.close();
  } catch (error) { failed++; console.log(`WRONG ${name}: ${error.message}`); }
}
const me = { name: "clients.mjs", version: "1" };
await reads("the older client", new Client(me), new StreamableHTTPClientTransport(address));
await reads("the current one, as it comes", new current.Client(me), new current.StreamableHTTPClientTransport(address));
for (const mode of ["auto", { pin: "2026-07-28" }]) await reads(`the current one, ${JSON.stringify(mode)}`, new current.Client(me, { versionNegotiation: { mode } }), new current.StreamableHTTPClientTransport(address));
recall.kill("SIGTERM");
process.exit(failed ? 1 : 0);
