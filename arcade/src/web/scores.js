// Scores are kept by themselves once this device has a name. One made before that, or while the arcade
// couldn't be reached, waits here and goes up later.
import { api, me } from './api.js';

const KEY = 'arcade.owed',
  owed = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY)) ?? [];
    } catch {
      return [];
    }
  };
const owe = (list) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(-40)));
  } catch {}
};

/** The board with this score on it, or null when it has to wait. */
export async function keep(id, score) {
  if (!me.name) {
    owe([...owed(), { id, score }]);
    return null;
  }
  const name = me.name;
  try {
    return (await api.score(id, name, score)).board;
  } catch (e) {
    if (!e.status) owe([...owed(), { id, score, name }]);
    return null;
  }
}
let busy = false;
export async function flush() {
  if (busy) return;
  busy = true;
  for (const s of owed()) {
    const name = s.name ?? me.name;
    if (!name) continue;
    try {
      await api.score(s.id, name, s.score);
    } catch (e) {
      if (!e.status) break;
    }
    owe(owed().filter((o) => JSON.stringify(o) !== JSON.stringify(s)));
  }
  busy = false;
}
