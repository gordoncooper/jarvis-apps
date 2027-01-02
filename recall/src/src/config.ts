// What the pod tells Recall, and the limits that keep it inside 1 GiB. Every limit that cuts something says so where it's shown.

import { statfsSync } from "node:fs";

const MB = 1024 * 1024;
const need = (value: string | undefined) => (!value || /\.invalid(:|$)/.test(value) ? "" : `http://${value.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`);

export const VERSION = "0.5.0";
export const DATA = process.env.RECALL_DATA || "/data";
/** Not RECALL_PORT: Kubernetes puts the address of the Service called recall in that one. */
export const PORT = Number(process.env.RECALL_LISTEN || 8080);
/** The doors for other apps. Which one an app comes in by is the env's choice, so none has to say who it is. */
export const APPS_PORT = Number(process.env.RECALL_LISTEN_APPS || 8081);
export const HOUSE_PORT = Number(process.env.RECALL_LISTEN_HOUSE || 8082);
export const WRITE_PORT = Number(process.env.RECALL_LISTEN_WRITE || 8083);
/** Where the needs are, or "" where the env provides none. */
export const EMBEDDINGS = need(process.env.RECALL_EMBEDDINGS);
export const MODEL = need(process.env.RECALL_MODEL);
export const CLUSTER = need(process.env.RECALL_CLUSTER);
/** Tests only: hosts that may be fetched although they are not public addresses, such as 127.0.0.1:9000. */
export const TEST_HOSTS = (process.env.RECALL_TEST_HOSTS || "").split(",").filter(Boolean);
/** Tests only: where repositories come from. */
export const GITHUB = process.env.RECALL_TEST_GITHUB || "https://github.com";

/** Pieces the whole library holds. Tested at this size; past it, taking in stops and says so. */
export const MAX_PIECES = Number(process.env.RECALL_MAX_PIECES || 200_000);
/** An uploaded file, a page and a repository's archive, as bytes on the wire. */
export const MAX_FILE = 256 * MB;
export const MAX_PAGE = 25 * MB;
export const MAX_REPO = 256 * MB;
/** Text read out of one document. */
export const MAX_TEXT = 16 * MB;
/** One file of a repository, and what is read of a repository. */
export const MAX_REPO_FILE = 1 * MB;
export const MAX_REPO_TEXT = 96 * MB;
export const MAX_REPO_FILES = 30_000;
/** Everything an archive may unpack to, read or not. */
export const MAX_UNPACKED = 2048 * MB;
export const MAX_NOTE = 1 * MB;
/** Apps that talk with people have "About this home" in mind in every conversation, so it stays short. A line that's remembered is one sentence. */
export const MAX_ABOUT = 1500;
export const MAX_LINE = 300;
/** The child that reads a file: its memory (as `ulimit -d` counts it, in KiB) and its time. */
export const CHILD_KIB = 640_000;
export const CHILD_MS = Number(process.env.RECALL_CHILD_MS || 180_000);
/** Numbers kept per piece. A model that gives more is cut to these, which models of that size are trained for. */
export const MAX_DIMS = 1024;
export const REFRESH_MS = 24 * 3600_000;
export const COPY_MS = Number(process.env.RECALL_COPY_MS || 3600_000);
export const COPIES = 3;
/** How long what was removed can come back, and what a note said before, which is at most so many versions. */
export const KEPT_MS = 30 * 24 * 3600_000;
export const VERSIONS = 10;
/** A label's name. */
export const MAX_LABEL = 40;

/** What's free on Recall's disk, and what taking in leaves free there, so the library itself goes on working when it's full. */
export const free = () => { try { const f = statfsSync(DATA); return f.bavail * f.bsize; } catch { return Infinity; } };
export const spare = () => { try { const f = statfsSync(DATA); return Math.min(64 * MB, (f.blocks * f.bsize) / 20); } catch { return 0; } };

/** Something to tell the person as it is. */
export class Unreadable extends Error {}
export const NO_ROOM = "There's no room left on Recall's disk.";
export const noRoom = (error: unknown) => /^(?:ENOSPC|EDQUOT|SQLITE_FULL)$/.test(String((error as { code?: string } | null)?.code));
