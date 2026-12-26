// What this device has played, so paint is wet only until you've had a go.
import { kept } from './kept.js';

const WEEK = 7 * 24 * 3_600_000,
  all = () => kept.get('played', []);
export const played = (id) => {
  if (!all().includes(id)) kept.set('played', [...all(), id].slice(-300));
};
export const fresh = (g) => !g.house && Date.now() - g.made < WEEK && !all().includes(g.id);
