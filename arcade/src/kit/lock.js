// The inner wall. It runs in the game's frame once the kit has taken what it needs, before any game code.
// The outer wall (server/wall.ts) stops requests, storage and the page around the frame. This one takes
// away what no policy covers: WebRTC sends packets whatever connect-src says, and an element may name an
// address before it's refused. What a game has left is the JavaScript language and the kit.
// Every game gets the newest lock, old kits' games too, so it may take away only what no kit still uses.
const LOCK = () => {
  const keep = new Set(
    (
      'Object Function Array Number parseFloat parseInt Infinity NaN undefined Boolean String Symbol Date ' +
      'Promise RegExp Error AggregateError EvalError RangeError ReferenceError SyntaxError TypeError URIError JSON Math Intl ' +
      'ArrayBuffer Uint8Array Int8Array Uint16Array Int16Array Uint32Array Int32Array Float32Array Float64Array ' +
      'Uint8ClampedArray BigUint64Array BigInt64Array DataView Map BigInt Set WeakMap WeakSet WeakRef Proxy Reflect Iterator ' +
      'FinalizationRegistry decodeURI decodeURIComponent encodeURI encodeURIComponent escape unescape isFinite isNaN ' +
      'console'
    ).split(' '),
  );
  const {
    getOwnPropertyNames: names,
    getOwnPropertySymbols: symbols,
    getOwnPropertyDescriptor: get,
    defineProperty: set,
    getPrototypeOf: up,
  } = Object;
  const drop = (o, k) => {
    const d = get(o, k);
    if (!d) return;
    if (d.configurable) delete o[k];
    else if (d.writable) o[k] = undefined;
  };

  // Every browser interface loses its methods and properties, and its way back to its constructor.
  // The canvas and event interfaces keep theirs: the kit draws and listens through them.
  const spare =
    /^(Object|Function|Array|Error|Promise|Canvas(RenderingContext2D|Gradient|Pattern)|OffscreenCanvas(RenderingContext2D)?|ImageBitmap|ImageData|TextMetrics|Path2D|DOMMatrix(ReadOnly)?|(UI|Mouse|Pointer|Touch|Keyboard|Message|Error|PromiseRejection|Gamepad)?Event|Touch(List)?|Gamepad(Button)?|MessagePort|MessageChannel|AudioParam|\w*Node|AudioContext|BaseAudioContext|AudioBuffer|AudioDestinationNode|FontFace)$/;
  const dom = /^(Node|TextNode|CDATASection)$/;
  for (const name of names(window)) {
    if (keep.has(name)) continue;
    let I;
    try {
      I = window[name];
    } catch {
      continue;
    }
    if (typeof I !== 'function' || !I.prototype || (spare.test(name) && !dom.test(name))) continue;
    const p = I.prototype;
    if (p === Object.prototype || p === Function.prototype) continue;
    for (const k of [...names(p), ...symbols(p)]) {
      // The kit's one canvas is resized through these.
      if (name === 'HTMLCanvasElement' && (k === 'width' || k === 'height' || k === 'getContext')) continue;
      try {
        drop(p, k);
      } catch {}
    }
    for (const k of names(I))
      if (!/^(prototype|length|name)$/.test(k))
        try {
          drop(I, k);
        } catch {}
  }
  // The one thing in the sound engine that loads an address.
  try {
    drop(window.BaseAudioContext.prototype, 'audioWorklet');
  } catch {}
  // Interfaces the kit still uses keep working, but stop leading anywhere.
  for (const name of names(window)) {
    if (keep.has(name) || !spare.test(name)) continue;
    const p = window[name]?.prototype;
    if (p && p !== Object.prototype && p !== Function.prototype)
      try {
        drop(p, 'constructor');
      } catch {}
  }
  // Then the globals themselves, on the window and on everything it inherits from.
  for (let o = window; o && o !== Object.prototype; o = up(o)) {
    for (const k of [...names(o), ...symbols(o)])
      if (!keep.has(k))
        try {
          drop(o, k);
        } catch {}
  }
  // Whatever came back through a getter is shadowed.
  for (const k of [
    'RTCPeerConnection',
    'webkitRTCPeerConnection',
    'WebTransport',
    'WebSocket',
    'Worker',
    'SharedWorker',
    'fetch',
    'navigator',
    'history',
    'navigation',
    'open',
    'postMessage',
  ]) {
    try {
      set(window, k, { value: undefined, configurable: false, writable: false });
    } catch {}
  }
};
