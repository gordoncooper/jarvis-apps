/** One app's page: what it is, what it may do, how it is here, and how to add it. */

import { ago } from './cluster.js';
import { cover } from './cover.js';
import { h } from './dom.js';
import { arrive, asksFrom, asksOf, candidates, cardsFor, cardSize, choose, deviceSource, entryText, fit, hasGap, holds, inSize, inWords, missingProvider, move, nameProblem, numberProblem, offers, starts, staysShut, steps } from './entry.js';
import { openButton, shelfProblem, stateMark, updateMark } from './home.js';
import { markdown } from './readme.js';
import { newer } from './shelf.js';
import { dump } from './vendor/js-yaml.mjs';

// Kept, so a page drawn again shows its picture at once.
const pictures = new Map();

function picture(address, title) {
  if (address && !pictures.has(address)) pictures.set(address, h('img', { class: 'picture', src: address, alt: `${title}, as its maker shows it`, onerror: (event) => { pictures.set(address, null); event.target.remove(); } }));
  return pictures.get(address);
}

const since = (time, now) => `${ago(Math.round((now - Date.parse(time)) / 60000))} ago`;

export function bookPage(book, chosen, page) {
  const { env, shelf } = page;
  const copy = book.copies.find((each) => each.name === chosen) ?? book.copies[0];
  const app = book.shelf;
  return [
    h('p', { class: 'back' }, h('a', { href: '#/' }, 'All apps')),
    h('article', { class: 'page' },
      h('header', { class: 'opening' },
        cover(book, { copies: book.copies.length }),
        h('div', {},
          h('h1', { tabindex: -1 }, book.title),
          h('p', { class: 'tagline' }, book.tagline),
          !app?.tagline && book.about && h('p', { class: 'aside' }, book.about),
          book.copies.length > 1 && copies(book, copy),
          copy ? hereNow(copy, book, page) : h('p', { class: 'status' }, stateMark('absent', 'Not on your cluster yet')))),
      h('div', { class: 'reading' },
        copy && trouble(copy, env),
        copy && release(book, copy, page),
        picture(app?.picture, book.title),
        copy && granted(copy, book, page),
        app ? adding(book, page) : h('section', {}, h('h2', {}, 'In the apps repository'),
          shelfProblem(shelf, env.repository) ?? h('p', {}, shelf.waiting ? 'Asking GitHub about it…' : 'It isn\'t there any more. What runs here is the release your cluster already has.')),
        app && maker(book, page))),
  ];
}

function copies(book, copy) {
  return h('nav', { class: 'tabs', 'aria-label': 'Copies' }, book.copies.map((each) =>
    h('a', { href: `#/${book.name}/${each.name}`, 'aria-current': each === copy && 'true' },
      each.name, each.health.state !== 'running' && stateMark(each.health.state, ''))));
}

function hereNow(copy, book, page) {
  const [first, ...more] = copy.webs;
  return [
    h('p', { class: 'status' }, stateMark(copy.health.state), h('span', { class: 'number' }, copy.version),
      book.shelf?.version === copy.version ? h('span', { class: 'aside' }, 'the newest release') : updateMark(copy, book.shelf)),
    first ? h('p', { class: 'ways' }, openButton(first, page), more.map((web) => openButton(web, page, `Open ${web.name}`, 'button quiet')))
      : h('p', { class: 'aside' }, 'It has no page of its own.'),
    copy.usedBy.length > 0 && h('p', { class: 'aside' }, 'Used by ', ...copy.usedBy.flatMap((name, index) => [index ? ', ' : '', h('a', { href: page.linkTo(name) }, name)]), '.'),
  ];
}

function trouble(copy, env) {
  const { state, says, detail, look } = copy.health;
  if (state === 'running') return null;
  return h('section', { class: `box box-${state}` },
    h('h2', {}, says),
    detail && h('p', {}, h('span', { class: 'unseen' }, 'The cluster says: '), h('q', {}, detail)),
    look && ['trouble', 'waiting', 'idle'].includes(state) && command(`kubectl --kubeconfig ~/.kube/jarvis-${env.env || '<env>'}.yaml ${look}`, 'Where to look'));
}

function command(text, label) {
  return h('div', { class: 'command' }, h('code', { tabindex: 0 }, text), copyButton(() => text, `Copy: ${label}`));
}

