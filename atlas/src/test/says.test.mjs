// A card says what its object says: no more than was read, and nothing where nothing was read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, isPrivate } from '../src/data/analyze.js';
import { createNet, START_LAYERS } from '../src/world/net.js';
import { offline } from '../src/data/offline.js';
import { incidents } from '../src/data/incidents.js';
import { WHOLE } from './whole.mjs';

const meta = (ns, name, more = {}) => ({ name, ...(ns ? { namespace: ns } : {}), ...more });
const node = (status = 'True') => ({ kind: 'Node', metadata: { name: 'n' }, status: { addresses: [{ type: 'InternalIP', address: '192.0.2.1' }], conditions: [{ type: 'Ready', status }] } });
const pod = (ns, name, phase = 'Running', more = {}) => ({ kind: 'Pod', metadata: meta(ns, name, { labels: { app: name }, ...more }), spec: { nodeName: 'n', containers: [{ image: 'x' }] }, status: { phase, conditions: [{ type: 'Ready', status: phase === 'Running' ? 'True' : 'False' }] } });
const svc = (ns, name, spec = {}) => ({ kind: 'Service', metadata: meta(ns, name), spec: { selector: { app: name }, ports: [{ port: 80 }], ...spec } });
const pol = (ns, name, spec) => ({ kind: 'NetworkPolicy', metadata: meta(ns, name), spec: { podSelector: {}, ...spec } });
const net = (items, lens = 'combined') => createNet(analyze(items), { state: { lens, layers: { ...START_LAYERS }, colorBy: 'kind', dnsEdges: true, physCount: 0 }, has: () => true, edges: () => [], pinInfo: () => null });
const card = (items, id) => { const d = net(items).describe(id); return { made: d.made, ...Object.fromEntries(d.rows) }; };

test('a finished pod is not said to be unready', () => {
  assert.equal(card([node(), pod('a', 'p', 'Succeeded')], 'pod:a/p').Ready, 'no: it finished');
  assert.equal(card([node(), pod('a', 'p', 'Failed')], 'pod:a/p').Ready, 'no: it failed');
});

