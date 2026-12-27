// The page side of walls.ts: opens each way in through the arcade's own frame.js, and reports.
import { open } from '/frame.js';
const LEAVES = [
  'href',
  'assign',
  'replace',
  'document.location',
  'own link',
  'own form',
  'open self',
  'navigation',
  'refresh',
  'data page',
  'script address',
  'blob frame',
  'other game',
  'arcade itself',
  'back',
];
const box = document.body,
  wait = (ms) => new Promise((y) => setTimeout(y, ms));
// The same frame without the page's guard, which would switch a game off at its first nested frame in WebKit:
// it's the policy alone that is being measured.
const bare = (src, { mode }) => {
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-scripts');
  f.src = src;
  box.append(f);
  addEventListener('message', function hello(e) {
    if (e.source !== f.contentWindow || e.data?.arcade !== 1) return;
    removeEventListener('message', hello);
    f.contentWindow.postMessage({ arcade: 1, mode, muted: true }, '*', [new MessageChannel().port2]);
  });
  return { close: () => f.remove() };
};
const run = (src, ms, until, how = open) =>
  new Promise((done) => {
    let frame = null;
    const out = { events: [] },
      end = () => {
        removeEventListener('message', heard);
        frame.close();
        done(out);
      };
    const heard = (e) => {
      if (e.data?.probe) {
        Object.assign(out, e.data);
        if (e.data.probe === until) setTimeout(end, 200);
      }
    };
    addEventListener('message', heard);
    // The robot plays, so nothing here needs a finger.
    frame =
      how === bare
        ? bare(src, { mode: 'demo' })
        : open(box, src, {
            mode: 'demo',
            muted: true,
            hear: (t, m) => {
              out.events.push(t);
              if (t === 'peek') m.pic.close();
              if (t === 'over') {
                Object.assign(out, m);
                if (until === 'over') end();
              }
              if (t === 'gone') {
                out.gone = true;
                end();
              }
            },
          });
    setTimeout(end, ms);
  });
const report = { agent: navigator.userAgent, broke: [] };
addEventListener('message', (e) => {
  if (e.data?.probe === 'broke') report.broke.push(e.data.why);
});
report.shipped = await run('/play/shipped', 20_000, 'over');
const sibling = open(box, '/play/shipped', { muted: true });
for (const way of ['policy', 'lock']) {
  const r = await run(`/play/${way}`, 20_000, 'done', way === 'policy' ? bare : open);
  report[way] = r.said ?? {};
  if (!r.said) report.broke.push(`the ${way} probe never finished: ${r.events.join(' ')}, last at ${r.at}`);
  if (way === 'lock') report.left = r.left ?? ['no answer'];
  const at = location.href;
  for (const how of LEAVES) {
    const l = await run(`/play/${way}/${encodeURIComponent(how)}`, 2500, 'never');
    report[way][how] = l.probe === 'ran' ? 'GOT ran' : l.probe === 'stayed' ? l.why : l.gone ? 'stopped by the page' : 'nothing happened';
  }
  if (location.href !== at) report[way].moved = 'GOT the page moved';
}
sibling.close();
await wait(300);
await fetch('/report', { method: 'POST', body: JSON.stringify(report) });
