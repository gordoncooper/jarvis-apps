// What this device has played, so paint is wet only until you've had a go.
const KEY = 'arcade.played',
  WEEK = 7 * 24 * 3_600_000;
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? [];
  } catch {
    return [];
  }
};
export const played = (id) => {
  const all = read();
  if (!all.includes(id))
    try {
      localStorage.setItem(KEY, JSON.stringify([...all, id].slice(-300)));
    } catch {}
};
export const fresh = (g) => !g.house && Date.now() - g.made < WEEK && !read().includes(g.id);
