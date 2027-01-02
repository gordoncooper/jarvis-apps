// data/analyze.js: turns Kubernetes objects into the cluster model the world reads.
//
// Pure: no three.js, no DOM. It runs in the page today and can move to a Web Worker or to the
// server (behind a read-only service account) unchanged, so the page only draws.
//
//   const A = analyze(items, { at });   // items: a kubectl List's items (any kinds; unknown ones are skipped)
//                                       // at: when they were read; without it, the newest heartbeat a node reports
//
// A holds records by id (A.R), lists (nodes, nsList, pods, svcs, pols, gws, routes, ings, hooks, apis,
// zones, events, fx, certs, issuers, japps, wks, vols, loose), what was missing from what it was given (part, a sentence), findings (pub, sys, reach, openPairs, egress, outIn, cidrs,
// ext, issues, st) and what was detected (det, detect). Record ids are prefixed by kind:
// node:, ns:, pod:, svc:, pol:, gw:, rt:, ir:, ing:, cert:, fx:, app:, hook:, vap:, api:, wk: (a Deployment, StatefulSet,
// DaemonSet or CronJob), vol: (a PersistentVolumeClaim with the volume bound to it), pv: (a volume bound to none).
// Everything here is a field some object holds, or what the Kubernetes API itself says that field means. Nothing is found
// by a product's name or image, and no sentence says how a product behaves: that would have to be kept right for every
// product and version. What was not given is not said to be missing or open. Add-ons are read by their API group, k3s and
// Jarvis by their own labels and annotations (and k3s's coredns ConfigMap, by name), each only when present.
import { workloadOf } from './incidents.js';
const PRIV=[['10.0.0.0',8],['172.16.0.0',12],['192.168.0.0',16],['100.64.0.0',10],['169.254.0.0',16],['127.0.0.0',8]];
const ip2n=ip=>(ip||'').split('.').reduce((a,b)=>a*256+(+b||0),0);
export function isPrivate(cidr){const[ip,l]=String(cidr).split('/'),len=l===undefined?32:+l;if(len===0)return false;
 if(ip.includes(':'))return/^(f[cd]|fe[89ab])/i.test(ip)&&len>=7||ip==='::1';const n=ip2n(ip);return PRIV.some(([b,m])=>len>=m&&Math.floor(n/2**(32-m))===Math.floor(ip2n(b)/2**(32-m)))}
export function selMatch(sel,labels){if(!sel)return true;labels=labels||{};const ml=sel.matchLabels||{};for(const k in ml)if(labels[k]!==ml[k])return false;
 for(const e of sel.matchExpressions||[]){const v=labels[e.key],vs=e.values||[];if(e.operator==='In'&&!vs.includes(v))return false;if(e.operator==='NotIn'&&vs.includes(v))return false;if(e.operator==='Exists'&&v===undefined)return false;if(e.operator==='DoesNotExist'&&v!==undefined)return false}return true}