/** A button that copies, says so, and says how to go on where the browser won't let it. */
function copyButton(text, label, words = 'Copy') {
  const button = h('button', { type: 'button', 'aria-label': label, onclick: async () => {
    let done = true;
    try {
      await navigator.clipboard.writeText(text());
    } catch {
      done = false;
    }
    button.textContent = done ? 'Copied' : 'Select it and copy';
    button.setAttribute('aria-label', button.textContent);
    button.dispatchEvent(new CustomEvent('copied', { bubbles: true, detail: done }));
    setTimeout(() => { button.textContent = words; button.setAttribute('aria-label', label); }, 2500);
  } }, words);
  return button;
}

const row = ({ does, means, risk }, answer) => h('li', { class: risk ? 'ask risk' : 'ask' }, h('div', {}, h('h3', {}, does), h('p', {}, means)), h('div', { class: 'answer' }, answer));

/** Grants to choose one from, as code. */
const either = (lines) => lines.map((line, index) => [index ? ' or ' : '', h('code', {}, line)]);

/** What a running app may do here: each ask of its file beside what this env gave it. */
function granted(copy, book, page) {
  if (!copy.spec) return h('section', {}, h('h2', {}, 'What it may do'), h('p', {}, 'Its app file hasn\'t reached the cluster yet.'));
  const asks = asksOf(copy.spec);
  const { env } = page;
  const yes = (words) => h('span', { class: 'yes' }, words);
  const no = (words) => h('span', { class: 'no' }, words);
  const shut = (grant) => [no('Asked, not allowed'), h('span', { class: 'aside' }, 'To allow it, add ', h('code', {}, grant), ' to its grants.')];
  const answer = ({ id }) => {
    const [kind, name] = id.split(' ');
    if (kind === 'internet' || kind === 'lan') return copy.granted[kind] ? yes('Allowed') : shut(kind === 'lan' ? 'lan-all' : kind);
    if (kind === 'gpu') {
      if (!copy.granted.gpu) return shut('gpu');
      const [card] = copy.cards;
      return card ? yes(`Has ${card.name} on ${card.node}`) : no('Allowed, but it holds no card now');
    }
    if (kind === 'need') {
      const given = copy.granted.needs.find((each) => each.need === name);
      const from = given?.from.split(':')[0];
      return given ? yes(['From ', env.apps.some((each) => each.name === from) ? h('a', { href: page.linkTo(from) }, from) : from]) : [no('Nothing gives it one'), unmet(name)];
    }
    if (kind === 'port') {
      const lan = copy.granted.ports.find((each) => each.name === name);
      const users = env.apps.filter((other) => other.granted.needs.some((need) => need.from === `${copy.name}:${name}`)).map((other) => other.name);
      return lan ? yes(`On your network at ${copy.name}.${env.domain}:${lan.number}`) : users.length ? yes(`Used by ${users.join(', ')}`) : no('Nobody uses it');
    }
    if (kind === 'volume') {
      if (!asks.volumes.find((each) => each.name === name).backup) return null;
      return copy.backups[name] ? yes(`Backed up ${since(copy.backups[name], env.at)}`) : no('No backup seen yet');
    }
    if (kind === 'size') {
      if (!copy.size) return null;
      if (!holds(copy.size, asks.size)) return no(`Only ${inSize(copy.size)}`);
      return yes(holds(asks.size, copy.size) ? 'Allowed' : `Up to ${inSize(copy.size)}`);
    }
    return copy.granted.risky.includes(id) ? yes('Allowed') : shut(id);
  };
  const unmet = (need) => {
    const lines = offers(need, book.shelf ?? { name: copy.folder, readme: '' }, env, page.shelf.apps).map((from) => `provide ${need} ${from}`);
    return lines.length > 0 && h('span', { class: 'aside' }, 'To give it one, add ', either(lines), ' to its grants.');
  };
  const rows = inWords(asks, book.shelf?.extras);
  return h('section', {}, h('h2', {}, 'What it may do'),
    rows.length > 0 && h('ul', { class: 'asks' }, rows.map((each) => row(each, answer(each)))),
    h('p', { class: 'aside' }, staysShut(asks)));
}

