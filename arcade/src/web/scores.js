// Scores are kept by themselves once this device has a name. One made before that, or while the arcade
// couldn't take it, waits here and goes up later.
import { api, me } from './api.js';
import { kept } from './kept.js';

const owed = () => kept.get('owed', []),
  owe = (list) => kept.set('owed', list.slice(-40));
/** The arcade said no for good, as it does for a game that's gone. Anything else is worth another try. */
const refused = (e) => e.status >= 400 && e.status < 500 && e.status !== 429;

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
    if (!refused(e)) owe([...owed(), { id, score, name }]);
    return null;
  }
}
/** Whoever made the unsigned ones won't sign: they're not to go up under the next name this device hears. */
export const drop = () => owe(owed().filter((s) => s.name));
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
      if (!refused(e)) break;
    }
    owe(owed().filter((o) => JSON.stringify(o) !== JSON.stringify(s)));
  }
  busy = false;
}
