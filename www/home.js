'use strict';
// Smart home: "Turn on the kitchen light", "Set the AC to 72", "Is the front door locked?". It works through Home Assistant, a free
// program that runs in the owner's own home and knows nearly every brand. Nothing goes to a company. Sagi never unlocks a door.
const Home = (() => {
  const KIND = { light: 'light', switch: 'switch', fan: 'fan', input_boolean: 'switch', scene: 'scene', climate: 'thermostat', media_player: 'TV or speaker', cover: 'door or blind', lock: 'lock', vacuum: 'vacuum' }, SMALL = /^(?:the|my|a|an|in|of|at|please|all|every|both|light|lights|lamp|lamps|switch|fan|fans)$/;
  let list = [], at = 0;
  const on = () => !!set.home, type = d => d.id.split('.')[0], low = s => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  async function load(sig) { const l = await (await Act.kit.call('home', {}, sig)).json(); list = (Array.isArray(l) ? l : []).filter(x => x && typeof x.entity_id === 'string' && KIND[x.entity_id.split('.')[0]] && x.state !== 'unavailable').slice(0, 400).map(x => ({ id: x.entity_id, name: String(x.attributes?.friendly_name || x.entity_id.split('.')[1].replace(/_/g, ' ')).slice(0, 60), state: String(x.state), temp: x.attributes?.current_temperature, want: x.attributes?.temperature })); at = Date.now(); set.home = list.map(({ id, name }) => ({ id, name })); saveSet(); return list; }
  // Which devices does "the kitchen light" or "all lights" mean?
  function find(words, l = list.length ? list : set.home || []) {
    const t = low(words), many = /\b(?:all|every|both|everything)\b/.test(t) || /\blights\b|\blamps\b|\bfans\b/.test(t), k = /\b(?:lights?|lamps?|bulbs?)\b/.test(t) ? 'light' : /\bfans?\b/.test(t) ? 'fan' : /\b(?:ac|air conditioner|aircon|thermostat|heating|heater|heat)\b/.test(t) ? 'climate' : /\b(?:tv|television|speakers?)\b/.test(t) ? 'media_player' : /\b(?:garage|blinds?|curtains?|shades?|shutters?)\b/.test(t) ? 'cover' : /\b(?:locks?|locked|unlocked)\b/.test(t) ? 'lock' : /\b(?:vacuum|robot)\b/.test(t) ? 'vacuum' : '';
    const w = t.split(' ').filter(x => x && !SMALL.test(x)), hit = d => { const n = low(d.name).split(' '); return w.length && w.every(x => n.some(y => y === x || x.length > 3 && y.startsWith(x))); };
    let f = l.filter(hit); if (k && f.some(d => type(d) === k)) f = f.filter(d => type(d) === k); if (!f.length && k) { const only = l.filter(d => type(d) === k), rest = w.filter(x => !/^(?:ac|air|conditioner|aircon|thermostat|heating|heater|heat|tv|television|speakers?|bulbs?|garage|blinds?|curtains?|shades?|shutters?|locks?|locked|unlocked|vacuum|robot|everything|door)$/.test(x)); if (!rest.length && (only.length === 1 || many)) f = only; }
    const exact = f.filter(d => low(d.name) === t.replace(/^(?:the|my) /, '')); if (exact.length === 1 && !many) f = exact; return { f, many };
  }
  // The order in plain words, or null when it is about something else. Only devices that this home has count.
  function parse(text) {
    const t = low(text.replace(/%/g, ' percent ')).replace(/^(?:(?:hey|hi|ok|okay|please|can you|could you|will you|and|sagi)\s+)+/, '').replace(/\s+(?:please|now|for me)$/, ''); let m; if (t.length > 100) return null;
    if ((m = /^(?:is|are) (.+?) (?:on|off|open|closed|locked|unlocked)$/.exec(t)) && find(/lock/.test(t) ? m[1] + ' lock' : m[1]).f.length || m && find(m[1]).f.length) return { action: 'state', device: m[1] };
    if (m = /^(?:turn|switch|put) (on|off) (.+)$/.exec(t) || /^(?:turn|switch|put) (.+) (on|off)$/.exec(t)) { const a = /^(?:on|off)$/.test(m[1]) ? m[1] : m[2], d = a === m[1] ? m[2] : m[1]; return find(d).f.length || /\b(?:light|lights|lamp|fan)$/.test(d) ? { action: a, device: d } : null; }
    if (m = /^(.+? (?:lights?|lamps?|fans?)) (on|off)$/.exec(t) || /^()(?:lights) (on|off)$/.exec(t)) { const d = m[1] || 'all lights'; return find(d).f.length ? { action: m[2], device: d } : null; }
    if (m = /^(?:set|dim|change|put|turn|make) (.+?) (?:to|at) (\d{1,3})(?: (percent|degrees?|fahrenheit|celsius))?$/.exec(t)) { const f = find(m[1]).f, k = f[0] && type(f[0]); return k === 'climate' ? { action: 'temperature', device: m[1], value: +m[2] } : k === 'light' ? { action: 'brightness', device: m[1], value: +m[2] } : k === 'media_player' && m[3] === 'percent' ? { action: 'volume', device: m[1], value: +m[2] } : null; }
    if (m = /^(open|close|lock|start|stop) (.+)$/.exec(t)) { const f = find(m[2]).f, k = f[0] && type(f[0]); return k === 'cover' && /open|close/.test(m[1]) || k === 'lock' && m[1] === 'lock' || k === 'vacuum' && /st/.test(m[1]) ? { action: m[1], device: m[2] } : null; }
    if (/^(?:what|which|show|list)\b.*\b(?:smart )?(?:devices|lights)\b/.test(t)) return { action: 'list', device: /\blights\b/.test(t) ? 'all lights' : '' };
    return null;
  }
  const say = l => l.length > 3 ? l.length + ' devices' : l.map(d => d.name).join(l.length === 2 ? ' and ' : ', ');
  const state = d => d.name + ' is ' + ({ cool: 'cooling', heat: 'heating' }[d.state] || d.state.replace(/_/g, ' ')) + (d.temp != null ? ', ' + d.temp + ' degrees now' : '') + (d.want != null ? ', set to ' + d.want : '') + '.';
  const DO = { on: d => type(d) === 'vacuum' ? 'start' : 'turn_on', off: d => type(d) === 'vacuum' ? 'return_to_base' : type(d) === 'scene' ? '' : 'turn_off', brightness: d => type(d) === 'light' ? 'turn_on' : '', temperature: d => type(d) === 'climate' ? 'set_temperature' : '', volume: d => type(d) === 'media_player' ? 'volume_set' : '', open: d => type(d) === 'cover' ? 'open_cover' : '', close: d => type(d) === 'cover' ? 'close_cover' : '', lock: d => type(d) === 'lock' ? 'lock' : '', start: d => type(d) === 'vacuum' ? 'start' : '', stop: d => type(d) === 'vacuum' ? 'return_to_base' : '' };
  if (typeof Act !== 'undefined') Act.T.smart_home = {
    about: 'Control lights, switches, fans, the AC or heating, TV and speakers, blinds and the vacuum in the owner\'s home, or say whether they are on. Unlocking a door is not possible.',
    args: { action: { type: 'string', enum: ['list', 'state', ...Object.keys(DO)] }, device: Act.kit.str('The name as the owner said it, like kitchen light, or all lights'), value: { type: 'integer', description: 'Percent for brightness and volume, or degrees' } }, must: ['action'],
    async plan(a, x) {
      if (!on()) throw Error('No smart home is connected yet. Say "Connect my smart home".'); if (Date.now() - at > 2e4) await load(x?.signal); const act = String(a.action || '');
      const go = f => ({ quiet: true, doing: 'One moment...', done: '', run: async (_, sig) => f(sig) });
      if (act === 'list') { const l = a.device ? find(a.device).f : list; return go(() => l.length ? 'I can control ' + l.length + (l.length > 1 ? ' devices' : ' device') + ':\n\n' + l.slice(0, 40).map(d => '- ' + d.name + ': ' + d.state.replace(/_/g, ' ')).join('\n') : 'I found no devices.'); }
      const { f, many } = find(String(a.device || '')); if (!f.length) throw Error('There is no device called "' + String(a.device || '').slice(0, 60) + '" in this home.'); if (act === 'state') return go(() => f.slice(0, 8).map(state).join(' '));
      if (f.length > 1 && !many) throw Error('Which one: ' + f.slice(0, 5).map(d => d.name).join(', ') + '?'); if (!DO[act]) throw Error('I cannot do that with a device.'); const l = f.map(d => [d, DO[act](d)]).filter(x => x[1]); if (!l.length) throw Error('I cannot do that with ' + say(f) + '.');
      const v = Math.round(+a.value), n = act === 'brightness' || act === 'volume' ? Math.min(100, Math.max(act === 'volume' ? 0 : 1, v)) : v; if (/brightness|volume|temperature/.test(act) && !isFinite(n)) throw Error('How much? Say a number.');
      const run = async (_, sig) => { let bad = 0, why = ''; for (const [d, k] of l) try { await Act.kit.call('homedo', { name: d.id, kind: k, ...(/brightness|volume|temperature/.test(act) ? { count: n } : {}) }, sig); } catch (e) { if (e.name === 'AbortError') throw e; bad++; why = e.message; } at = 0; if (bad === l.length) throw Error(why); const w = say(l.map(x => x[0]));
        return (act === 'on' ? w + (l.length > 1 ? ' are on.' : ' is on.') : act === 'off' ? w + (l.length > 1 ? ' are off.' : ' is off.') : act === 'temperature' ? w + ' is set to ' + n + ' degrees.' : act === 'brightness' ? w + (l.length > 1 ? ' are' : ' is') + ' at ' + n + ' percent.' : act === 'volume' ? w + ' plays at ' + n + ' percent.' : { open: 'Opening ', close: 'Closing ', lock: 'Locked: ', start: 'Started: ', stop: 'Sent home: ' }[act] + w + '.') + (bad ? ' ' + bad + ' did not answer.' : ''); };
      const door = l.some(([d]) => /^(?:cover|lock)$/.test(type(d))) && act !== 'lock'; return { quiet: !door, ask: (act === 'open' || act === 'on' ? 'Open ' : 'Close ') + say(l.map(x => x[0])) + '?', rows: [], yes: 'Yes', doing: 'One moment...', done: '', run };
    }
  };
  const direct = text => { if (!on()) return null; const p = parse(text); return p && { name: 'smart_home', args: p, reply: '' }; };
  function order(text) {
    const t = low(text).replace(/^(?:(?:hey|hi|ok|okay|please|can you|could you|sagi|i want to)\s+)+/, '');
    if (/^(?:connect|set up|setup|add|open|show|start)(?: me)?(?: to)?(?: my| the| a)? smart ?home(?: settings)?$|^smart ?home$/.test(t)) { setTimeout(open1, 400); return conv ? 'I opened the smart home page. Say "Bye Sagi" to see it.' : 'Here is the smart home page.'; }
    if (!on() && /^(?:turn|switch) (?:on|off) (?:all )?(?:the |my )?(?:\w+ ){0,2}(?:lights?|lamps?|fan|ac|air conditioner|tv|heater)$/.test(t)) return 'No smart home is connected yet. When you have smart devices, say "Connect my smart home".';
    return null;
  }
  function panel() { const y = on(); $('homeOn').hidden = !y; $('homeForm').hidden = y; $('homeNote').textContent = ''; $('homeN').textContent = y ? 'Connected. Sagi knows ' + set.home.length + (set.home.length === 1 ? ' device' : ' devices') + '. Say "Which devices do you know?"' : ''; }
  function open1() { if (conv) return; document.querySelectorAll('dialog[open]').forEach(d => d.close()); panel(); $('pHome').showModal(); }
  function begin() {
    $('closeHome').onclick = () => $('pHome').close();
    $('homeForm').onsubmit = async e => { e.preventDefault(); const n = $('homeNote'), b = $('homeGo'); if (b.disabled) return; b.disabled = true; n.className = 'hint'; n.textContent = 'Connecting...'; try { await Act.kit.call('homeadd', { url: $('homeUrl').value.trim(), password: $('homeKey').value.trim() }); $('homeKey').value = ''; await load(); panel(); toast('Your smart home is ready'); } catch (x) { n.className = 'err'; n.textContent = x.message; } b.disabled = false; };
    $('homeOff').onclick = async () => { try { await Act.kit.call('homedel'); } catch (x) { toast(x.message); } delete set.home; list = []; saveSet(); panel(); toast('Smart home disconnected'); };
  }
  return { direct, order, parse, find, begin, load, on };
})();
