// A bench for one game file: serves it in its real frame, with the real check, for tools/try.mjs and rig.mjs.
//   bun tools/bench.ts <port>        with /?unlocked the kit's lock is left out, for a page whose clock is held from outside
import { readFileSync } from "node:fs";
import { inspect } from "../src/server/inspect.ts";
import { KIT, LOCK } from "../src/server/kit.ts";
import { page } from "../src/server/wall.ts";

const SHELL = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#222;overflow:hidden}iframe{border:0;width:100%;height:100%;display:block}</style><script>
window.said=[];window.peeks=0;window.pilot='';
window.open_=(file,mode,more)=>new Promise((done)=>{document.querySelector('iframe')?.remove();const f=document.createElement('iframe');f.setAttribute('sandbox','allow-scripts');f.allow='autoplay; gamepad';f.src='/play/?file='+encodeURIComponent(file)+(location.search==='?unlocked'?'&unlocked':'')+(pilot&&mode!=='play'?'&pilot='+encodeURIComponent(pilot):'');
 addEventListener('message',function here(e){if(e.source!==f.contentWindow||e.data?.t!=='here')return;removeEventListener('message',here);const c=new MessageChannel();window.port=c.port1;c.port1.onmessage=({data})=>{if(data.t==='peek'){peeks++;data.pic.close();return}if(data.t==='report'){const r=data.reel;if(r){const k=document.createElement('canvas');k.width=r.pic.width;k.height=r.pic.height;k.getContext('2d').drawImage(r.pic,0,0);window.reel={w:r.w,h:r.h,frames:r.frames,cols:r.cols,jpeg:k.toDataURL('image/jpeg',.74)}}done(data.report);return}said.push(data);if(data.t==='ready'||data.t==='broke')done(data)};f.contentWindow.postMessage({arcade:1,mode,muted:false,...more},'*',[c.port2])});document.body.append(f)});
</script><body></body>`;

Bun.serve({
  port: Number(process.argv[2] ?? 8099),
  idleTimeout: 120,
  async fetch(req) {
    const url = new URL(req.url),
      path = url.searchParams.get("file");
    if (url.pathname === "/check") {
      const { problems, settings } = inspect(readFileSync(path!, "utf8"));
      return Response.json({ problems, settings });
    }
    if (url.pathname === "/play/") {
      const own = url.searchParams.get("pilot"),
        seen = inspect(readFileSync(path!, "utf8") + (own ? "\n" + readFileSync(own, "utf8") : ""));
      const made = page({ title: seen.settings.title, view: seen.settings.view, code: seen.guarded, kit: KIT });
      if (!url.searchParams.has("unlocked")) return made;
      return new Response(
        (await made.text()).replace(LOCK, () => "const LOCK=()=>{};"),
        { headers: { "content-type": "text/html" } },
      );
    }
    return new Response(SHELL, { headers: { "content-type": "text/html" } });
  },
});
