// The password, who's signed in on this device, and how Recall is getting on.

import { $, SHELVES, api, count, focus, go, h, icon, onShelf, put, reads, state, sure, tell, to, touch, when, word, wrong } from "./core.js";
import { discard, unsaved } from "./write.js";

const view = $("v-settings");
let drawn = "", gone = "";
export function show(p, swap) {
  const key = JSON.stringify([state.locked, state.all, state.shut]), first = key !== drawn || p.settings === "password" && !state.locked && !$("password");
  if (first) { drawn = key; draw(!state.all ? "in" : p.settings === "password" && !state.locked ? "new" : ""); }
  going(); swap?.();
  if (first || swap) focus($("password"));
}

function draw(asking) {
  const button = (name, words, act) => h(`button.${name}`, { type: "button", onclick: act }, words), did = async (work, words, to) => { try { await work(); await touch(); if (to) go(to); else { draw(""); going(); go({ settings: true }, true); } tell(words); } catch (error) { wrong(error); } };
  const open = (asking) => { draw(asking); going(); $("password")?.focus({ preventScroll: true }); };
  put(view, h("h1", state.all ? "Settings" : "Sign in"),
    state.shut && !state.all && h("p.sub", "Recall went back to an older copy of itself. Someone who's signed in has to look it over before The house can be read here again."),
    h("section.block", state.all && h("h2", "Password"),
      asking ? ask(asking, did, button)
        : state.locked ? [h("p", "This device is signed in, so it shows everything. Everyone else on your network sees only The house, and can add to it and change it."), h("div.row", button("plain", "Change the password", () => open("new")), button("plain", "Sign out", async () => {
          if (unsaved() && !(await sure("Throw away what isn't saved?", "Sign out", "Something you wrote or chose here isn't saved yet. Signing out throws it away.", true))) return;
          did(async () => { await api.signOut(); discard(); }, "Signed out. This device shows The house now.", {});
        }))]
        : [h("p", "There's no password yet, so anyone on your network can read and change everything here. With one, they see only The house, and can add to it and change it."), h("div.row", button("solid", "Set a password", () => open("new")))]),
    state.all && [h("section.block", { id: "removed", hidden: true }), h("section.block", { id: "going" })]);
  gone = "";
}
function ask(asking, did, button) {
  const input = h("input", { id: "password", type: "password", autocomplete: asking === "in" ? "current-password" : "new-password", required: true, maxlength: 200 });
  return h("form.field", { onsubmit: (e) => { e.preventDefault(); if (asking === "in") did(() => api.signIn(input.value), "Signed in. You'll stay signed in on this device.", {}); else did(() => api.setPassword(input.value), "Your password is set, and this device is signed in."); } },
    asking === "in" && h("p", "With the password you see everything on this device. Without it you see only The house, and can add to it and change it."),
    // For a password manager, which wants a name to go with it.
    h("input", { type: "text", name: "username", autocomplete: "username", value: "Recall", hidden: true }),
    h("label", { for: "password" }, asking === "in" ? "Password" : "New password"),
    h("div.with", input, button("link", "Show", (e) => { const shown = input.type === "text"; input.type = shown ? "password" : "text"; e.currentTarget.textContent = shown ? "Show" : "Hide"; })),
    asking !== "in" && h("p.sub", "If it's ever forgotten, whoever set up Recall can remove the password."),
    h("div.row", h("button.solid", asking === "in" ? "Sign in" : "Set password"), asking !== "in" && button("plain", "Cancel", () => { draw(""); going(); go({ settings: true }, true); })));
}

/** Notes and files that were removed, and labels with theirs: back where they were, or gone for good. */
async function removed() {
  const at = $("removed"), act = (work, words) => () => work().then(touch).then(() => tell(words), wrong);
  if (!at) return;
  try {
    const { removed: all } = await api.removed(), now = JSON.stringify([all, all.map((d) => when(d.at))]);
    if (now === gone || at !== $("removed")) return;
    gone = now;
    at.hidden = !all.length;
    put(at, h("h2", "Recently removed"), h("p.sub", "Notes and files stay here for 30 days, or less when Recall's disk is nearly full."), h("ul.queue", all.map((d) => h("li", h("div", h("b", d.had ? [icon("label"), reads(d.title)] : d.title), h("p.meta", d.had ? h("span", `with ${count(d.had, "thing")} that had it`) : onShelf(d.shelf), h("span", `removed ${when(d.at)}`))),
      h("div.row", h("button.plain", { type: "button", onclick: act(() => api.restore(d.id), "It's back.") }, "Bring it back"), h("button.icon", { type: "button", "aria-label": `Remove ${word(d.title)} for good`, title: "Remove for good", onclick: act(() => api.forgetDoc(d.id), "Gone for good.") }, icon("x")))))));
  } catch (error) { wrong(error); }
}
/** What's still to be done, and what this Recall can't do. */
function going() {
  removed();
  if (!$("going")) return;
  const { sources, docs, unlearned, embeddings, model } = state, left = sources.reduce((sum, s) => sum + (s.waiting || Number(s.state === "waiting" || s.state === "reading")), 0), refused = sources.reduce((sum, s) => sum + s.refused, 0), failed = sources.filter((s) => s.failed);
  const facts = [left > 0 && `${count(left, "thing")} still to be read.`, ...failed.map((s) => [`${count(s.failed, "file")} couldn't be read: `, h("a.link", { href: to({ docs: s.id }) }, `${s.title} on ${SHELVES[s.shelf]}`)]),
    unlearned > 0 && embeddings && `The meaning of ${count(unlearned, "passage")} is still being worked out. Their words are found already.`,
    refused > 0 && `The embeddings server couldn't take ${count(refused, "passage")}, so ${refused === 1 ? "it's" : "they're"} found by ${refused === 1 ? "its" : "their"} words only.`,
    !embeddings && "There's no embeddings server here, so it finds by words and not by meaning.", !model && "There's no language model here, so it can't pick out an answer to a question."].filter(Boolean);
  $("going").hidden = !facts.length;
  put($("going"), h("h2", "Good to know"), h("ul.facts", facts.map((fact) => h("li", fact))));
}