test('an egress rule that names no destination lets out to private addresses too', () => {
  const eg = (egress) => card([node(), pod('a', 'p'), pol('a', 'e', { policyTypes: ['Egress'], egress })], 'ns:a')['Leaves the cluster'];
  assert.equal(eg([{}]), 'any address, private ones too, on any port');
  assert.equal(eg([{ ports: [{ port: 443 }] }]), 'any address, private ones too, on 443/TCP');
  assert.equal(eg([{ to: [{ ipBlock: { cidr: '0.0.0.0/0' } }] }]), 'any address, private ones too, on any port');
  assert.equal(eg([{ to: [{ ipBlock: { cidr: '0.0.0.0/0', except: ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'] } }] }]), 'public addresses on any port');
});

test('a namespace that lets addresses in says so', () => {
  const at = (ingress) => card([node(), pod('a', 'p'), pol('a', 'i', { policyTypes: ['Ingress'], ingress })], 'ns:a')['Reached from'];
  assert.equal(at([{ from: [{ ipBlock: { cidr: '0.0.0.0/0' } }], ports: [{ port: 8080 }] }]), 'any address on 8080/TCP');
  assert.equal(at([{ from: [{ ipBlock: { cidr: '192.0.2.0/24' } }] }]), 'addresses in 192.0.2.0/24 on any port');
  assert.equal(at([]), 'no other namespace');
  const open = net([node(), pod('a', 'p'), pol('a', 'i', { policyTypes: ['Ingress'], ingress: [{ from: [{ ipBlock: { cidr: '0.0.0.0/0' } }], ports: [{ port: 8080 }] }] })], 'reach').lensPanel('reach').sections.find((s) => s.id === 'addr');
  assert.deepEqual(open.blocks[0].items.map((x) => [x.t, x.sub]), [['a', 'any address on 8080/TCP']]);
});

test('a namespace without pods makes no claim about its traffic', () => {
  const c = card([node(), { kind: 'Namespace', metadata: { name: 'a' } }, pol('a', 'deny', { policyTypes: ['Ingress', 'Egress'] })], 'ns:a');
  for (const k of ['Ingress', 'Egress', 'Reached from', 'Reaches', 'Leaves the cluster']) assert.equal(c[k], undefined, k);
  assert.equal(c.Traffic, 'no pods here to send or receive any');
  assert.equal(c.made, '1 NetworkPolicy here.');
});

test('a selector is written out in full: labels, and expressions', () => {
  const c = card([node(), pod('a', 'p'), pol('a', 'x', { podSelector: { matchExpressions: [{ key: 'tier', operator: 'In', values: ['web', 'api'] }] }, policyTypes: ['Ingress'],
    ingress: [{ from: [{ namespaceSelector: { matchExpressions: [{ key: 'team', operator: 'Exists' }] }, podSelector: { matchExpressions: [{ key: 'old', operator: 'DoesNotExist' }] } }, { namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'b' } } }, { namespaceSelector: { matchLabels: { layer: 'app' } } }, { namespaceSelector: {} }] }] })], 'pol:a/x');
  assert.equal(c.made, 'Selects pods tier in (web, api).');
  assert.equal(c['Ingress from'], 'namespaces with label team, pods without label old; namespaces b; namespaces layer=app; namespaces all on any port');
});

test('webhooks: failurePolicy is counted, and only a Service a Fail webhook calls is refused without', () => {
  const w = (name, failurePolicy, to) => ({ name, failurePolicy, clientConfig: { service: { namespace: 'a', name: to } } });
  const items = [...WHOLE, node(), pod('a', 'x'), svc('a', 'x'), svc('a', 'y'), { kind: 'ValidatingWebhookConfiguration', metadata: { name: 'h' }, webhooks: [w('1', 'Fail', 'x'), w('2', 'Ignore', 'x'), w('3', 'Ignore', 'y')] }];
  assert.equal(card(items, 'hook:ValidatingWebhookConfiguration/h').failurePolicy, 'Fail for 1 of 3: if it can\'t answer, the API server refuses');
  assert.deepEqual(analyze(items).issues.filter((i) => i.id.startsWith('hook:')).map((i) => [i.sev, i.t]), [['warn', 'Webhook h: a/y has no ready endpoint']]);
  assert.deepEqual(offline(analyze(items), 'svc:a/x').stops.map((s) => s.t), ['h']);
  assert.ok(!incidents(analyze(items)).some((x) => /refuses/.test(x.why)));
});

test('an admission policy says what narrows it', () => {
  const v = (kind, name, spec) => ({ apiVersion: 'admissionregistration.k8s.io/v1', kind, metadata: { name }, spec });
  const items = [v('ValidatingAdmissionPolicy', 'p', { matchConditions: [{ name: 'by-tenant', expression: 'x' }], matchConstraints: { namespaceSelector: { matchExpressions: [{ key: 'app', operator: 'Exists' }] }, objectSelector: {}, resourceRules: [{ operations: ['CREATE'], apiGroups: ['', 'apps'], resources: ['pods', 'deployments'] }] } }),
    v('ValidatingAdmissionPolicyBinding', 'b', { policyName: 'p', validationActions: ['Deny'], matchResources: { resourceRules: [{ operations: ['CREATE'], apiGroups: [''], resources: ['pods'] }] } }), v('ValidatingAdmissionPolicy', 'q', { matchConstraints: { namespaceSelector: {}, resourceRules: [] } })];
  const c = card(items, 'vap:p');
  assert.equal(c.Covers, 'CREATE core and apps: pods, deployments');
  assert.equal(c['Only where'], 'namespace with label app\nmatchConditions hold: by-tenant\nits binding matches too: it names resources of its own');
  assert.equal(card(items, 'vap:q')['Only where'], undefined);
});

test('a status nobody reported is not said to be True', () => {
  const route = { kind: 'HTTPRoute', metadata: meta('a', 'r'), spec: { parentRefs: [{ name: 'g' }], rules: [] } };
  assert.equal(card([route], 'rt:a/r')['Accepted, ResolvedRefs'], 'not reported, not reported');
  assert.equal(card([{ kind: 'APIService', metadata: { name: 'v1.x' }, spec: { service: { namespace: 'a', name: 's' } } }], 'api:v1.x').Available, 'not reported');
  assert.equal(card([node('Unknown')], 'node:n').Ready, 'Unknown');
  const ir = card([{ apiVersion: 'traefik.io/v1alpha1', kind: 'IngressRoute', metadata: meta('a', 'i'), spec: { routes: [] } }], 'ir:a/i');
  assert.equal(ir.made, 'An IngressRoute, of traefik.io.'); assert.equal(ir['Accepted, ResolvedRefs'], undefined);
});

test('backends: a default one counts, one that is no Service is named and not missed, and a redirect beside one hides none', () => {
  const ing = { kind: 'Ingress', metadata: meta('a', 'i'), spec: { defaultBackend: { service: { name: 's', port: { number: 80 } } } } };
  assert.equal(card([svc('a', 's'), ing], 'ing:a/i').Backends, 'a/s:80');
  const r = (rules) => ({ kind: 'HTTPRoute', metadata: meta('a', 'r'), spec: { parentRefs: [], rules } }), pool = r([{ backendRefs: [{ group: 'x.io', kind: 'Pool', name: 'm' }] }]);
  assert.equal(card([pool], 'rt:a/r').Backends, 'Pool a/m'); assert.deepEqual(analyze([pool]).issues, []);
  const both = analyze([svc('a', 's'), r([{ filters: [{ type: 'RequestRedirect' }] }, { backendRefs: [{ name: 's', port: 80 }] }])]);
  assert.equal(both.R['rt:a/r'].redirect, false);
});

test('a certificate in another namespace is found by the reference that names it', () => {
  const items = [{ apiVersion: 'cert-manager.io/v1', kind: 'Certificate', metadata: meta('certs', 'c'), spec: { secretName: 's' } }, { kind: 'Gateway', metadata: meta('edge', 'g'), spec: { listeners: [{ name: 'l', port: 443, protocol: 'HTTPS', tls: { certificateRefs: [{ name: 's', namespace: 'certs' }] } }] } }];
  assert.equal(card(items, 'cert:certs/c')['Used by'], 'edge/g, listener l');
});

test('a Service that is only a name says which', () => {
  assert.equal(card([svc('a', 's', { type: 'ExternalName', externalName: 'db.example', selector: undefined, ports: undefined })], 'svc:a/s').made, 'Another name for db.example.');
});

test('private ranges, IPv6 too', () => {
  for (const c of ['fd00::/8', 'fc00::/7', 'fe80::/10', '::1/128', '10.0.0.0/8']) assert.equal(isPrivate(c), true, c);
  for (const c of ['::/0', '2001:db8::/32', '0.0.0.0/0', '192.0.2.0/24']) assert.equal(isPrivate(c), false, c);
});

test('Jarvis: no app read, nothing said about grants', () => {
  const items = [{ kind: 'Namespace', metadata: { name: 'a', labels: { 'jarvis.io/layer': 'platform' } } }];
  assert.ok(!net(items).lensPanel('combined').sections[0].blocks[0].items.some((r) => /grant/.test(r.t)));
});

const signed = (kind, name, by, ns = 'flux') => ({ apiVersion: 'x.toolkit.fluxcd.io/v1', kind, metadata: meta(ns, name, { managedFields: [{ manager: by, subresource: 'status' }] }), status: { conditions: [{ type: 'Ready', status: 'True' }] } });
test('offline: the objects whose status it writes are no longer checked', () => {
  const ks = [signed('Kustomization', 'a', 'gotk-kustomize-controller'), signed('Kustomization', 'b', 'gotk-kustomize-controller', 'apps'), signed('GitRepository', 'g', 'source-controller'), signed('OCIRepository', 'o', 'source-controller')];
  const items = [...WHOLE, node(), pod('flux', 'kustomize-controller'), pod('flux', 'source-controller'), pod('flux', 'idle'), ...ks], A = analyze(items);
  assert.equal(offline(A, 'pod:flux/kustomize-controller').line, '2 Kustomizations are no longer checked');
  assert.equal(offline(A, 'pod:flux/source-controller').line, '2 objects are no longer checked');
  assert.deepEqual(offline(A, 'pod:flux/source-controller').stops, [{ id: 'flux:flux', t: '1 GitRepository and 1 OCIRepository', sub: 'no longer checked: it writes their status' }]);
  assert.match(offline(A, 'pod:flux/idle').line, /^nothing else is affected/);
  const twin = analyze([...items, pod('other', 'kustomize-controller')]);
  assert.equal(offline(twin, 'pod:flux/kustomize-controller').line, '1 Kustomization is no longer checked', 'two of that name: only those beside it are surely its own');
});

test('having no NetworkPolicy is not being open: another kind of policy may stand in the way', () => {
  const text = (x) => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(text) : []);
  const two = [...WHOLE, node(), pod('a', 'p'), pod('b', 'q')], one = [...two, pol('b', 'i', { policyTypes: ['Ingress'], ingress: [] })];
  for (const items of [two, one]) for (const l of ['combined', 'reach', 'egress', 'exposure']) for (const t of [...text(net(items, l).lensPanel(l)), ...text(net(items).describe('ns:a')), ...text(net(items).describe('pod:a/p'))]) assert.doesNotMatch(t, /anywhere|may reach (it|any)|\bis open\b|any (pod|address)/i, `${l}: ${t}`);
  const c = card(one, 'ns:a');
  assert.deepEqual([c.made, c.Ingress, c['Leaves the cluster']], ['No NetworkPolicy here, so none restricts traffic in or out of its pods.', 'no NetworkPolicy limits it', 'no NetworkPolicy limits it']);
  assert.equal(card(two, 'ns:a').made, 'No NetworkPolicy was read.');
  assert.deepEqual(net(two).lensPanel('combined').sections[0].blocks[0].items.map((x) => x.t), ['No NetworkPolicy was read']);
});

test('given a part of a cluster, it says so, and does not work out what else would stop', () => {
  const ns = [svc('a', 'x'), pod('a', 'x')], whole = [...WHOLE, node(), ...ns];
  assert.equal(analyze(ns).part, 'Only part of a cluster was read: no Nodes, Namespaces or EndpointSlices, and not all Services. What is missing here may still exist.');
  assert.equal(net(ns).lensPanel('health').head[0].t, analyze(ns).part);
  assert.equal(offline(analyze(ns), 'pod:a/x'), null);
  assert.equal(analyze(whole).part, '');
  assert.ok(offline(analyze(whole), 'pod:a/x'));
});

const told = (o, line) => ({ ...o, metadata: { ...o.metadata, annotations: { 'kubernetes.io/description': line } } });
const space = (name, labels = {}) => ({ kind: 'Namespace', metadata: { name, labels } });
const app = (name) => space(name, { 'hosting.jarvis.io/app': name });
const line = (items, id) => net([node(), ...items]).describe(id).says;

test('what an object says it is for is on its own card', () => {
  assert.equal(line([told(svc('a', 's'), ' Keeps notes. ')], 'svc:a/s'), 'Keeps notes.');
  assert.equal(line([told(space('a'), 'The kitchen.')], 'ns:a'), 'The kitchen.');
  assert.equal(line([svc('a', 's'), pod('a', 's')], 'svc:a/s'), '');
});

test("an app's namespace, its App and the pods behind its Service say what its Service says", () => {
  const jarvis = { apiVersion: 'hosting.jarvis.io/v1', kind: 'App', metadata: meta('a', 'a'), spec: {} };
  const items = [app('a'), jarvis, told(svc('a', 's'), 'Keeps notes.'), svc('a', 'db'), pod('a', 's'), pod('a', 'db')];
  for (const id of ['ns:a', 'app:a/a', 'pod:a/s']) assert.equal(line(items, id), 'Keeps notes.', id);
  assert.equal(line(items, 'pod:a/db'), '', 'another Service selects this one');
  assert.equal(line([...items, told(space('a', { 'hosting.jarvis.io/app': 'a' }), 'Its own.')], 'ns:a'), 'Its own.');
});

test("a namespace doesn't wear one Service's words where it isn't one app, or where its Services say different things", () => {
  const one = told(svc('a', 's'), 'Keeps notes.');
  assert.equal(line([space('a'), one], 'ns:a'), '');
  assert.equal(line([app('a'), one, told(svc('a', 't'), 'Draws maps.')], 'ns:a'), '');
  assert.equal(line([app('a'), one, told(svc('a', 't'), 'Keeps notes.')], 'ns:a'), 'Keeps notes.');
});