/** How a running app gets the newest release: core refuses the entry until everything here is done. */
function release(book, copy, page) {
  const app = book.shelf;
  if (!app?.version || !app.spec || !copy.spec || !copy.version || !newer(app.version, copy.version)) return null;
  const { add, drop, others, size, floor, secrets, plain, clash, may } = move(copy, app, page.env, page.shelf.apps);
  if (clash) {
    return h('section', { class: 'box' }, h('h2', {}, `${app.version} is out`),
      h('p', {}, `${copy.version} runs here, and can't move while another app has ${clash}: the new release has a page by that name.`));
  }
  const lines = (each) => each.map((line) => `- ${line}`).join('\n');
  const todo = [
    { says: ['In its entry in ', file(page), ', change the version'], run: `version: ${app.version}` },
    add.length && { says: 'It can\'t start without these now. Add them under its grants, if you trust it with them', run: lines(add) },
    drop.length && { says: 'It has stopped asking for these. Take out the lines of its grants that start so', run: lines(drop) },
    plain && { says: ['It has stopped being a chart, which is what takes settings. If its entry has ', h('code', {}, 'values'), ', take them out'] },
    size && { says: 'It needs more room. Set this in its entry, or more', run: dump({ resources: size }, { flowLevel: 1 }).trim() },
    floor && { says: `It needs a bigger graphics card. If its gpu grant names a size, make that ${floor}` },
    ...others.map((other) => ({ says: `It no longer serves what ${other.app} uses. Take this out of ${other.app}'s grants`, run: lines([other.grant]) })),
    ...arrive(page.env, secrets),
  ].filter(Boolean);
  return h('section', { class: 'box' }, h('h2', {}, `${app.version} is out`),
    h('p', {}, `${copy.version} runs here. To move it:`), stepList(todo),
    may.length > 0 && [h('p', {}, 'The new release would also like to do this. Each stays shut until you add its line to the grants too:'),
      h('ul', { class: 'plain-list' }, may.map(({ does, means, grants }) => h('li', {}, h('strong', {}, does), ` ${means} `, grants.length ? either(grants.map((grant) => `- ${grant}`)) : 'Nothing here is known to offer one yet.')))]);
}

const stepList = (all) => h('ol', { class: 'steps' }, all.map(({ says, run }) => h('li', {}, h('p', {}, says), run && command(run, 'this step'))));

/** The env's values/apps.yaml, as a link where its repository is one this page can point into. */
function file({ env, sample }) {
  if (!env.file) return h('code', {}, 'envs/<env>/values/apps.yaml');
  const { path, repository, branch } = env.file;
  return repository?.host === 'github.com' && !sample ? h('a', { href: `${repository.url}/blob/${branch}/${path}`, target: '_blank', rel: 'noreferrer' }, path) : h('code', {}, path);
}

