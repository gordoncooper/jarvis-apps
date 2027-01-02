// themes/contract.js: what every theme has to provide. For whoever writes one, and for test/themes.test.mjs; the app
// does not load it.
//
// The shell finds things by id and data- attribute only, so tags, classes, order and nesting are the theme's own.

/** Ids the frame must hold, once each. */
export const HOOKS = {
  // the top
  themeBtn: 'the Jarvis badge: opens the theme list, and is the only control that does',
  themeMenu: 'filled by parts.themes; starts hidden',
  ctxName: 'text: the cluster', srcBtn: 'opens the data dialog; class own when it is not the sample', srcName: 'text: where the data comes from',
  statusBtn: 'opens what needs attention; filled by parts.status; class ok, warn or bad',
  kpis: 'filled by parts.kpis',
  refreshBtn: 'hidden unless the source can refresh; class busy meanwhile', refreshAge: 'text',
  live: 'pauses or resumes; aria-pressed, class replay', liveText: 'text',
  // moving about
  navBack: 'disabled at the first step', navFwd: 'disabled at the last', alti: 'filled by parts.elevations', crumbs: 'filled by parts.crumbs',
  // the panels: class noleft or noright on the theme's root when they are away
  leftBody: 'the controls of the elevation on show; a section with a [data-slot=<key>] of its own goes there instead',
  unfold: 'brings the controls back; hidden while they show',
  rightBody: 'filled by parts.card, parts.findings or parts.details',
  // the timeline: class notimeline on the theme's root while it is collapsed
  tl: 'holds the timeline: see TIMELINE',
  // search, help, data
  palM: 'the search, starts hidden; a click on it, outside its content, closes it', palIn: 'the search field', palList: 'filled by parts.results',
  helpDlg: 'a <dialog>', helpBody: 'filled by parts.help',
  srcDlg: 'a <dialog>', srcSub: 'text', srcDet: 'filled by parts.found', loadMsg: 'text: how loading went',
  liveBtn: 'hidden unless there is a live cluster to return to', backBtn: 'hidden on the sample',
  dumpCmd: 'a <code>: the command to run', files: 'a file input', drop: 'takes dropped files; class on while they hover', paste: 'a <textarea>',
};

/** Controls the frame must hold: every attribute here at least once. */
export const CONTROLS = [
  ...['themes', 'data', 'findings', 'refresh', 'live', 'search', 'help', 'back', 'forward', 'copy', 'dismiss', 'to-live', 'to-sample', 'load'].map((a) => `data-act="${a}"`),
  ...['in', 'out', 'home', 'focus', 'xray', 'labels', 'fx'].map((c) => `data-cam="${c}"`),      // the last three carry aria-pressed
  'data-fold="left"',
  'data-fold="timeline"',      // one button: carries aria-expanded; what is left when it is collapsed must hold it
];

/** What the timeline fills, as data-tl. cvw is the track to drag across: it holds a <canvas>, head and hov. */
export const TIMELINE = ['metric', 'note', 'names', 'cvw', 'head', 'hov', 'back', 'fwd', 'live'];

// data-keep="<name>" on a <details> in the controls: it stays as the person left it when the panel is rebuilt.
// data-panel marks what floats over the world: labels keep off it. data-trim marks what is only drawn over it, like a
// screen's edge: labels ignore it.
// Texts come in sentence case: capitals are a theme's choice.

/**
 * The parts, each with data like what it gets: always one object. Each returns HTML that shows every text in its data and carries the attributes
 * its rows act through: data-go="<id>" selects, data-act="<act>" acts. A part that holds others gets html(blocks) as
 * its second argument, which draws { type: '<part>', ...data } through this theme's own part of that name. Parts are pure: the shell calls them again on every reading and changes only what differs.
 */
