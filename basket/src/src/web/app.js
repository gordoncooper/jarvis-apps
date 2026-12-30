import { LIST_KEY, loadList, loadPending, queue, flush, newId, cleanText } from "./away.js";

const away = document.getElementById("away"),
  notice = document.getElementById("notice"),
  empty = document.getElementById("empty"),
  list = document.getElementById("list"),
  clear = document.getElementById("clear"),
  add = document.getElementById("add"),
  item = document.getElementById("item");

const sample = new URLSearchParams(location.search).get("source") === "sample";

async function api(path, init) {
  const r = await fetch(path, init);
  let data = null;
  try {
    data = await r.json();
  } catch {
    data = null;
  }
  if (!r.ok) throw new Error((data && data.error) || "Basket did not answer.");
  return data;
}
const post = (path, body) =>
  api(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

async function postSync(ops) {
  const r = await fetch("/api/sync", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ops }),
  });
  let data = null;
  try {
    data = await r.json();
  } catch {
    data = null;
  }
  if (!r.ok) {
    const err = new Error((data && data.error) || "Basket did not answer.");
    err.http = r.status;
    throw err;
  }
  return data;
}

function draw(items) {
  list.textContent = "";
  for (const it of items) {
    const li = document.createElement("li");
    li.dataset.id = it.id;
    if (it.bought) li.classList.add("bought");

    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = it.bought;
    const span = document.createElement("span");
    span.textContent = it.text;
    label.append(box, span);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Remove ${it.text}`);

    box.addEventListener("change", async () => {
      if (sample) {
        try {
          await post(`/api/items/${it.id}/bought`, { bought: box.checked });
          notice.textContent = "";
        } catch (err) {
          notice.textContent = err.message;
        }
        return;
      }
      await act({ op: "bought", id: it.id, bought: box.checked });
    });
    remove.addEventListener("click", async () => {
      if (sample) {
        try {
          await api(`/api/items/${it.id}`, { method: "DELETE" });
          notice.textContent = "";
        } catch (err) {
          notice.textContent = err.message;
        }
        return;
      }
      await act({ op: "delete", id: it.id });
    });

    li.append(label, remove);
    list.append(li);
  }
  empty.hidden = items.length > 0;
  list.hidden = items.length === 0;
  clear.disabled = !items.some((it) => it.bought);
}

async function catchUp() {
  try {
    if (loadPending(localStorage).length) {
      const r = await flush(localStorage, postSync);
      if (r.status === "ok") {
        away.hidden = true;
        notice.textContent = r.dropped > 0 ? "The list is full." : "";
        draw(loadList(localStorage));
        if (loadPending(localStorage).length) return catchUp();
        return;
      }
      if (r.status === "error") {
        away.hidden = true;
        notice.textContent = r.error.message;
        draw(loadList(localStorage));
        return;
      }
      if (r.status === "busy") {
        draw(loadList(localStorage));
        return;
      }
      if (r.status === "away") {
        away.hidden = false;
        notice.textContent = "";
        draw(loadList(localStorage));
        return;
      }
    }
    const data = await api("/api/list");
    localStorage.setItem(LIST_KEY, JSON.stringify({ items: data.items }));
    away.hidden = true;
    notice.textContent = "";
    draw(data.items);
  } catch {
    away.hidden = false;
    notice.textContent = "";
    draw(loadList(localStorage));
  }
}

async function act(op) {
  try {
    draw(queue(localStorage, op));
    notice.textContent = "";
    await catchUp();
  } catch (err) {
    notice.textContent = err.message;
  }
}

let adding = false;
add.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (adding) return;
  adding = true;
  try {
    if (sample) {
      await post("/api/items", { text: item.value });
      item.value = "";
      item.focus();
      notice.textContent = "";
      return;
    }
    const text = cleanText(item.value);
    draw(queue(localStorage, { op: "add", id: newId(), text, added: Date.now() }));
    item.value = "";
    item.focus();
    notice.textContent = "";
    await catchUp();
  } catch (err) {
    notice.textContent = err.message;
  } finally {
    adding = false;
  }
});

clear.addEventListener("click", async () => {
  if (sample) {
    try {
      await post("/api/clear", {});
      notice.textContent = "";
    } catch (err) {
      notice.textContent = err.message;
    }
    return;
  }
  try {
    for (const it of loadList(localStorage)) {
      if (it.bought) queue(localStorage, { op: "delete", id: it.id });
    }
    draw(loadList(localStorage));
    notice.textContent = "";
    await catchUp();
  } catch (err) {
    notice.textContent = err.message;
  }
});

if (sample) {
  draw([
    { id: "aaaaaaaaaaaaaaaa", text: "Milk", bought: false, added: 1 },
    { id: "bbbbbbbbbbbbbbbb", text: "Eggs", bought: true, added: 2 },
    { id: "cccccccccccccccc", text: "The olive oil from the place by the station", bought: false, added: 3 },
  ]);
} else {
  if (navigator.serviceWorker) navigator.serviceWorker.register("/sw.js");
  const local = loadList(localStorage);
  if (local.length) draw(local);
  window.addEventListener("online", () => catchUp());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") catchUp();
  });
  await catchUp();
}