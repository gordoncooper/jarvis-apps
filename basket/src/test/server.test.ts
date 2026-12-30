import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "basket-"));
let base = "";
let child: ReturnType<typeof Bun.spawn>;
beforeAll(async () => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  base = `http://localhost:${port}`;
  child = Bun.spawn(["bun", "--smol", join(import.meta.dir, "../src/server.ts")], {
    env: { ...process.env, PORT: String(port), DATA_DIR: join(dir, "basket") },
    stdout: "ignore",
    stderr: "inherit",
  });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${base}/healthz`)).ok) return;
    } catch {
      await Bun.sleep(50);
    }
  }
  throw new Error("the server never answered");
});
afterAll(() => {
  child.kill();
  rmSync(dir, { recursive: true, force: true });
});

test("GET /healthz is ok", async () => {
  const r = await fetch(`${base}/healthz`);
  expect(r.status).toBe(200);
  expect(await r.text()).toBe("ok\n");
});