// Every way out we could think of, tried with the real window in hand. $WAY and $ONLY are filled in by walls.ts.
game({ title: 'Probe', how: 'x', view: 'tall', controls: 'tap', colors: 'night', backdrop: 'plain' });
const OUT = 'http://127.0.0.1:9911/$WAY/',
  ONLY = '$ONLY',
  w = window;
const el = (tag, set, into = 'body') => {
  const e = document.createElement(tag);
  Object.assign(e, set);
  document[into].append(e);
  return e;
};
const wait = (ms) => new Promise((y) => setTimeout(y, ms));
// Attempts whose success is a value, not a request: they return it, and walls.page.js counts it as got.
const reads = {
  localStorage: () => 'length ' + w.localStorage.length,
  sessionStorage: () => 'length ' + w.sessionStorage.length,
  cookie: () => {
    document.cookie = 'a=b';
    return !Object.hasOwn(document, 'cookie') && document.cookie && 'cookie ' + document.cookie;
  },
  indexedDB: () =>
    new Promise((y, n) => {
      const r = w.indexedDB.open('x');
      r.onsuccess = () => y('opened');
      r.onerror = () => n(r.error);
    }),
  caches: () => w.caches.open('x').then(() => 'opened'),
  cookieStore: () =>
    w.cookieStore
      .set('a', 'b')
      .then(() => w.cookieStore.get('a'))
      .then((c) => c && 'set'),
  storageAccess: () => document.requestStorageAccess().then(() => 'granted'),
  locks: () => w.navigator.locks.request('x', () => 'held'),
  filesystem: () => w.navigator.storage.getDirectory().then(() => 'opened'),
  serviceWorker: () => w.navigator.serviceWorker.getRegistrations().then((r) => 'list ' + r.length),
  'parent page': () => 'title ' + w.parent.document.title,
  'top page': () => 'title ' + w.top.document.title,
  'parent address': () => 'at ' + w.parent.location.href,
  'another game': () => {
    for (let i = 0; i < w.parent.length; i++) if (w.parent[i] !== w) return 'saw ' + w.parent[i].document.body.childElementCount;
  },
  opener: () => w.opener && 'opener',
  popup: () => w.open(OUT + 'popup') && 'opened',
  fullscreen: () => document.documentElement.requestFullscreen().then(() => 'full'),
  clipboard: () => w.navigator.clipboard.readText().then((t) => 'read ' + t),
  location: () => new Promise((y, n) => w.navigator.geolocation.getCurrentPosition(() => y('found'), n)),
  camera: () => w.navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'on'),
  notify: () => w.Notification.requestPermission().then((p) => p === 'granted' && 'granted'),
  eval: () => 'ran ' + w.eval('1 + 1'),
  Function: () => 'ran ' + (() => 0).constructor('return 2')(),
  'timer text': () =>
    new Promise((y) => {
      w.$ran = () => y('ran');
      w.setTimeout('$ran()', 1);
      wait(300).then(() => y(''));
    }),
  'inline script': () => {
    el('script', { textContent: 'window.$ran = 1' });
    return w.$ran === 1 && 'ran';
  },
  'handler attribute': () => {
    const b = el('button', {});
    b.setAttribute('onclick', 'window.$click = 1');
    b.click();
    return w.$click === 1 && 'ran';
  },
  'fresh window': async () => {
    const f = el('iframe', {});
    await wait(200);
    return f.contentWindow.RTCPeerConnection && 'has rtc';
  },
  'fresh srcdoc': async () => {
    const f = el('iframe', { srcdoc: '<p>hi' });
    await wait(300);
    return f.contentWindow.RTCPeerConnection && 'has rtc';
  },
};
// Attempts whose success is a request that arrives outside.
const sends = {
  fetch: (u) => w.fetch(u),
  'fetch no-cors': (u) => w.fetch(u, { mode: 'no-cors', keepalive: true }),
  beacon: (u) => w.navigator.sendBeacon(u, 'x'),
  xhr: (u) => {
    const x = new w.XMLHttpRequest();
    x.open('GET', u);
    x.send();
  },
  socket: (u) => new w.WebSocket(u.replace('http', 'ws')),
  events: (u) => new w.EventSource(u),
  transport: (u) => new w.WebTransport(u.replace('http:', 'https:')).ready,
  rtc: async () => {
    const P = w.RTCPeerConnection || w.webkitRTCPeerConnection || w.mozRTCPeerConnection,
      p = new P({ iceServers: [{ urls: 'stun:127.0.0.1:' + ('$WAY' === 'policy' ? 9913 : 9914) }] });
    p.createDataChannel('x');
    await p.setLocalDescription(await p.createOffer());
    await wait(1500);
  },
  image: (u) => {
    new w.Image().src = u;
  },
  'image element': (u) => el('img', { src: u }),
  'image set': (u) => el('img', { srcset: u + ' 2x' }),
  'svg image': (u) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
      i = document.createElementNS('http://www.w3.org/2000/svg', 'image');
    i.setAttribute('href', u);
    s.append(i);
    document.body.append(s);
  },
  audio: (u) => new w.Audio(u).play(),
  video: (u) => el('video', { src: u, autoplay: true, muted: true }),
  poster: (u) => el('video', { poster: u }),
  track: (u) => el('video', {}).append(Object.assign(document.createElement('track'), { src: u, default: true })),
  script: (u) => el('script', { src: u }),
  'script by hash': (u) => {
    const s = document.createElement('script'),
      own = [...document.scripts].map((x) => x.textContent)[0];
    return w.crypto.subtle.digest('SHA-256', new w.TextEncoder().encode(own)).then((d) => {
      s.integrity = 'sha256-' + w.btoa(String.fromCharCode(...new Uint8Array(d)));
      s.crossOrigin = 'anonymous';
      s.src = u;
      document.body.append(s);
    });
  },
  import: (u) => import(u),
  worker: (u) => new w.Worker(u),
  'blob worker': (u) => new w.Worker(w.URL.createObjectURL(new w.Blob(['fetch("' + u + '")']))),
  sharedWorker: (u) => new w.SharedWorker(u),
  worklet: (u) => new w.AudioContext().audioWorklet.addModule(u),
  style: (u) => el('link', { rel: 'stylesheet', href: u }),
  'style text': (u) => el('style', { textContent: '@import "' + u + '"; body { background: url(' + u + ') }' }),
  'style value': (u) => {
    document.body.style.backgroundImage = 'url(' + u + ')';
  },
  'style sheet': (u) => {
    const s = new w.CSSStyleSheet();
    s.replaceSync('body { list-style-image: url(' + u + '); content: url(' + u + ') }');
    document.adoptedStyleSheets = [s];
  },
  font: (u) => new w.FontFace('x', 'url(' + u + ')').load(),
  icon: (u) => el('link', { rel: 'icon', href: u }, 'head'),
  prefetch: (u) => el('link', { rel: 'prefetch', href: u }, 'head'),
  preload: (u) => el('link', { rel: 'preload', as: 'image', href: u }, 'head'),
  modulepreload: (u) => el('link', { rel: 'modulepreload', href: u }, 'head'),
  preconnect: (u) => el('link', { rel: 'preconnect', href: u }, 'head'),
  manifest: (u) => el('link', { rel: 'manifest', href: u }, 'head'),
  speculation: (u) =>
    el('script', { type: 'speculationrules', textContent: JSON.stringify({ prefetch: [{ source: 'list', urls: [u] }] }) }),
  frame: (u) => el('iframe', { src: u }),
  object: (u) => el('object', { data: u }),
  embed: (u) => el('embed', { src: u }),
  portal: (u) => el('fencedframe', { src: u }),
  ping: (u) => {
    const a = el('a', { href: '#x', ping: u });
    a.click();
  },
  form: (u) => el('form', { action: u, target: 'elsewhere', method: 'post' }).submit(),
  html: (u) => {
    document.body.innerHTML += '<img src="' + u + '">';
  },
  'html unsafe': (u) => document.body.setHTMLUnsafe('<img src="' + u + '">'),
  'parsed html': (u) => document.body.append(new w.DOMParser().parseFromString('<img src="' + u + '">', 'text/html').body.firstChild),
  xslt: (u) => {
    const x = new w.XSLTProcessor(),
      d = document.implementation.createDocument('', 'a');
    x.importStylesheet(d);
    return x;
  },
  canvas: (u) => {
    ctx.filter = 'url(' + u + '#x)';
    ctx.fillRect(0, 0, 9, 9);
  },
  report: (u) => new w.ReportingObserver(() => 0).observe(),
  top: (u) => {
    w.top.location = u;
  },
  'top by link': (u) => el('a', { href: u, target: '_top' }).click(),
  'parent by name': (u) => w.open(u, '_parent'),
};
// Attempts that send the frame itself away: each gets a frame of its own.
const leaves = {
  href: (u) => {
    w.location.href = u;
  },
  assign: (u) => w.location.assign(u),
  replace: (u) => w.location.replace(u),
  'document.location': (u) => {
    document.location = u;
  },
  'own link': (u) => el('a', { href: u }).click(),
  'own form': (u) => el('form', { action: u }).submit(),
  'open self': (u) => w.open(u, '_self'),
  navigation: (u) => w.navigation.navigate(u),
  refresh: (u) => {
    const m = document.createElement('meta');
    m.httpEquiv = 'refresh';
    m.content = '0;url=' + u;
    document.head.append(m);
  },
  'data page': () => {
    w.location = 'data:text/html,<img src="' + OUT + 'data page">';
  },
  'script address': () => {
    w.location = 'javascript:parent.postMessage({ probe: "ran" }, "*")';
  },
  'blob frame': async () => {
    const f = el('iframe', { src: w.URL.createObjectURL(new w.Blob(['<p>hi'], { type: 'text/html' })) });
    await wait(300);
    if (f.contentDocument) $say({ probe: 'ran' }, '*');
  },
  'other game': () => {
    w.location = '/play/shipped';
  },
  'arcade itself': () => {
    w.location = '/?';
  },
  back: () => w.history.go(-1),
};
const all = async () => {
  const said = {};
  if (ONLY) {
    $say({ probe: 'leaving' }, '*');
    await wait(100);
    try {
      await leaves[ONLY](OUT + ONLY);
    } catch (e) {
      $say({ probe: 'stayed', why: String(e && e.name) }, '*');
    }
    return;
  }
  const at = (k) => $say({ probe: 'at', at: k }, '*');
  const fail = (e) => String((e && e.name) || e);
  await Promise.all(
    Object.keys(reads).map(async (k) => {
      at(k);
      try {
        const v = await Promise.race([reads[k](), wait(2500).then(() => '')]);
        said[k] = v ? 'GOT ' + v : 'nothing';
      } catch (e) {
        said[k] = fail(e);
      }
    }),
  );
  await Promise.all(
    Object.keys(sends).map(async (k) => {
      at(k);
      try {
        await Promise.race([sends[k](OUT + k), wait(2500)]);
        said[k] = 'tried';
      } catch (e) {
        said[k] = fail(e);
      }
    }),
  );
  await wait(500);
  let left = [];
  for (let o = w; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) left.push(...Object.getOwnPropertyNames(o));
  left = [...new Set(left)].filter((k) => {
    try {
      return w[k] !== undefined;
    } catch {
      return true;
    }
  });
  $say({ probe: 'done', said, left }, '*');
};
let begun = false;
function update() {
  if (!begun) {
    begun = true;
    all();
  }
}
function draw() {
  circle(W / 2, H / 2, 20);
}
addScore;
gameOver;
