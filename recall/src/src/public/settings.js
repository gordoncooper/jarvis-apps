// The password, who's signed in on this device, and how Recall is getting on.

import { $, api, count, go, h, put, state, tell, touch, wrong } from "./core.js";

const view = $("v-settings");
let drawn = "";
export function show() { const key = JSON.stringify([state.locked, state.all, state.shut]); if (key !== drawn) { drawn = key; draw(); } going(); }

function draw(asking = !state.all ? "in" : "") {
  const button = (name, words, act) => h(`button.${name}`, { type: "button", onclick: act }, words), did = async (work, words, to) => { try { await work(); await touch(); if (to) go(to); show(); tell(words); } catch (error) { wrong(error); } };
  put(view, h("h1", state.all ? "Settings" : "Sign in"),
    state.shut && !state.all && h("p.sub", "Recall went back to an older copy of itself. Someone who's signed in has to look it over before The house can be read here again."),
    h("section.block", state.all && h("h2", "Password"),
      asking ? ask(asking, did, button)
        : state.locked ? [h("p", "This device is signed in, so it shows all three shelves. Every other one sees The house alone, till someone signs in there."), h("div.row", button("plain", "Change the password", () => draw("new")), button("plain", "Sign out", () => did(api.signOut, "Signed out. This device shows The house now.", {})))]
        : [h("p", "There's no password yet, so anyone on your network can read and change what's on all three shelves. With one, they see The house alone."), h("div.row", button("solid", "Set a password", () => draw("new")))]),
    state.all && h("section.block", h("h2", "What's been read"), h("div", { id: "going" })));
  view.querySelector("#password")?.focus({ preventScroll: true });
}
function ask(asking, did, button) {
  const input = h("input", { id: "password", type: "password", autocomplete: asking === "in" ? "current-password" : "new-password", required: true, maxlength: 200 });
  return h("form.field", { onsubmit: (e) => { e.preventDefault(); if (asking === "in") did(() => api.signIn(input.value), "Signed in. This device stays so.", {}); else did(() => api.setPassword(input.value), "Your password is set, and this device is signed in."); } },
    asking === "in" && h("p", "With the password this device shows all three shelves. Without it, you can read The house, add to it and put right what's on it."),
    // For a password manager, which wants a name to go with it.
    h("input", { type: "text", name: "username", autocomplete: "username", value: "Recall", hidden: true }),
    h("label", { for: "password" }, asking === "in" ? "Password" : "New password"),
    h("div.with", input, button("link", "Show", (e) => { const shown = input.type === "text"; input.type = shown ? "password" : "text"; e.currentTarget.textContent = shown ? "Show" : "Hide"; })),
    asking !== "in" && h("p.sub", "If it's ever forgotten, Recall's README has the command that takes it away."),
    h("div.row", h("button.solid", asking === "in" ? "Sign in" : "Set password"), asking !== "in" && button("plain", "Cancel", () => draw(""))));
}

/** What's still to be done, and what this Recall can't do. */
function going() {
  if (!$("going")) return;
  const { sources, docs, unlearned, embeddings, model } = state, left = sources.reduce((sum, s) => sum + (s.waiting || Number(s.state === "waiting" || s.state === "reading")), 0), refused = sources.reduce((sum, s) => sum + s.refused, 0), failed = sources.reduce((sum, s) => sum + s.failed, 0);
  put($("going"), h("ul.facts",
    h("li", left ? `${count(left, "thing")} still to be read.` : docs ? "All of it." : "There's nothing in here yet."),
    failed > 0 && h("li", `${count(failed, "file")} couldn't be read. Each says why on its own page.`),
    unlearned > 0 && embeddings && h("li", `The meaning of ${count(unlearned, "passage")} is still being worked out. Their words are found already.`),
    refused > 0 && h("li", `The embeddings server couldn't take ${count(refused, "passage")}, so ${refused === 1 ? "it's" : "they're"} found by ${refused === 1 ? "its" : "their"} words only.`),
    !embeddings && h("li", "There's no embeddings server here, so it finds by words and not by meaning."),
    !model && h("li", "There's no language model here, so it can't pick out an answer to a question.")));
}
