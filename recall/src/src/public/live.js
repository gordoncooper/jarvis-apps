// Recall's API over HTTP. sample.js has the same functions without a server.

/** An error the server put in words comes with `said`; any other means it's away. */
async function got(res) {
  let body;
  try { body = await res.json(); } catch { throw new Error("away"); }
  if (!res.ok) throw Object.assign(new Error(body.error ?? "Something went wrong."), { said: true, conflict: body.conflict });
  return body;
}
const get = async (path, params = {}, signal) => got(await fetch(address(path, params), { signal }));
const send = async (method, path, body) => got(await fetch(`api/${path}`, { method, body: body && JSON.stringify(body) }));
const address = (path, params) => {
  const kept = Object.entries(params).filter(([, v]) => v !== "" && v != null && v !== false);
  return `api/${path}${kept.length ? "?" + new URLSearchParams(kept) : ""}`;
};

/** Answers that come as JSON lines, each heard as it comes. */
async function lines(path, params, heard, signal) {
  const res = await fetch(address(path, params), { signal });
  if (!res.ok || !/ndjson/.test(res.headers.get("content-type") ?? "")) return heard(await got(res));
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  for (let rest = ""; ; ) {
    const { done, value } = await reader.read();
    if (done) return;
    const parts = (rest + value).split("\n");
    rest = parts.pop();
    for (const part of parts) if (part) heard(JSON.parse(part));
  }
}

export default {
  state: (since, signal) => get("state", { since }, signal),
  find: ({ q, typing, kind, source }, heard, signal) => lines("find", { q, typing: typing ? 1 : "", kind, source }, heard, signal),
  ask: (q, heard, signal) => lines("ask", { q }, heard, signal),
  doc: (id, from = 0, n = 60) => get(`doc/${id}`, { from, n }),
  places: (id, q) => get(`doc/${id}/places`, { q }),
  original: (id) => `api/doc/${id}/original`,
  docs: (source, name = "", page = 1) => get("docs", { source, name, page }),
  /** The things themselves, the newest first: { shelf, kind, from, n }. */
  things: (want) => get("things", want),
  these: (ids) => get("docs", { ids: ids.join() }),
  /** `more` is { key, shelf } for a new one, or { was } for a changed one. */
  note: (text, id, more) => send("POST", id ? `note/${id}` : "note", { text, ...more }),
  add: (given, shelf) => send("POST", "add", { address: given, shelf }),
  /** To another shelf: a note or a file, or a whole repository or page. */
  moveDoc: (id, shelf) => send("POST", `doc/${id}`, { shelf }),
  moveSource: (id, shelf) => send("POST", `source/${id}`, { shelf }),
  refresh: (id) => send("POST", `source/${id}`, { refresh: true }),
  removeSource: (id) => send("DELETE", `source/${id}`),
  removeDoc: (id) => send("DELETE", `doc/${id}`),
  seen: () => send("DELETE", "said"),
  setPassword: (password) => send("POST", "password", { password }),
  signIn: (password) => send("POST", "session", { password }),
  signOut: () => send("DELETE", "session"),
  /** fetch can't say how far an upload is, so this one is the old way. */
  file: (file, shelf, progress) => new Promise((done, fail) => {
    const req = new XMLHttpRequest();
    req.open("POST", address("file", { name: file.name, shelf }));
    req.upload.onprogress = (e) => e.lengthComputable && progress(e.loaded / e.total);
    req.onerror = () => fail(new Error("away"));
    req.onload = () => got(new Response(req.response, { status: req.status })).then(done, fail);
    req.send(file);
  }),
};
