/** One app's page: what it is, what it may do, how it is here, and how to add it. */

import { ago } from './cluster.js';
import { cover } from './cover.js';
import { h } from './dom.js';
import { asksOf, candidates, cardsFor, cardSize, choose, entryText, example, fit, inWords, missingProvider, nameProblem, newAsks, numberProblem, staysShut, steps } from './entry.js';
import { openButton, shelfProblem, stateMark } from './home.js';
import { markdown } from './readme.js';
import { newer } from './shelf.js';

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
          book.about && h('p', { class: 'aside' }, book.about),
          book.copies.length > 1 && copies(book, copy),
          copy ? hereNow(copy, book, page) : h('p', { class: 'status' }, stateMark('absent', 'Not on your cluster yet')))),
      h('div', { class: 'reading' },
        copy && trouble(copy, env),
        copy && granted(copy, book, page),
        copy && release(book, copy, page),
        app ? adding(book, page) : h('section', {}, h('h2', {}, 'In the apps repository'),
          shelfProblem(shelf, env.repository) ?? h('p', {}, shelf.waiting ? 'Asking GitHub about it…' : 'It isn\'t there any more. What runs here is the release your cluster already has.')),
        app && maker(book))),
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
      book.shelf?.version === copy.version && h('span', { class: 'aside' }, 'the newest release')),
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
    // cluster-read reports no ResourceQuota, so the cap an env sets can't be shown.
    if (kind === 'size') return h('span', { class: 'aside' }, 'The limit set here isn\'t shown to this page');
    return copy.granted.risky.includes(id) ? yes('Allowed') : shut(id);
  };
  const unmet = (need) => {
    const [first] = candidates(need, book.shelf ?? { name: copy.folder, readme: '' }, env, page.shelf.apps).filter((each) => each.suggest && each.from.split(':')[0] !== copy.name);
    return first && h('span', { class: 'aside' }, `${page.titleOf(first.from.split(':')[0])} could: add `, h('code', {}, `provide ${need} ${first.from}`), ' to its grants.');
  };
  const rows = inWords(asks);
  return h('section', {}, h('h2', {}, 'What it may do'),
    rows.length > 0 && h('ul', { class: 'asks' }, rows.map((each) => row(each, answer(each)))),
    h('p', { class: 'aside' }, staysShut(asks)));
}

