// The page's own words for what the server says in codes.

export const clock = (secs) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
export const number = (n) => Number(n).toLocaleString('en-GB');
export const maker = (g) => (g.house ? 'the house' : g.maker);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "about 4 minutes", from what the last few games really took. */
export function usual(took) {
  if (!took?.length) return '';
  const mid = [...took].sort((a, b) => a - b)[Math.floor(took.length / 2)];
  return mid < 90 ? 'about a minute' : `about ${Math.round(mid / 60)} minutes`;
}

export const CONTROLS = {
  tap: 'One button',
  steer: 'Left and right',
  stick: 'A stick',
  drag: 'Drag',
  point: 'Tap things',
  swipe: 'Swipe',
};

/** What a build is doing, short enough for a small sign. */
export function doing(job, quiet = false) {
  if (job.note === 'away') return 'Biscuit is out';
  if (job.note === 'dropped') return 'Starting over soon';
  if (quiet && ['thinking', 'writing', 'mending'].includes(job.state)) return 'Thinking quietly';
  if (job.state === 'queued') return job.place > 1 ? `Number ${job.place} in line` : 'Next up';
  return (
    {
      thinking: 'Drawing it up',
      writing: 'Writing it',
      trying: 'Trying it',
      mending: 'Mending it',
      ready: 'Ready to play',
      failed: "Didn't work out",
      stopped: 'Stopped',
    }[job.state] ?? ''
  );
}

// What went wrong, for people. The exact message is shown small beside it.
const WRONG = {
  crash: 'It started, then stopped in the middle.',
  stuck: 'It got stuck going round in circles.',
  empty: 'There was no game in what he wrote.',
  long: 'It came out far too long.',
  unknown: 'He used a word the arcade has never heard of.',
  syntax: 'There was a mistake in the writing, so it could not start.',
  cut: 'The writing stopped before the end.',
  endless: 'It had no ending.',
  scoreless: 'Nothing in it gave any points.',
  blank: 'The screen stayed empty.',
  frozen: 'Nothing on the screen moved.',
  instant: 'It was over before anyone could play.',
  slow: 'It ran far too slowly.',
  model: 'The computer that writes the games gave no whole answer.',
  room: 'The model here holds too little at once for this.',
};
export const wrong = (problem) => WRONG[problem?.kind] ?? WRONG.crash;
export const lastProblem = (job) => job.trouble?.at(-1)?.problems?.[0] ?? null;

export const jobTitle = (job) => job.plan?.title || (job.kind === 'mend' ? job.request : 'A new game');
export { plural };
