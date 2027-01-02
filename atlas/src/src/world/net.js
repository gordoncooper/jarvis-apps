// world/net.js: what the Network elevation shows, as data and text. Nothing here draws.
//
//   const net = createNet(A, { state, has, edges, pinInfo });
//   net.lensEdges(lens)   → [{ k, ids:[from,…,to], meta }]   paths a lens draws
//   net.describe(id)      → { k, t, made, rows:[[k,v]], cmd }  what any object or path is, and where it was read from
//   net.lensPanel(lens)   → { head, more, sections }          a lens's controls, as blocks (themes/contract.js), and its details: [{ id, t, n, blocks }], n the rows in it
//   net.neighbors(id), net.edgesFor(id), net.colorLegend(mode), net.worth()
// state: { lens, layers, colorBy, dnsEdges }; has(id): is it drawn; edges(): the paths drawn now;
// pinInfo(id): a published-port pin.
//
// Text here says what was read and where, in Kubernetes' own terms. It does not explain products (see data/analyze.js).
import { selMatch, selText, pstr, stamp, purpose } from '../data/analyze.js';
import { up } from '../data/incidents.js';
import { groupBy } from '../core/util.js';

// Path colors say how much risk a path carries. Contained paths (inside the cluster, the platform, and the registries
// its images name) stay cool or muted, with mint for
// routes through a Gateway and apricot for admission webhooks, which see every request they match. Exposure
// runs warm, from yellow (reachable from outside, private ranges) through amber (LoadBalancer ports), orange
// (NodePorts on every node) and pink (host network, as on host-network pods and pins) to red-orange (no egress
// policy at all) and red (public addresses). A path to something broken is red too, and blinks (BAD).
export const BAD='#ff2d55';
export const EK={
 in:{t:'From outside',c:'#ffe14d'},lb:{t:'LoadBalancer ports',c:'#ffc233'},np:{t:'NodePorts, every node',c:'#ff8a1f'},host:{t:'Host network and hostPorts',c:'#ff6fb5'},
 web:{t:'Routes to Services',c:'#3fe0b0'},back:{t:'Service to its pods',c:'#7d8aa0'},reach:{t:'Allowed by NetworkPolicy',c:'#8f9bff'},dnsq:{t:'DNS lookups',c:'#cfd8e6'},
 open:{t:'No egress policy',c:'#ff5a36'},net:{t:'Public addresses, by policy',c:'#ff3b4f'},lan:{t:'Private ranges, by policy',c:'#ffd23f'},pull:{t:'Image registries',c:'#c79a7a'},
 ctl:{t:'Control plane',c:'#aeb8c7'},mesh:{t:'Pod network between nodes',c:'#6f86a6'},fwd:{t:'DNS forwards',c:'#9fe8ff'},
 hook:{t:'Admission webhooks',c:'#e0a060'},vol:{t:'Volume paths',c:'#a2e05c'},
 phys:{t:'Lab cabling',c:'#5b8bd6'}};
// Who made it: whatever names the objects carry, the most frequent first. Only these keep a color of their own.
const MAKER={Kubernetes:0x7d8aa0,Other:0x4b576b},MAKER_C=[0x8f9bff,0x4fd8ff,0xff8a1f,0xdde5f0,0xff6fb5,0x3fe0b0,0xffd23f,0x8fd0a8,0xc98bff];
// Layer presets: the usual questions.
export const PRESET={
 none:{t:'None',d:'No paths: just what runs where',ks:[]},
 risk:{t:'Risks',d:'Only the warm layers: what can reach in from outside, and what can reach the internet or the LAN',ks:['in','lb','np','host','open','net','lan']},
 openings:{t:'Openings',d:'Every way in or out of the cluster, risky or not',ks:['in','lb','np','host','web','open','net','lan','pull','fwd']},
 inside:{t:'Inside',d:'Within the cluster: Services to their pods, what policy allows, DNS lookups, pods to their volumes',ks:['back','reach','dnsq','vol']},
 platform:{t:'Platform',d:'What keeps the cluster running: control plane, webhooks, the pod network, DNS, image registries, cabling',ks:['ctl','hook','mesh','dnsq','fwd','pull','phys']},
 all:{t:'All',d:'Every layer',ks:Object.keys(EK)}};
// the layers Atlas starts with: the Risks preset (what the warm colors mean)
export const START_LAYERS=Object.fromEntries(Object.keys(EK).map(k=>[k,PRESET.risk.ks.includes(k)?1:0]));
export const LENS=[
 {id:'combined',t:'Combined',d:'Everything in one view. Pick the layers, and color by kind, health, policy coverage or who made it.',edges:null},
 {id:'exposure',t:'Exposure',d:'Everything that answers from outside the cluster: on which node, which port, and what is behind it.',edges:['in','lb','np','host','web','back']},
 {id:'reach',t:'Reachability',b:'Reach',d:'Who may reach whom inside the cluster, as far as NetworkPolicies say. A cluster can have other kinds of policy, which Atlas does not read.',edges:['reach','dnsq']},
 {id:'egress',t:'Egress',d:'Where traffic can leave the cluster: ranges policies allow, namespaces with no egress policy, image registries and DNS.',edges:['open','net','lan','pull','fwd']},
 {id:'dns',t:'DNS',d:'How names resolve: cluster DNS, the zones it forwards, DNS published on the nodes, and the hostnames the cluster\'s objects state.',edges:['fwd','dnsq']},
 {id:'control',t:'Control plane',b:'Control',d:'The API server, the admission policies it applies, the webhooks and APIServices it calls, and the kubelets.',edges:['ctl','hook','mesh']},
 {id:'health',t:'Health',report:1,d:'What is broken or at risk, from status fields and Warning events.',edges:[]},
 {id:'jarvis',t:'Jarvis openings',b:'Jarvis',report:1,d:'Shown because this looks like a Jarvis cluster. What each hosted app asks for, what the env granted, and which object each grant made. Objects are colored by who made them.',edges:['in','lb','web','reach','net','lan','host'],jarvis:1},
 {id:'storage',t:'Storage',report:1,d:'Which pods use which PersistentVolumeClaims, and which machines each volume is tied to.',edges:['vol'],keeps:1}];

