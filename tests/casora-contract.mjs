#!/usr/bin/env node
// Contract test: does Casora's own coffee module still take CoffeeSP for a coffee machine?
// Reads the entity names from `esphome config coffeesp.yaml`, builds the Home Assistant entity IDs,
// loads Casora's coffee module from a git ref of the local Casora checkout (read-only, via git show),
// and asserts what Casora makes of them. Why: local ADR 0001.
//
//   node tests/casora-contract.mjs [--ref <git ref>]
//   CASORA_REPO=<path> overrides the Casora checkout (default ~/casora-haus/casora).
// Exit 0: every check passes. Exit 1: a check fails. Exit 2: the test cannot run (a tool, the
// checkout or the ref is missing); one "CANNOT RUN" line says why.
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Production fork release v26.11.39.1 (tag not fetched in the local checkout; same commit as its House branch).
const PRODUCTION_REF = '6e82769e516126f7adbf8e5c5807a0a4391e1500';
const MODULE = 'custom_components/casora/scripts/local/25-coffee.js';

const argRef = process.argv.indexOf('--ref');
const ref = argRef > 0 ? process.argv[argRef + 1] : PRODUCTION_REF;
const repo = process.env.CASORA_REPO || path.join(os.homedir(), 'casora-haus', 'casora');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// Runs a command the test needs; when it cannot run, the test cannot say pass or fail.
const need = (what, cmd, args, opts) => {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'], ...opts });
  } catch (e) {
    console.log(`CANNOT RUN  ${what}: ${e.code === 'ENOENT' ? `${cmd} not found` : `${cmd} failed`}`);
    process.exit(2);
  }
};

// --- Entities from the firmware config -------------------------------------------------------
const TO_JSON = `
import sys, json, yaml
class L(yaml.SafeLoader): pass
L.add_multi_constructor('!', lambda l, s, n: None)
cfg = yaml.load(sys.stdin, L)
out = []
devices = {str(d['id']): d['name'] for d in cfg['esphome'].get('devices') or []}
def add(dom, c):
    if isinstance(c, dict) and c.get('name') and not c.get('internal'):
        out.append({'domain': dom, 'name': c['name'], 'category': c.get('entity_category'),
                    'options': c.get('options'), 'subdevice': devices.get(str(c.get('device_id')))})
for dom in ['sensor', 'binary_sensor', 'text_sensor', 'number', 'switch', 'button', 'select']:
    for c in cfg.get(dom) or []:
        add(dom, c)
        if isinstance(c, dict) and c.get('platform') == 'debug':
            for v in c.values():
                if isinstance(v, dict): add(dom, v)
print(json.dumps({'device': cfg['esphome']['friendly_name'], 'entities': out}))
`;
const config = JSON.parse(need('read the entity names (python3 with PyYAML)', 'python3', ['-c', TO_JSON], {
  input: need('read the firmware config (esphome, secrets.yaml)', 'esphome', ['config', 'coffeesp.yaml'], { cwd: root }),
}));
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
// An entity on a child device gets that device's name in front, as in Home Assistant.
const idOf = (domain, name, sub) => `${domain === 'text_sensor' ? 'sensor' : domain}.${slug((sub || config.device) + ' ' + name)}`;
const idOfEntity = (e) => idOf(e.domain, e.name, e.subdevice);
const entityId = (domain, name) => {
  const id = idOf(domain, name);
  if (!config.entities.some((e) => idOfEntity(e) === id)) throw new Error(`firmware has no entity ${id}`);
  return id;
};

// --- Casora's coffee module, with a fake hass ------------------------------------------------
globalThis.window = globalThis;
globalThis.document = { querySelector: () => null };
globalThis.localStorage = { getItem: () => null, setItem() {} };
new Function(need(`read Casora's coffee module at ${ref} in ${repo}`, 'git', ['-C', repo, 'show', `${ref}:${MODULE}`]))();
const K = window._casoraCoffee;

const entities = {}, states = {};
for (const e of config.entities) {
  const id = idOfEntity(e);
  const dev = e.subdevice ? 's' : 'd';
  entities[id] = { entity_id: id, platform: 'esphome', device_id: dev, translation_key: null, entity_category: e.category || null };
  states[id] = { entity_id: id, state: 'unknown', attributes: { friendly_name: `${e.subdevice || config.device} ${e.name}`, ...(e.options ? { options: e.options } : {}) }, last_changed: new Date().toISOString() };
}
const subName = (config.entities.find((e) => e.subdevice) || {}).subdevice;
const calls = [];
const hass = {
  states, entities, areas: {}, services: {},
  devices: { d: { id: 'd', name: config.device }, s: { id: 's', name: subName } },
  callService: (domain, service, data) => { calls.push([domain, service, data.entity_id, data.option]); return Promise.resolve(); },
};

const POWER = entityId('switch', 'Power State');
const STATUS = entityId('text_sensor', 'Operation State BSH Common Status OperationState');
const PHASE = entityId('text_sensor', 'Program Phase');
const PROGRAM = entityId('select', 'Program');
const START = entityId('button', 'Start Pause');
const STOP = entityId('button', 'Stop');

// --- Assertions ------------------------------------------------------------------------------
let failed = 0;
const check = (label, actual, expected) => {
  const ok = actual === expected;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  (got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)})`}`);
};

const c = K.find(hass, STATUS);
console.log(`Casora ref ${ref}`);
check('family is hcalt', c.fam, 'hcalt');
check('recognized as a coffee machine', K.is(hass, STATUS), true);
check('power role is Power State', c.power, POWER);
check('status role is Operation State', c.status, STATUS);
check('phase role is Program Phase', c.phase, PHASE);

