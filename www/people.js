'use strict';
// People: "Mom's number is +1 469 555 0100", "Text Mom that I am late", "Call Mom".
// Sagi writes the message and opens it in WhatsApp or in the computer's messages. The owner sends it there: WhatsApp and phone
// companies give no free way to send for you, and nothing goes out without the owner.
const People = (() => {
  const all = () => set.people ||= {}, cap = s => s.replace(/(^|[\s-])\p{L}/gu, c => c.toUpperCase()), KIN = /^(?:mom|mum|mother|dad|father|wife|husband|brother|sister|son|daughter|boss|uncle|aunt|grandma|grandpa|amma|nanna|akka|anna)$/;
  // A number with its country. Without one, the time zone of this computer tells where the owner lives.
  function number(s) {
    let n = String(s).replace(/[^\d+]/g, ''); if (/^\+\d{8,15}$/.test(n)) return n; n = n.replace(/\D/g, ''); const z = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (n.length === 10) return /^Asia\/(?:Kolkata|Calcutta)$/.test(z) ? '+91' + n : /^America\/|^US\//.test(z) ? '+1' + n : ''; return n.length === 11 && n[0] === '1' ? '+' + n : n.length === 12 && n.startsWith('91') ? '+' + n : '';
  }
  const find = n => { n = n.toLowerCase().replace(/^my /, '').trim(); const l = all(); return l[n] ? n : Object.keys(l).find(k => k.split(' ').includes(n)) || ''; };
  const clean = t => t.replace(/[\u2018\u2019]/g, "'").replace(/[?.! ]+$/, '').replace(/^(?:(?:hey|hi|ok|okay|please|can you|could you|will you|and|sagi)[ ,]+)+/i, '');
  function order(text) {
    const t = clean(text), a = all(); let m; if (t.length > 120) return null;
    if (m = /^(?:save |remember |add |note )?(?:that )?(?:my )?([\p{L} ]{2,30}?)(?:'s|s'|s)? (?:phone |mobile |cell |whatsapp )?number(?: is|:| to| as)? ?(\+?[\d ()-]{8,20})$/iu.exec(t)) { const n = m[1].toLowerCase().trim(), x = number(m[2]); if (n === 'my' || !n) return null; if (!x) return 'Please say the number with its country code, like "+44 20 7946 0100".'; a[n] = x; saveSet(); return 'Saved: ' + cap(n) + ', ' + x + '.' + (/^\+/.test(m[2].trim()) ? '' : ' I took it as a number in ' + (x.startsWith('+91') ? 'India' : 'the United States') + '. If that is wrong, say it again with the country code, like ' + (x.startsWith('+91') ? '+1' : '+91') + '.') + ' Now you can say "Text ' + cap(n) + ' that I am late" or "Call ' + cap(n) + '".'; }
    if (m = /^(?:what(?:'s| is)|tell me|show me) (?:my )?([\p{L} ]{2,30}?)(?:'s|s) (?:phone |mobile |cell )?number$/iu.exec(t)) { const n = find(m[1]); return n ? cap(n) + ': ' + a[n] + '.' : 'I do not have the number of ' + cap(m[1].toLowerCase()) + '. Say "' + cap(m[1].toLowerCase()) + '\'s number is ..." with the country code.'; }
    if (m = /^(?:forget|delete|remove) (?:my )?([\p{L} ]{2,30}?)(?:'s|s) (?:phone |mobile |cell )?number$/iu.exec(t)) { const n = find(m[1]); if (!n) return 'I do not have that number.'; delete a[n]; saveSet(); return 'Okay. I forgot the number of ' + cap(n) + '.'; }
    return null;
  }
  // "Text Mom that I am late" -> the tool below, without asking the AI.
  function direct(text) {
    const t = clean(text); let m; if (t.length > 400) return null;
    if ((m = /^(?:text|whatsapp|message|sms) (?:my )?(.+)$/is.exec(t)) || (m = /^(?:send|write) (?:an? )?(?:text|whatsapp|sms|message|text message|whatsapp message)(?: message)?(?: on whatsapp)? to (?:my )?(.+)$/is.exec(t)) || (m = /^(?:send|write) (?:my )?([\p{L} ]+? an? (?:text|whatsapp|sms|message|text message|whatsapp message)\b.+)$/iu.exec(t))) {
      const app = /^(?:text|sms)|\b(?:text message|sms|a text)\b/i.test(t.slice(0, 60)) && !/whatsapp/i.test(t) ? 'messages' : 'whatsapp', x = m[1].replace(/ an? (?:text|whatsapp|sms|message|text message|whatsapp message)(?: message)?\b/i, ''), k = Object.keys(all()).sort((p, q) => q.length - p.length).find(k => x.toLowerCase().startsWith(k) && !/^\p{L}/u.test(x.slice(k.length))) || (/^\p{L}+/u.exec(x) || [''])[0].toLowerCase(), n = find(k); if (!n && (!KIN.test(k) || /^write/i.test(t) && !/\b(?:whatsapp|sms|text)\b/i.test(t.slice(0, 40)))) return null; // "Write a message to my boss" is writing help
      const body = x.slice(k.length).replace(/^[ ,:]*(?:on whatsapp )?(?:(?:that|saying(?: that)?|to say(?: that)?|and say(?: that)?|telling (?:him|her|them)(?: that)?)\b)?[ ,:]*/i, '').trim(); return { name: 'send_message', args: { to: n || k, text: body.replace(/^./u, c => c.toUpperCase()).replace(/\bi\b(?=['\s])/g, 'I'), app }, reply: '' };
    }
    if (m = /^(?:call|phone|ring|dial)(?: up)? (?:my )?([\p{L} ]{2,30}?)(?: now| please| for me)?$/iu.exec(t)) { const n = find(m[1]); return n || KIN.test(m[1].toLowerCase()) ? { name: 'call_person', args: { to: n || m[1].toLowerCase() }, reply: '' } : null; }
    return null;
  }
  const need = to => { const n = find(String(to || '')), x = n && all()[n] || number(to || ''); if (!x) throw Error('I do not have the number of ' + cap(String(to || 'this person')) + ' yet. Say "' + cap(String(to || 'Mom')) + '\'s number is", and then the number with its country code.'); return [n ? cap(n) : x, x]; };
  if (typeof Act !== 'undefined') Object.assign(Act.T, {
    send_message: {
      about: 'Write a WhatsApp or text message (SMS) to a person whose number is saved. It opens with the text filled in, and the owner presses Send there. Not for email.', args: { to: Act.kit.str('The person, like Mom or Raj'), text: Act.kit.str('The message, in the owner\'s words'), app: { type: 'string', enum: ['whatsapp', 'messages'] } }, must: ['to', 'text'],
      async plan(a) { const [n, x] = need(a.to), text = String(a.text || '').trim(); if (!text) throw Error('What should the message to ' + n + ' say?'); const sms = a.app === 'messages';
        return { ask: 'Open this message to ' + n + '?', rows: [['To', n + ', ' + x], ['In', sms ? 'Messages on this computer' : 'WhatsApp']], fields: [['text', 'Message', text, true]], yes: 'Yes, open it', doing: 'Opening the message...', done: 'Opened a message to ' + n, check: v => v.text.trim() ? '' : 'The message is empty.',
          run: async (v, sig) => { await Act.kit.call('web', { url: sms ? 'sms:' + x + (MAC ? '&' : '?') + 'body=' + encodeURIComponent(v.text) : 'https://wa.me/' + x.slice(1) + '?text=' + encodeURIComponent(v.text) }, sig); return 'Your message to ' + n + ' is open in ' + (sms ? 'Messages' : 'WhatsApp') + '. It is not sent yet: press Send there.'; } }; } },
    call_person: {
      about: 'Start a phone call to a person whose number is saved.', args: { to: Act.kit.str('The person, like Mom or Raj') }, must: ['to'],
      async plan(a) { const [n, x] = need(a.to); return { ask: 'Call ' + n + '?', rows: [['Number', x]], yes: 'Yes, call', doing: 'Opening the call...', done: 'Opened a call to ' + n, run: async (_, sig) => { await Act.kit.call('web', { url: 'tel:' + x }, sig); return 'The number of ' + n + ' is open in ' + (MAC ? 'FaceTime' : 'Phone Link') + '. Press the call button there. Your phone must be connected to this computer.'; } }; } }
  });
  return { order, direct, number };
})();
