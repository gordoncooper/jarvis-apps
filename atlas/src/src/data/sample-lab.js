// data/sample-lab.js: the physical layout of the example home lab (schema jarvis.lab/1).
//
// Which box is which and what is cabled where can't be read from Kubernetes on any k3s cluster, so it
// comes from the operator, per env (data/lab.js has the contract and its validator). A device with `node`
// is matched to a cluster node by InternalIP (or by name) and shares that node's id, selection and health
// at every elevation. Devices without one (switches) are physical only. Leave the layout out and
// Atlas stands the machines on a shelf of its own.
export const SAMPLE_LAB = {
  schema: 'jarvis.lab/1',
  name: 'sample-home',
  arrangement: 'shelf-on-edge',     // nodes stand on edge in a row, switches stacked at the right
  devices: [
    ...['alder', 'birch', 'cedar', 'maple', 'rowan'].map((key, i) => ({
      key, model: 'minipc-1', node: { ip: `192.168.50.1${i}` },
      extras: key === 'cedar' ? [{ kind: 'egpu', via: 'usb_c', name: 'GPU in a case of its own' }] : undefined,
    })),
    { key: 'fast', model: 'switch-8x2g5', name: '2.5G switch', capacityGbps: 20 },
    { key: 'slow', model: 'switch-8p', name: 'Gigabit switch', capacityGbps: 8 },
  ],
  links: [
    ...['alder', 'birch', 'cedar'].map((key, i) => ({ a: [key, 'eth0'], b: ['fast', `port_${i + 1}`], kind: 'eth', speed: '2.5g' })),
    ...['maple', 'rowan'].map((key, i) => ({ a: [key, 'eth0'], b: ['slow', `port_${i + 1}`], kind: 'eth', speed: '1g' })),
    { a: ['fast', 'port_8'], b: ['slow', 'port_8'], kind: 'uplink', speed: '1g' },
    { a: ['slow', 'port_7'], peer: 'Router / LAN', kind: 'wan', speed: '1g' },
  ],
};
