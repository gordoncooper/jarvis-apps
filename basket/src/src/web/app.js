// Basket's page: the list on this phone, against the house server. Rows are built
// with createElement; the item's text goes in through textContent, never innerHTML.
const away = document.getElementById("away"),
  notice = document.getElementById("notice"),
  empty = document.getElementById("empty"),
  list = document.getElementById("list"),
  clear = document.getElementById("clear"),
  add = document.getElementById("add"),
  item = document.getElementById("item");

// JSON in and out. A write sends content-type: application/json. An error body
// { error } becomes Error(data.error || "Basket did not answer.").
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
      try {
        await post(`/api/items/${it.id}/bought`, { bought: box.checked });
        notice.textContent = "";
      } catch (err) {
        notice.textContent = err.message;
      }
      await reload();
    });
    remove.addEventListener("click", async () => {
      try {
        await api(`/api/items/${it.id}`, { method: "DELETE" });
        notice.textContent = "";
      } catch (err) {
        notice.textContent = err.message;
      }
      await reload();
    });

    li.append(label, remove);
    list.append(li);
  }
  empty.hidden = items.length > 0;
  list.hidden = items.length === 0;
  clear.disabled = !items.some((it) => it.bought);
}

async function reload() {
  try {
    draw((await api("/api/list")).items);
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
    await post("/api/items", { text: item.value });
    item.value = "";
    item.focus();
    notice.textContent = "";
    await reload();
  } catch (err) {
    notice.textContent = err.message;
  } finally {
    adding = false;
  }
});

clear.addEventListener("click", async () => {
  try {
    await post("/api/clear", {});
    notice.textContent = "";
  } catch (err) {
    notice.textContent = err.message;
  }
  await reload();
});

if (new URLSearchParams(location.search).get("source") === "sample") {
  draw([
    { id: "aaaaaaaaaaaaaaaa", text: "Milk", bought: false, added: 1 },
    { id: "bbbbbbbbbbbbbbbb", text: "Eggs", bought: true, added: 2 },
    { id: "cccccccccccccccc", text: "The olive oil from the place by the station", bought: false, added: 3 },
  ]);
} else {
  await reload();
}