import { expect, test } from "bun:test";
import { look } from "../tools/look.mjs";

test("test/look.html shows the figure that ships: node src/tools/look.mjs writes it anew", async () => {
  expect(await Bun.file(`${import.meta.dir}/look.html`).text() === look()).toBe(true);
});