/** The adding: each ask beside your answer, and the entry those answers make. */
function adding(book, page) {
  const { env, shelf } = page;
  const app = book.shelf;
  const again = book.copies.length > 0;
  const wrap = (title, ...body) => (again ? folded(page, `${book.name} copy`, title, () => body) : h('section', {}, h('h2', {}, title), ...body));
  const ready = fit(app, env, shelf.apps);
  if (app.lost) return wrap('Add it to your cluster', h('p', {}, 'GitHub didn\'t send all of its files just now. Look again, below.'));
  if (!app.spec || !app.version) {
    return again ? null : wrap('Add it to your cluster', h('p', {}, app.spec ? 'Its maker hasn\'t released it yet, and your cluster runs releases only.' : 'Its app file can\'t be read, so your cluster couldn\'t run it either.'));
  }
  const answers = page.answersFor(book.name);
  let choices = choose(app, env, shelf.apps, answers);
  const asks = asksFrom(app, choices.start);
  const { fit: big, free } = cardsFor(asks, env);
  const checks = [];
  const wrongs = [];
  const slip = h('pre', { tabindex: 0, 'aria-label': 'The entry' });
  const stamp = h('div', { class: 'stamp', 'aria-hidden': 'true' });
  const write = () => {
    choices = choose(app, env, shelf.apps, answers);
    // Once the cluster has an app by this name, the answers behind it have done their work.
    if (!nameProblem(choices.key, app, env)) answers.wrote = choices.key;
    for (const check of checks) check();
    copyEntry.disabled = wrongs.some((line) => line.textContent);
    slip.replaceChildren(h('span', { class: 'dim' }, 'apps:\n  …\n'), entryText(app, choices).replace(/\n$/, ''));
    stamp.classList.remove('stamped');
  };
  /** A line under a control that says what's wrong with it, or nothing. While a refused one stands, the entry isn't for copying. */
  const problem = (says, refused = false) => {
    const line = h('p', { class: 'wrong', role: 'alert' });
    checks.push(() => { const now = says(); if (line.textContent !== now) line.textContent = now; });
    if (refused) wrongs.push(line);
    return line;
  };
  const copyEntry = copyButton(() => entryText(app, choices), 'Copy the entry', 'Copy the entry');
  const toggle = (label, key, on, set) => h('label', { class: 'switch' },
    h('input', { type: 'checkbox', role: 'switch', 'data-key': key, checked: on, onchange: (event) => { set(event.target.checked); write(); } }), h('span', {}, label));

  const needAnswer = (need) => {
    const all = candidates(need, app, env, shelf.apps);
    const likely = all.filter((each) => each.likely);
    const rest = all.filter((each) => !each.likely);
    const name = (source) => source.split(':')[0];
    const option = (each) => h('option', { value: each.from }, each.from.replace(':', ', its '));
    const about = h('p', { class: 'aside' });
    checks.push(() => {
      const { why = '', state = '' } = all.find((each) => each.from === choices.needs[need]) ?? {};
      const front = !choices.needs[need] && !all.some((each) => each.suggest) && all.find((each) => each.passes.length);
      about.textContent = front ? `${name(front.from)} passes on what ${name(front.passes[0])} serves. This app's maker doesn't say which of the two to ask, so pick one.`
        : [why && `${why.charAt(0).toUpperCase()}${why.slice(1)}.`, state && state !== 'running' && 'It isn\'t well just now.'].filter(Boolean).join(' ');
    });
    const at = { protocol: 'TCP', ...answers.devices?.[need] };
    const byDevice = () => answers.needs?.[need] === 'device';
    const device = h('div', { class: 'device', hidden: !byDevice() });
    const set = (value) => { answers.needs = { ...answers.needs, [need]: value }; answers.devices = { ...answers.devices, [need]: at }; device.hidden = !byDevice(); write(); };
    const field = (key, label, props) => h('label', {}, label, h('input', { ...props, 'data-key': `${need} ${key}`, value: at[key] ?? '', oninput: (event) => { at[key] = event.target.value.trim(); set('device'); } }));
    const protocol = h('select', { 'data-key': `${need} kind`, onchange: (event) => { at.protocol = event.target.value; set('device'); } }, h('option', {}, 'TCP'), h('option', {}, 'UDP'));
    protocol.value = at.protocol;
    device.append(field('address', 'Address', { inputmode: 'decimal', placeholder: '192.168.1.20' }), field('port', 'Port', { inputmode: 'numeric', placeholder: '5432' }), h('label', {}, 'Kind', protocol));
    const select = h('select', { 'aria-label': `Where “${need}” comes from`, 'data-key': `need ${need}`, onchange: (event) => set(event.target.value) },
    likely.length > 0 && h('optgroup', { label: 'Likely' }, likely.map(option)),
    h('option', { value: '' }, 'Nothing for now'),
    rest.length > 0 && h('optgroup', { label: likely.length ? 'Also here' : 'Here, if you know it fits' }, rest.map(option)),
    h('option', { value: 'device' }, 'A device on your network'));
    select.value = byDevice() ? 'device' : choices.needs[need];
    const first = missingProvider(need, app, env, shelf.apps);
    return [select, about, device,
      problem(() => (byDevice() && !deviceSource(at) ? 'Give it the device\'s address and port.' : '')),
      problem(() => (byDevice() && deviceSource(at) && !env.lan ? 'Your file needs lan_cidrs set too: jarvis validate says so if it isn\'t.' : '')),
      !likely.length && h('p', { class: 'aside' }, first ? [h('a', { href: page.linkTo(first.folder), onclick: () => Object.assign(page.answersFor(first.folder), { start: first.name, key: first.name === first.folder ? undefined : first.name }) }, page.titleOf(first.folder)),
        ` offers one${first.name === first.folder ? '' : `, as a copy named ${first.name}`}. Add it first, then come back.`] : 'Nothing here is known to offer one. It starts without it.')];
  };
  const answer = ({ id }) => {
    const [kind, name] = id.split(' ');
    if (kind === 'internet') return toggle('Allow', id, choices.internet, (on) => { answers.internet = on; });
    if (kind === 'lan') {
      return [toggle('Allow', id, choices.lan, (on) => { answers.lan = on; }),
        problem(() => (choices.lan && !env.lan ? 'Your file needs lan_cidrs set too: jarvis validate says so if it isn\'t.' : ''))];
    }
    if (kind === 'need') return needAnswer(name);
    if (kind === 'gpu') {
      const select = h('select', { 'aria-label': 'Which graphics card', 'data-key': id, onchange: (event) => { answers.gpu = event.target.value; write(); } },
        h('option', { value: '' }, 'Any card that fits'),
        big.map((card) => h('option', { value: card.node }, `${cardSize(card)} on ${card.node}, ${card.heldBy ? `${card.heldBy} has it` : card.keptFor ? `kept for ${card.keptFor}` : 'free'}`)));
      select.value = choices.gpu;
      const lacks = big.length ? 'None is free, so it would wait until one is.'
        : env.cards.length ? 'No card here is big enough.' : 'Your cluster knows of no card. Its feature gpu makes one known.';
      return [big.length > 0 ? select : h('span', { class: 'fixed' }, 'It can\'t start without one'), !free.length && h('p', { class: 'wrong' }, lacks)];
    }
    if (kind === 'port') {
      const set = (change) => { answers.ports = { ...answers.ports, [name]: { ...choices.ports[name], ...change } }; };
      return [h('div', { class: 'port' }, toggle('On your network, at', id, choices.ports[name].on, (on) => set({ on })),
        h('input', { type: 'number', min: 1, max: 65535, 'data-key': `${id} number`, value: choices.ports[name].number, 'aria-label': `Number for “${name}” on your network`, oninput: (event) => { set({ number: event.target.valueAsNumber }); write(); } })),
      problem(() => (choices.ports[name].on ? numberProblem(app, choices, name, env) : ''), true)];
    }
    if (kind === 'volume' || kind === 'size') return null;
    return h('span', { class: 'fixed' }, 'It can\'t start without this');
  };

  const rows = inWords(asks, app.extras);
  const examples = starts(app);
  const from = h('select', { 'data-key': 'start', onchange: (event) => {
    // An example's own name goes when it does; one somebody typed stays.
    if (examples.some((each) => each.name === answers.key)) delete answers.key;
    answers.start = event.target.value;
    page.draw();
  } },
  examples.map((each) => h('option', { value: each.name }, each.name)), h('option', { value: '' }, 'None: just what it asks for'));
  from.value = choices.start;
  const where = page.sample ? null : env.file?.repository;
  const body = h('div', { class: 'adding' },
    h('div', {},
      !ready.ready && h('p', { class: 'notice' }, h('strong', {}, `${ready.says}.`), ' You can write its entry now all the same.'),
      examples.length > 0 && h('div', {}, h('label', { class: 'naming' }, examples.length > 1 ? 'Start from one of its maker\'s examples' : 'Start from its maker\'s example', from),
        hasGap(app, choices.start) && h('p', { class: 'wrong' }, 'Fill in the parts in <angle brackets> yourself.')),
      (again || choices.key !== app.name) && h('label', { class: 'naming' }, 'Name this copy',
        h('input', { value: choices.key, 'data-key': 'name', spellcheck: 'false', autocapitalize: 'none', autocomplete: 'off', oninput: (event) => { answers.key = event.target.value.trim(); write(); } }),
        problem(() => nameProblem(choices.key, app, env), true)),
      rows.length > 0 && h('ul', { class: 'asks' }, rows.map((each) => row(each, answer(each)))),
      h('p', { class: 'aside' }, staysShut(asks))),
    h('div', { class: 'slip-side' },
      h('div', { class: 'slip' }, h('p', { class: 'slip-head' }, env.file?.path ?? 'values/apps.yaml'), slip, stamp),
      h('div', { class: 'ways' }, copyEntry,
        where?.host === 'github.com' && h('a', { class: 'button quiet', href: `${where.url}/blob/${env.file.branch}/${env.file.path}`, target: '_blank', rel: 'noreferrer' }, 'Open the file'))));
  body.addEventListener('copied', ({ detail, target }) => {
    if (!detail || !target.closest('.slip-side')) return;
    stamp.textContent = `Copied ${new Date().toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
    stamp.classList.add('stamped');
  });
  write();
  return wrap(again ? 'Add another copy' : 'Add it to your cluster',
    h('p', {}, again ? 'It gets a space, web address and backups of its own. Allow what this one may do, then copy its entry.'
      : rows.length ? 'It gets nothing you don\'t allow. Go through what it asks for, then copy the entry this makes.' : 'It asks for nothing. Copy its entry.'),
    body,
    h('h3', { class: 'then' }, 'Then'),
    stepList(steps(app, env).map((step) => (step.file ? { says: [step.says, ' ', h('code', {}, 'apps:'), ' in ', file(page)] } : step))));
}

/** A part of the page that opens, stays open when the page is drawn again, and is only made once it's open. */
function folded(page, key, title, make) {
  const details = h('details', { class: 'another', open: page.open.has(key) }, h('summary', {}, h('h2', {}, title)));
  const fill = () => { if (details.open && details.children.length === 1) details.append(...make()); };
  details.addEventListener('toggle', () => { page.open[details.open ? 'add' : 'delete'](key); fill(); });
  fill();
  return details;
}

function maker({ shelf: app }, page) {
  return app.readme && folded(page, `${app.name} notes`, 'Its maker\'s notes', () => {
    try {
      return [h('div', { class: 'readme' }, markdown(app.readme, app.url))];
    } catch {
      return [h('pre', { class: 'readme' }, app.readme)];
    }
  });
}
