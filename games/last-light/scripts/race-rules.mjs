// Writes the race rooms' security rules into the project's database.rules.json
// (the "lightRace" key), leaving every other rule exactly as it is.
//
//   node games/last-light/scripts/race-rules.mjs            rewrite
//   node games/last-light/scripts/race-rules.mjs --check    exit 1 if out of date
//
// See src/race/net/room.ts for the idea. `proven(pid, depth)` is true when this
// same write also moved that player's counter forward, which takes their key.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../../../database.rules.json', import.meta.url));
const PID = '/^[A-Za-z0-9]{12}$/', WAS = "root.child('lightRace/rooms/' + $code)", WILL = (depth) => `newData${'.parent()'.repeat(depth)}`;
const proven = (pid, depth, slot = 'in') => `${WILL(depth)}.child('sec/${slot}/' + ${pid}).isString() && ${WILL(depth)}.child('sec/${slot}/' + ${pid}).val() !== ${WAS}.child('sec/${slot}/' + ${pid}).val()`;
const host = `${WAS}.child('pub/host').val()`, byHost = (depth) => `${WAS}.child('pub/host').isString() && ${proven(host, depth)}`;
const counter = { '.write': "newData.isString() && newData.parent().parent().child('pk/' + $pid).isString() && newData.val().beginsWith(newData.parent().parent().child('pk/' + $pid).val() + '.') && (!data.exists() || newData.val() > data.val())", '.validate': `newData.isString() && newData.val().length === 49 && $pid.matches(${PID})` };
const no = { '.validate': false }, number = (a, b) => ({ '.validate': `newData.isNumber() && newData.val() >= ${a} && newData.val() <= ${b}` }), flag = { '.validate': 'newData.isBoolean()' }, word = (r) => ({ '.validate': `newData.isString() && newData.val().matches(${r})` });
export const raceRules = {
  rooms: {
    $code: {
      // A new room, on a free code or one a few hours old.
      '.write': "$code.matches(/^[A-Z]{4}$/) && newData.child('pub/created').val() === now && newData.child('pub/host').isString() && newData.child('sec/pk/' + newData.child('pub/host').val()).isString() && (!data.exists() || data.child('pub/created').val() < now - 14400000)",
      '.validate': "newData.hasChildren(['pub', 'sec'])",
      pub: {
        '.read': true,
        '.validate': "newData.hasChildren(['host', 'created', 'cfg', 'state'])",
        // The next player may take over once the host has gone.
        host: { '.write': `newData.isString() && ${proven('newData.val()', 2)} && ${WILL(2)}.child('pub/players/' + newData.val()).exists() && ${WAS}.child('pub/players/' + data.val() + '/on').val() !== true`, '.validate': `newData.isString() && newData.val().matches(${PID})` },
        created: { '.validate': 'newData.val() === now' },
        cfg: { '.write': byHost(2), '.validate': "newData.hasChildren(['track', 'open', 'ai', 'skill', 'max'])", track: word('/^[a-z]{3,16}$/'), open: flag, ai: flag, skill: word('/^(easy|normal|hard)$/'), max: number(2, 8), $other: no },
        state: { '.write': byHost(2), '.validate': "newData.hasChildren(['phase', 'heat', 'seed', 'track'])", phase: word('/^(lobby|race)$/'), heat: number(1, 9999), at: number(0, 9999999999999), seed: number(0, 1000000), grid: { '.validate': 'newData.isString() && newData.val().length <= 110' }, track: word('/^[a-z]{3,16}$/'), $other: no },
        players: {
          $pid: {
            '.write': `(${proven('$pid', 3)}) || (${proven('$pid', 3, 'bye')}) || (data.exists() && newData.exists() && ${byHost(3)})`,
            '.validate': `newData.hasChildren(['name', 'color', 'at']) && $pid.matches(${PID})`,
            name: { '.validate': 'newData.isString() && newData.val().length > 0 && newData.val().length <= 16' }, color: word('/^#[0-9a-f]{6}$/'), at: { '.validate': 'newData.isNumber() && newData.val() <= now' }, on: flag, left: flag, wins: number(0, 9999), $other: no,
          },
        },
        live: { $pid: { '.write': `${proven('$pid', 3)} && ${WAS}.child('pub/players/' + $pid).exists()`, '.validate': 'newData.isString() && newData.val().length <= 700' } },
        done: { '.write': `!newData.exists() && ${byHost(2)}`, $pid: { '.write': `${proven('$pid', 3)} && ${WAS}.child('pub/players/' + $pid).exists()`, '.validate': "newData.hasChildren(['heat', 'time'])", heat: number(1, 9999), time: number(20, 900), $other: no } },
        $other: no,
      },
      // Nothing under sec can be read. A key is claimed once.
      sec: { pk: { $pid: { '.write': '!data.exists() && newData.exists()', '.validate': `newData.isString() && newData.val().matches(/^[A-Za-z0-9]{32}$/) && $pid.matches(${PID})` } }, in: { $pid: counter }, bye: { $pid: counter }, $other: no },
      $other: no,
    },
  },
  open: {
    '.read': true,
    $code: {
      '.write': "newData.parent().parent().child('rooms/' + $code + '/pub/created').val() === now || (root.child('lightRace/rooms/' + $code + '/pub/host').isString() && newData.parent().parent().child('rooms/' + $code + '/sec/in/' + root.child('lightRace/rooms/' + $code + '/pub/host').val()).val() !== root.child('lightRace/rooms/' + $code + '/sec/in/' + root.child('lightRace/rooms/' + $code + '/pub/host').val()).val()) || (!newData.exists() && data.child('at').val() < now - 120000)",
      '.validate': "newData.hasChildren(['at', 'n'])", at: { '.validate': 'newData.val() === now' }, n: number(1, 8), $other: no,
    },
  },
};
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const json = JSON.parse(readFileSync(file, 'utf8')), before = JSON.stringify(json.rules.lightRace || null);
  if (process.argv.includes('--check')) { if (before !== JSON.stringify(raceRules)) { console.error('database.rules.json is out of date. Run: node games/last-light/scripts/race-rules.mjs'); process.exit(1); } console.log('database.rules.json has the current race rules.'); }
  else { json.rules.lightRace = raceRules; writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`); console.log('Wrote the race rules into database.rules.json'); }
}