const rows = [{ id: 'svc:a/b', t: 'Row title', sub: 'Row sub', m: 'Row note', sev: 'warn' }];
const uses = [{ id: 'pod:a/b', t: 'chat', title: 'a/chat-1', v: '412m', x: 0.4, color: '#4fd8ff', sev: 'bad' }];
export const PARTS = {
  /* the frame's lists */
  themes: { items: [{ id: 'default', t: 'Default', on: true }, { id: 'other', t: 'Other', on: false }] },      // data-settheme="<id>"
  elevations: { items: [{ i: 0, t: 'Hardware', title: 'No layout', on: false, off: true }, { i: 1, t: 'Floor', title: 'The machines', on: true, off: false }] },      // data-alt="<i>"
  crumbs: { items: [{ i: 0, t: 'Combined', title: 'Reset the view' }, { i: 1, t: 'chat', title: 'chat', k: 'Pod', cur: true }] },      // data-crumb="<i>", but not on cur
  status: { n: 2, t: 'broken', more: '2 at risk', bad: 2, risk: 2 },      // nothing wrong: n and more are ''. bad and risk: the same as two counts. old: nothing wrong when last read, which is a while ago
  kpis: { items: [{ t: 'Nodes', v: '6', u: '/7', w: 'ready', s: 'bad', go: 'floor', title: 'The machines' }] },      // data-kpi="<go>"
  results: { items: [{ i: 0, t: 'node-3', k: 'node', ent: true, on: true }, { i: 1, t: 'Reset the camera', k: 'R', ent: false, on: false }] },      // data-result="<i>"; none: say so
  found: { items: [{ id: 'det:flux', t: 'Flux', own: false }, { id: 'det:jarvis', t: 'Jarvis', own: true }] },
  help: { intro: 'One world.', elevations: [{ t: 'Floor', d: 'The machines' }], keys: [['Mouse', 'drag to turn'], [['Alt', '←'], 'back'], [['1', '–', '9'], 'lenses']],
    lenses: [{ n: '3', t: 'Egress', d: 'What leaves' }], paths: [['#ffc233', 'LoadBalancer ports']], shapes: '<ul><li>Node</li></ul>' },      // shapes is HTML: the world's own key
  /* the right panel. data-hold on a list keeps it still under the pointer while readings reorder it */
  card: { back: true, kind: 'Pod', title: 'chat-1', status: { s: 'bad', t: 'Critical' }, says: 'Talks with everybody', made: 'Made by Flux',      // says: its own words for what it's for, or none
    actions: [{ act: 'fly', t: 'Fly to it' }, { act: 'xray', t: 'X-ray', pressed: true }],      // also data-act="deselect", and "back" when back is set
    tiles: [{ metric: 'cpu', k: 'CPU', v: '31', u: '%', spark: [1, 2], max: 100 }],      // <canvas data-spark="<index>"> where a tile has spark
    rows: [['Runs on', 'node-3']],
    offline: { t: 'If this goes offline', line: '1 app stops', open: false, groups: [] },      // may come with an incident, when that takes nothing down
    sections: [{ h: 'Pods (3)', sub: 'by CPU', live: true, blocks: [{ type: 'uses', items: uses }] }], more: [['UID', 'abc-1']], cmd: 'kubectl get pod' },
  incident: { sev: 'bad', title: 'chat is down', why: 'its probe fails', impact: [{ id: 'rt:a/b', t: 'chat.home.lan' }], cmd: 'kubectl logs chat' },
  /* what would stop without the selection: one line, a button (data-act="offline", aria-expanded) while there are groups to
     show; the groups and the note only when open. Nothing is wrong: no alarm colors. An item without an id is only text */
  offline: { t: 'If this goes offline', line: '3 apps stop, 1 loses something it needs', open: true, note: 'Read from routes and needs.',
    groups: [{ t: 'Stops', items: [{ id: 'pod:a/b', t: 'chat', sub: 'chat.home.lan' }, { t: '2 system parts', sub: 'one, two' }] }, { t: 'Keeps running', items: [{ id: 'pod:a/c', t: 'diary', sub: '' }] }] },
  findings: { replay: 'Replaying 1:05 ago.', incidents: [{ id: 'pod:a/b', sev: 'bad', title: 'chat is down', why: 'its probe fails', where: 'a/chat', impact: [{ t: 'chat.home.lan' }] }],
    clear: 'Nothing is broken.' },      // data-act="unpin"; clear only when there are no incidents
  /* what the lens on show lists, for reading: each section in an element with data-sec="<id>", its count beside its title */
  details: { t: 'DNS', replay: 'Replaying 1:05 ago.', sections: [{ id: 'hosts', t: 'Hostnames', n: 15, blocks: [{ type: 'rows', items: rows }, { type: 'note', t: 'Where these come from.' }] }] },      // data-act="unpin"; n may be missing
  /* a section of the controls: metric, uses, machines, pending, view, lenses, lens. More show only where the frame has a
     [data-slot] for them: where (the elevation's name), about (what it is), replay (the metrics, for beside the
     timeline), and machines on Network too */
  section: { key: 'metric', blocks: [{ type: 'note', t: 'A note' }] },
  /* blocks: what sections and cards are made of */
  heading: { t: 'Machines', sub: 'CPU' },
  lead: { t: 'What this lens shows' },
  note: { t: 'A note' },
  replay: { t: 'Readings from 1:05 ago.' },
  choice: { pick: 'mode', label: 'Metric', items: [{ v: 'cpu', t: 'CPU', title: 'CPU (1)', on: true }, { v: 'temp', t: 'Temp', title: 'Temperature (2)', on: false }] },      // data-<pick>="<v>": mode, preset or color
  ramp: { css: 'linear-gradient(90deg,#3ddc84,#ff4d5e)', from: '0%', to: '100%' },      // the world's own scale: show css as it is
  devices: { items: [{ id: 'node:n3', t: 'n3', title: '192.0.2.23', on: true, tags: [{ k: 'gpu', busy: true, t: 'GPU 1/2', title: 'A card' }], s: 'warn', v: '81%', x: 0.81, color: '#ff8a1f' }] },
  uses: { items: uses },      // or { items: [], empty: 'why there are none' }
  legend: { of: 'layers', items: [['#4fd8ff', 'Apps']] },
  lenses: { items: [{ id: 'health', t: 'Health', d: 'What is broken', n: 7, on: true, gap: true, badge: { n: 4, s: 'warn' } }] },      // data-lens="<id>"
  /* a lens's details, listed under what it is: data-details="<id>" opens them there; on: that one is open. n: how many rows,
     0 for none, which is not a button; it may be missing */
  contents: { items: [{ id: 'hosts', t: 'Hostnames', n: 15, on: true }, { id: 'zones', t: 'Zones', n: 0, on: false }, { id: 'policy', t: 'Openings', on: false }] },
  risk: { t: 'Cool colors are contained', steps: ['Contained', 'Exposed', 'Internet'] },
  layers: { groups: [{ t: 'Inside', ks: ['reach', 'dnsq'], on: false, items: [{ id: 'ly-reach', t: 'Allowed', sub: 'Pairs a policy allows', n: 3, on: true, c: '#8f9bff' }] }] },      // data-group="<ks>"; n: how many paths, 0 for none
  switch: { id: 'dnsE', t: 'Show DNS lookups', sub: 'To cluster DNS', on: false },      // a checkbox with that id
  switches: { items: [{ id: 'tLabels', t: 'Labels', sub: 'Names', on: true }] },
  rows: { items: rows },
  more: { t: 'All 13 findings', items: rows },
  alerts: { items: [{ t: 'Disk 91%', sev: 'warn' }] },
  ports: { items: [{ port: '3', to: 'node-3', link: '2.5G', load: '620 Mb/s', x: 0.12, color: '#3ddc84' }] },
  gpus: { items: [{ t: 'A card', sub: '16 GiB', by: { id: 'pod:a/b', t: 'a/chat-1' } }, { t: 'Another card', sub: '' }] },
  // with: it stands beside the one before it, not after it
  trace: { items: [{ id: 'svc:a/b', t: 'Service · chat', sub: ':80', kind: 'svc' }, { id: 'pod:a/b', t: 'chat-1', sub: 'on node-3', kind: 'pod', on: true }, { id: 'pod:a/c', t: 'chat-2', sub: 'on node-4', kind: 'pod', with: true, on: false }] },
};