export function createNet(A,{state,has,edges,pinInfo}){
const lensesNow=()=>LENS.filter(l=>(!l.jarvis||(A&&A.detect.jarvis))&&(!l.keeps||(A&&A.keeps)));
const edgeKinds=L=>L==='combined'?Object.keys(state.layers).filter(k=>state.layers[k]):LENS.find(x=>x.id===L).edges;
const colorMode=()=>({health:'health',reach:'policy',jarvis:'maker'})[state.lens]||(state.lens==='combined'?state.colorBy:'kind');
const edgeOf=id=>id&&id.startsWith('edge:')?edges().find(f=>'edge:'+f.key===id)||null:null;
const BADK=new Set(['web','back','lb','ctl','hook','fwd','in','host']);
/** Where a path that policies allow ends: at the pod, when it is about one, and at the namespace's deck when it is about several. */
const at=(ns,ps)=>ps.length===1&&has(ps[0].id)?ps[0].id:ns.id,endsOf=r=>[at(r.from,r.src),at(r.to,r.dst)];
function lensEdges(L){const E=[],ks=edgeKinds(L),on=k=>ks.includes(k),e=(k,ids,meta)=>{if(on(k)&&ids.every(has)){meta=meta||{};if(BADK.has(k)&&A.st[ids[ids.length-1]]==='bad')meta.bad=1;E.push({k,ids,meta})}};
 const lbNodes=new Set();A.nodes.forEach(n=>{if(n.pins.length)lbNodes.add(n)});
 if(on('in'))A.nodes.forEach(n=>{if(n.pins.some(p=>L==='combined'&&!state.layers.np?p.via==='lb':true))e('in',['out:'+n.id,n.id],{t:'Reaches '+n.short+' at '+n.ip})});
 A.svcs.forEach(s=>{if(!has(s.id))return;
  if(s.type==='LoadBalancer')s.lb.forEach(ip=>{const n=A.nodeByIp[ip];if(n)e('lb',[n.id,s.id],{t:n.short+' publishes '+s.ns+'/'+s.name,ports:s.ports.map(p=>p.port+'/'+p.proto).join(', ')});else if(has('addr:'+ip)){e('in',['ext:outside'.replace('ext:outside','addr:'+ip),s.id],{t:ip})}});
  if(s.ports.some(p=>p.nodePort))A.nodes.forEach(n=>e('np',[n.id,s.id],{t:'NodePort on '+n.short+' to '+s.ns+'/'+s.name,ports:s.ports.filter(p=>p.nodePort).map(p=>p.nodePort+'/'+p.proto).join(', ')}));
  if(L!=='exposure'||s.type!=='ClusterIP'||A.routes.some(r=>r.backs.some(b=>b.ns===s.ns&&b.svc===s.name)))s.backs.forEach(p=>e('back',[s.id,p.id],{t:'Endpoint '+p.name}))});
 A.pods.forEach(p=>{if(p.node&&p.hostNet&&has(p.id))e('host',[p.node.id,p.id],{t:p.name+' on the host network'})});
 A.gws.forEach(g=>{A.doorsOf(g).filter(Boolean).forEach(s=>e('web',[s.id,g.id],{t:'Gateway '+g.name+' behind '+s.name}));
  g.routes.forEach(r=>r.backs.forEach(b=>{const v=A.svcBy(b.ns,b.svc);if(v)e('web',[g.id,v.id],{t:(r.hosts[0]||r.name)+' to '+v.name,ports:b.port?String(b.port):''})}))});
 A.ings.forEach(i=>{const lbs=A.doorsOf(i).filter(Boolean);i.backs.forEach(b=>{const v=A.svcBy(b.ns,b.svc);if(v)lbs.forEach(s=>e('web',[s.id,v.id],{t:(i.hosts[0]||i.name)+' to '+v.name}))})});
 A.reach.forEach(r=>{if(r.dns&&!(L==='dns'||state.dnsEdges||(L==='combined'&&state.layers.dnsq)))return;e(r.dns?'dnsq':'reach',endsOf(r),{t:r.from.name+' to '+r.to.name+' on '+pstr(r.ports),by:r.by,ports:pstr(r.ports),pods:r.pods,ns:[r.from,r.to],who:[r.src,r.dst]})});
 A.egress.forEach(x=>{const to=x.to==='public'?'ext:public':'ext:'+x.to;e(x.kind,[at(x.ns,x.src),to],{ns:[x.ns],who:[x.src],t:x.kind==='open'?x.ns.name+' has no egress policy':x.ns.name+' to '+(x.any?'any address':x.to==='public'?'public addresses':x.to),by:x.by,ports:x.kind==='open'?'':pstr(x.ports||'any')})});
 if(on('pull'))A.nodes.forEach(n=>{const rs=A.registries.filter(r=>r.outside&&r.nodes.has(n));if(rs.length)e('pull',[n.id,'ext:public'],{t:'Images on '+n.short+': '+rs.map(r=>r.name).join(', ')})});
 A.zones.forEach(z=>{z.by.forEach(dns=>z.targets.forEach(t=>{if(t.file)e('fwd',[dns.id,'ext:resolver'],{t:(z.zone==='.'?'Everything else':z.zone)+' to '+t.file});else if(t.svc)e('fwd',[dns.id,t.svc.id],{t:z.zone+' to '+t.svc.ns+'/'+t.svc.name})}))});
 A.vols.forEach(v=>{v.pods.forEach(p=>e('vol',[p.id,v.id],{t:p.name+' uses '+v.name}));if(v.only)e('vol',[v.id,v.only.id],{t:v.name+' is tied to '+v.only.short})});
 if(on('mesh'))A.nodes.forEach((a,i)=>A.nodes.slice(i+1).forEach(b=>{if(a.flannel&&a.flannel===b.flannel)e('mesh',[a.id,b.id],{t:'flannel '+a.flannel+' on '+a.short+' and '+b.short})}));
 if(on('ctl')||on('hook')){const apiN=A.nodes.filter(n=>n.api);apiN.forEach(n=>{A.apiSvc&&e('ctl',[A.apiSvc.id,n.id],{t:'Service kubernetes to the API server on '+n.short});
  A.hooks.forEach(h=>h.targets.forEach(t=>{const v=A.svcBy(t.ns,t.svc);if(v)e('hook',[n.id,v.id],{t:'The API server calls '+h.name})}));
  A.apis.forEach(a=>{const v=A.svcBy(a.ns,a.svc);if(v){e('ctl',[n.id,v.id],{t:'The API server proxies '+a.name})}})})}
 A.routes.filter(r=>/^IngressRoute/.test(r.kind)).forEach(r=>r.backs.forEach(b=>{const v=A.svcBy(b.ns,b.svc);if(v)e('web',[r.id,v.id],{t:(r.hosts[0]||r.name)+' to '+v.name})}));
 const M=new Map();E.forEach(f=>{const key=f.k+'|'+f.ids.join('>'),o=M.get(key);if(!o){f.meta.ts=[f.meta.t];M.set(key,f)}else{if(!o.meta.ts.includes(f.meta.t))o.meta.ts.push(f.meta.t);if(f.meta.by)o.meta.by=[...new Set([...(o.meta.by||[]),...f.meta.by])];if(f.meta.bad)o.meta.bad=1;if(f.meta.who)o.meta.who=o.meta.who.map((w,i)=>[...new Set([...w,...f.meta.who[i]])])}});return[...M.values()]}

/** What has no place of its own is where it acts: a webhook or APIService on the API server and the Services it names, a policy
    on the API server, a workload at its pods and the Services for them, a volume no claim holds on the machine it is tied to. */
const calls=r=>/Webhook/.test(r?.kind)?r.targets:r?.kind==='APIService'?[r]:null;
const acts=r=>{if(r?.want!==undefined)return[...r.pods,...A.nsMap[r.ns].svcs.filter(s=>s.by.includes(r)),...A.nsMap[r.ns].vols.filter(v=>v.by.includes(r))].map(x=>x.id);if(r?.kind==='PersistentVolume')return r.only?[r.only.id]:[];const to=calls(r);return to||r?.kind==='ValidatingAdmissionPolicy'?[...A.nodes.filter(n=>n.api).map(n=>n.id),...(to||[]).map(t=>A.svcBy(t.ns,t.svc)?.id).filter(Boolean)]:[]};
/** What a path is about: its two ends and, where one is a whole deck, the namespace's pods it is for. */
const about=f=>[...f.ids,...(f.meta?.who||[]).flat().map(p=>p.id)],decks=f=>(f.meta?.ns||[]).map(n=>n.id);
function neighbors(id){const fe=edgeOf(id);if(fe)return new Set([id,...about(fe),...decks(fe)]);const s=new Set([id,...acts(A.R[id])]),r=A.R[id],mine=touchIds(id);
 if(mine.size>1)mine.forEach(x=>s.add(x));
 edges().forEach(f=>{if(!about(f).some(x=>mine.has(x)))return;f.ids.forEach(x=>s.add(x));decks(f).forEach(x=>s.add(x));(f.meta?.who||[]).forEach(w=>{if(!w.some(p=>mine.has(p.id)))w.forEach(p=>s.add(p.id))})});
 if(r&&r.ns)s.add('ns:'+r.ns);if(r&&r.kind==='Pod'&&r.node)s.add(r.node.id);if(r&&r.kind==='Node')r.pods.forEach(p=>s.add(p.id));return s}
/** An App stands for what is in its namespace: the object itself carries no traffic. */
function touchIds(id){const x=A&&A.R[id],r=x?.kind==='App'?A.nsMap[x.ns]:x,ids=new Set([id]);if(r&&r.kind==='Namespace'){(r.items||[]).forEach(i=>ids.add(i.id));(r.pods||[]).forEach(p=>ids.add(p.id));(r.svcs||[]).forEach(v=>ids.add(v.id))}return ids}
function edgesFor(id){if(!id||id.startsWith('edge:'))return[];const by=calls(A.R[id]);if(by){const k=A.R[id].kind==='APIService'?'ctl':'hook',on=acts(A.R[id]);return edges().filter(f=>f.k===k&&f.ids.every(x=>on.includes(x)))}const ids=touchIds(id);return edges().filter(f=>about(f).some(x=>ids.has(x)))}
const RF={in:'Node InternalIPs and the ports published on them',lb:'Service status.loadBalancer.ingress, matched to node InternalIPs',np:'Service spec.ports[].nodePort',host:'Pod spec.hostNetwork',web:'Gateway, HTTPRoute, Ingress and IngressRoute backends',back:'EndpointSlices',reach:'NetworkPolicies on both sides, worked out pod by pod',dnsq:'NetworkPolicies that allow port 53 only',open:'No egress NetworkPolicy selects these pods',net:'NetworkPolicy egress rules',lan:'NetworkPolicy egress ipBlocks',pull:'Pod spec.containers[].image, on each node',fwd:'The Corefile in ConfigMaps kube-system/coredns and coredns-custom',ctl:'Service default/kubernetes and APIServices',hook:'ValidatingWebhookConfigurations and MutatingWebhookConfigurations',vol:'Pod spec.volumes, PersistentVolumeClaim spec.volumeName and PersistentVolume spec.nodeAffinity',mesh:'Node annotation flannel.alpha.coreos.com/backend-type'};
function describeEdge(id){const f=edgeOf(id);if(!f)return{k:'Cable',t:'Not drawn here',rows:[]};const m=f.meta||{},nm=x=>{const d=describe0(x);return(d.k&&d.k!=='Not an object'?d.k.replace(/ ·.*/,'')+' ':'')+d.t},last=f.ids[f.ids.length-1];
 const rows=[['From',nm(f.ids[0])],['To',nm(last)]];if(m.ports)rows.push(['Ports',m.ports]);
 if(m.pods)rows.push(['Pods',m.pods.src+' of '+m.pods.srcT+' in '+m.ns[0].name+' may open connections to '+m.pods.dst+' of '+m.pods.dstT+' in '+m.ns[1].name]);
 if(m.by&&m.by.length)rows.push([f.k==='reach'||f.k==='dnsq'?'Allowed by':'From policy',m.by.join('\n')]);
 if((m.ts||[]).length>1)rows.push(['Carries',m.ts.join('\n')]);
 if(m.bad)rows.push(['Health','The far end is broken: '+((A.issues.find(i=>i.id===last)||{}).t||'not ready')]);
 rows.push(['Read from',RF[f.k]||'']);
 return{k:'Cable · '+EK[f.k].t,t:m.t||'',made:(m.bad?'Blinking red because the far end is broken. ':'')+LD[f.k]+'.',rows,cmd:f.k==='reach'||f.k==='dnsq'?'kubectl -n '+m.ns[1].name+' get networkpolicy':''}}
/** Which machines a volume can be used on, in a few words; '' when that was not read. */
const tie=v=>v.free?'not tied to a machine':!v.tied?(v.phase==='Pending'?'not bound yet':''):v.only?'tied to '+v.only.short:!v.tied.length?'tied to a machine that is not here':'tied to '+(v.tied.length<4?v.tied.map(n=>n.short).join(', '):v.tied.length+' machines');
const ties=v=>v.read?[['Tied to',v.free?'no machine: the PersistentVolume names none':v.tied?(v.tied.map(n=>n.name).join('\n')||'a machine that is not here')+'\nWhat uses it can run nowhere else':'the Nodes were not read'],['Reclaim policy',v.keep==='Delete'?'Delete: the volume goes with its claim':v.keep==='Retain'?'Retain: the volume stays when its claim is deleted':v.keep||'not stated']]:[];
/** Asked to run nothing: a choice someone or something made, so it is no problem. */
const rests=w=>w.want===0&&w.kind!=='DaemonSet'||w.paused;
const restText=w=>w.kind+' '+w.name+', '+(w.want===0?(w.kind==='DaemonSet'?'which matches no node':'scaled to 0'):w.paused?'suspended':'with no pod now');
/* every one by name, those that say the same of the same address together */
const notReady=fs=>[...groupBy(fs,f=>[f.kind,f.addr||f.id,f.kept,f.msg].join('|')).values()].map(g=>{const f=g[0],n=g.length,msg=f.msg?up(f.msg):'';
 if(!f.addr)return f.kind+' '+f.name+(f.msg?': '+f.msg:'');
 return n+' '+(n===1?f.kind:f.kind.replace(/y$/,'ie')+'s')+(f.repo?' of '+f.repo:'')+': '+g.map(x=>x.name).join(', ')+(f.kept?(n===1?'. It has its':'. Each has its')+' last copy':'')+(msg?'. '+msg:'')}).join('\n');
function describe0(id){const r=A.R[id],R=A.R;if(id.startsWith('edge:'))return describeEdge(id);
 if(id.startsWith('det:')){const d=A.detect[id.slice(4)];if(!d)return{k:'',t:id,rows:[]};return{k:'Detected',t:d.t,made:'Read because these objects are present. Nothing here is assumed.',rows:[['Evidence',d.ev.join('\n')],['What it adds',d.adds]]}}
 if(id.startsWith('flux:')){const ns=id.slice(5),fs=A.fx.filter(f=>(f.ns||'flux-system')===ns),by={};fs.forEach(f=>by[f.kind]=(by[f.kind]||0)+1);const bad=fs.filter(f=>f.bad),off=fs.filter(f=>f.paused),last=Math.max(0,...fs.map(f=>f.checked));
  return{k:'Flux objects',t:'Flux in '+ns,made:'Read from Flux\'s own objects. A source\'s address is never shown, only the last name in it.',rows:[['Objects',Object.entries(by).map(([a,b])=>b+' '+a).join('\n')],['Not Ready',notReady(bad)||'none'],...(off.length?[['Paused',off.map(f=>f.kind+' '+f.name).join('\n')]]:[]),...(last?[['Kustomizations','last checked '+stamp(last)]]:[]),['Alert Providers',fs.filter(f=>f.kind==='Provider').map(f=>f.name+(f.ptype?' ('+f.ptype+')':'')).join('\n')||'none']],cmd:'flux get all -n '+ns}}
 if(id.startsWith('pin:')){const p=pinInfo(id);if(!p)return{k:'',t:id,rows:[]};const n=p.node;
  if(p.sys)return{k:'A port on the node itself',t:n.ip+':'+p.port+'/'+p.proto,made:'The '+p.what+'\'s port on this node. It is not a pod\'s, so no NetworkPolicy selects it.',rows:[['Node',n.name],['Read from',p.what==='API server'?'EndpointSlice of default/kubernetes':'Node status.daemonEndpoints.kubeletEndpoint']],cmd:'kubectl get node '+n.name+' -o yaml'};
  const v={lb:'a LoadBalancer Service\'s port, published at this node\'s address',np:'a NodePort, open on every node',host:'a port of a host-network pod',hostport:'a pod\'s hostPort'}[p.via];
  return{k:'A published port',t:n.ip+':'+p.port+'/'+p.proto,made:'This is '+v+'.',rows:[['Behind it',p.what],['Node',n.name],['Read from',p.via==='lb'?'Service status.loadBalancer.ingress, matched to the node\'s InternalIP':p.via==='np'?'Service spec.ports[].nodePort':'Pod spec.hostNetwork, spec.containers[].ports']],cmd:p.via==='lb'?'kubectl -n '+p.what.split('/')[0]+' get service '+p.what.split('/')[1]+' -o wide':'kubectl get svc -A -o wide'}}
 if(id.startsWith('svclb:'))return{k:'svclb pods',t:'svclb pods in '+id.slice(6),made:'Pods k3s labels as a LoadBalancer Service\'s own. Atlas draws them as the ports they publish on their nodes.',rows:[['Pods',String((A.nsMap[id.slice(6)]||{}).svclb||0)],['Read from','Pod labels svccontroller.k3s.cattle.io/svcname and svcnamespace']],cmd:'kubectl -n '+id.slice(6)+' get pods -l svccontroller.k3s.cattle.io/svcname -o wide'};
 if(id==='bus:np'){const ps=A.pub.filter(p=>p.via==='np'),u=[...new Map(ps.map(p=>[p.port+'/'+p.proto,p])).values()];return{k:'Not an object',t:'NodePorts on every node',made:'A NodePort is open on all '+A.nodes.length+' nodes, so these paths are drawn once, from one rail, not once per node.',rows:[['Open',u.map(p=>p.port+'/'+p.proto+'  '+p.what).join('\n')||'none'],['Read from','Service spec.ports[].nodePort']],cmd:'kubectl get svc -A -o wide'}}
 if(id.startsWith('ext:')||id.startsWith('addr:')||id.startsWith('out:')){
  if(id==='ext:public'){const u=A.egress.filter(x=>x.to==='public');return{k:'Not an object',t:'Public addresses',made:'Anything outside the private ranges. Drawn from a namespace whose NetworkPolicies let it send here, or that has none for egress.',rows:[['By policy',u.filter(x=>x.kind==='net').map(x=>x.ns.name+' ('+x.by.join(', ')+')').join('\n')||'none'],['No egress policy',u.filter(x=>x.kind==='open').map(x=>x.ns.name).join('\n')||'none'],['Image registries',A.registries.filter(r=>r.outside).map(r=>r.name+', '+r.images.size+(r.images.size===1?' image':' images')).join('\n')||'none']]}}
  if(id==='ext:resolver'){const z=A.zones.filter(x=>x.targets.some(t=>t.file));return{k:'Not an object',t:'Upstream DNS',made:'The Corefile forwards these zones to a file, not an address. No object holds the address behind it.',rows:[['Zones',z.map(x=>x.zone==='.'?'everything else':x.zone).join('\n')],['Read from',z.map(x=>x.src).join('\n')]],cmd:'kubectl -n kube-system get configmap coredns -o yaml'}}
  if(id.startsWith('addr:'))return{k:'An address',t:id.slice(5),made:A.nodes.length?'A LoadBalancer Service\'s address that is not any node\'s.':'A LoadBalancer Service\'s address.',rows:[['Read from','Service status.loadBalancer.ingress']]};
  if(id.startsWith('ext:')&&id!=='ext:outside'){const c=id.slice(4),u=A.egress.filter(x=>x.to===c);return{k:'An ipBlock',t:c,made:'A private range NetworkPolicies name, with the ports they allow. No object says what is there.',rows:[['Named in',u.map(x=>x.by.join(', ')+' on '+pstr(x.ports)).join('\n')]]}}
  return{k:'Not an object',t:'Outside the cluster',made:'Nothing out here is a cluster object. What the cluster publishes is a port on a node or a LoadBalancer address.',rows:[['Published',A.pub.length+' node ports across '+new Set(A.pub.map(p=>p.node.id)).size+' nodes']]}}
 if(!r)return{k:'',t:id,rows:[]};
 const k=r.kind;
 if(k==='Node'){const ps=r.pods.filter(p=>!p.svclb);return{k:'Node',t:r.name,made:'Read from the Node object.',rows:[['InternalIP',r.ip+(r.ext?'\nExternalIP '+r.ext:'')],['spec.podCIDR',r.podCIDR||'none'],['Ready',r.readyRaw+(r.netUn?'\nNetworkUnavailable':'')],['Version',r.ver],
  ['Role labels',Object.keys(r.labels).filter(x=>/node-role\.kubernetes\.io|svccontroller/.test(x)).map(x=>x+'='+r.labels[x]).join('\n')||'none'],['Other labels',Object.keys(r.labels).filter(x=>!/node-role\.kubernetes\.io|svccontroller|^kubernetes\.io|^beta\./.test(x)).map(x=>x+'='+r.labels[x]).join('\n')||'none'],
  ['Taints',r.taints.map(t=>t.key+(t.value?'='+t.value:'')+(t.effect?':'+t.effect:'')).join('\n')||'none'],...(r.flannel?[['flannel',r.flannel+', public-ip '+(r.ann['flannel.alpha.coreos.com/public-ip']||'')]]:[]),
  ['Published here',r.pins.map(p=>p.port+'/'+p.proto+'  '+p.what+' ('+({lb:'LoadBalancer',np:'NodePort',host:'host network',hostport:'hostPort'}[p.via])+')').join('\n')||'nothing'],
  ['On the node itself',(r.sys||[]).map(s=>s.port+'/'+s.proto+'  '+s.what).join('\n')||'unknown'],['Pods',ps.length+(r.pods.length>ps.length?' (+'+(r.pods.length-ps.length)+' svclb)':'')],
  ...(A.vols.some(v=>v.only===r)?[['Volumes tied to it',A.vols.filter(v=>v.only===r).map(v=>v.ns+'/'+v.name+(v.size?', '+v.size:'')).join('\n')]]:[])],cmd:'kubectl get node '+r.name+' -o wide --show-labels'}}
 if(k==='Namespace'){const inn=A.reach.filter(x=>x.to===r),out=A.reach.filter(x=>x.from===r),eg=A.egress.filter(x=>x.ns===r);
  return{k:'Namespace',t:r.name,made:r.pols.length?r.pols.length+(r.pols.length===1?' NetworkPolicy here.':' NetworkPolicies here.'):A.pols.length?'No NetworkPolicy here, so none restricts traffic in or out of its pods.':'No NetworkPolicy was read.',rows:[['Holds',[[r.pods.length,'pod'],[r.svcs.length,'Service'],...[[r.svclb,'svclb pod'],[r.routes.length,'route'],[r.vols.length,'volume']].filter(x=>x[0])].map(([n,w])=>n+' '+w+(n===1?'':'s')).join(', ')],
   ...(r.wks.some(rests)?[['Asked to run nothing',r.wks.filter(rests).map(restText).join('\n')]]:[]),
   ...(!r.net.length?[['Traffic',r.pods.length?'only host-network pods here, which no NetworkPolicy covers':'no pods here to send or receive any']]:[['Ingress',r.ingPols.length?(r.ingCov===1?'restricted for every pod':'restricted for '+Math.round(r.ingCov*100)+'% of pods'):'no NetworkPolicy limits it'],['Egress',r.egPols.length?(r.egCov===1?'restricted for every pod':'restricted for '+Math.round(r.egCov*100)+'% of pods'):'no NetworkPolicy limits it'],
   ['Reached from',[...new Set([...A.outIn.filter(x=>x.ns===r).map(x=>x.cidr+' on '+pstr(x.ports)),...inn.filter(x=>!x.dns).map(x=>x.from.name+' on '+pstr(x.ports))])].join('\n')||(r.ingPols.length?'no other namespace':'no NetworkPolicy here limits it')],
   ['Reaches',out.filter(x=>!x.dns).map(x=>x.to.name+' on '+pstr(x.ports)).join('\n')||(r.egPols.length?'no other namespace':'no NetworkPolicy here limits it')],
   ['Leaves the cluster',eg.map(x=>(x.kind==='open'?'no NetworkPolicy limits it':(x.any?'any address, private ones too,':x.to==='public'?'public addresses':x.to)+' on '+pstr(x.ports||'any'))).join('\n')||'nowhere']]),['Policies',r.pols.map(p=>p.name).join('\n')||'none']],cmd:'kubectl -n '+r.name+' get networkpolicy,service,pods -o wide'}}
 if(k==='Pod'){return{k:'Pod',t:r.ns+'/'+r.name,made:r.owner?'Owned by '+r.owner.kind+' '+r.owner.name+(r.wk&&r.wk.name!==r.owner.name?', of '+r.wk.kind+' '+r.wk.name:'')+'.':'No owner.',rows:[['Node',r.nodeName||'not scheduled'],['Pod IP',r.ip+(r.hostNet?' (the node\'s own: hostNetwork)':'')],['Ready',(r.ready?'yes':r.phase==='Succeeded'?'no: it finished':r.phase==='Failed'?'no: it failed':'no')+(r.restarts?', '+(r.restarts===1?'1 restart':r.restarts+' restarts')+(r.again?', the last '+stamp(r.again):''):'')],
  ['Ports',r.ports.map(p=>p.port+'/'+p.proto+(p.name?' '+p.name:'')+(p.hostPort?' hostPort '+p.hostPort:'')).join('\n')||'none declared'],['Behind',(r.svcs||[]).map(s=>s.name).join(', ')||'no Service'],
  ['Network rules',r.hostNet?'host network: it has the node\'s address, not one of its own':A.nsMap[r.ns].pols.filter(p=>selMatch(p.sel,r.labels)).map(p=>p.name).join(', ')||'no NetworkPolicy selects it'],...(r.claims.length?[['Volumes',r.claims.map(c=>{const v=A.R['vol:'+r.ns+'/'+c];return v?[c,v.size,tie(v)].filter(Boolean).join(', '):c}).join('\n')]]:[]),['Images',r.images.join('\n')]],cmd:'kubectl -n '+r.ns+' get pod '+r.name+' -o wide'}}
 if(k==='Service'){const rd=r.eps.filter(e=>e.ready).length;return{k:'Service · '+r.type,t:r.ns+'/'+r.name,made:r.external?'Another name for '+r.external+'.':r.sel?'Selects pods by '+Object.entries(r.sel).map(([a,b])=>a+'='+b).join(', ')+'.':'No selector: its endpoints are set by hand or by a controller.',rows:[
  ['ClusterIP',r.cip],['Ports',r.ports.map(p=>p.port+'/'+p.proto+' to '+p.target+(p.nodePort?', NodePort '+p.nodePort:'')).join('\n')],['Endpoints',r.idle?'none: '+restText(r.idle):rd+' ready of '+r.eps.length+(r.eps.some(e=>e.guess)?' (by selector: no EndpointSlice read)':'')+'\n'+r.eps.slice(0,8).map(e=>e.ip+(e.ready?'':' not ready')).join('\n')],
  ...(r.type==='LoadBalancer'?[['status.loadBalancer',r.lb.join(', ')||'pending'],['allocateLoadBalancerNodePorts',r.alloc===false?'false':'true (default): also open on every node']]:[]),
  ['Annotations',Object.keys(r.ann||{}).map(x=>x+': '+r.ann[x]).join('\n')||'none']],cmd:'kubectl -n '+r.ns+' get service '+r.name+' -o yaml'}}
 if(k==='PersistentVolumeClaim'){const by=[...r.pods.map(p=>p.name+(p.done?', which has finished':p.node?' on '+p.node.short:'')),...r.by.filter(w=>!w.pods.length).map(restText)];
  return{k:'Volume',t:r.ns+'/'+r.name,made:(!r.pv?'A PersistentVolumeClaim that no PersistentVolume is bound to.':r.read?'A PersistentVolumeClaim and the PersistentVolume bound to it.':'A PersistentVolumeClaim. The PersistentVolume bound to it was not read.')+(r.owner?' Owned by '+r.owner.kind+' '+r.owner.name+'.':''),rows:[['Status',r.phase||'not reported'],['Size',r.size||'not stated'],
   ['Used by',by.join('\n')||'no pod'+(r.since?' since '+stamp(r.since):' now')+', and no workload read names it'],['StorageClass',r.cls||'none'],['Access modes',r.modes.join(', ')||'none'],['Bound to',r.pv?r.pv+(r.src?' ('+r.src+')':''):'none'],...ties(r)],cmd:'kubectl -n '+r.ns+' get pvc '+r.name+' -o yaml'}}
 if(k==='PersistentVolume')return{k:'PersistentVolume',t:r.name,made:'No claim is bound to it.',rows:[['Status',r.phase||'not reported'],['Size',r.size||'not stated'],['Was bound to',r.was||'nothing named'],['StorageClass',r.cls||'none'],['Access modes',r.modes.join(', ')||'none'],['Made from',r.src||'not stated'],...ties(r)],cmd:'kubectl get pv '+r.name+' -o yaml'};
 if(r.want!==undefined)return{k,t:r.ns+'/'+r.name,made:k==='CronJob'?'Runs on the schedule '+(r.schedule||'it does not state')+(r.zone?', '+r.zone:'')+'.':r.want===null?'Its status does not say yet how many pods it wants.':k==='DaemonSet'?'One pod on every node that matches it: '+r.want+'.':'Asks for '+r.want+(r.want===1?' pod.':' pods.'),
  rows:[...(k==='CronJob'?[['Suspended',r.paused?'yes':'no'],['Last scheduled',r.last?stamp(r.last):'never'],['Last succeeded',r.good?stamp(r.good):'never']]:[['Pods',r.have+(r.want===null?'':' of '+r.want)+', '+r.ready+' ready']]),...(r.refused&&r.pods.length?[['Not made, because',r.refused]]:[]),
   ['Pods here',r.pods.map(p=>p.name).join('\n')||'none'],...(A.nsMap[r.ns].vols.some(v=>v.by.includes(r))?[['Volumes',A.nsMap[r.ns].vols.filter(v=>v.by.includes(r)).map(v=>[v.name,v.size,tie(v)].filter(Boolean).join(', ')).join('\n')]]:[])],cmd:'kubectl -n '+r.ns+' get '+k.toLowerCase()+' '+r.name+' -o wide'};
 if(k==='NetworkPolicy'){const rs=(rules,w)=>rules.map(x=>(x.peers.length?x.peers.map(p=>p.ip?'ipBlock '+p.ip.cidr+(p.ip.except?' except '+p.ip.except.length+' ranges':''):(p.ns!==undefined?'namespaces '+(selText(p.ns)||'all'):'this namespace')+(p.pod!==undefined?', pods '+(selText(p.pod)||'all'):'')).join('; '):w)+' on '+pstr(x.ports)).join('\n');
  return{k:'NetworkPolicy',t:r.ns+'/'+r.name,made:'Selects '+(selText(r.sel)?'pods '+selText(r.sel):'every pod in '+r.ns)+'.',rows:[['policyTypes',r.types.join(', ')],['Ingress from',rs(r.ing,'anywhere')||(r.types.includes('Ingress')?'nothing: deny':'not restricted by this policy')],['Egress to',rs(r.eg,'anywhere')||(r.types.includes('Egress')?'nothing: deny':'not restricted by this policy')]],cmd:'kubectl -n '+r.ns+' get networkpolicy '+r.name+' -o yaml'}}
 if(k==='Gateway')return{k:'Gateway',t:r.ns+'/'+r.name,made:'Gateway API, class '+r.cls+'.',rows:[['Listeners',r.listeners.map(l=>l.name+': '+l.proto+' '+l.port+(l.host?' '+l.host:'')+(l.certs.length?' ('+l.certs.join(', ')+')':'')+', routes from '+l.from).join('\n')],['status.addresses',r.addrs.join(', ')||'none'],['Routes',r.routes.map(x=>(x.hosts.join(', ')||x.name)+(x.redirect?' (redirect)':'')).join('\n')||'none']],cmd:'kubectl -n '+r.ns+' get gateway '+r.name+' -o yaml'};
 if(/^IngressRoute/.test(k))return{k,t:r.ns+'/'+r.name,made:'An '+k+', of '+r.group+'.',rows:[['Hostnames',r.hosts.join('\n')||'none named'],['Entry points',r.entry.join(', ')||'none named'],['Backends',r.backs.map(b=>b.ns+'/'+b.svc+(b.port?':'+b.port:'')).join('\n')||'no Service']],cmd:'kubectl -n '+r.ns+' get '+k.toLowerCase()+' '+r.name+' -o yaml'};
 if(/Route$/.test(k)||k==='Ingress')return{k,t:r.ns+'/'+r.name,made:k==='Ingress'?'Ingress'+(r.cls?', class '+r.cls:'')+'.':'Gateway API route.',rows:[['Hostnames',r.hosts.join('\n')||'any'],['Backends',[...r.backs.map(b=>b.ns+'/'+b.svc+(b.port?':'+b.port:'')),...(r.others||[])].join('\n')||(r.redirect?'none: a redirect':'none')],...(k==='Ingress'?[]:[['Parents',r.parents.map(p=>p.ns+'/'+p.name+(p.section?' ('+p.section+')':'')).join('\n')],['Accepted, ResolvedRefs',r.raw.join(', ')]])],cmd:'kubectl -n '+r.ns+' get '+k.toLowerCase()+' '+r.name+' -o yaml'};
 if(/Webhook/.test(k))return{k,t:r.name,made:'The API server calls it for the objects it covers.',rows:[['Calls',r.targets.map(t=>t.ns+'/'+t.svc+':'+t.port).join('\n')+(r.urls?'\n'+r.urls+' by URL':'')],['failurePolicy',r.fail?'Fail'+(r.fail<r.n?' for '+r.fail+' of '+r.n:'')+': if it can\'t answer, the API server refuses':'Ignore']],cmd:'kubectl get '+k.toLowerCase()+' '+r.name+' -o yaml'};
 if(k==='ValidatingAdmissionPolicy')return{k,t:r.name,made:'The API server applies it itself to the objects it covers. It calls nothing.',rows:[['Covers',r.covers.join('\n')||'nothing named'],...(r.only.length?[['Only where',r.only.join('\n')]]:[]),['Bound by',r.bound===null?'bindings not read':r.bound?r.bound+(r.bound===1?' binding: ':' bindings: ')+r.acts.join(', '):'no binding, so not in use'],['failurePolicy',r.fail?'Fail: if it can\'t be evaluated, the API server refuses':'Ignore']],cmd:'kubectl get validatingadmissionpolicy '+r.name+' -o yaml'};
 if(k==='APIService')return{k,t:r.name,made:'An aggregated API the API server proxies to a Service.',rows:[['Service',r.ns+'/'+r.svc+':'+r.port],['Available',r.raw]],cmd:'kubectl get apiservice '+r.name};
 if(k==='Certificate'){const iss=A.issuers.find(i=>r.issuer===i.kind+' '+i.name),ls=A.gws.flatMap(g=>g.listeners.filter(l=>(l.certObjs||[]).includes(r)).map(l=>g.ns+'/'+g.name+', listener '+l.name));
  return{k:'Certificate',t:r.ns+'/'+r.name,made:'Read from the Certificate object, never the Secret.',rows:[['DNS names',r.dns.join('\n')||'none'],['Secret',r.secret||'not named'],['Issuer',r.issuer+(iss?' ('+iss.type+')':'')],['Ready',r.ready||'unknown'],['Expires',r.notAfter?r.notAfter.slice(0,10)+(r.days!==null?' ('+(r.days<0?'expired':r.days+' days left')+')':''):'not read'],['Renewal',r.renew?(r.late?'was due ':'due ')+r.renew.slice(0,10):'not read'],['Used by',ls.join('\n')||'no Gateway listener read']],cmd:'kubectl -n '+r.ns+' get certificate '+r.name+' -o wide'}}
 if(k==='App'){const nm=i=>{const o=A.R[i];return o?o.kind+' '+o.name:i};
  return{k:'Jarvis App',t:r.ns+'/'+r.name,made:'Read from the App object. Grants: the objects core makes for them (env-*, lan-*) and the namespace\'s hosting.jarvis.io annotations.',rows:[['Asks for',r.asks.map(q=>q.t).join('\n')||'nothing'],
   ['Granted',r.grants.map(g=>g.line+'\n  by '+g.objs.map(nm).join(', ')+(g.ask?'':'\n  matches no ask')).join('\n')||'nothing'],['Findings',r.find.map(f=>f.t).join('\n')||(r.read?'none: every grant is asked for':'its grants were not read')]],cmd:'kubectl -n '+r.ns+' get apps.hosting.jarvis.io '+r.name+' -o yaml'}}
 return{k,t:id,rows:[]}}
function describe(id){const d=describe0(id),r=A.R[id];if(!r||!d.rows)return d;
 d.says=purpose(A,r);
 {const es=edgesFor(id);if(es.length){const c={};es.forEach(f=>c[EK[f.k].t]=(c[EK[f.k].t]||0)+1);d.rows.push(['Paths',es.length+(/^(Namespace|App)$/.test(r.kind)?', counting everything on the deck':'')+'\n'+Object.entries(c).map(([k,n])=>n+' '+k).join('\n')])}}
 if(r.kind==='Namespace'&&r.applies)d.rows.unshift(['Jarvis layer','no label; the platform\'s namespaces say they are applied from here']);
 if(r.kind==='Namespace'&&r.layer)d.rows.unshift(['Jarvis layer',r.layer==='app'?'a hosted app'+(r.labels['hosting.jarvis.io/app']?' ('+r.labels['hosting.jarvis.io/app']+')':''):'core, '+r.layer]);
 if(r.kind==='Namespace'&&(r.apps||[]).length)d.rows.push(['Jarvis App',r.apps.map(a=>a.name).join(', ')]);
 if(r.kind==='Namespace'&&(r.certs||[]).length)d.rows.push(['Certificates',r.certs.map(c=>c.name+(c.days!==null?', '+(c.days<0?'expired':c.days+' days left'):'')).join('\n')]);
 if(r.kind==='Gateway'){const cs=r.listeners.flatMap(l=>(l.certObjs||[]).map(c=>l.name+': '+c.ns+'/'+c.name+(c.days!==null?', '+(c.days<0?'expired':c.days+' days left'):'')));if(cs.length)d.rows.push(['Certificates',cs.join('\n')])}
 if(r.maker&&!d.rows.some(x=>x[0]==='Made by'))d.rows.push(['Made by',r.maker.who+': '+r.maker.how+(r.maker.via?'\n'+r.maker.via:'')]);
 return d}

const LD={in:'Outside to each node that publishes a port',lb:'Node to the LoadBalancer Service it publishes',np:'Every node to every NodePort, and their pins',host:'Pods on the node\'s own network',
 web:'Gateways, Ingresses and routes to their Services',back:'Services to their pods',reach:'Namespace pairs a policy allows',dnsq:'Namespace pairs a policy allows on port 53 only',
 open:'Namespaces with no egress policy',net:'Egress rules to public addresses',lan:'Egress rules to private ranges',pull:'Registries outside, named by the images on each node',fwd:'Zones the Corefile forwards',
phys:'The Ethernet between the machines and switches, from the lab layout',
 ctl:'API server, APIServices, and each node\'s own ports',hook:'The API server to the Services its admission webhooks name',vol:'Pods to the volumes they use, and each volume to its machine when it is tied to one',mesh:'Nodes with the same flannel backend'};
const hx=c=>'#'+c.toString(16).padStart(6,'0');
const makers={};Object.values(A.R).forEach(r=>{if(r.maker&&!MAKER[r.maker.who])makers[r.maker.who]=(makers[r.maker.who]||0)+1});
const makerC=new Map(Object.keys(makers).sort((a,b)=>makers[b]-makers[a]||a.localeCompare(b)).map((k,i)=>[k,MAKER_C[i]??MAKER.Other]));
const makerColor=who=>MAKER[who]??makerC.get(who)??MAKER.Other;
// Blocks: the pieces a panel is made of, as data. The theme turns each into HTML (themes/contract.js).
const row=(id,t,sub,m,sev)=>({id,t,sub,m,sev});
const H=t=>({type:'heading',t}),note=t=>({type:'note',t}),rows=items=>({type:'rows',items}),legend=items=>({type:'legend',items});
const POLICY=[['#3ddc84','restricted both ways'],['#ffc233','partly'],['#ff4d5e','no NetworkPolicy']];
function colorLegend(m){
 if(m==='health')return[legend([['#3ddc84','fine'],['#ffc233','at risk'],['#ff4d5e','broken']])];
 if(m==='policy')return[legend(POLICY),note('The small tokens along each namespace\'s front edge are its NetworkPolicies: blue covers ingress, orange is egress only.')];
 if(m==='maker'){const c={};Object.values(A.R).forEach(r=>{if(r.maker&&has(r.id)&&/^(pod|svc|rt|ir|gw|cert|app|ing|vol|ns):/.test(r.id))c[r.maker.who]=(c[r.maker.who]||0)+1});
  return[legend(Object.keys(c).sort((a,b)=>c[b]-c[a]||a.localeCompare(b)).map(k=>[hx(makerColor(k)),k+' '+c[k]])),note('Read in this order: Flux\'s labels, k3s\'s labels, the managed-by label, the owner, managedFields (the last writer).')]}
 if(m==='kind')return[legend([['#ffc233','LoadBalancer'],['#ff8a1f','NodePort'],['#5c8dff','ClusterIP'],['#dde5f0','pod'],['#ff6fb5','host network'],['#3fe0b0','Gateway, route'],['#c98bff','Jarvis app'],...(A.keeps?[['#a2e05c','volume']]:[]),['#ff4d5e','path to something broken']])];
 return[]}
function worth(){const freeNs=A.egress.filter(e=>e.kind==='open'),np=A.pub.filter(p=>p.via==='np'),openNs=A.nsList.filter(n=>n.pods.some(p=>!p.hostNet)&&!n.ingPols.length&&!n.egPols.length),jf=A.japps.flatMap(a=>a.find.filter(f=>f.sev!=='info'));
 /* ways in: a port is counted once, however many nodes answer on it */
 const via=v=>A.pub.filter(p=>p.via===v),ports=ps=>new Set(ps.map(p=>p.what+'|'+p.port+'|'+p.proto)).size,whose=ps=>[...new Set(ps.map(p=>p.what))].join(', '),many=(n,w)=>n+' '+w+(n===1?'':'s');
 const lb=via('lb'),own=[...via('host'),...via('hostport')],hosts=new Set([...A.routes,...A.ings].flatMap(r=>r.hosts||[])).size,ways=[...(lb.length?[many(ports(lb),'LoadBalancer port')]:[]),...(hosts?[many(hosts,'hostname')]:[])];
 return[
  ...(np.length?[row('lens:exposure/np','NodePorts open on every node',[...new Set(np.map(p=>p.what))].join(', ')+', on all '+A.nodes.length+' nodes','Exposure','warn')]:[]),
  ...(own.length?[row('lens:exposure/'+own[0].via,many(ports(own),'port')+" on a node's own network",whose(own),'Exposure','warn')]:[]),
  ...(!A.pols.length?[row('lens:reach','No NetworkPolicy was read','Nothing says who may reach whom','Reachability','info')]:[
   ...(openNs.length?[row('lens:reach/open',openNs.length+(openNs.length===1?' namespace':' namespaces')+' with no NetworkPolicy',openNs.map(n=>n.name).join(', '),'Reachability','warn')]:[])]),
  ...(ways.length?[row(lb.length?'lens:exposure/lb':'lens:exposure',ways.join(', '),(lb.length?whose(lb):'Through Gateways and Ingresses'),'Exposure','info')]:[]),
  ...(!A.pols.length?[]:[
   ...(freeNs.length?[row('lens:egress/open',freeNs.length+(freeNs.length===1?' namespace':' namespaces')+' with no egress policy','No NetworkPolicy limits where its pods send','Egress','info')]:[])]),
  ...(A.japps.length?[row('lens:jarvis',jf.length?jf.length+(jf.length===1?' Jarvis mismatch':' Jarvis mismatches'):A.japps.every(a=>a.read)?'Every Jarvis grant matches an ask':'No Jarvis mismatch in what was read',jf.length?jf.slice(0,2).map(f=>f.t).join('; '):A.japps.length+' hosted apps read','Jarvis',jf.length?(jf.some(f=>f.sev==='bad')?'bad':'warn'):'ok')]:[])]}
/** A lens: its controls, before (head) and after (more) the list of what its details hold, and the details. */
function lensPanel(L=state.lens){const ln=LENS.find(x=>x.id===L),head=[],more=[],sections=[];
 /** One section of the details. none: what it says while it has no rows; without that it is left out. */
 const say=(id,t,items,none)=>{if(items.length||none)sections.push({id,t,n:items.length,blocks:items.length?[rows(items)]:[note(none)]})};
 const also=(...b)=>sections.at(-1)?.blocks.push(...b);
 if(A.part)head.push(note(A.part));
 if(L!=='combined'){head.push({type:'lead',t:ln.d});if(ln.edges.length)more.push(legend(edgeKinds(L).map(k=>[EK[k].c,EK[k].t])))}
 if(L==='combined'){const y=state.layers,sv={...y};Object.keys(y).forEach(k=>y[k]=1);const allE=lensEdges('combined');Object.assign(y,sv);const cnt=k=>k==='phys'?state.physCount:allE.filter(e=>e.k===k).length;
  const here=k=>k==='vol'?A.vols.length>0:k==='hook'?A.hooks.length>0:k==='phys'?state.physCount>0:true;
  const GR=[['Into the cluster',['in','lb','np','host','web','back']],['Inside',['reach','dnsq','vol']],['Out of the cluster',['open','net','lan','pull','fwd']],['Platform',['ctl','hook','mesh','phys']]];
  const sw=k=>{const n=cnt(k);return{id:'ly-'+k,t:EK[k].t,sub:LD[k],n,on:!!y[k],c:EK[k].c}};
  const same=P=>Object.keys(y).every(k=>!!y[k]===P.includes(k));
  more.push(H('Layers'),{type:'risk',t:'Path colors show risk: cool colors are contained, yellow to orange are exposed, red reaches the public internet',steps:['Contained','Exposed','Internet']},
   {type:'choice',pick:'preset',label:'Layer presets',items:Object.keys(PRESET).map(p=>({v:p,t:PRESET[p].t,title:PRESET[p].d,on:same(PRESET[p].ks)}))},
   {type:'layers',groups:GR.map(([t,ks])=>({t,ks:ks.filter(here)})).filter(g=>g.ks.length).map(g=>({...g,on:g.ks.every(k=>y[k]),items:g.ks.map(sw)}))},
   H('Color by'),{type:'choice',pick:'color',label:'Color by',items:[['kind','Kind'],['health','Health'],['policy','Policy coverage'],['maker','Who made it']].map(([v,t])=>({v,t,on:state.colorBy===v}))},...colorLegend(state.colorBy));
  say('policy','Openings and policy',worth());delete sections[0].n}
 if(L==='jarvis'){more.push(...colorLegend('maker'));
  const fs=A.japps.flatMap(a=>a.find.map(f=>({a,f}))),of=(info)=>fs.filter(x=>(x.f.sev==='info')===info).map(x=>row(x.a.id,x.f.t,x.a.name,'',x.f.sev)),pl=(x,w)=>x+' '+w+(x===1?'':'s');
  say('mismatch','Mismatches',of(false),A.japps.length?'None.':'');
  say('closed','Asked for, not granted',of(true));
  say('apps','Hosted apps',A.japps.map(a=>{const n=a.find.filter(f=>f.sev!=='info').length,need=a.asks.filter(q=>q.k!=='web'&&q.k!=='lan-port'),got=need.filter(q=>a.grants.some(g=>g.ask===q)).length,lan=a.grants.filter(g=>g.k==='lan-port').length;
   return row(a.id,a.name,(!need.length?'asks for nothing':a.read?got+' of '+pl(need.length,'ask')+' granted':pl(need.length,'ask')+'; its grants were not read')+(lan?', '+pl(lan,'LAN port'):'')+(n?'; '+n+(n===1?' mismatch':' mismatches'):''),a.ns,a.sev)}),'No App objects were read, so Jarvis was found from labels only. Add apps.hosting.jarvis.io to the dump.');
  say('core','Core namespaces',A.nsList.filter(n=>n.layer==='platform'||n.layer==='feature'||n.applies).map(n=>row(n.id,n.name,(n.layer||'applies the others')+'; '+(n.pols.length?n.pols.length+' NetworkPolicies':'no NetworkPolicy'))));
  say('roles','Node roles',A.nodes.filter(n=>n.jroles.length).map(n=>row(n.id,n.short,n.jroles.join(', '))))}
 if(L==='exposure'){const g={};A.pub.forEach(p=>{const k=p.via+'|'+p.what+'|'+p.port+'|'+p.proto;(g[k]=g[k]||{p,n:[]}).n.push(p.node.short)});
  const lab={lb:'LoadBalancer',np:'NodePort',host:'host network',hostport:'hostPort'};
  ['lb','np','host','hostport'].forEach(v=>{const rs=Object.values(g).filter(x=>x.p.via===v).sort((a,b)=>a.p.port-b.p.port);
   say(v,{lb:'LoadBalancer ports',np:'NodePorts',host:'Host-network pods',hostport:'hostPorts'}[v],rs.map(x=>{const r=A.R[x.p.whatId],bk=r&&r.kind==='Service'?r.eps.filter(e=>e.ready).length+'/'+r.eps.length+' ready':'';
    return row(x.p.whatId,x.p.port+'/'+x.p.proto+'  '+x.p.what,lab[v]+' on '+x.n.join(', ')+(bk?'; '+bk:''),'',v==='np'?'warn':'')}))});
  say('gw','Hostnames through Gateways',A.gws.flatMap(gw=>gw.routes.map(r=>row(r.id,r.hosts.join(', ')||r.name+(r.redirect?' (redirect)':''),'Gateway '+gw.name+(r.backs.length?' to '+r.backs.map(b=>b.svc+(b.port?':'+b.port:'')).join(', '):''),'',A.st[r.id]==='bad'?'bad':''))));
  say('ing','Ingresses',A.ings.map(i=>row(i.id,i.hosts.join(', ')||i.name,i.backs.map(b=>b.svc).join(', '),'',A.st[i.id]==='bad'?'bad':'')));
  say('ir','IngressRoutes',A.routes.filter(r=>/^IngressRoute/.test(r.kind)).map(r=>row(r.id,r.hosts.join(', ')||r.name,(r.entry.length?'entry points '+r.entry.join(', ')+'; ':'')+(r.backs.length?'to '+r.backs.map(b=>b.svc+(b.port?':'+b.port:'')).join(', '):'no Service backend'),'',A.st[r.id]==='bad'?'bad':'')))}
 if(L==='reach'){const live=A.nsList.filter(n=>n.pods.some(p=>!p.hostNet)),open=live.filter(n=>!n.ingPols.length&&!n.egPols.length),part=live.filter(n=>!open.includes(n)&&!(n.ingPols.length&&n.egPols.length&&n.ingCov===1&&n.egCov===1));
  more.push(legend(POLICY),{type:'switch',id:'dnsE',t:'Show DNS lookups',sub:'Pairs a policy allows on port 53 only',on:!!state.dnsEdges});
  say('open','No NetworkPolicy',open.map(n=>row(n.id,n.name,'None selects its '+(n.net.length===1?'pod':n.net.length+' pods'),'','warn')),'None.');
  say('part','Partly restricted',part.map(n=>row(n.id,n.name,'Ingress '+(n.ingPols.length?Math.round(n.ingCov*100)+'% of pods':'no policy')+', egress '+(n.egPols.length?Math.round(n.egCov*100)+'% of pods':'no policy'),'','info')));
  say('addr','Open to addresses, by policy',A.outIn.map(x=>row(x.ns.id,x.ns.name,x.cidr+' on '+pstr(x.ports))));
  const paths=A.reach.filter(r=>!r.dns);
  say('paths','Paths policies allow',paths.map(r=>row('edge:reach|'+endsOf(r).join('>'),r.from.name+' to '+r.to.name,'on '+pstr(r.ports)+'; '+r.pods.src+' of '+r.pods.srcT+' pods to '+r.pods.dst+' of '+r.pods.dstT+(r.by.length?'; '+r.by.join(', '):''),'',r.pods.src<r.pods.srcT||r.pods.dst<r.pods.dstT?'info':'')),'None.');
  also(note('Worked out pod by pod: for each pair of namespaces, which pods\' policies let a connection out and which let it in, with named ports matched to the pods\' own ports and port ranges kept. A blue dot means only some pods on one side are covered. '+A.openPairs+' more pairs have no NetworkPolicy on either side and are not drawn. Not modeled: host-network pods, which no policy covers; and ipBlock rules that happen to match pod addresses.'))}
 if(L==='egress'){const by=k=>A.egress.filter(e=>e.kind===k);
  say('open','No egress policy',by('open').map(e=>row(e.ns.id,e.ns.name,'No NetworkPolicy limits where its '+(e.ns.net.length===1?'pod sends':e.ns.net.length+' pods send'),'','warn')),'None.');
  say('net','Public addresses, by policy',by('net').map(e=>row(e.ns.id,e.ns.name,e.by.join(', ')+' on '+pstr(e.ports||'any')+(e.any?'; names no destination, so private addresses too':e.except&&e.except.length?', except '+e.except.length+(e.except.length===1?' range':' ranges'):''))),'None.');
  say('lan','Private ranges, by policy',by('lan').map(e=>row('ext:'+e.to,e.ns.name+' to '+e.to,e.by.join(', ')+' on '+pstr(e.ports||'any'))),'None.');
  say('nodes','From the nodes',[...A.registries.filter(r=>r.outside).map(r=>row('ext:public','Images from '+r.name,r.images.size+(r.images.size===1?' image on ':' images on ')+r.nodes.size+(r.nodes.size===1?' node':' nodes'))),...A.zones.filter(z=>z.targets.some(t=>t.file)).map(z=>row('ext:resolver','DNS: '+(z.zone==='.'?'everything else':z.zone),'the Corefile forwards it to '+z.targets.find(t=>t.file).file))],'None.');
  const objs=[...new Set(A.fx.map(f=>f.ns||'flux-system'))].flatMap(ns=>{const fs=A.fx.filter(f=>(f.ns||'flux-system')===ns),bk={},prov=fs.filter(f=>f.kind==='Provider');fs.filter(f=>/Repository$|^Bucket$/.test(f.kind)).forEach(f=>bk[f.kind]=(bk[f.kind]||0)+1);
   return[...(Object.keys(bk).length?[row('flux:'+ns,'Flux sources in '+ns,Object.entries(bk).map(([k,n])=>n+' '+k).join(', '))]:[]),...(prov.length?[row('flux:'+ns,'Flux Providers in '+ns,prov.map(p=>p.name+(p.ptype?' ('+p.ptype+')':'')).join(', '))]:[])]});
  A.issuers.filter(i=>i.type==='ACME').forEach(i=>objs.push(row(i.ns?'ns:'+i.ns:'det:certmanager','ACME issuer '+i.name,i.kind)));
  if(objs.length){say('objs','Objects that hold an address',objs);also(note('Each names somewhere to connect to. The addresses are not shown, so no path is drawn.'))}}
 if(L==='control'){say('api','API server',A.nodes.filter(n=>n.api).map(n=>row(n.id,n.short+' '+n.ip+':'+n.api,'Endpoint of Service default/kubernetes'+(A.apiSvc?' ('+A.apiSvc.cip+':'+A.apiSvc.ports.map(p=>p.port).join(', ')+')':''))));
  say('hooks','Admission webhooks',A.hooks.map(x=>row(x.id,x.name,x.kind.replace('WebhookConfiguration','')+' to '+x.targets.map(t=>t.ns+'/'+t.svc).join(', ')+(x.fail?'; failurePolicy Fail'+(x.fail<x.n?' for '+x.fail+' of '+x.n:''):''),'',A.st[x.id])),'None.');
  say('policies','Admission policies',A.admitPolicies.map(x=>row(x.id,x.name,x.bound===null?'':x.bound?x.acts.join(', '):'no binding, so not in use')));
  say('apis','APIServices',A.apis.map(x=>row(x.id,x.name,x.ns+'/'+x.svc,'',A.st[x.id])),'None.');
  say('ports','Each node\'s own ports',A.nodes.filter(n=>n.sys?.length).map(n=>row(n.id,n.short,n.sys.map(s=>s.port+'/'+s.proto+' '+s.what).join(', '))))}
 if(L==='dns'){say('zones','Zones forwarded',A.zones.map(z=>row(z.targets[0]&&z.targets[0].svc?z.targets[0].svc.id:'ext:resolver',z.zone==='.'?'Everything else':z.zone,z.targets.map(t=>t.file?t.file:t.svc?t.svc.ns+'/'+t.svc.name+' ('+t.svc.cip+')':t.ip).join(', ')+'; '+z.src)),'No Corefile read.');
  say('ports','DNS ports on the nodes',A.pub.filter(p=>p.port===53).map(p=>row(p.whatId,p.node.ip+':53/'+p.proto,p.what)),'None on port 53.');
  const hs=new Map(),name=(h,id,src,ips)=>{const x=hs.get(h)||hs.set(h,{id,ips:new Set(),src:[]}).get(h);ips.forEach(ip=>x.ips.add(ip));x.src.push(src)};
  A.gws.forEach(g=>g.listeners.filter(l=>l.host).forEach(l=>name(l.host,g.id,'Gateway '+g.name+' listener '+l.name,g.addrs)));
  A.routes.forEach(r=>r.hosts.forEach(h=>name(h,r.id,r.kind+' '+r.ns+'/'+r.name,r.parents.flatMap(p=>(A.R['gw:'+p.ns+'/'+p.name]||{addrs:[]}).addrs))));
  A.ings.forEach(i=>i.hosts.forEach(h=>name(h,i.id,'Ingress '+i.ns+'/'+i.name,i.lb)));
  A.svcs.forEach(s=>Object.keys(s.ann||{}).filter(k=>/\/hostname$/.test(k)).forEach(k=>String(s.ann[k]).split(',').forEach(h=>name(h.trim(),s.id,'Service '+s.ns+'/'+s.name,s.lb))));
  say('hosts','Hostnames',[...hs].sort((a,b)=>a[0].localeCompare(b[0])).map(([h,x])=>row(x.id,h,[...x.ips].concat(x.src).join(', '))),'No object states one.');
  also(note('Names and addresses as Gateways, routes, Ingresses and hostname annotations state them. No object says which DNS server answers for them.'))}
 if(L==='health'){say('found','Findings, one by one',A.issues.map(i=>row(i.id,i.t,'','',i.sev)),'None.');
  say('certs','Certificates',A.certs.map(c=>row(c.id,c.ns+'/'+c.name,c.dns.slice(0,3).join(', ')+(c.dns.length>3?' and '+(c.dns.length-3)+' more':''),c.days!==null?(c.days<0?'expired':c.days+' days'):'',A.st[c.id])));
  say('flux','Flux',[...new Set(A.fx.map(f=>f.ns||'flux-system'))].map(ns=>{const fs=A.fx.filter(f=>(f.ns||'flux-system')===ns),nb=fs.filter(f=>f.bad).length,off=fs.filter(f=>f.paused).length;return row('flux:'+ns,'Flux objects in '+ns,fs.length+(fs.length===1?' object; ':' objects; ')+([nb&&nb+' not Ready',off&&off+' paused'].filter(Boolean).join(', ')||'all Ready'),'',A.st['flux:'+ns])}));
  const off=A.fx.filter(f=>f.paused);say('paused','Paused',off.map(f=>row('flux:'+(f.ns||'flux-system'),f.kind+' '+f.name,'in '+f.ns)));if(off.length)also(note('spec.suspend is true: someone told Flux to leave these alone. That is a choice, so it is not counted as a problem.'));
  const idle=A.wks.filter(rests);say('idle','Asked to run nothing',idle.map(w=>row(w.id,w.kind+' '+w.name,(w.paused?'suspended':'scaled to 0')+', in '+w.ns)));if(idle.length)also(note('spec.replicas is 0 or spec.suspend is true. That is a setting, so it is not counted as a problem.'))}
 if(L==='storage'){const who=v=>[...new Set(v.pods.map(p=>p.name))].join(', ')||v.by.map(restText).join('; '),orphan=v=>!v.pods.length&&!v.by.length,sorted=A.vols.slice().sort((a,b)=>(a.only?.name||'').localeCompare(b.only?.name||'')||a.ns.localeCompare(b.ns)||a.name.localeCompare(b.name)),spare=sorted.filter(orphan),used=sorted.filter(v=>!orphan(v)),by=f=>used.filter(f);
  const vr=(v,sub)=>row(v.id,v.ns+'/'+v.name,sub,v.size,A.st[v.id]);
  say('one','Tied to one machine',by(v=>v.only).map(v=>vr(v,v.only.short+', used by '+who(v))),used.length?'None.':'');
  if(by(v=>v.only).length)also(note('Their PersistentVolumes name that machine in nodeAffinity, so what uses them can run nowhere else.'));
  say('some','Tied to some machines',by(v=>v.tied&&!v.only).map(v=>vr(v,tie(v)+', used by '+who(v))));
  say('free','Not tied to a machine',by(v=>v.free).map(v=>vr(v,(v.src?v.src+', ':'')+'used by '+who(v))));
  say('open','Not bound yet',by(v=>!v.pv).map(v=>vr(v,'for '+who(v))));
  say('unread','PersistentVolume not read',by(v=>v.pv&&!v.free&&!v.tied).map(v=>vr(v,'used by '+who(v))));
  say('spare','Claims no pod uses',spare.map(v=>vr(v,[tie(v),v.owner?'owned by '+v.owner.kind+' '+v.owner.name:'',v.since?'none since '+stamp(v.since):''].filter(Boolean).join(', '))));if(spare.length)also(note('No Deployment, StatefulSet, DaemonSet or CronJob that was read names them either. What owns one may still use it now and then.'));
  say('loose','Volumes no claim holds',A.loose.map(v=>row(v.id,v.was||v.name,[v.phase,tie(v)].filter(Boolean).join(', '),v.size)))}
 return{head,more,sections}}
/** The path to and from an object: what leads to it from the LAN or the API server, what it leads to, and the needs it
    declares. Each step is one an object records: a route's backend, a webhook's target, a Service's endpoint. What only
    shares its namespace is not on it. A hop marked `with` stands beside the one before it, not after it.
    null: nothing leads to it or from it. */
function tracePath(id){
 const r=A.R[id];if(!r)return null;
 const uniq=xs=>[...new Set(xs.filter(Boolean))],svcsOf=x=>uniq(x.backs.map(b=>A.svcBy(b.ns,b.svc)));
 const cf=q=>((q.ann||{})['hosting.jarvis.io/copied-from']||'').match(/^([^/]+)\/([^:]+)/);      // the Service a need was answered with
 const isWay=/Route(TCP|UDP)?$|^Ingress$/.test(r.kind),ns=r.kind==='Namespace'?r:r.kind==='App'?A.nsMap[r.ns]:null,vol=r.kind==='PersistentVolumeClaim'?r:null;
 if(!ns&&!isWay&&!vol&&r.kind!=='Pod'&&r.kind!=='Service')return null;
 const needsOf=(n,pods)=>n.pols.filter(q=>q.name.startsWith('env-need-')&&cf(q)).map(q=>({q,from:pods.filter(p=>selMatch(q.sel,p.labels))})).filter(x=>x.from.length);
 const svcs=vol?uniq(vol.pods.flatMap(p=>p.svcs||[])):r.kind==='Pod'?(r.svcs||[]).slice():r.kind==='Service'?[r]:ns?ns.svcs.slice():svcsOf(r);
 const own=ns?ns.pods.filter(p=>!p.done):[],pods=vol?vol.pods.slice():r.kind==='Pod'?[r]:ns?own.filter(p=>(p.svcs||[]).length||p.vols.length||needsOf(ns,[p]).length):uniq(svcs.flatMap(s=>s.backs));
 const ways=isWay?[r]:[...A.routes,...A.ings].filter(x=>!x.redirect&&(ns&&x.ns===ns.name||svcsOf(x).some(s=>svcs.includes(s))));
 if(ns)ways.forEach(x=>svcsOf(x).forEach(s=>{if(!svcs.includes(s))svcs.push(s)}));
 const ids=new Set([id]),hops=[],seenHop=new Set(),edgesOut=[],seenEdge=new Set();
 const addHop=(step,hid,label,sub,kind)=>{const k=hid+'|'+label;if(seenHop.has(k))return;seenHop.add(k);hops.push({id:hid,label,sub:sub||'',kind,step,with:hops.length>0&&hops.at(-1).step===step})};
 const addEdge=(k,eids,t)=>{if(!eids.every(x=>x&&(x.startsWith('out:')||has(x))))return;const key=k+'|'+eids.join('>');if(seenEdge.has(key))return;seenEdge.add(key);edgesOut.push({k,key,ids:eids,meta:{t,ts:[t]}});eids.forEach(x=>ids.add(x))};
 const short=p=>p.name.replace(/-[a-z0-9]{8,10}-[a-z0-9]{5}$/,''),ports=s=>uniq(s.ports.map(p=>':'+p.port)).join(', ');
 const at=ways.length?2:0,named=ss=>svcs.length>1?', at Service '+uniq(ss).map(s=>s.name).join(', '):'';      // at: beside the hostnames, or beside the router
 /* in from the LAN: the LoadBalancer Services a route comes in by, or that are on the path themselves; or the address its Gateway or Ingress has */
 const doors=uniq(ways.flatMap(A.doorsOf)),open=uniq([...doors,...svcs.filter(s=>s.type==='LoadBalancer')]).filter(s=>s.lb.length);
 const gwsOf=x=>(x.parents||[]).map(q=>A.R['gw:'+q.ns+'/'+q.name]).filter(Boolean);
 if(open.length||ways.some(x=>(x.lb||[]).length||gwsOf(x).some(g=>g.addrs.length)))addHop(0,'lab:router','Router · LAN','from outside the cluster','ingress'),ids.add('lab:router');
 open.forEach(s=>{ids.add(s.id);s.lb.forEach(ip=>{const n=A.nodeByIp[ip];if(!n)return;ids.add(n.id);addEdge('in',['out:'+n.id,n.id],'LAN to '+n.short);addEdge('lb',[n.id,s.id],n.short+' publishes '+s.ns+'/'+s.name)})});
 doors.forEach(s=>s.backs.forEach(p=>{ids.add(p.id);if(p.node)ids.add(p.node.id)}));
 const through=x=>{const d=uniq(A.doorsOf(x));return d.length?'through Service '+d.map(s=>s.name).join(', '):''};
 uniq(ways.flatMap(gwsOf)).forEach(g=>{ids.add(g.id);
  const on=uniq(ways.flatMap(x=>(x.parents||[]).filter(q=>q.ns===g.ns&&q.name===g.name).map(q=>q.section)));
  addHop(1,g.id,'Gateway · '+g.name,[on.length?'listener '+on.join(', '):'',through(g)].filter(Boolean).join(' · '),'gw');A.doorsOf(g).filter(Boolean).forEach(d=>addEdge('web',[d.id,g.id],'Gateway '+g.name))});
 ways.forEach(x=>{ids.add(x.id);const gws=gwsOf(x),to=svcsOf(x).filter(s=>svcs.includes(s)),host=x.hosts[0]||x.name;
  addHop(2,x.id,host,[x.kind,gws.length?'':through(x),ways.length>1&&to.length?'to Service '+to.map(s=>s.name).join(', '):''].filter(Boolean).join(' · '),'route');
  to.forEach(s=>(gws.length?gws:A.doorsOf(x).filter(Boolean)).forEach(g=>addEdge('web',[g.id,s.id],host+' to '+s.name)))});
 /* in from the API server: the webhooks and APIServices that name a Service on the path */
 const hooks=A.hooks.filter(h=>h.targets.some(t=>svcs.includes(A.svcBy(t.ns,t.svc)))),apis=A.apis.filter(a=>svcs.includes(A.svcBy(a.ns,a.svc))),apiN=A.nodes.filter(n=>n.api);
 if(apiN.length&&hooks.length+apis.length){const some=(xs,one)=>xs.length===1?one+' '+xs[0].name:xs.length?xs.length+' '+one+'s':'';
  addHop(at,apiN[0].id,'API server','calls '+[some(hooks,'admission webhook'),some(apis,'APIService')].filter(Boolean).join(' and ')+named(svcs.filter(s=>[...hooks.flatMap(h=>h.targets),...apis].some(t=>A.svcBy(t.ns,t.svc)===s))),'ingress');
  apiN.forEach(n=>{hooks.forEach(h=>h.targets.forEach(t=>{const s=A.svcBy(t.ns,t.svc);if(svcs.includes(s))addEdge('hook',[n.id,s.id],'The API server calls '+h.name)}));apis.forEach(a=>addEdge('ctl',[n.id,A.svcBy(a.ns,a.svc).id],'The API server proxies '+a.name))})}
 /* in from an app that declares a need for one */
 A.pols.forEach(q=>{const m=q.name.startsWith('env-need-')&&cf(q),s=m&&A.svcBy(m[1],m[2]),n=A.nsMap[q.ns];if(!s||!svcs.includes(s)||s.ns===q.ns)return;const from=n.pods.filter(p=>!p.done&&selMatch(q.sel,p.labels));if(!from.length)return;
  addHop(at,from[0].id,n.labels['hosting.jarvis.io/app']||n.name,'declares a need for it ('+q.name.slice(9)+')'+named([s]),'need');from.forEach(p=>{ids.add(p.id);if(p.node)ids.add(p.node.id);addEdge('reach',[p.id,s.id],n.name+' needs '+q.name.slice(9)+' ('+s.ns+'/'+s.name+')')})});
 /* the Services and the pods behind them; with several Services, each pod says which are its own */
 const addPods=(step,ps,from)=>{ps.forEach(p=>{ids.add(p.id);if(p.node)ids.add(p.node.id);const mine=from.length>1?from.filter(s=>s.backs.includes(p)):[];
   addHop(step,p.id,short(p),[p.node?'on '+p.node.short:p.phase,ps.length>1&&mine.length?'behind '+mine.map(s=>s.name).join(', '):''].filter(Boolean).join(' · '),'pod');from.forEach(s=>{if(s.backs.includes(p))addEdge('back',[s.id,p.id],'Endpoint '+p.name)})});
  /* what they keep, and where that is. From a volume, only that one */
  uniq(ps.flatMap(p=>p.vols)).filter(v=>!vol||v===vol).forEach(v=>{const mine=ps.filter(p=>v.pods.includes(p));ids.add(v.id);if(v.only)ids.add(v.only.id);
   addHop(step+1,v.id,'Volume · '+v.name,[v.size,tie(v),ps.length>1?'used by '+(mine.length===ps.length?'all of them':mine.map(short).join(', ')):''].filter(Boolean).join(' · '),'vol');mine.forEach(p=>addEdge('vol',[p.id,v.id],p.name+' uses '+v.name));if(v.only)addEdge('vol',[v.id,v.only.id],v.name+' is tied to '+v.only.short)});
  ps.forEach(p=>{if(p.gpuClaim)addHop(step+1,p.node?p.node.id:p.id,'GPU · '+p.gpuClaim.product,[p.gpuClaim.memory,p.node?p.node.short:''].filter(Boolean).join(' · '),'gpu')})};
 svcs.sort((a,b)=>(b.type==='LoadBalancer')-(a.type==='LoadBalancer')).forEach(s=>{ids.add(s.id);addHop(3,s.id,'Service · '+s.name,[s.type==='ClusterIP'?'':s.type,ports(s)].filter(Boolean).join(' '),'svc')});
 addPods(4,pods,svcs);
 /* out: the needs its pods' policies declare, then the needs of what answers those */
 const seenNs=new Set(),queue=vol?[]:uniq(pods.map(p=>A.nsMap[p.ns])).map(n=>({n,pods:pods.filter(p=>p.ns===n.name),deep:0}));let step=6;
 while(queue.length){const cur=queue.shift();if(seenNs.has(cur.n)||cur.deep>3)continue;seenNs.add(cur.n);
  for(const{q,from}of needsOf(cur.n,cur.pods)){const m=cf(q),s=A.svcBy(m[1],m[2]);
   const who=cur.n.labels['hosting.jarvis.io/app']||cur.n.name;addHop(step,s?s.id:q.id,'Need · '+q.name.slice(9),'declared by '+who,'need');
   if(s){ids.add(s.id);from.forEach(p=>addEdge('reach',[p.id,s.id],who+' needs '+q.name.slice(9)+' ('+s.ns+'/'+s.name+')'));
    addHop(step+1,s.id,'Service · '+s.name,[s.ns,ports(s)].join(' '),'svc');addPods(step+2,s.backs,[s]);queue.push({n:A.nsMap[s.ns],pods:s.backs,deep:cur.deep+1})}
   step+=5}}
 if(!hops.slice(1).some(h=>!h.with))return null;
 [...ids].forEach(x=>{const o=A.R[x];if(o&&o.ns)ids.add('ns:'+o.ns)});
 return{rootId:id,ns:ns?ns.name:r.ns,title:r.name,ids,edgeKeys:new Set(edgesOut.map(f=>f.key)),edges:edgesOut,hops}}
return{lensesNow,edgeKinds,colorMode,lensEdges,neighbors,touchIds,edgesFor,tracePath,makerColor,describe,describe0,lensPanel,PRESET,LD,RF,BADK,edgeOf}}
