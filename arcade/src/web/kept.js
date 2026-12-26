// What this browser remembers for its player. With storage blocked or full it's remembered until the page
// closes, and the sample keeps its own, so trying that out changes nothing here.
export const isSample = new URLSearchParams(location.search).get('source') === 'sample';
const PRE = isSample ? 'arcade.sample.' : 'arcade.';

const shelf = (area) => {
  const held = new Map();
  return {
    get(key, or = null) {
      if (held.has(key)) return held.get(key);
      try {
        return JSON.parse(area().getItem(PRE + key)) ?? or;
      } catch {
        return or;
      }
    },
    set(key, value) {
      try {
        area().setItem(PRE + key, JSON.stringify(value));
        held.delete(key);
      } catch {
        held.set(key, value);
      }
    },
  };
};
export const kept = shelf(() => localStorage);
/** Only for as long as this tab is open. */
export const jotted = shelf(() => sessionStorage);
