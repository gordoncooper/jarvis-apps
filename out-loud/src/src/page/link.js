// The line to the server, which comes back by itself. Messages are JSON; sound is 16-bit, straight after the message
// that says what it is.

const SILENCE = 25_000;

export function createLink(onMessage, onLine) {
  let socket = null, up = false, tries = 0, expects = null, greeting = () => ({}), heardAt = 0;
  function connect() {
    socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/talk`);
    socket.binaryType = 'arraybuffer';
    // The server says something every ten seconds. Silence means it's gone without a goodbye.
    const mine = socket, watch = setInterval(() => { if (performance.now() - heardAt > SILENCE) { mine.close(); mine.onclose(); } }, 2000);   // a browser waits a minute for the other side's goodbye
    heardAt = performance.now();
    socket.onopen = () => { tries = 0; link.message({ t: 'hello', ...greeting() }); if (!up) onLine(up = true); };
    socket.onmessage = ({ data }) => {
      heardAt = performance.now();
      if (typeof data !== 'string') { onMessage({ ...expects, pcm: new Int16Array(data) }); expects = null; return; }
      const message = JSON.parse(data);
      if (message.rate) expects = message; else onMessage(message);
    };
    socket.onclose = () => {
      clearInterval(watch);
      if (socket !== mine) return;
      socket = null; expects = null;
      if (up || !tries) onLine(up = false);
      setTimeout(connect, Math.min(2000, 400 * 2 ** tries++) * (0.7 + Math.random() * 0.6));
    };
  }
  const link = {
    start(greet) { greeting = greet; connect(); },
    message(message) { if (socket?.readyState === 1) socket.send(JSON.stringify(message)); },
    sound(pcm) { if (socket?.readyState === 1) socket.send(pcm); },
  };
  return link;
}
