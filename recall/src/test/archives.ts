// What scale.ts and tools/backup-growth.ts read: twelve big projects' sources, 210 MB in all, each fetched from PyPI once.

import { existsSync, mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";

const ARCHIVES = { Django: "6.1.4", SQLAlchemy: "2.1.10", Sphinx: "9.2.0", "ansible-core": "2.22.1", ansible: "15.1.0", matplotlib: "3.11.2", mercurial: "7.2.6", numpy: "2.5.5", pandas: "3.1.2", salt: "3008.7", scipy: "1.18.1", sympy: "1.14.0" };

/** Puts those of `some` in `folder` that aren't there yet, as <name>.tar.gz. */
export async function archives(folder: string, some: string[] = Object.keys(ARCHIVES)): Promise<void> {
  mkdirSync(folder, { recursive: true });
  for (const [name, version] of Object.entries(ARCHIVES)) {
    const path = join(folder, `${name}.tar.gz`);
    if (!some.includes(name) || existsSync(path)) continue;
    const { urls } = (await (await fetch(`https://pypi.org/pypi/${name}/${version}/json`)).json()) as { urls: { packagetype: string; url: string; digests: { sha256: string } }[] };
    const { url, digests } = urls.find((u) => u.packagetype === "sdist")!, bytes = await (await fetch(url)).bytes();
    if (new Bun.CryptoHasher("sha256").update(bytes).digest("hex") !== digests.sha256) throw new Error(`${name} came damaged`);
    await Bun.write(`${path}.part`, bytes);
    renameSync(`${path}.part`, path);
  }
}