function release(book, copy, page) {
  const latest = book.shelf?.version;
  if (!latest || !copy.version || !newer(latest, copy.version)) return null;
  const more = copy.spec && book.shelf.spec ? newAsks(copy.spec, book.shelf.spec) : [];
  return h('section', { class: 'box' }, h('h2', {}, `${latest} is out`),
    h('p', {}, `${copy.version} runs here. To move it, change the version in its entry in `, file(page), '.'),
    command(`version: ${latest}`, 'the new version line'),
    more.length > 0 && [h('p', {}, 'The new release also asks to:'), h('ul', { class: 'plain-list' }, more.map((each) => h('li', {}, h('strong', {}, each.does), ` ${each.means}`))),
      h('p', { class: 'aside' }, 'Each stays shut until you allow it there too.')]);
}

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
  const wrap = (title, ...body) => (again
    ? h('details', { class: 'another' }, h('summary', {}, h('h2', {}, title)), ...body)
    : h('section', {}, h('h2', {}, title), ...body));
  const ready = fit(app, env, shelf.apps);
  if (!app.spec || !app.version) {
    return again ? null : wrap('Add it to your cluster', h('p', {}, app.spec ? 'Its maker hasn\'t released it yet, and your cluster runs releases only.' : 'Its app file can\'t be read, so your cluster couldn\'t run it either.'));
  }
  const asks = asksOf(app.spec);
  const choices = choose(app, env, shelf.apps);
  const { fit: big, free } = cardsFor(asks, env);
  const checks = [];
  const slip = h('pre', { tabindex: 0, 'aria-label': 'The entry' });
  const stamp = h('div', { class: 'stamp', 'aria-hidden': 'true' });
  const write = () => {
    for (const check of checks) check();
    slip.replaceChildren(h('span', { class: 'dim' }, 'apps:\n  …\n'), entryText(app, choices).replace(/\n$/, ''));
    stamp.classList.remove('stamped');
  };
  /** A line under a control that says what's wrong with it, or nothing. */
  const problem = (says) => {
    const line = h('p', { class: 'wrong', role: 'alert' });
    checks.push(() => { const now = says(); if (line.textContent !== now) line.textContent = now; });
    return line;
  };
  const toggle = (label, on, set) => h('label', { class: 'switch' }, h('input', { type: 'checkbox', role: 'switch', checked: on, onchange: (event) => { set(event.target.checked); write(); } }), h('span', {}, label));

  const needAnswer = (need) => {
    const all = candidates(need, app, env, shelf.apps);
    const likely = all.filter((each) => each.suggest);
    const rest = all.filter((each) => !each.suggest);
    const option = (each) => h('option', { value: each.from }, each.from.replace(':', ', its '));
    const about = h('p', { class: 'aside' });
    checks.push(() => {
      const { why = '', state = '' } = all.find((each) => each.from === choices.needs[need]) ?? {};
      about.textContent = [why && `${why.charAt(0).toUpperCase()}${why.slice(1)}.`, state && state !== 'running' && 'It isn\'t well just now.'].filter(Boolean).join(' ');
    });
    const device = h('div', { class: 'device', hidden: true });
    const at = { address: '', port: '', protocol: 'TCP' };
    const field = (key, label, props) => h('label', {}, label, h('input', { ...props, oninput: (event) => { at[key] = event.target.value.trim(); set(); } }));
    const good = () => /^(\d{1,3}\.){3}\d{1,3}$/.test(at.address) && at.address.split('.').every((part) => Number(part) < 256) && /^\d+$/.test(at.port) && Number(at.port) > 0 && Number(at.port) < 65536;
    const set = () => { choices.needs[need] = device.hidden || !good() ? '' : `${at.address}/32 ${Number(at.port)}/${at.protocol}`; write(); };
    device.append(field('address', 'Address', { inputmode: 'decimal', placeholder: '192.168.1.20' }), field('port', 'Port', { inputmode: 'numeric', placeholder: '5432' }),
      h('label', {}, 'Kind', h('select', { onchange: (event) => { at.protocol = event.target.value; set(); } }, h('option', {}, 'TCP'), h('option', {}, 'UDP'))));
    const select = h('select', { 'aria-label': `Where “${need}” comes from`, onchange: (event) => {
      device.hidden = event.target.value !== 'device';
      if (device.hidden) { choices.needs[need] = event.target.value; write(); } else set();
    } },
    likely.length > 0 && h('optgroup', { label: 'Likely' }, likely.map(option)),
    h('option', { value: '' }, 'Nothing for now'),
    rest.length > 0 && h('optgroup', { label: likely.length ? 'Also here' : 'Here, if you know it fits' }, rest.map(option)),
    h('option', { value: 'device' }, 'A device on your network'));
    select.value = choices.needs[need];
    const first = missingProvider(need, app, env, shelf.apps);
    return [select, about, device,
      problem(() => (device.hidden || good() ? '' : 'Give it the device\'s address and port.')),
      problem(() => (!device.hidden && good() && !env.lan ? 'Your file needs lan_cidrs set too: jarvis validate says so if it isn\'t.' : '')),
      !likely.length && h('p', { class: 'aside' }, first ? [h('a', { href: page.linkTo(first) }, page.titleOf(first)), ' offers one. Add it first, then come back.'] : 'Nothing here is known to offer one. It starts without it.')];
  };
  const answer = ({ id }) => {
    const [kind, name] = id.split(' ');
    if (kind === 'internet') return toggle('Allow', choices.internet, (on) => { choices.internet = on; });
    if (kind === 'lan') {
      return [toggle('Allow', choices.lan, (on) => { choices.lan = on; }),
        problem(() => (choices.lan && !env.lan ? 'Your file needs lan_cidrs set too: jarvis validate says so if it isn\'t.' : ''))];
    }
    if (kind === 'need') return needAnswer(name);
    if (kind === 'gpu') {
      const select = h('select', { 'aria-label': 'Which graphics card', onchange: (event) => { choices.gpu = event.target.value; write(); } },
        h('option', { value: '' }, 'Any card that fits'),
        big.map((card) => h('option', { value: card.node }, `${cardSize(card)} on ${card.node}, ${card.heldBy ? `${card.heldBy} has it` : card.keptFor ? `kept for ${card.keptFor}` : 'free'}`)));
      select.value = choices.gpu;
      const lacks = big.length ? 'None is free, so it would wait until one is.'
        : env.cards.length ? 'No card here is big enough.' : 'Your cluster knows of no card. Its feature gpu makes one known.';
      return [big.length > 0 ? select : h('span', { class: 'fixed' }, 'It can\'t start without one'), !free.length && h('p', { class: 'wrong' }, lacks)];
    }
    if (kind === 'port') {
      const port = choices.ports[name];
      return [h('div', { class: 'port' }, toggle('On your network, at', port.on, (on) => { port.on = on; }),
        h('input', { type: 'number', min: 1, max: 65535, value: port.number, 'aria-label': `Number for “${name}” on your network`, oninput: (event) => { port.number = event.target.valueAsNumber; write(); } })),
      problem(() => (port.on ? numberProblem(app, choices, name, env) : ''))];
    }
    if (kind === 'volume' || kind === 'size') return null;
    return h('span', { class: 'fixed' }, 'It can\'t start without this');
  };

  const rows = inWords(asks);
  const settings = asks.chart && example(app.readme, app.name).values;
  const where = page.sample ? null : env.file?.repository;
  const body = h('div', { class: 'adding' },
    h('div', {},
      !ready.ready && h('p', { class: 'notice' }, h('strong', {}, `${ready.says}.`), ' You can write its entry now all the same.'),
      again && h('label', { class: 'naming' }, 'Name this copy',
        h('input', { value: choices.key, spellcheck: 'false', autocapitalize: 'none', autocomplete: 'off', oninput: (event) => { choices.key = event.target.value.trim(); write(); } }),
        problem(() => nameProblem(choices.key, app, env))),
      rows.length > 0 && h('ul', { class: 'asks' }, rows.map((each) => row(each, answer(each)))),
      h('p', { class: 'aside' }, staysShut(asks))),
    h('div', { class: 'slip-side' },
      h('div', { class: 'slip' }, h('p', { class: 'slip-head' }, env.file?.path ?? 'values/apps.yaml'), slip, stamp),
      settings && h('div', {}, toggle('With its maker\'s example settings', choices.values, (on) => { choices.values = on; }),
        problem(() => (choices.values && /<[^<>\n]+>/.test(JSON.stringify(settings)) ? 'Fill in the parts in <angle brackets> yourself.' : ''))),
      h('div', { class: 'ways' }, copyButton(() => entryText(app, choices), 'Copy the entry', 'Copy the entry'),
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
    h('ol', { class: 'steps' }, steps(app, env).map((step) => h('li', {}, h('p', {}, step.says, step.file && [' ', h('code', {}, 'apps:'), ' in ', file(page)]), step.run && command(step.run, step.says)))));
}

function maker({ shelf: app }) {
  return app.readme && h('details', { class: 'another' }, h('summary', {}, h('h2', {}, 'Its maker\'s notes')), h('div', { class: 'readme' }, markdown(app.readme, app.url)));
}
