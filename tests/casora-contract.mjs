#!/usr/bin/env node
// Contract test: does Casora's own coffee module still take CoffeeSP for a coffee machine?
// Reads the entity names from `esphome config coffeesp.yaml`, builds the Home Assistant entity IDs,
// loads Casora's coffee module from a git ref of the local Casora checkout (read-only, via git show),
// and asserts what Casora makes of them. Why: local ADR 0001.
//
//   node tests/casora-contract.mjs [--ref <git ref>]
//   CASORA_REPO=<path> overrides the Casora checkout (default ~/casora-haus/casora).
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

// --- Entities from the firmware config -------------------------------------------------------
const TO_JSON = `
import sys, json, yaml
class L(yaml.SafeLoader): pass
L.add_multi_constructor('!', lambda l, s, n: None)
cfg = yaml.load(sys.stdin, L)
out = []
def add(dom, c):
    if isinstance(c, dict) and c.get('name') and not c.get('internal'):
        out.append({'domain': dom, 'name': c['name'], 'category': c.get('entity_category')})
for dom in ['sensor', 'binary_sensor', 'text_sensor', 'number', 'switch', 'button', 'select']:
    for c in cfg.get(dom) or []:
        add(dom, c)
        if isinstance(c, dict) and c.get('platform') == 'debug':
            for v in c.values():
                if isinstance(v, dict): add(dom, v)
print(json.dumps({'device': cfg['esphome']['friendly_name'], 'entities': out}))
`;
const config = JSON.parse(execFileSync('python3', ['-c', TO_JSON], {
  input: execFileSync('esphome', ['config', 'coffeesp.yaml'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
  encoding: 'utf8',
}));
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const idOf = (domain, name) => `${domain === 'text_sensor' ? 'sensor' : domain}.${slug(config.device + ' ' + name)}`;
const entityId = (domain, name) => {
  const id = idOf(domain, name);
  if (!config.entities.some((e) => idOf(e.domain, e.name) === id)) throw new Error(`firmware has no entity ${id}`);
  return id;
};

// --- Casora's coffee module, with a fake hass ------------------------------------------------
globalThis.window = globalThis;
globalThis.document = { querySelector: () => null };
globalThis.localStorage = { getItem: () => null, setItem() {} };
new Function(execFileSync('git', ['-C', repo, 'show', `${ref}:${MODULE}`], { encoding: 'utf8' }))();
const K = window._casoraCoffee;

const entities = {}, states = {};
for (const e of config.entities) {
  const id = idOf(e.domain, e.name);
  entities[id] = { entity_id: id, platform: 'esphome', device_id: 'd', translation_key: null, entity_category: e.category || null };
  states[id] = { entity_id: id, state: 'unknown', attributes: { friendly_name: `${config.device} ${e.name}` }, last_changed: new Date().toISOString() };
}
const hass = { states, entities, devices: { d: { id: 'd', name: config.device } }, areas: {}, services: {} };

const POWER = entityId('switch', 'Power State');
const STATUS = entityId('text_sensor', 'Operation State BSH Common Status OperationState');
const PHASE = entityId('text_sensor', 'Program Phase');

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

states[POWER].state = 'on';
states[STATUS].state = 'run';
for (const [phase, want] of [['prebrewing', 'Brüht vor'], ['brewing', 'Brüht'], ['rinsing', 'Spült']]) {
  states[PHASE].state = phase;
  check(`Program Phase ${phase} shows as ${want}`, K.status(c, states).phase, want);
}

process.exit(failed ? 1 : 0);
