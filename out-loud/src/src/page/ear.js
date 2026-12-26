// The microphone, as a stream of frames: { p, echo, level, pcm }, one every 32 ms.

// `attempt`: a browser remembers a script that failed to load, so each try asks for it by another name.
export async function createEar(audio, played, onFrame, onLost, attempt) {
  await audio.audioWorklet.addModule(`ear-worklet.js?${attempt}`);
  const node = new AudioWorkletNode(audio, 'ear', { numberOfInputs: 2, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
  const worker = new Worker('ear-worker.js', { type: 'module' }), line = new MessageChannel();
  await new Promise((resolve, reject) => {
    worker.onerror = reject;
    worker.onmessage = ({ data }) => { if (data.ready) resolve(); else if (data.failed) reject(new Error(data.failed)); else onFrame(data); };
    node.port.postMessage({ port: line.port1 }, [line.port1]);
    worker.postMessage({ port: line.port2 }, [line.port2]);
  });
  played.connect(node, 0, 1);
  node.connect(audio.destination);             // silent, but a node that leads nowhere isn't run
  let source = null, stream = null, opened = 0;
  return {
    // Opens the microphone. True if the browser promises to keep the speaker's sound out of it.
    async open() {
      this.close();
      const mine = opened, how = { channelCount: 1, noiseSuppression: true, autoGainControl: true };
      const ask = echoCancellation => navigator.mediaDevices.getUserMedia({ audio: { ...how, echoCancellation } });
      let clean = true, given;
      try { given = await ask({ exact: 'all' }); } catch (error) {
        if (!['OverconstrainedError', 'TypeError'].includes(error.name)) throw error;
        // Only the sound of calls can be cancelled here, not a page's: Android without a canceller of its own.
        clean = !/Android/.test(navigator.userAgent); given = await ask(true);
      }
      // Closed or opened again in the meantime: this one isn't wanted, and a phone shows that it's on.
      if (mine !== opened) { for (const track of given.getTracks()) track.stop(); return clean; }
      stream = given;
      source = audio.createMediaStreamSource(stream); source.connect(node, 0, 0);
      for (const track of stream.getTracks()) track.onended = onLost;
      worker.postMessage({ reset: true });
      return clean;
    },
    // Anything else that makes sound can stand in for the microphone.
    from(other) { source?.disconnect(); source = other; source.connect(node, 0, 0); },
    close() { opened++; source?.disconnect(); source = null; for (const track of stream?.getTracks() ?? []) { track.onended = null; track.stop(); } stream = null; },
  };
}