// Operation State word -> Casora state (inactive is "aus" with the power off, "bereit" with it on).
const expected = [
  ['on', 'inactive', 'bereit'], ['off', 'inactive', 'aus'], ['on', 'heating', 'heizt'], ['on', 'ready', 'bereit'],
  ['on', 'run', 'bezieht'], ['on', 'finished', 'fertig'], ['on', 'aborting', 'bezieht'], ['on', 'error', 'fehler'],
];
for (const [power, word, want] of expected) {
  states[POWER].state = power;
  states[STATUS].state = word;
  check(`Operation State ${word} (power ${power}) gives ${want}`, K.status(c, states).st, want);
}

// A temperature fault (XE, XT) switches Power State off before it publishes Operation State error.
// The owner keeps that safety latch, so Casora shows "aus" for the real pair.
states[POWER].state = 'off';
states[STATUS].state = 'error';
check('Operation State error with Power State off (temperature fault) gives aus', K.status(c, states).st, 'aus');

states[POWER].state = 'on';
states[STATUS].state = 'run';
for (const [phase, want] of [['prebrewing', 'Brüht vor'], ['brewing', 'Brüht'], ['rinsing', 'Spült']]) {
  states[PHASE].state = phase;
  check(`Program Phase ${phase} shows as ${want}`, K.status(c, states).phase, want);
}

// Program select, Start Pause and Stop (#18).
check('program select role is Program', c.sel, PROGRAM);
check('start role is Start Pause', c.start, START);
check('stop role is Stop', c.stop, STOP);
check('no pause role', c.pause, null);
check('no per-drink start buttons', c.brew.length, 0);
const programOptions = config.entities.find((e) => idOfEntity(e) === PROGRAM).options;
for (const o of ['Soft Pre-infusion', 'Pressurized Pre-infusion', 'Straight', 'Purge', 'Steam']) {
  check(`Program offers ${o}`, programOptions.includes(o), true);
}

// Steam Mode is a Program (#19): the Program Phase tells heating up from steaming.
states[POWER].state = 'on';
states[STATUS].state = 'run';
states[PROGRAM].state = 'Steam';
for (const [phase, want] of [['heatingup', 'Dampf · Heizt auf'], ['steaming', 'Dampf · Milchschaum']]) {
  states[PHASE].state = phase;
  const s = K.status(c, states);
  check(`Steam with Program Phase ${phase} shows as ${want}`, `${s.label} · ${s.phase}`, want);
}

// Continuous Brew and Backflush sit on the child device: Casora's device scan never sees them.
const service = config.entities.filter((e) => e.subdevice);
check('Continuous Brew is on the service device', service.some((e) => /Continuous Brew/.test(e.name)), true);
check('Backflush is on the service device', service.some((e) => /Backflush/.test(e.name)), true);
const seen = K.items(hass, STATUS).map((i) => i.entity_id);
check('Casora sees no service-device entity', service.some((e) => seen.includes(idOfEntity(e))), false);
check('start is no Continuous Brew or Backflush entity', /continuous|backflush/.test(c.start), false);

// A start from Casora: choose the Program, then press Start Pause. Choosing alone starts nothing.
states[POWER].state = 'on';
states[STATUS].state = 'ready';
states[PROGRAM].state = 'Purge';
await K.start(hass, c, 'Straight', { wait: 0 });
check('start calls select-option, then press on Start Pause',
  JSON.stringify(calls), JSON.stringify([['select', 'select_option', PROGRAM, 'Straight'], ['button', 'press', START, undefined]]));

// Casora waits for ready before it presses Start (#23): with heating it does not press. The firmware
// therefore shows ready with Steam selected, and then Casora presses Start Pause at once.
calls.length = 0;
states[STATUS].state = 'heating';
states[PROGRAM].state = 'Straight';
check('with heating a start waits and does not press Start Pause',
  JSON.stringify([await K.start(hass, c, 'Straight', { wait: 0 }), calls]), JSON.stringify(['on', []]));
calls.length = 0;
states[STATUS].state = 'ready';
states[PROGRAM].state = 'Steam';
await K.start(hass, c, 'Steam', { wait: 0 });
check('with ready and Program Steam a start presses Start Pause at once',
  JSON.stringify(calls), JSON.stringify([['button', 'press', START, undefined]]));

// Program Progress and Coffee Counter (#20).
const PROGRESS = entityId('sensor', 'Program Progress');
const COUNTER = entityId('sensor', 'Coffee Counter');
check('progress role is Program Progress', c.progress, PROGRESS);
check('one counter, Coffee Counter', JSON.stringify(c.counters.map((x) => x.id)), JSON.stringify([COUNTER]));
check('the counter shows as Kaffee', (c.counters[0] || {}).label, 'Kaffee');

// Naming rule: no other main-device entity ends in a Casora role word (Casora takes the first match).
const ROLE_WORDS = ['brew', 'start', 'make', 'stop', 'cancel', 'pause', 'program', 'operationstate', 'powerstate'];
const meant = new Set([POWER, STATUS, PROGRAM, START, STOP]);
const clashes = config.entities.filter((e) => !e.subdevice && !meant.has(idOfEntity(e))
  && ROLE_WORDS.some((w) => slug(e.name).replace(/_/g, '').endsWith(w))).map((e) => e.name);
check(`no entity ends in a role word ${JSON.stringify(clashes)}`, clashes.length, 0);

process.exit(failed ? 1 : 0);