/** A label selector, written out. */
export const selText=s=>[...Object.entries((s||{}).matchLabels||{}).map(([k,v])=>k==='kubernetes.io/metadata.name'?v:k+'='+v),...((s||{}).matchExpressions||[]).map(e=>e.operator==='Exists'?'with label '+e.key:e.operator==='DoesNotExist'?'without label '+e.key:e.key+(e.operator==='In'?' in (':' not in (')+(e.values||[]).join(', ')+')')].join(', ');
export const pstr=ps=>ps==='any'?'any port':ps.map(p=>(p.port??'any')+(p.endPort?'-'+p.endPort:'')+'/'+(p.protocol||'TCP')+(p.name&&!/^\d/.test(String(p.port))?'':p.name?' ('+p.name+')':'')).join(', ');
function parseCorefile(txt,src){const out=[];let zone=null,depth=0;
 for(const raw of String(txt||'').split('\n')){const line=raw.replace(/#.*/,'').trim();if(!line)continue;
  if(depth===0){const m=line.match(/^([^\s{]+)\s*\{/);if(m){zone=m[1].replace(/:\d+$/,'');depth=1;continue}}
  else{const f=line.match(/^forward\s+(\S+)\s+([^{]+)/);if(f&&depth===1)out.push({zone,from:f[1],to:f[2].trim().split(/\s+/),src});depth+=(line.match(/\{/g)||[]).length-(line.match(/\}/g)||[]).length;if(depth<0)depth=0}}
 return out}
const scrubU=x=>String(x).replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s'"]+/gi,'(a URL)').replace(/\b[\w.-]+@[\w.-]+:[\w.\/~-]+/g,'(a URL)');
function maker(o){const m=o.metadata||{},l=m.labels||{},a=m.annotations||{};
 if(l['kustomize.toolkit.fluxcd.io/name'])return{who:'Flux',how:'Kustomization '+(l['kustomize.toolkit.fluxcd.io/namespace']?l['kustomize.toolkit.fluxcd.io/namespace']+'/':'')+l['kustomize.toolkit.fluxcd.io/name']};
 if(l['helm.toolkit.fluxcd.io/name'])return{who:'Flux',how:'HelmRelease '+(l['helm.toolkit.fluxcd.io/namespace']?l['helm.toolkit.fluxcd.io/namespace']+'/':'')+l['helm.toolkit.fluxcd.io/name']};
 if(l['svccontroller.k3s.cattle.io/svcname'])return{who:'k3s',how:'ServiceLB, for Service '+l['svccontroller.k3s.cattle.io/svcname']};
 if('objectset.rio.cattle.io/id' in a)return{who:'k3s',how:'k3s\'s bundled manifests'};
 if(l['endpointslice.kubernetes.io/managed-by'])return{who:'Kubernetes',how:l['endpointslice.kubernetes.io/managed-by']};
 const by=l['app.kubernetes.io/managed-by'];if(by)return{who:by,how:'label app.kubernetes.io/managed-by'+(a['meta.helm.sh/release-name']?', release '+(a['meta.helm.sh/release-namespace']?a['meta.helm.sh/release-namespace']+'/':'')+a['meta.helm.sh/release-name']:'')};
 const ow=(m.ownerReferences||[])[0];if(ow)return{who:/^(ReplicaSet|StatefulSet|DaemonSet|Job|CronJob|Deployment|Node)$/.test(ow.kind)?'Kubernetes':ow.kind,how:'owned by '+ow.kind+' '+ow.name};
 const mf=(m.managedFields||[]).filter(x=>x.manager&&!x.subresource).sort((x,y)=>String(y.time||'').localeCompare(String(x.time||'')));      // a status is written by whoever runs it, not by its maker
 if(mf.length)return{who:mf[0].manager.replace(/@.*/,''),how:'last written by '+mf[0].manager+(mf[0].operation?' ('+mf[0].operation+')':'')+', from managedFields'};
 return{who:'Other',how:'nothing on the object says'}}
/** What a PersistentVolume is made from: the one key of its spec that isn't one all volumes have. A CSI volume says its driver. */
const PVKEYS=/^(capacity|accessModes|claimRef|persistentVolumeReclaimPolicy|storageClassName|mountOptions|volumeMode|nodeAffinity|volumeAttributesClassName)$/;
const pvSource=sp=>(sp.csi||{}).driver||Object.keys(sp).find(k=>!PVKEYS.test(k))||'';
/** The nodes a required node selector allows: any one term will do, a term needs all of its lines, an empty one allows none. */
const allowed=(terms,nodes)=>nodes.filter(n=>(terms||[]).some(t=>{const f=t.matchFields||[],e=t.matchExpressions||[],num=x=>/^[GL]t$/.test(x.operator);
 return f.length+e.length>0&&selMatch({matchExpressions:f},{'metadata.name':n.name})&&selMatch({matchExpressions:e.filter(x=>!num(x))},n.labels)
  &&e.filter(num).every(x=>x.operator==='Gt'?+n.labels[x.key]>+x.values[0]:+n.labels[x.key]<+x.values[0])}));
/** A Go duration ('1h30m', '10m0s') in milliseconds, or 0. */
const dur=s=>[...String(s||'').matchAll(/([\d.]+)(h|ms|m|s)/g)].reduce((t,[,n,u])=>t+n*{h:36e5,m:6e4,s:1e3,ms:1}[u],0);
/* When what happened is over. A container that keeps crashing starts again every five minutes at most. A controller that
   keeps failing tries again within 17 (client-go's longest wait), so an event half an hour old has stopped. */
const RESTARTS=36e5,EVENT=18e5;
/** A moment as text, to the minute, in UTC. */
const own=r=>((r.ann||{})['kubernetes.io/description']||'').trim();
/** What a thing says it is for. Without words of its own, a pod has those of the Services that select it, and a namespace
 *  labeled as one app those of its Services: only where they all say the same, or they'd stand for what they aren't about. */
export function purpose(A,r){const ns=r.kind==='App'?A.nsMap[r.ns]:r,of=r.kind==='Pod'||(ns.labels||{})['hosting.jarvis.io/app']?ns.svcs:[];
 const said=[...new Set((of||[]).map(own).filter(Boolean))];return own(r)||own(ns)||(said.length===1?said[0]:'')}
export const stamp=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')+' UTC';
export function analyze(items,{at}={}){
 const read=Date.parse(at)||Math.max(0,...items.filter(o=>o&&o.kind==='Node').flatMap(o=>((o.status||{}).conditions||[]).map(c=>Date.parse(c.lastHeartbeatTime)||0))),now=read||Date.now();
 const B={};['Node','Namespace','Pod','Service','EndpointSlice','NetworkPolicy','Ingress','Gateway','HTTPRoute','GRPCRoute','TLSRoute','TCPRoute','UDPRoute','ValidatingWebhookConfiguration','MutatingWebhookConfiguration','APIService','Event','ConfigMap'].forEach(k=>B[k]=[]);
 items.forEach(o=>{if(o&&o.kind&&B[o.kind]&&o.metadata&&o.metadata.name)B[o.kind].push(o)});
 /* Not every feed has these. Kept apart, because a kind in B is taken as read even when it holds nothing. */
 const X={};['Deployment','StatefulSet','DaemonSet','CronJob','PersistentVolume','PersistentVolumeClaim'].forEach(k=>X[k]=items.filter(o=>o&&o.kind===k&&o.metadata&&o.metadata.name));
 /* Which part of a cluster this is. Every cluster has Nodes, Namespaces, Pods and, in namespace default, the Service
    kubernetes with its EndpointSlice; without one of them only a part was given (one namespace, a few kinds). What a part
    doesn't show is not called missing: a finding needs the objects it rests on. */
 const own=o=>o.metadata.namespace==='default'&&(o.kind==='Service'?o.metadata.name:(o.metadata.labels||{})['kubernetes.io/service-name'])==='kubernetes';
 const all=k=>/^(Service|EndpointSlice)$/.test(k)?B[k].some(own):B[k].length>0,unread=['Node','Namespace','Pod','Service','EndpointSlice'].filter(k=>!all(k));
 const sayKinds=(t,f)=>{const ks=unread.filter(f);return ks.length?t+ks.map(k=>k+'s').join(', ').replace(/, ([^,]*)$/,' or $1'):''};
 const part=unread.length?'Only part of a cluster was read: '+[sayKinds('no ',k=>!B[k].length),sayKinds('not all ',k=>B[k].length)].filter(Boolean).join(', and ')+'. What is missing here may still exist.':'';
 const L=o=>o.metadata.labels||{},AN=o=>o.metadata.annotations||{},cnd=(cs,t)=>((cs||[]).find(c=>c.type===t)||{}).status;
 const R={},nodes=[],nsMap={},pods=[],svcs=[],pols=[],gws=[],routes=[],ings=[],hooks=[],apis=[],issues=[];
 const put=r=>{R[r.id]=r;return r};
 B.Node.forEach(o=>{const st=o.status||{},ad=st.addresses||[],l=L(o),a=AN(o);nodes.push(put({id:'node:'+o.metadata.name,kind:'Node',name:o.metadata.name,short:o.metadata.name.split('.')[0],
  ip:(ad.find(x=>x.type==='InternalIP')||{}).address||'',ext:(ad.find(x=>x.type==='ExternalIP')||{}).address||'',podCIDR:(o.spec||{}).podCIDR||'',labels:l,ann:a,taints:(o.spec||{}).taints||[],
  ready:cnd(st.conditions,'Ready')==='True',readyRaw:cnd(st.conditions,'Ready')||'not reported',netUn:cnd(st.conditions,'NetworkUnavailable')==='True',kubelet:((st.daemonEndpoints||{}).kubeletEndpoint||{}).Port,ver:(st.nodeInfo||{}).kubeletVersion||'',
  cp:l['node-role.kubernetes.io/control-plane']==='true'||l['node-role.kubernetes.io/master']==='true',etcd:l['node-role.kubernetes.io/etcd']==='true',lbLabel:l['svccontroller.k3s.cattle.io/enablelb'],
  flannel:a['flannel.alpha.coreos.com/backend-type'],maker:maker(o),jroles:Object.keys(l).filter(k=>k.startsWith('node-role.jarvis.io/')&&l[k]==='true').map(k=>k.split('/')[1]).filter(r=>r!=='dedicated'),pods:[],pins:[],gpus:[]}))});
 const shorts={};nodes.forEach(n=>shorts[n.short]=(shorts[n.short]||0)+1);nodes.forEach(n=>{if(shorts[n.short]>1)n.short=n.name});
 const nodeByName={},nodeByIp={};nodes.forEach(n=>{nodeByName[n.name]=n;if(n.ip)nodeByIp[n.ip]=n;if(n.ext)nodeByIp[n.ext]=n});
 const nsOf=name=>nsMap[name]||(nsMap[name]=put({id:'ns:'+name,kind:'Namespace',name,labels:{'kubernetes.io/metadata.name':name},pods:[],svcs:[],pols:[],routes:[],gws:[],ings:[],vols:[],wks:[],svclb:0,ann:{},certs:[],apps:[],layer:'',fluxN:0,maker:{who:'Other',how:'no Namespace object read'}}));
 B.Namespace.forEach(o=>{const n=nsOf(o.metadata.name);n.labels=Object.assign({'kubernetes.io/metadata.name':o.metadata.name},L(o));n.ann=AN(o);n.maker=maker(o);n.layer=n.labels['jarvis.io/layer']||(n.labels['hosting.jarvis.io/app']?'app':'')});
 /* the platform is applied from somewhere, and its own namespaces name it: that one is part of it, though nothing labels it */
 Object.values(nsMap).forEach(n=>{const from=/^(platform|feature)$/.test(n.layer)&&nsMap[n.labels['kustomize.toolkit.fluxcd.io/namespace']];if(from&&!from.layer)from.applies=true});
 B.Pod.forEach(o=>{const m=o.metadata,sp=o.spec||{},st=o.status||{},cs=st.containerStatuses||[],l=L(o),ns=nsOf(m.namespace||'default');
  const svclb=l['svccontroller.k3s.cattle.io/svcname']?{name:l['svccontroller.k3s.cattle.io/svcname'],ns:l['svccontroller.k3s.cattle.io/svcnamespace']||m.namespace}:null;
  const p=put({id:'pod:'+ns.name+'/'+m.name,kind:'Pod',ns:ns.name,name:m.name,born:Date.parse(m.creationTimestamp)||0,node:nodeByName[sp.nodeName]||null,nodeName:sp.nodeName||'',ip:st.podIP||'',hostNet:!!sp.hostNetwork,phase:st.phase||'',
   ready:cnd(st.conditions,'Ready')==='True',restarts:cs.reduce((s,c)=>s+(c.restartCount||0),0),
   again:Math.max(0,...cs.filter(c=>c.restartCount).map(c=>Date.parse(((c.lastState||{}).terminated||{}).finishedAt)||Date.parse(((c.state||{}).running||{}).startedAt)||0)),reason:cs.map(c=>((c.state||{}).waiting||{}).reason||((c.state||{}).terminated||{}).reason||'').find(x=>x&&x!=='Completed'&&x!=='ContainerCreating'&&x!=='PodInitializing')||st.reason||'',labels:l,owner:(m.ownerReferences||[])[0]||null,
   images:[...new Set([...(sp.containers||[]),...(sp.initContainers||[])].map(c=>c.image))],ports:(sp.containers||[]).flatMap(c=>(c.ports||[]).map(q=>({port:q.containerPort,proto:q.protocol||'TCP',name:q.name,hostPort:q.hostPort}))),svclb,maker:maker(o),mounts:(sp.volumes||[]).map(v=>(v.configMap||{}).name).filter(Boolean),claims:[...new Set((sp.volumes||[]).map(v=>v.ephemeral?m.name+'-'+v.name:(v.persistentVolumeClaim||{}).claimName).filter(Boolean))],vols:[],wk:null,unfit:(st.conditions||[]).some(c=>c.type==='PodScheduled'&&c.status==='False'&&c.reason==='Unschedulable')});
  pods.push(p);if(p.node)p.node.pods.push(p);if(svclb)ns.svclb++;else ns.pods.push(p)});
 /* Workloads: what each asks for and has, by its own status. want: null for a CronJob, which asks for runs, not pods */
 const wks=[],wkBy=(ns,k,n)=>R['wk:'+ns+'/'+k+'/'+n];
 ['Deployment','StatefulSet','DaemonSet','CronJob'].forEach(K=>X[K].forEach(o=>{const sp=o.spec||{},st=o.status||{},ns=nsOf(o.metadata.namespace||'default'),ds=K==='DaemonSet',cj=K==='CronJob',no=(st.conditions||[]).find(c=>c.type==='ReplicaFailure'&&c.status==='True');
  const w=put({id:'wk:'+ns.name+'/'+K+'/'+o.metadata.name,kind:K,ns:ns.name,name:o.metadata.name,want:cj?null:ds?st.desiredNumberScheduled??null:sp.replicas??1,have:(ds?st.currentNumberScheduled:st.replicas)||0,ready:(ds?st.numberReady:st.readyReplicas)||0,
   refused:no?scrubU(no.message||no.reason||''):'',labels:cj?{}:((sp.template||{}).metadata||{}).labels||{},tpl:(((cj?(sp.jobTemplate||{}).spec:sp)||{}).template||{}).spec||{},sets:(sp.volumeClaimTemplates||[]).map(t=>(t.metadata||{}).name).filter(Boolean),schedule:sp.schedule||'',zone:sp.timeZone||'',paused:cj&&sp.suspend===true,last:Date.parse(st.lastScheduleTime)||0,good:Date.parse(st.lastSuccessfulTime)||0,pods:[],maker:maker(o)});
  wks.push(w);ns.wks.push(w)}));
 /* Whose a pod, ReplicaSet or Job is. A Deployment names its ReplicaSet with the hash its pods carry, a CronJob its Job with the minute */
 const wkUp=(ns,k,n)=>k==='ReplicaSet'?wkBy(ns,'Deployment',n.replace(/-[a-z0-9]{1,10}$/,'')):k==='Job'?wkBy(ns,'CronJob',n.replace(/-\d+$/,'')):wkBy(ns,k,n);
 pods.forEach(p=>{const o=p.owner;if(!o||o.kind==='ReplicaSet'&&!o.name.endsWith('-'+p.labels['pod-template-hash']))return;p.wk=wkUp(p.ns,o.kind,o.name)||null;if(p.wk)p.wk.pods.push(p)});
 /* done: it finished, or it failed and a later one of its workload runs or finished, which a CronJob notes when the pod is gone */
 pods.forEach(p=>{p.done=p.phase==='Succeeded'||p.phase==='Failed'&&((p.wk||{}).good>p.born||pods.some(q=>q!==p&&q.ns===p.ns&&q.born>=p.born&&(q.ready||q.phase==='Succeeded')&&workloadOf(q)===workloadOf(p)))});
 /* Volumes: each claim with what is bound to it, and which nodes that can be used on: a pod is only ever placed where the
    nodeAffinity of its PersistentVolumes allows. tied: those nodes; only: the one, if it is one; not tied: its volume names none */
 const pvs=new Map(X.PersistentVolume.map(o=>[o.metadata.name,o])),vols=[];
 const about=o=>{const sp=(o||{}).spec||{},need=(sp.nodeAffinity||{}).required,tied=need&&nodes.length?allowed(need.nodeSelectorTerms,nodes):undefined;
  return{read:!!o,src:pvSource(sp),keep:sp.persistentVolumeReclaimPolicy||'',tied,only:tied&&tied.length===1?tied[0]:undefined,free:!!o&&!need}};
 X.PersistentVolumeClaim.forEach(o=>{const sp=o.spec||{},st=o.status||{},ns=nsOf(o.metadata.namespace||'default');
  const v=put({id:'vol:'+ns.name+'/'+o.metadata.name,kind:'PersistentVolumeClaim',ns:ns.name,name:o.metadata.name,phase:st.phase||'',size:(st.capacity||{}).storage||((sp.resources||{}).requests||{}).storage||'',cls:sp.storageClassName||'',modes:st.accessModes||sp.accessModes||[],pv:sp.volumeName||'',owner:(o.metadata.ownerReferences||[])[0]||null,since:(st.conditions||[]).filter(c=>c.type==='Unused'&&c.status==='True').map(c=>Date.parse(c.lastTransitionTime)||0)[0]||0,...about(pvs.get(sp.volumeName)),pods:[],maker:maker(o)});
  vols.push(v);ns.vols.push(v)});
 /* by: the workloads whose pod template names a claim. A StatefulSet names its claims by their template, itself and a number */
 vols.forEach(v=>{v.by=nsMap[v.ns].wks.filter(w=>(w.tpl.volumes||[]).some(x=>(x.persistentVolumeClaim||{}).claimName===v.name)||w.sets.some(t=>v.name.startsWith(t+'-'+w.name+'-')&&/^\d+$/.test(v.name.slice((t+'-'+w.name+'-').length))))});
 pods.forEach(p=>{p.vols=p.claims.map(c=>R['vol:'+p.ns+'/'+c]).filter(Boolean);p.vols.forEach(v=>v.pods.push(p))});
 const loose=X.PersistentVolume.filter(o=>(o.status||{}).phase!=='Bound').map(o=>{const sp=o.spec||{},c=sp.claimRef;
  return put({id:'pv:'+o.metadata.name,kind:'PersistentVolume',name:o.metadata.name,phase:(o.status||{}).phase||'',size:(sp.capacity||{}).storage||'',cls:sp.storageClassName||'',modes:sp.accessModes||[],was:c?[c.namespace,c.name].filter(Boolean).join('/'):'',...about(o),maker:maker(o)})});
 B.Service.forEach(o=>{const m=o.metadata,sp=o.spec||{},ns=nsOf(m.namespace||'default');
  const s=put({id:'svc:'+ns.name+'/'+m.name,kind:'Service',ns:ns.name,name:m.name,type:sp.type||'ClusterIP',cip:sp.clusterIP||'',headless:sp.clusterIP==='None',
   ports:(sp.ports||[]).map(q=>({port:q.port,proto:q.protocol||'TCP',name:q.name,target:q.targetPort??q.port,nodePort:q.nodePort})),sel:sp.selector||null,ann:AN(o),
   lb:(((o.status||{}).loadBalancer||{}).ingress||[]).map(x=>x.ip||x.hostname).filter(Boolean),eps:[],alloc:sp.allocateLoadBalancerNodePorts,external:sp.externalName||'',maker:maker(o)});
  svcs.push(s);ns.svcs.push(s)});
 const svcBy=(ns,n)=>R['svc:'+ns+'/'+n];
 B.EndpointSlice.forEach(o=>{const s=svcBy(o.metadata.namespace,L(o)['kubernetes.io/service-name']);if(!s)return;s.sliced=true;
  (o.endpoints||[]).forEach(e=>(e.addresses||[]).forEach(ip=>{const tr=e.targetRef;s.eps.push({ip,ready:!e.conditions||e.conditions.ready!==false,node:e.nodeName||'',pod:tr&&tr.kind==='Pod'?R['pod:'+(tr.namespace||o.metadata.namespace)+'/'+tr.name]:null})}));
  s.slicePorts=(o.ports||[]).map(q=>q.port)});
 svcs.forEach(s=>{if(!s.eps.length&&s.sel)nsOf(s.ns).pods.forEach(p=>{if(selMatch({matchLabels:s.sel},p.labels))s.eps.push({ip:p.ip,ready:p.ready,node:p.nodeName,pod:p,guess:1})});
  s.backs=[...new Set(s.eps.map(e=>e.pod).filter(Boolean))];s.backs.forEach(p=>(p.svcs=p.svcs||[]).push(s));
  /* by: the workloads it is for, by the labels they give their pods; idle: the first of them, when they all ask for no pods */
  s.by=s.sel?nsMap[s.ns].wks.filter(w=>w.want!==null&&selMatch({matchLabels:s.sel},w.labels)):[];s.idle=!s.eps.length&&s.by.length&&s.by.every(w=>w.want===0)?s.by[0]:null});
 B.NetworkPolicy.forEach(o=>{const sp=o.spec||{},ns=nsOf(o.metadata.namespace||'default');
  const peer=x=>x.ipBlock?{ip:x.ipBlock}:{ns:x.namespaceSelector,pod:x.podSelector};
  const rule=(r,k)=>({peers:(r[k]||[]).map(peer),ports:r.ports&&r.ports.length?r.ports.map(q=>({port:q.port,protocol:q.protocol||'TCP',endPort:q.endPort})):'any'});
  const types=sp.policyTypes||(['Ingress'].concat(sp.egress?['Egress']:[]));
  const p=put({id:'pol:'+ns.name+'/'+o.metadata.name,kind:'NetworkPolicy',ns:ns.name,name:o.metadata.name,sel:sp.podSelector||{},types,ing:(sp.ingress||[]).map(r=>rule(r,'from')),eg:(sp.egress||[]).map(r=>rule(r,'to')),ann:AN(o),maker:maker(o)});
  pols.push(p);ns.pols.push(p)});
 B.Ingress.forEach(o=>{const sp=o.spec||{},ns=nsOf(o.metadata.namespace||'default'),backs=[],hosts=[];
  const to=b=>{const s=(b||{}).service;if(s)backs.push({ns:ns.name,svc:s.name,port:(s.port||{}).number||(s.port||{}).name})};to(sp.defaultBackend);
  (sp.rules||[]).forEach(r=>{if(r.host)hosts.push(r.host);((r.http||{}).paths||[]).forEach(pa=>to(pa.backend))});
  const g=put({id:'ing:'+ns.name+'/'+o.metadata.name,kind:'Ingress',ns:ns.name,name:o.metadata.name,hosts,backs,lb:(((o.status||{}).loadBalancer||{}).ingress||[]).map(x=>x.ip||x.hostname).filter(Boolean),cls:sp.ingressClassName||'',maker:maker(o)});ings.push(g);ns.ings.push(g)});
 B.Gateway.forEach(o=>{const sp=o.spec||{},ns=nsOf(o.metadata.namespace||'default');
  const g=put({id:'gw:'+ns.name+'/'+o.metadata.name,kind:'Gateway',ns:ns.name,name:o.metadata.name,cls:sp.gatewayClassName||'',listeners:(sp.listeners||[]).map(l=>({name:l.name,port:l.port,proto:l.protocol,host:l.hostname||'',certs:((l.tls||{}).certificateRefs||[]).map(c=>c.name),refs:((l.tls||{}).certificateRefs||[]).map(c=>({ns:c.namespace||ns.name,name:c.name})),from:((l.allowedRoutes||{}).namespaces||{}).from||'Same'})),
   addrs:((o.status||{}).addresses||[]).map(a=>a.value),ok:cnd((o.status||{}).conditions,'Programmed')!=='False',routes:[],maker:maker(o)});gws.push(g);ns.gws.push(g)});
 ['HTTPRoute','GRPCRoute','TLSRoute','TCPRoute','UDPRoute'].forEach(K=>B[K].forEach(o=>{const sp=o.spec||{},ns=nsOf(o.metadata.namespace||'default'),pst=((o.status||{}).parents||[]),refs=(sp.rules||[]).flatMap(r=>r.backendRefs||[]);
  const rt=put({id:'rt:'+ns.name+'/'+o.metadata.name,kind:K,ns:ns.name,name:o.metadata.name,hosts:sp.hostnames||[],parents:(sp.parentRefs||[]).map(p=>({ns:p.namespace||ns.name,name:p.name,section:p.sectionName})),
   backs:refs.filter(b=>(b.kind||'Service')==='Service').map(b=>({ns:b.namespace||ns.name,svc:b.name,port:b.port})),others:refs.filter(b=>(b.kind||'Service')!=='Service').map(b=>b.kind+' '+(b.namespace||ns.name)+'/'+b.name),redirect:!refs.length&&(sp.rules||[]).some(r=>(r.filters||[]).some(f=>f.type==='RequestRedirect')),
   accepted:!pst.some(p=>cnd(p.conditions,'Accepted')==='False'),resolved:!pst.some(p=>cnd(p.conditions,'ResolvedRefs')==='False'),raw:['Accepted','ResolvedRefs'].map(t=>{const xs=pst.map(p=>cnd(p.conditions,t));return xs.find(x=>x&&x!=='True')||xs.find(Boolean)||'not reported'}),maker:maker(o)});
  routes.push(rt);ns.routes.push(rt);rt.parents.forEach(p=>{const g=R['gw:'+p.ns+'/'+p.name];if(g)g.routes.push(rt)})}));
 ['ValidatingWebhookConfiguration','MutatingWebhookConfiguration'].forEach(K=>B[K].forEach(o=>{const ws=o.webhooks||[],to=new Map();      // a failurePolicy left out is Fail
  ws.forEach(w=>{const s=(w.clientConfig||{}).service;if(!s)return;const k=s.namespace+'/'+s.name+':'+(s.port||443),t=to.get(k)||{ns:s.namespace,svc:s.name,port:s.port||443,fail:false};t.fail=t.fail||w.failurePolicy!=='Ignore';to.set(k,t)});
  hooks.push(put({id:'hook:'+K+'/'+o.metadata.name,kind:K,name:o.metadata.name,targets:[...to.values()],n:ws.length,fail:ws.filter(w=>w.failurePolicy!=='Ignore').length,urls:(o.webhooks||[]).filter(w=>(w.clientConfig||{}).url).length}))}));
 B.APIService.forEach(o=>{const s=(o.spec||{}).service;if(s&&s.name)apis.push(put({id:'api:'+o.metadata.name,kind:'APIService',name:o.metadata.name,ns:s.namespace||'default',svc:s.name,port:s.port||443,ok:cnd((o.status||{}).conditions,'Available')!=='False',raw:cnd((o.status||{}).conditions,'Available')||'not reported'}))});
 /* the zones cluster DNS forwards, from its Corefile; z.by: the Services in front of the pods that mount that Corefile */
 const zones=[];B.ConfigMap.forEach(o=>{if(o.metadata.namespace!=='kube-system')return;const d=o.data||{};
  if(o.metadata.name==='coredns'&&d.Corefile)zones.push(...parseCorefile(d.Corefile,'ConfigMap kube-system/coredns, Corefile'));
  if(o.metadata.name==='coredns-custom')Object.keys(d).filter(k=>/\.(server|override)$/.test(k)).forEach(k=>zones.push(...parseCorefile(k.endsWith('.override')?'.:53 {\n'+d[k]+'\n}':d[k],'ConfigMap kube-system/coredns-custom, '+k)))});
 const svcByCip={};svcs.forEach(s=>{if(s.cip&&s.cip!=='None')svcByCip[s.cip]=s});
 const dnsBy=[...new Set(pods.filter(p=>p.ns==='kube-system'&&p.mounts.includes('coredns')).flatMap(p=>p.svcs||[]))];
 zones.forEach(z=>{z.by=dnsBy;z.targets=z.to.map(t=>t.startsWith('/')?{file:t}:svcByCip[t.replace(/:\d+$/,'')]?{svc:svcByCip[t.replace(/:\d+$/,'')]}:{ip:t})});
 /* add-ons, read only when their objects are present */
 const has=(o,re)=>o&&o.metadata&&o.metadata.name&&re.test(o.apiVersion||'');
 items.filter(o=>has(o,/traefik/)&&/^IngressRoute(TCP|UDP)?$/.test(o.kind)).forEach(o=>{const ns=nsOf(o.metadata.namespace||'default'),sp=o.spec||{},hosts=[],backs=[];
  (sp.routes||[]).forEach(r=>{String(r.match||'').replace(/Host(?:SNI)?\(([^)]*)\)/g,(_,x)=>{x.replace(/`([^`]+)`/g,(__,h)=>{if(h!=='*')hosts.push(h)})});(r.services||[]).forEach(v=>{if(!v.kind||v.kind==='Service')backs.push({ns:v.namespace||ns.name,svc:v.name,port:v.port})})});
  const rt=put({id:'ir:'+ns.name+'/'+o.metadata.name+(o.kind==='IngressRoute'?'':'#'+o.kind),kind:o.kind,ns:ns.name,name:o.metadata.name,hosts,parents:[],backs,redirect:false,accepted:true,resolved:true,group:o.apiVersion.split('/')[0],entry:sp.entryPoints||[],maker:maker(o)});routes.push(rt);ns.routes.push(rt)});
 /* addr: what a source reads, never shown; repo: the last name in it. kept: it still has what it last fetched, which is
    all Flux needs of it to go on, unless it has given up (Stalled). */
 const repoOf=u=>(String(u||'').split(/[?#]/)[0].match(/^[a-z][a-z0-9+.-]*:\/\/[^/]+\/(?:.*\/)?([^/]+?)(?:\.git)?\/*$/i)||[])[1]||'';
 const fluxOf=o=>{const sp=o.spec||{},st=o.status||{},ns=o.metadata.namespace||'',src=sp.sourceRef||sp.chartRef||((sp.chart||{}).spec||{}).sourceRef,chart=String(st.helmChart||'').split('/');
  return{paused:sp.suspend===true,interval:sp.interval||'',every:dur(sp.interval),checked:Math.max(0,...(st.history||[]).map(h=>Date.parse(h.lastReconciled)||0)),
   by:((o.metadata.managedFields||[]).find(x=>x.subresource==='status')||{}).manager||'',
   addr:sp.url||'',repo:repoOf(sp.url),kept:!!st.artifact&&cnd(st.conditions,'Stalled')!=='True',
   waits:[...(chart[1]?['fx:HelmChart/'+chart.join('/')]:[]),...(src&&src.kind?['fx:'+src.kind+'/'+(src.namespace||ns)+'/'+src.name]:[]),...(sp.dependsOn||[]).map(d=>'fx:'+o.kind+'/'+(d.namespace||ns)+'/'+d.name)]}};
 const fx=items.filter(o=>has(o,/\.toolkit\.fluxcd\.io\//)).map(o=>{const c=((o.status||{}).conditions||[]).find(x=>x.type==='Ready')||{};
  return put({id:'fx:'+o.kind+'/'+(o.metadata.namespace||'')+'/'+o.metadata.name,kind:o.kind,flux:1,ns:o.metadata.namespace||'',name:o.metadata.name,ready:c.status,msg:scrubU(c.message||''),ptype:(o.spec||{}).type||'',...fluxOf(o)})});
 /* What each Flux object waits on: its source, the chart made for it, and what its dependsOn names. Paused (spec.suspend)
    is a choice, not a problem. A finding on one is shown at its namespace's token; of says which object it is about. */
 fx.forEach(f=>{const n=nsOf(f.ns||'flux-system');n.fluxN++;f.token='flux:'+n.name;f.bad=f.ready==='False'&&!f.paused;if(f.bad)issues.push({sev:f.kept?'warn':'bad',id:'flux:'+n.name,of:f.id,t:'Flux '+f.kind+' '+f.ns+'/'+f.name+' is not Ready'+(f.msg?': '+f.msg:'')})});
 /* Silence: Flux notes when it last checked a Kustomization, and the object says how often it should. Three of its own
    intervals without one, and nobody is checking. One that is not Ready, or is being
    applied right now, says so itself. */
 const checks=fx.filter(f=>f.kind==='Kustomization'&&f.every&&f.checked&&!f.paused),late=read?checks.filter(f=>f.ready==='True'&&read-f.checked>3*f.every):[];
 if(late.length){const by=late.slice().sort((x,y)=>x.every-y.every),a=by[0].interval,b=by.at(-1).interval,last=late.reduce((x,f)=>f.checked>x.checked?f:x);
  issues.push({sev:'warn',id:'flux:'+(last.ns||'flux-system'),of:'late',by:last.by,t:late.length+' of '+checks.length+(checks.length===1?' Kustomization':' Kustomizations')+(late.length===1?' is':' are')+' not being checked: due every '+(a===b?a:a+' to '+b)+', and none since '+stamp(last.checked)})}
 const certs=items.filter(o=>has(o,/cert-manager\.io/)&&o.kind==='Certificate').map(o=>{const sp=o.spec||{},st=o.status||{},ns=nsOf(o.metadata.namespace||'default');
  const c=put({id:'cert:'+ns.name+'/'+o.metadata.name,kind:'Certificate',ns:ns.name,name:o.metadata.name,secret:sp.secretName||'',dns:sp.dnsNames||[],issuer:((sp.issuerRef||{}).kind||'Issuer')+' '+((sp.issuerRef||{}).name||''),
   ready:cnd(st.conditions,'Ready'),notAfter:st.notAfter||'',renew:st.renewalTime||'',maker:maker(o)});c.days=c.notAfter?Math.round((Date.parse(c.notAfter)-now)/864e5):null;c.late=!!c.renew&&Date.parse(c.renew)<now;ns.certs.push(c);
  if(c.ready==='False')issues.push({sev:'bad',id:c.id,t:'Certificate '+c.ns+'/'+c.name+' is not Ready'});
  else if(c.days!==null&&c.days<0)issues.push({sev:'bad',id:c.id,t:'Certificate '+c.ns+'/'+c.name+' has expired'});
  else if(c.late)issues.push({sev:'warn',id:c.id,t:'Certificate '+c.ns+'/'+c.name+(c.days===null?': its':' expires in '+c.days+' days: its')+' renewal was due '+c.renew.slice(0,10)});return c});
 const issuers=items.filter(o=>has(o,/cert-manager\.io/)&&/^(Cluster)?Issuer$/.test(o.kind)).map(o=>{const sp=o.spec||{};return{kind:o.kind,name:o.metadata.name,ns:o.metadata.namespace||'',type:sp.acme?'ACME':sp.ca?'CA':sp.selfSigned?'self-signed':sp.vault?'Vault':'other'}});
 gws.forEach(g=>g.listeners.forEach(l=>l.certObjs=l.refs.map(x=>certs.find(c=>c.ns===x.ns&&c.secret===x.name)).filter(Boolean)));
 const appObjs=items.filter(o=>has(o,/^hosting\.jarvis\.io\//)&&o.kind==='App');
 /* DRA GPUs (ResourceSlice + ResourceClaim) and ValidatingAdmissionPolicies (all optional) */
 const gpuSlices=items.filter(o=>has(o,/^resource\.k8s\.io\//)&&o.kind==='ResourceSlice');
 const gpuClaims=items.filter(o=>has(o,/^resource\.k8s\.io\//)&&o.kind==='ResourceClaim');
 const some=s=>s&&((s.matchExpressions||[]).length||Object.keys(s.matchLabels||{}).length),groups=xs=>(xs||[]).map(g=>g===''?'core':g);
 const covers=r=>{const g=r.apiGroups||[],what=(r.resources||[]).map(x=>x==='*/*'?'*':x).join(', ');return(r.operations||[]).map(x=>x==='*'?'any':x).join(', ')+' '+(g.includes('*')?(what==='*'?'anything':what+' in any group'):g.length===1?(g[0]?g[0]+'/':'')+what:groups(g).join(' and ')+': '+what)};
 const binds=items.filter(o=>has(o,/^admissionregistration\.k8s\.io\//)&&o.kind==='ValidatingAdmissionPolicyBinding').map(o=>o.spec||{});
 const admitPolicies=items.filter(o=>has(o,/^admissionregistration\.k8s\.io\//)&&o.kind==='ValidatingAdmissionPolicy').map(o=>{const sp=o.spec||{},mine=binds.filter(b=>b.policyName===o.metadata.name),mc=sp.matchConstraints||{};
  return put({id:'vap:'+o.metadata.name,kind:'ValidatingAdmissionPolicy',name:o.metadata.name,fail:sp.failurePolicy!=='Ignore',bound:binds.length?mine.length:null,acts:[...new Set(mine.flatMap(b=>b.validationActions||[]))],
   covers:(mc.resourceRules||[]).map(covers),
   only:[some(mc.namespaceSelector)?'namespace '+selText(mc.namespaceSelector):'',some(mc.objectSelector)?'object '+selText(mc.objectSelector):'',(mc.excludeResourceRules||[]).length?'not '+mc.excludeResourceRules.map(covers).join('; not '):'',
    (sp.matchConditions||[]).length?'matchConditions hold: '+sp.matchConditions.map(c=>c.name).join(', '):'',
    mine.some(b=>{const m=b.matchResources||{};return some(m.namespaceSelector)||some(m.objectSelector)||(m.resourceRules||[]).length||(m.excludeResourceRules||[]).length})?'its binding matches too: it names resources of its own':''].filter(Boolean),maker:maker(o)})});
 gpuSlices.forEach(o=>{const sp=o.spec||{},n=nodeByName[sp.nodeName];if(!n)return;
  (sp.devices||[]).forEach(d=>{const at=d.attributes||{},cp=d.capacity||{};
   if((at.type&&at.type.string==='gpu')||at.productName){
    n.gpus.push({pool:sp.pool&&sp.pool.name||sp.nodeName,device:d.name||'',product:(at.productName&&at.productName.string)||'GPU',memory:(cp.memory&&cp.memory.value)||'',driver:(at.driverVersion&&at.driverVersion.version)||'',claimedBy:null})}})});
 gpuClaims.forEach(o=>{const m=o.metadata||{},st=o.status||{},res=st.reservedFor||[],alloc=((st.allocation||{}).devices||{}).results||[];
  const podRef=res.find(r=>r.resource==='pods');const pod=podRef?R['pod:'+(m.namespace||'default')+'/'+podRef.name]:null;
  alloc.forEach(al=>{const n=nodes.find(x=>x.gpus.some(g=>g.pool===al.pool&&(!al.device||g.device===al.device)))||(pod&&pod.node);
   const g=n&&n.gpus.find(x=>(!al.device||x.device===al.device)&&(!x.claimedBy||x.claimedBy===pod));
   if(g&&pod){g.claimedBy=pod;pod.gpuClaim={claim:m.name,node:n.name,product:g.product,memory:g.memory,driver:g.driver}}})});
 /* published ports */
 const pub=[],pubKey={};
 const addPin=(n,port,proto,via,what,whatId)=>{if(!n||!port)return;const k=n.id+'|'+port+'|'+proto;if(pubKey[k])return;pubKey[k]=1;const p={node:n,port,proto,via,what,whatId};pub.push(p);n.pins.push(p)};
 const ext=[];
 svcs.forEach(s=>{if(s.type==='LoadBalancer'){if(!s.lb.length)issues.push({sev:'bad',id:s.id,t:'LoadBalancer '+s.ns+'/'+s.name+' has no address yet'});
   s.lb.forEach(ip=>{const n=nodeByIp[ip];if(n)s.ports.forEach(p=>addPin(n,p.port,p.proto,'lb',s.ns+'/'+s.name,s.id));else{if(!ext.includes(ip))ext.push(ip);s.extIp=ip}})}
  if(s.type==='NodePort'||s.type==='LoadBalancer')s.ports.forEach(p=>{if(p.nodePort)nodes.forEach(n=>addPin(n,p.nodePort,p.proto,'np',s.ns+'/'+s.name,s.id))})});
 pods.forEach(p=>{if(p.svclb||!p.node)return;if(p.hostNet)p.ports.forEach(q=>addPin(p.node,q.port,q.proto,'host',p.ns+'/'+p.name,p.id));else p.ports.forEach(q=>{if(q.hostPort)addPin(p.node,q.hostPort,q.proto,'hostport',p.ns+'/'+p.name,p.id)})});
 const apiSvc=R['svc:default/kubernetes'],apiEps=apiSvc?apiSvc.eps:[];
 const sys=[];apiEps.forEach(e=>{const n=nodeByIp[e.ip];if(n){n.api=(apiSvc.slicePorts||[])[0]||apiSvc.ports[0]?.target;sys.push({node:n,port:n.api,proto:'TCP',what:'API server'})}});
 nodes.forEach(n=>{if(n.kubelet)sys.push({node:n,port:n.kubelet,proto:'TCP',what:'kubelet'})});
 sys.forEach(s=>(s.node.sys=s.node.sys||[]).push(s));
 /* NetworkPolicy reachability, namespace by namespace */
 const nsList=Object.values(nsMap).sort((a,b)=>a.name.localeCompare(b.name));
 /* who can talk: the pods that run. Where none does (a CronJob between runs), the finished ones stand for the next */
 nsList.forEach(n=>{const own=n.pods.filter(x=>!x.hostNet),run=own.filter(x=>x.phase!=='Succeeded'&&x.phase!=='Failed');n.net=run.length?run:own});
 const selPods=p=>nsMap[p.ns].net.filter(x=>selMatch(p.sel,x.labels));
 nsList.forEach(n=>{const run=n.net;n.ingPols=n.pols.filter(p=>p.types.includes('Ingress')&&selPods(p).length);n.egPols=n.pols.filter(p=>p.types.includes('Egress')&&selPods(p).length);
  const cov=ps=>new Set(ps.flatMap(selPods)).size;n.ingCov=run.length?cov(n.ingPols)/run.length:0;n.egCov=run.length?cov(n.egPols)/run.length:0;
  n.empty=!n.pods.length&&!n.svcs.length&&!n.gws.length&&!n.routes.length&&!n.ings.length&&!n.svclb&&!n.fluxN&&!n.certs.length&&!n.vols.length&&!appObjs.some(o=>o.metadata.namespace===n.name)});
 const live=nsList.filter(n=>n.net.length);const reach=[];let openPairs=0;
 /* pod by pod: which pods on each side the policies let through, with named ports resolved and port ranges kept */
 const rp=q=>{const p=q.port,named=typeof p==='string'&&!/^\d+$/.test(p);return{name:named?p:null,lo:p==null?1:(+p||0),hi:p==null?65535:(q.endPort||+p||0),pr:q.protocol||'TCP'}};
 const portsFor=(rule,dst)=>rule.ports==='any'?'any':rule.ports.map(rp).map(x=>{if(!x.name)return x;const m=(dst.ports||[]).find(c=>c.name===x.name&&(c.proto||'TCP')===x.pr);return m?{lo:m.port,hi:m.port,pr:x.pr,name:x.name}:null}).filter(Boolean);
 const isect=(P,Q)=>P==='any'?Q:Q==='any'?P:P.flatMap(x=>Q.filter(y=>y.pr===x.pr&&y.lo<=x.hi&&x.lo<=y.hi).map(y=>({lo:Math.max(x.lo,y.lo),hi:Math.min(x.hi,y.hi),pr:x.pr,name:x.name||y.name})));
 const uni=(P,Q)=>P===null?Q:P==='any'||Q==='any'?'any':P.concat(Q);
 const hitsPeer=(x,ns,pod)=>!x.ip&&x.ns!==undefined&&selMatch(x.ns,ns.labels)&&(x.pod===undefined||selMatch(x.pod,pod.labels));
 const side=(pols,dir,self,peer,peerNs,dst)=>{const ps=pols.filter(q=>selMatch(q.sel,self.labels));if(!ps.length)return{p:'any',by:[]};let out=null;const by=[];
  ps.forEach(q=>(dir==='Egress'?q.eg:q.ing).forEach(r=>{if(!r.peers.length||r.peers.some(x=>hitsPeer(x,peerNs,peer))){out=uni(out,portsFor(r,dst));by.push(q.name)}}));return{p:out,by}};
 const podGroups=n=>{const g={};n.net.forEach(q=>{const k=JSON.stringify(Object.entries(q.labels||{}).sort())+'|'+q.ports.map(x=>x.name+':'+x.port).join(',');(g[k]=g[k]||{p:q,all:[]}).all.push(q)});return Object.values(g)};
 const PG={};live.forEach(n=>PG[n.id]=podGroups(n));
 live.forEach(a=>live.forEach(b=>{if(a===b)return;if(!a.egPols.length&&!b.ingPols.length){openPairs++;return}
  const GA=PG[a.id],GB=PG[b.id];let any=false;const src=[],pp=[],dS=new Set(),by=new Set();
  GA.forEach(ga=>{let ok=false;GB.forEach(gb=>{const e=side(a.egPols,'Egress',ga.p,gb.p,b,gb.p);if(e.p===null)return;const i=side(b.ingPols,'Ingress',gb.p,ga.p,a,gb.p);if(i.p===null)return;const x=isect(e.p,i.p);if(x!=='any'&&!x.length)return;
   ok=true;dS.add(gb);e.by.forEach(v=>by.add(a.name+'/'+v));i.by.forEach(v=>by.add(b.name+'/'+v));if(x==='any')any=true;else pp.push(...x)});if(ok)src.push(...ga.all)});
  if(!src.length)return;const seen={},dst=[...dS].flatMap(g=>g.all);
  const ports=any?'any':pp.filter(x=>{const k=x.lo+'-'+x.hi+x.pr;if(seen[k])return false;seen[k]=1;return true}).sort((x,y)=>x.lo-y.lo).map(x=>({port:x.lo===x.hi?x.lo:x.lo+'-'+x.hi,protocol:x.pr,name:x.name}));
  reach.push({from:a,to:b,ports,by:[...by],src,dst,pods:{src:src.length,srcT:a.net.length,dst:dst.length,dstT:b.net.length},dns:ports!=='any'&&ports.every(q=>q.port===53)})}));
 const egress=[],outIn=[];      // outIn: the addresses a policy lets in, which may be outside or, where the pod network matches them, pods
 nsList.forEach(n=>n.ingPols.forEach(p=>p.ing.forEach(r=>{(r.peers.length?r.peers.filter(x=>x.ip).map(x=>x.ip.cidr):['0.0.0.0/0']).forEach(c=>outIn.push({ns:n,ports:r.ports,cidr:/\/0$/.test(c)?'any address':'addresses in '+c}))})));
 live.forEach(n=>{if(!n.egPols.length){egress.push({ns:n,src:n.net,to:'public',kind:'open',by:['no egress policy']});return}
  n.egPols.forEach(p=>p.eg.forEach(r=>{const src=selPods(p);if(!r.peers.length)egress.push({ns:n,src,to:'public',kind:'net',any:true,ports:r.ports,by:[n.name+'/'+p.name]});
   r.peers.filter(x=>x.ip).forEach(x=>{const c=x.ip.cidr,pub=!isPrivate(c);egress.push({ns:n,src,to:pub?'public':c,kind:pub?'net':'lan',any:/\/0$/.test(c)&&!(x.ip.except||[]).length,ports:r.ports,by:[n.name+'/'+p.name],except:x.ip.except})})}))});
 const cidrs=[...new Set(egress.filter(e=>e.kind==='lan').map(e=>e.to))];
 /* health */
 const st={};const mark=(id,s)=>{const o={ok:0,info:1,warn:2,bad:3};if(!st[id]||o[s]>o[st[id]])st[id]=s};
 nodes.forEach(n=>{mark(n.id,n.ready&&!n.netUn?'ok':'bad');if(!n.ready)issues.push({sev:'bad',id:n.id,t:'Node '+n.short+' is not Ready'});if(n.netUn)issues.push({sev:'bad',id:n.id,t:'Node '+n.short+' has NetworkUnavailable'})});
 const mins=t=>Math.max(1,Math.round((now-t)/6e4))+' min ago';
 pods.forEach(p=>{p.loop=p.restarts>2&&now-p.again<RESTARTS?p.restarts+' restarts, the last '+mins(p.again):'';if(p.svclb)return;const s=p.done?'ok':!p.ready?'bad':p.loop?'warn':'ok';mark(p.id,s);
  if(!p.ready&&!p.done)issues.push({sev:'bad',id:p.id,t:'Pod '+p.ns+'/'+p.name+' is not ready'+(p.phase&&p.phase!=='Running'?' ('+p.phase+')':'')});
  else if(p.loop)issues.push({sev:'warn',id:p.id,t:'Pod '+p.ns+'/'+p.name+': '+p.loop})});
 /* fewer pods than it asks for, by its own count, so a pod list read a moment earlier or later doesn't matter */
 wks.forEach(w=>{const few=w.want>0&&w.have<w.want;mark(w.id,!few?'ok':w.have?'warn':'bad');if(few)issues.push({sev:w.have?'warn':'bad',id:w.id,t:w.kind+' '+w.ns+'/'+w.name+' has '+(w.have||'none')+' of its '+w.want+(w.want===1?' pod':' pods')+(w.refused?': '+w.refused:'')})});
 /* a claim whose volume no longer exists (Lost), and one whose volume no node here can use, once a pod waits for it */
 vols.forEach(v=>{const held=v.tied&&!v.tied.length?v.pods.filter(p=>p.unfit):[];mark(v.id,v.phase==='Lost'||held.length?'bad':'ok');v.held=held;
  if(v.phase==='Lost')issues.push({sev:'bad',id:v.id,t:'Volume '+v.ns+'/'+v.name+' is lost'+(v.pv?': PersistentVolume '+v.pv+' no longer exists':'')});
  else if(held.length)issues.push({sev:'bad',id:v.id,t:'Volume '+v.ns+'/'+v.name+' is tied to a machine that is not here: it holds back '+held.map(p=>p.name).join(', ')})});
 /* a Service's endpoints are known from its EndpointSlice, or from the pods its selector picks where those were given */
 const known=s=>!s.sel||s.sliced||s.eps.length>0||B.Pod.length>0&&(all('EndpointSlice')||nsMap[s.ns].pods.length>0),lost=(ns,n)=>!svcBy(ns,n)&&(all('Service')||!!nsMap[ns]?.svcs.length);
 svcs.forEach(s=>{if(!s.sel||s.idle){mark(s.id,'ok');return}if(!known(s))return;const r=s.eps.filter(e=>e.ready).length;
  if(!s.eps.length&&B.Pod.length){mark(s.id,'warn');issues.push({sev:'warn',id:s.id,t:'Service '+s.ns+'/'+s.name+' selects no pods'})}
  else if(!r){mark(s.id,'bad');issues.push({sev:'bad',id:s.id,t:'Service '+s.ns+'/'+s.name+' has no ready endpoints'})}
  else mark(s.id,r<s.eps.length?'warn':'ok');if(s.type==='LoadBalancer'&&!s.lb.length)mark(s.id,'bad')});
 [...routes,...ings].forEach(r=>{let s='ok';if(r.kind!=='Ingress'&&(!r.accepted||!r.resolved)){s='bad';issues.push({sev:'bad',id:r.id,t:r.kind+' '+r.ns+'/'+r.name+(r.accepted?' has a backend it can\'t resolve':' is not accepted')})}
  r.backs.forEach(b=>{const v=svcBy(b.ns,b.svc);if(!v){if(!lost(b.ns,b.svc))return;s='bad';issues.push({sev:'bad',id:r.id,t:r.kind+' '+r.ns+'/'+r.name+' points at a missing Service '+b.svc})}else if(st[v.id]==='bad'){s='bad';issues.push({sev:'bad',id:r.id,t:(r.hosts[0]||r.name)+' has no ready backend behind '+b.svc})}});mark(r.id,s)});
 certs.forEach(c=>mark(c.id,c.ready==='False'||(c.days!==null&&c.days<0)?'bad':c.late?'warn':'ok'));
 Object.values(nsMap).forEach(n=>{if(n.fluxN){const mine=fx.filter(f=>f.ns===n.name&&f.bad);mark('flux:'+n.name,mine.some(f=>!f.kept)?'bad':mine.length||late.some(f=>f.ns===n.name)?'warn':'ok')}});
 gws.forEach(g=>{mark(g.id,g.addrs.length&&g.ok?'ok':'warn');if(!g.addrs.length)issues.push({sev:'warn',id:g.id,t:'Gateway '+g.ns+'/'+g.name+' has no address'});else if(!g.ok)issues.push({sev:'warn',id:g.id,t:'Gateway '+g.ns+'/'+g.name+' is not Programmed'})});
 hooks.forEach(h=>{let s='ok';h.targets.forEach(t=>{const v=svcBy(t.ns,t.svc);if(v?known(v)&&!v.eps.some(e=>e.ready):lost(t.ns,t.svc)){const f=t.fail?'bad':'warn';if(s!=='bad')s=f;issues.push({sev:f,id:h.id,t:'Webhook '+h.name+': '+t.ns+'/'+t.svc+' has no ready endpoint'+(t.fail?'. Where failurePolicy is Fail, the API server refuses what it covers':'')})}});mark(h.id,s)});
 apis.forEach(a=>{mark(a.id,a.ok?'ok':'bad');if(!a.ok)issues.push({sev:'bad',id:a.id,t:'APIService '+a.name+' is not Available'})});
 /* what's installed, and how we know */
 const anyLab=re=>items.some(o=>o&&o.metadata&&Object.keys(o.metadata.labels||{}).some(k=>re.test(k)));
 const det=[],D=(id,t,ev,adds)=>{ev=ev.filter(Boolean);if(ev.length)det.push({id,t,ev,adds})};
 const k3v=nodes.find(n=>/k3s/.test(n.ver)),gwRoutes=routes.filter(r=>/^(HTTP|GRPC|TLS|TCP|UDP)Route$/.test(r.kind)),irs=routes.filter(r=>/^IngressRoute/.test(r.kind));
 D('k3s','k3s',[k3v&&'Nodes run '+k3v.ver,pods.some(p=>p.svclb)&&'ServiceLB\'s svclb pods',nodes.some(n=>n.lbLabel)&&'the enablelb node label',nodes.some(n=>n.flannel)&&'flannel\'s node annotations'],'svclb pods folded into the ports they publish, node roles, and the pod network between nodes');
 D('gateway','Gateway API',[gws.length&&gws.length+' Gateways',gwRoutes.length&&gwRoutes.length+' routes'],'Gateways and their routes in Exposure and DNS');
 D('flux','Flux',[fx.length&&fx.length+' Flux objects',anyLab(/toolkit\.fluxcd\.io\/name$/)&&'Flux labels on the objects it applied'],'its sources and Providers in Egress, their Ready state in Health, and which Kustomization or HelmRelease made each object');
 D('certmanager','cert-manager',[certs.length&&certs.length+' Certificates',issuers.length&&issuers.length+' issuers ('+[...new Set(issuers.map(i=>i.type))].join(', ')+')'],'Certificate expiry in Health, which Gateway listener uses which certificate, and ACME issuers in Egress');
 D('traefik','Traefik routes',[irs.length&&irs.length+' IngressRoutes'],'IngressRoutes in Exposure and DNS');
 D('jarvis','Jarvis',[appObjs.length&&appObjs.length+' App objects (hosting.jarvis.io)',Object.values(nsMap).some(n=>n.layer)&&'namespaces labeled jarvis.io/layer or hosting.jarvis.io/app',nodes.some(n=>n.jroles.length)&&'node-role.jarvis.io node labels'],'the Jarvis openings lens, node roles, and namespaces grouped by layer');
 const detect={};det.forEach(d=>detect[d.id]=d);
 /* Jarvis: what each app's file asks for, against what the env granted. The rules are core's own (asks and unopened in its
    app hosting); a grant shows as the object core makes for it, or as a flag on the app's namespace. */
 const japps=[],RISKY={privileged:'privileged',root:'root','host-network':'hostNetwork','host-path':'hostPath'};
 if(detect.jarvis)appObjs.forEach(o=>{const ns=nsOf(o.metadata.namespace||'default'),sp=o.spec||{},nw=sp.network||{},rk=sp.risky||{},eg=nw.egress||{},app=o.metadata.name;
  const asks=[],ask=(k,key,t)=>asks.push({k,key,t});
  (nw.web||[]).forEach(w=>ask('web',w.name||'','web '+(w.name?w.name+': ':'')+w.service+':'+w.port));
  (nw.ports||[]).forEach(p=>ask('lan-port',p.name,'named port '+p.name+' ('+p.service+':'+p.port+'/'+(p.protocol||'TCP')+')'));
  (nw.needs||[]).forEach(x=>ask('provide',x,'need '+x));
  if(eg.internet)ask('internet','','egress.internet');
  if(eg.lan)ask('lan-all','','egress.lan');
  Object.entries(RISKY).forEach(([g,f])=>{if(rk[f])ask(g,'','risky.'+f)});
  if(sp.gpu)ask('gpu','','gpu'+(sp.gpu.memory?' ('+sp.gpu.memory+')':''));
  const grants=[],grant=(k,key,line,id)=>{const g=grants.find(x=>x.line===line);if(g)g.objs.push(id);else grants.push({k,key,line,objs:[id]})};
  ns.pols.forEach(p=>{
   if(p.name==='env-internet')grant('internet','','internet',p.id);
   else if(p.name==='env-lan-all')grant('lan-all','','lan-all',p.id);
   else if(p.name.startsWith('env-need-')){const need=p.name.slice(9),from=(p.ann||{})['hosting.jarvis.io/copied-from'];grant('provide',need,'provide '+need+(from?' '+from:''),p.id)}});
  /* a LAN port is a LoadBalancer and a policy of one name; the Service holds its number */
  ns.svcs.filter(s=>s.type==='LoadBalancer'&&s.name.startsWith('lan-')).forEach(s=>{const name=s.name.slice(4),line='lan-port '+name+' '+s.ports.map(q=>q.port).join(', ');
   grant('lan-port',name,line,s.id);ns.pols.filter(p=>p.name===s.name).forEach(p=>grant('lan-port',name,line,p.id))});
  const flag=x=>(ns.ann||{})['hosting.jarvis.io/'+x];
  Object.keys(RISKY).forEach(g=>{if(flag(g)==='true')grant(g,'',g,ns.id)});
  if(flag('gpu')==='true')grant('gpu','','gpu'+(flag('gpu-node')?' '+flag('gpu-node'):''),ns.id);
  const met=(a,g)=>a.k===g.k&&a.key===g.key;
  grants.forEach(g=>{g.ask=asks.find(a=>met(a,g))});
  const find=grants.filter(g=>!g.ask).map(g=>({sev:'bad',t:'Granted "'+g.line+'", which its file does not ask for'}));
  /* its grants were read when its namespace was, with the policies core always puts there; if not, no ask is judged */
  const read=B.Namespace.some(n=>n.metadata.name===ns.name)&&ns.pols.length>0;
  /* what admission refuses is bad. A need, the internet and the LAN stay closed until granted: the app runs without them, and that is for the env to decide */
  if(read)asks.filter(a=>!grants.some(g=>met(a,g))).forEach(a=>{
   if(a.k==='internet'||a.k==='lan-all')find.push({sev:'info',t:'Asks for the '+(a.k==='internet'?'internet':'LAN')+', which is not granted'});
   else if(a.k==='provide')find.push({sev:'info',t:'Needs '+a.key+', which nothing provides'});
   else if(a.k==='gpu')find.push({sev:'bad',t:'Asks for a GPU, which is not granted'});
   else if(RISKY[a.k])find.push({sev:'bad',t:'Asks for '+a.t+', which is not granted'})});
  const r=put({id:'app:'+ns.name+'/'+app,kind:'App',ns:ns.name,name:app,asks,grants,find,read,maker:maker(o),sev:find.some(f=>f.sev==='bad')?'bad':find.some(f=>f.sev==='warn')?'warn':'ok'});japps.push(r);ns.apps.push(r)});
 japps.forEach(a=>{mark(a.id,a.sev);a.find.filter(f=>f.sev!=='info').forEach(f=>issues.push({sev:f.sev,id:a.id,t:'App '+a.name+': '+f.t}))});
 /* A Warning event is something that happened. It is a problem while its object hasn't shown it over: by being gone, done,
    paused, or Ready since. */
 const ref=o=>[o.kind,o.namespace||'',o.name].join('/'),kinds=new Set(items.map(o=>o&&o.kind)),held=new Map(items.filter(o=>o&&o.metadata).map(o=>[ref({kind:o.kind,...o.metadata}),o]));
 const inR=new Map(Object.values(R).map(r=>[ref({kind:r.kind,namespace:r.ns,name:r.name}),r]));
 const gone=o=>{const x=held.get(ref(o));return x?o.kind==='Pod'&&!!o.uid&&!!x.metadata.uid&&o.uid!==x.metadata.uid:kinds.has(o.kind)||!!B[o.kind]};      // a pod can come back under its name; a kubelet signs its node's events with the name for a uid
 const over=e=>{if(e.about.some(gone))return true;
  const x=held.get(ref(e.about[0]))||{},st=x.status||{},c=(st.conditions||[]).find(c=>c.type==='Ready');
  if((e.on||{}).done||(x.spec||{}).suspend===true)return true;
  const w=e.on||{};if(w.want!==undefined&&(w.want===null?w.good>e.at:w.ready>=w.want))return true;      // a workload with every pod ready, or a run since that succeeded
  if(!e.at||c&&c.status!=='True')return false;      // not Ready: this may be why
  return now-e.at>EVENT||!!c&&e.at<=Date.parse(c.lastTransitionTime)};
 const events=B.Event.filter(e=>e.type==='Warning').map(e=>{const s=e.series||{},n=s.count||e.count||1,at=Date.parse(s.lastObservedTime||e.lastTimestamp||e.eventTime||e.firstTimestamp)||0,about=[e.involvedObject||{},e.related].filter(Boolean),r=about.map(o=>inR.get(ref(o))||wkUp(o.namespace,o.kind,o.name||'')).find(Boolean);
  return{reason:e.reason,msg:scrubU(e.message||'')+(n>1?' (×'+n+')':'')+(at?', '+mins(at):''),count:n,at,about,on:r}}).filter(e=>!over(e));
 events.forEach(e=>{const o=e.about[0],r=e.on;
  issues.push({sev:'warn',...(!r?{id:'ns:'+(o.namespace||'default')}:r.flux?{id:'flux:'+(r.ns||'flux-system'),of:r.id}:{id:r.id}),t:(e.reason||'Warning')+' on '+(o.kind||'')+' '+(o.namespace?o.namespace+'/':'')+(o.name||'')+': '+e.msg})});
 const sevO={bad:0,warn:1,info:2};issues.sort((a,b)=>sevO[a.sev]-sevO[b.sev]);
 const seenI=new Set(),iss=issues.filter(i=>{const k=i.sev+i.t;if(seenI.has(k))return false;seenI.add(k);return true});
 nsList.forEach(n=>{const items=[...n.pods.map(p=>p.id),...n.svcs.map(s=>s.id),...n.routes.map(r=>r.id),...n.gws.map(g=>g.id),...n.ings.map(g=>g.id),...n.certs.map(c=>c.id),...n.apps.map(a=>a.id),...n.wks.map(w=>w.id),...n.vols.map(v=>v.id)];items.forEach(i=>{if(st[i])mark(n.id,st[i])});if(!st[n.id])st[n.id]='ok'});
 /* The Service a Gateway or Ingress comes in through: the one that publishes the address in its status and takes the ports
    it listens on. When that is not exactly one, null: there is nothing to say. An IngressRoute names none. */
 const lbs=svcs.filter(s=>s.type==='LoadBalancer');
 const door=(addrs,takes)=>{const xs=lbs.filter(s=>s.lb.some(ip=>addrs.includes(ip))&&takes([...s.ports.map(q=>q.port),...(s.slicePorts||[])]));return xs.length===1?xs[0]:null};
 const gwDoor=g=>door(g.addrs,ps=>g.listeners.length>0&&g.listeners.every(l=>ps.includes(l.port)));
 const doorsOf=x=>x.kind==='Gateway'?[gwDoor(x)]:x.kind==='Ingress'?[door(x.lb,ps=>ps.includes(80)||ps.includes(443))]:x.parents.map(p=>R['gw:'+p.ns+'/'+p.name]).map(g=>g?gwDoor(g):null);
 /* Registries, from the image names. Outside: not a private address, a reserved local name, or a hostname served here */
 const served=new Set([...routes,...ings].flatMap(r=>r.hosts)),registries=[];
 const registryOf=i=>{const a=String(i||'').split('/')[0];return i&&i.includes('/')&&(/[.:]/.test(a)||a==='localhost')?a:'docker.io'};      // the image name rule: no registry named is docker.io
 pods.forEach(p=>p.images.filter(Boolean).forEach(i=>{const name=registryOf(i),h=name.replace(/:\d+$/,'');let r=registries.find(x=>x.name===name);
  if(!r)registries.push(r={name,nodes:new Set(),images:new Set(),outside:!(/^[\d.]+$/.test(h)?isPrivate(h):!h.includes('.')||/\.(local|internal|svc|home\.arpa)$/.test(h)||served.has(h))});r.images.add(i);if(p.node)r.nodes.add(p.node)}));
 return{part,R,nodes,nsList,nsMap,pods,svcs,pols,gws,routes,ings,hooks,apis,zones,events,pub,sys,reach,openPairs,egress,outIn,cidrs,ext,issues:iss,st,apiSvc,svcBy,nodeByIp,
  det,detect,fx,certs,issuers,japps,admitPolicies,doorsOf,registries,wks,vols,loose,keeps:vols.length+loose.length>0}}

