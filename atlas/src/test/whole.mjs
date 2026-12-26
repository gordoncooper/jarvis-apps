// What every cluster has, for tests about something missing: without these, analyze() knows it was given only a part.
const own = { namespace: 'default', name: 'kubernetes' };
export const WHOLE = [
  { kind: 'Namespace', metadata: { name: 'kube-system' } },
  { kind: 'Service', metadata: own, spec: { ports: [{ port: 443 }] } },
  { kind: 'EndpointSlice', metadata: { ...own, labels: { 'kubernetes.io/service-name': 'kubernetes' } }, endpoints: [], ports: [{ port: 6443 }] },
  { kind: 'Pod', metadata: { namespace: 'kube-system', name: 'any' }, spec: { containers: [{ image: 'x' }] }, status: { phase: 'Running', conditions: [{ type: 'Ready', status: 'True' }] } },
];
