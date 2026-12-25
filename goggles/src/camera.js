// camera.js: the phone's back camera, and what to say when there is none.
const AWAY = 60_000;                      // ms hidden after which the camera is let go

/**
 * Opens the camera into `video`. Resolves to a camera, or throws an Error whose `why` is one of these; onLost gets the same
 * when the camera goes later and can't be had back:
 *   'untrusted'   the page isn't on https (or the browser hides cameras from it)
 *   'refused'     the person or the phone's settings said no
 *   'none'        there is no camera
 *   'busy'        something else has it, or it failed
 */
export async function openCamera(video, onLost) {
  // on a page a browser doesn't trust, mediaDevices isn't there at all
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no secure context'), { why: 'untrusted' });
  let stream = null, closed = false, asking = null;
  const ask = () => (asking ??= open().finally(() => { asking = null; }));
  const open = async () => {
    try {
      stream?.getTracks().forEach((t) => t.stop());
      // the sharpest picture both phones give at 30 a second, uncut: a small code across the room needs every pixel
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 }, resizeMode: { ideal: 'none' } } });
    } catch (e) {
      throw Object.assign(e, { why: { NotAllowedError: 'refused', SecurityError: 'untrusted', NotFoundError: 'none', OverconstrainedError: 'none' }[e.name] || 'busy' });
    }
    if (closed) { stream.getTracks().forEach((t) => t.stop()); stream = null; return; }
    video.srcObject = stream;
    stream.getVideoTracks()[0].onended = () => { if (!document.hidden) ask().catch(onLost); };
    await video.play().catch(() => {});
  };
  await ask();

  // a page left behind another lets go of the camera. iOS mutes it at once and may not give it back: ask again if it stays dark
  let timer = 0;
  const back = () => {
    clearTimeout(timer);
    if (!stream) return;
    if (document.hidden) { timer = setTimeout(() => stream?.getTracks().forEach((t) => t.stop()), AWAY); return; }
    if (stream.getVideoTracks()[0].readyState === 'ended') return void ask().catch(onLost);
    video.play().catch(() => {});
    timer = setTimeout(() => { const t = stream?.getVideoTracks()[0]; if (t && (t.readyState === 'ended' || t.muted)) ask().catch(onLost); }, 1500);
  };
  document.addEventListener('visibilitychange', back);

  // the browser says when a new picture is there; where it can't, or stops saying so, its clock does
  let fresh = false, heard = 0, time = -1;
  const tell = () => { fresh = true; heard = performance.now(); if (stream) video.requestVideoFrameCallback(tell); };
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(tell);
  return {
    el: video,
    /** Is there a picture not seen yet? */
    fresh() {
      if (video.readyState < 2 || !video.videoWidth) return false;
      if (!fresh && performance.now() - heard > 500 && video.currentTime !== time) fresh = true;
      if (!fresh) return false;
      fresh = false; time = video.currentTime;
      return true;
    },
    size: () => [video.videoWidth, video.videoHeight],
    close() { closed = true; clearTimeout(timer); document.removeEventListener('visibilitychange', back); stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; },
  };
}
