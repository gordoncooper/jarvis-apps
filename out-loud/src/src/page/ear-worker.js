// Beside the page: is each frame speech, and is it only Jarvis's own voice coming back?
import { createEcho, SAME } from './echo.js';
import { createVad } from './vad.js';

let vad, echo = createEcho();
self.onmessage = async ({ data }) => {
  if (data.port) {
    try { const answer = await fetch('vad.bin'); if (!answer.ok) throw new Error(answer.status); vad = createVad(await answer.arrayBuffer()); } catch (error) { self.postMessage({ failed: `vad.bin: ${error.message}` }); return; }
    data.port.onmessage = ({ data: { frame, heard, played } }) => {
      const p = vad.step(frame), pcm = new Int16Array(frame.length);
      for (let i = 0; i < pcm.length; i++) pcm[i] = Math.max(-1, Math.min(1, frame[i])) * 32767;
      self.postMessage({ p, echo: echo.frame(heard, played) >= SAME, level: Math.max(...heard), pcm }, [pcm.buffer]);
    };
    self.postMessage({ ready: true });
  } else if (data.reset) { vad?.reset(); echo = createEcho(); }
};
