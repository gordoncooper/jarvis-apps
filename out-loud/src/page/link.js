// The line to the server, which comes back by itself. Messages are JSON; sound is 16-bit, straight after the message
// that says what it is.

export function createLink(onMessage, onLine) {
  let socket = null, up = false, tries = 0, expects = null, greeting = () => ({}), closed = false;
  function connect() {
    socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/talk`);
    socket.binaryType = 'arraybuffer';
    socket.onopen = () => { tries = 0; link.message({ t: 'hello', ...greeting() }); if (!up) onLine(up = true); };
    socket.onmessage = ({ data }) => {
      if (typeof data !== 'string') { onMessage({ ...expects, pcm: new Int16Array(data) }); expects = null; return; }
      const message = JSON.parse(data);
      if (message.rate) expects = message; else onMessage(message);
    };
    socket.onclose = () => {
      socket = null; expects = null; if (up) onLine(up = false);
      if (!closed) setTimeout(connect, Math.min(8000, 400 * 2 ** tries++) * (0.7 + Math.random() * 0.6));
    };
  }
  const link = {
    start(greet) { greeting = greet; connect(); },
    message(message) { if (socket?.readyState === 1) socket.send(JSON.stringify(message)); },
    sound(pcm) { if (socket?.readyState === 1) socket.send(pcm); },
    close() { closed = true; socket?.close(); },
  };
  return link;
}
