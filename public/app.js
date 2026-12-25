const $ = id => document.getElementById(id);
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('ruko.' + k)) ?? d } catch { return d } }, set: (k, v) => localStorage.setItem('ruko.' + k, JSON.stringify(v)) };
const rs = n => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(+n) ? 0 : 2, maximumFractionDigits: 2 });
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e };
const btn = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b };
const icon = name => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + name); s.append(u); return s };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const days = e => Math.round((new Date(e + 'T00:00') - new Date(iso(new Date()) + 'T00:00')) / 864e5);
const nice = e => new Date(e + 'T00:00').toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const ICONS = { Swiggy: 'food', Zomato: 'food', Amazon: 'box', Flipkart: 'box', Myntra: 'shirt', BigBasket: 'basket', Uber: 'cab', BookMyShow: 'ticket', Nykaa: 'beauty', Croma: 'plug' };

let words = {}, base = {}, current = null, editing = null, turn = 0;
let cards = store.get('cards', []), edits = store.get('discounts', {});
let lang = store.get('lang', navigator.language?.startsWith('hi') ? 'hi' : 'en');
const t = (key, v = {}) => (words[lang][key] || key).replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
const offersFor = b => (edits[b] || base[b] || []).filter(o => !o.ends || o.ends >= iso(new Date()));
const values = o => o.range ? o.range.join('-') : o.sizes.join(', ');

async function api(path, data) {
  let r; try { r = await fetch('/api/' + path, data && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }) }
  catch { throw Error('offline') }
  const d = await r.json(); if (!r.ok) throw Error(d.error); return d;
}
/* Messages are kept as a key and values, so they change language with the page */
let message = null;
function status(key, v) { message = key ? [key, v] : null; $('status').textContent = key ? t(key, v) : '' }
const failed = e => status(words.en[e.message] ? e.message : 'badRequest');
let toastTimer;
function toast(key, undo) {
  const box = $('toast'), hide = () => { box.className = ''; box.querySelector('button')?.remove() };
  hide(); box.firstElementChild.textContent = t(key);
  const b = btn('', t(undo ? 'undo' : 'close')); b.onclick = () => { undo?.(); hide() }; box.append(b);
  box.className = 'show'; clearTimeout(toastTimer); toastTimer = setTimeout(hide, 20000);
}

/* Reading aloud: one voice at a time, tap again to stop */
const sound = new Audio(), clips = new Map(); let speaking = null;
function face(b, state) { b.replaceChildren(icon(state === 'listen' ? 'sound' : 'stop'), el('span', '', t(state))); b.setAttribute('aria-pressed', state !== 'listen') }
function hush() { sound.pause(); if (speaking) face(speaking, 'listen'); speaking = null }
async function speak(data, b) {
  if (speaking === b) return hush();
  hush(); speaking = b; face(b, 'loading'); const key = JSON.stringify(data);
  try {
    if (!clips.has(key)) clips.set(key, (await api('speak', data)).audio);
    if (speaking !== b) return;
    sound.src = 'data:audio/mpeg;base64,' + clips.get(key); await sound.play(); if (speaking === b) face(b, 'stop');
  } catch (e) { if (speaking === b) hush(); if (e.name === 'NotAllowedError') toast('tapListen'); else if (e.name !== 'AbortError') failed(e) }
}
sound.onended = () => { if (speaking && sound.src.startsWith('data:audio/mpeg')) hush() };
/* Phones only allow sound that starts with a tap, and answers arrive later. A silent clip on the first tap opens the way. */
let unlocked = false;
document.addEventListener('click', () => {
  if (unlocked || speaking) return;
  sound.src = 'data:audio/wav;base64,' + btoa(String.fromCharCode(...wav(new Float32Array(800), 16000)));
  sound.play().then(() => unlocked = true, () => {});
}, true);

/* The picture: a bill made of ₹100 notes, covered card by card */
let step = 0;
function sums() { const order = +$('order').value, own = +$('own').value, rest = order - own, save = rest * .04; return { order, own, rest, save, pay: rest - save } }
function drawDemo() {
  const s = sums(), own = step > 0 ? s.own : 0, fresh = step > 1 ? s.rest : 0;
  document.querySelector('.scene').classList.toggle('found', step > 0);
  if ($('notes').children.length !== s.order / 100) $('notes').replaceChildren(...Array.from({ length: s.order / 100 }, () => { const n = el('div', 'note'); n.append(el('i'), el('i'), el('b', '', '₹100')); return n }));
  $('notes').querySelectorAll('i').forEach((h, k) => h.className = k * 50 < own ? 'own' : k * 50 < own + fresh ? 'new' : '');
  $('notes').setAttribute('aria-label', t('demoNotes', { order: s.order, own, new: fresh, left: s.order - own - fresh }));
  const text = t('demo' + step, s); if ($('demoText').textContent !== text) $('demoText').textContent = text;
  $('demoGo').textContent = t('demoGo' + step); $('sliders').hidden = step < 3;
  for (const k of ['order', 'own']) { $(k + 'Out').textContent = rs(s[k]); $(k).setAttribute('aria-valuetext', rs(s[k])) }
}
$('demoGo').onclick = () => { hush(); step = (step + 1) % 4; if (!step) { $('order').value = 800; $('own').value = 350 } drawDemo() };
$('kurta').onclick = () => { if (!step) $('demoGo').click() };
$('order').oninput = $('own').oninput = () => { hush(); drawDemo() };
$('demoSay').onclick = () => speak({ key: 'demo' + step, lang, values: sums() }, $('demoSay'));

/* The gullak: what a year of small savings adds up to */
const SLOTS = [[174, 4], [157, 6], [140, 6], [123, 6], [106, 5]].flatMap(([y, n]) => Array.from({ length: n }, (_, i) => [120 + (i - (n - 1) / 2) * 21, y]).sort((a, b) => Math.abs(a[0] - 120) - Math.abs(b[0] - 120)));
const earned = () => { const spend = +$('spend').value, percent = +$('percent').value, month = spend * percent / 100; return { spend, percent, month, year: month * 12 } };
function drawEarn() {
  const e = earned(), n = Math.min(SLOTS.length, Math.ceil(e.year / 300)), box = $('coins');
  while (box.children.length > n) box.lastChild.remove();
  while (box.children.length < n) {
    const [x, y] = SLOTS[box.children.length], g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.innerHTML = `<circle cx="${x}" cy="${y}" r="10.500"/><text x="${x}" y="${y + 5}">₹</text>`; box.append(g);
  }
  $('spendOut').textContent = rs(e.spend); $('percentOut').textContent = e.percent + '%';
  $('spend').setAttribute('aria-valuetext', rs(e.spend)); $('percent').setAttribute('aria-valuetext', e.percent + '%');
  $('earnSum').textContent = t('earnSum', Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v.toLocaleString('en-IN')])));
}
$('spend').oninput = $('percent').oninput = () => { hush(); drawEarn() };
$('earnSay').onclick = () => speak({ key: 'earnSum', lang, values: earned() }, $('earnSay'));

/* Cards and prices */
const gone = c => c.expiry && days(c.expiry) < 0 ? 1 : 0;
function saveCards(next) { cards = next; store.set('cards', cards); drawCards() }
function drawCards() {
  const live = cards.filter(c => c.balance > 0 && !gone(c));
  $('total').textContent = live.length ? t('total', { x: rs(live.reduce((s, c) => s + c.balance, 0)) }) : t('noCards');
  $('sample').hidden = cards.length > 0;
  $('cards').replaceChildren(...[...cards].sort((a, b) => gone(a) - gone(b) || (a.expiry || '9').localeCompare(b.expiry || '9')).map(c => {
    const d = c.expiry ? days(c.expiry) : null, li = el('li'), b = btn('gift' + (d === null ? '' : d < 0 ? ' gone' : d <= 30 ? ' soon' : ''));
    b.append(icon(ICONS[c.brand] || 'box'), el('b', '', c.brand), el('span', 'amt', rs(c.balance)), el('small', '', d === null ? t('noExpiry') : d < 0 ? t('expired', { date: nice(c.expiry) }) : d === 0 ? t('expToday') : d === 1 ? t('expDay') : d <= 30 ? t('expDays', { n: d }) : t('expiresOn', { date: nice(c.expiry) })));
    b.setAttribute('aria-label', `${t('editTitle')}: ${c.brand}, ${rs(c.balance)}, ${b.lastChild.textContent}`);
    b.onclick = () => openCard(c); li.append(b); return li;
  }));
}
function drawOffers() {
  $('offers').replaceChildren(...Object.keys(base).map(brand => {
    const li = el('li'), name = el('strong'); name.append(icon(ICONS[brand] || 'box'), el('span', '', brand)); li.append(name);
    offersFor(brand).forEach((o, i) => {
      const b = btn('offer'), s = el('span', '', o.store + ' '); if (o.range) s.append(el('small', '', t('anyAmount', { a: rs(o.range[0]), b: rs(o.range[1]) }) + ', ')); s.append(el('small', '', o.checked ? t('checked', { date: nice(o.checked) }) : t('example')));
      b.append(s, el('b', '', t('off', o))); b.setAttribute('aria-label', t('offerAria', { ...o, brand }));
      b.onclick = () => openOffer(brand, i); li.append(b);
    });
    return li;
  }));
}
function wrong(f, field, key) { f.querySelector('.err').textContent = key ? t(key) : ''; f.querySelectorAll('input').forEach(i => i.removeAttribute('aria-invalid')); if (field) { field.setAttribute('aria-invalid', 'true'); field.focus() } }
function openCard(c = {}) {
  const f = $('cardForm'); editing = c.id ? c : null;
  $('cardTitle').textContent = t(c.id ? 'editTitle' : 'addTitle'); $('remove').hidden = !c.id;
  f.brand.value = c.brand || Object.keys(base)[0]; f.balance.value = c.balance || ''; f.expiry.value = c.expiry || ''; wrong(f);
  $('cardBox').showModal();
}
$('cardForm').onsubmit = e => {
  const f = e.target, act = e.submitter?.value || 'save', before = cards;
  if (act === 'cancel') return;
  if (act === 'remove') { saveCards(cards.filter(c => c.id !== editing.id)); toast('cardRemoved', () => { saveCards(before); refresh() }); return refresh() }
  const balance = Number(f.balance.value.replace(/[,\s₹]/g, ''));
  if (!Number.isInteger(balance) || balance < 1 || balance > 100000) { e.preventDefault(); return wrong(f, f.balance, 'badBalance') }
  const c = { id: editing?.id || crypto.randomUUID(), brand: f.brand.value, balance, expiry: f.expiry.value || null };
  saveCards(editing ? cards.map(x => x.id === c.id ? c : x) : [...cards, c]); toast('cardSaved'); refresh();
};
function openOffer(brand, i) {
  const f = $('offerForm'), o = offersFor(brand)[i]; editing = { brand, i };
  $('offerTitle').textContent = t('offerTitle', { brand }); f.store.value = o.store; f.percent.value = o.percent; f.sizes.value = values(o); wrong(f);
  $('offerBox').showModal();
}
$('offerForm').onsubmit = e => {
  if (e.submitter?.value === 'cancel') return;
  const f = e.target, percent = Number(f.percent.value || NaN), span = f.sizes.value.match(/^\s*(\d+)\s*(?:-|–|to)\s*(\d+)\s*$/), sizes = span ? [+span[1], +span[2]] : f.sizes.value.split(/[,\s]+/).filter(Boolean).map(Number);
  if (!(percent >= 0 && percent <= 90)) { e.preventDefault(); return wrong(f, f.percent, 'badPercent') }
  if (!sizes.length || sizes.length > 30 || span && sizes[1] < sizes[0] * 2 || sizes.some(s => !Number.isInteger(s) || s < 1 || s > 100000)) { e.preventDefault(); return wrong(f, f.sizes, 'badSizes') }
  const { brand, i } = editing;
  edits[brand] = offersFor(brand).map((o, k) => k === i ? { store: f.store.value.trim() || o.store, percent, ...(span ? { range: sizes } : { sizes }), checked: iso(new Date()) } : o);
  store.set('discounts', edits); drawOffers(); toast('offerSaved'); refresh();
};

/* The answer */
function show() { $('answer').hidden = false; $('answer').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' }) }
async function check(brand, amount, aloud) {
  const mine = ++turn; hush();
  const a = await api('plan', { brand, amount, lang, wallet: cards, offers: offersFor(brand) });
  if (mine !== turn) return;
  if (message?.[0] === 'needAmount') status();
  current = a; $('brand').value = brand; if (amountNow() !== amount) $('amount').value = amount; drawAnswer(a);
  if (aloud) { show(); $('answerTitle').focus({ preventScroll: true }); speak(a, $('play')) }
}
function row(cls, title, amt, note, save) {
  const li = el('li', cls); li.append(el('b', '', title), el('span', 'amt', rs(amt)));
  if (note) li.append(el('small', '', note)); if (save) li.append(el('small', 'save', save)); return li;
}
function drawAnswer({ plan: p }) {
  $('answer').hidden = false; $('acts').hidden = false; const s = [], first = p.use[0]?.expiry;
  $('answerTitle').textContent = p.used ? t('answerHave', { x: rs(p.used) }) : p.buy ? t('answerSave', { x: rs(p.buy.saving) }) : t('answerNone');
  if (p.used) s.push(row('own', t('useCard', p), p.used, first ? t('expiresOn', { date: nice(first) }) : ''));
  if (p.buy) {
    const count = {}; p.buy.cards.forEach(c => count[c] = (count[c] || 0) + 1);
    s.push(row('new', t('buyFrom', p.buy), p.buy.total, t('cardsList', { list: Object.entries(count).sort((a, b) => b[0] - a[0]).map(([c, n]) => `${n} × ${rs(c)}`).join(', ') }), t('saves', { percent: p.buy.percent, x: rs(p.buy.saving) })));
    if (p.buy.code) s.at(-1).append(el('small', 'code', t('useCode', p.buy)));
    if (p.buy.url) { const a = el('a', '', t('openStore', p.buy)); a.href = p.buy.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; s.at(-1).append(a) }
  }
  if (p.pay_directly) s.push(row('', t('payRest'), p.pay_directly));
  $('steps').replaceChildren(...s);
  $('bar').replaceChildren(...[['own', p.used], ['new', p.buy?.total], ['', p.pay_directly]].filter(x => x[1]).map(([c, n]) => { const i = el('i', c); i.style.flex = n; return i }));
  const today = p.pay_directly + (p.buy ? p.buy.total - p.buy.saving : 0);
  $('sum').textContent = today < p.amount ? t('today', { x: rs(today), y: rs(p.amount) }) : '';
  $('example').textContent = p.buy ? p.buy.checked ? t('priceNote', { date: nice(p.buy.checked) }) : t('examplePrice') : '';
  $('paid').hidden = !p.used;
}
function askAmount(brand) {
  turn++; hush(); current = null; status('needAmount', { brand }); $('brand').value = brand; $('amount').value = '';
  $('answerTitle').textContent = t('enterAmount'); for (const k of ['steps', 'bar', 'sum', 'example']) $(k).replaceChildren(); $('acts').hidden = true;
  show(); $('amount').focus({ preventScroll: true });
}
const amountNow = () => { const n = Number($('amount').value.replace(/[,\s₹]/g, '')); return Number.isInteger(n) && n > 0 && n <= 100000 ? n : 0 };
function refresh() { if ($('answer').hidden) return; if (amountNow()) check($('brand').value, amountNow()).catch(failed); else if (!current) $('answerTitle').textContent = t('enterAmount') }
$('brand').onchange = refresh; $('amount').oninput = refresh; $('play').onclick = () => current && speak(current, $('play'));
$('quick').append(...[200, 500, 800, 1500].map(n => { const b = btn('', rs(n)); b.onclick = () => { $('amount').value = n; refresh() }; return b }));
$('paid').onclick = () => {
  const before = cards, spent = Object.fromEntries(current.plan.use.map(u => [u.id, u.amount]));
  saveCards(cards.map(c => spent[c.id] ? { ...c, balance: c.balance - spent[c.id] } : c).filter(c => c.balance > 0));
  $('answer').hidden = true; current = null; hush(); status(); toast('updated', () => saveCards(before)); $('mic').focus();
};

/* Listening */
const micFace = key => { $('micLabel').dataset.t = key; $('micLabel').textContent = t(key) };
async function understand(data) {
  $('mic').disabled = true; micFace('micWait'); status();
  try {
    const d = await api('hear', data), x = d.heard; status('heard', { x });
    if (d.intent === 'add_card' && d.brand) openCard({ brand: d.brand, balance: d.amount, expiry: d.expiry });
    else if (d.intent === 'unknown') status('needBoth', { x });
    else if (!d.brand) status('unknownBrand', { x });
    else if (!d.amount) askAmount(d.brand);
    else await check(d.brand, d.amount, true);
  } catch (e) { failed(e) }
  $('mic').disabled = false; micFace('mic');
}
$('typed').onsubmit = e => { e.preventDefault(); const x = $('text').value.trim(); if (x) understand({ text: x }) };

let rec, stopTimer;
function wav(f32, rate) {
  const v = new DataView(new ArrayBuffer(44 + f32.length * 2)), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt()));
  s(0, 'RIFF'); v.setUint32(4, 36 + f32.length * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, f32.length * 2, true);
  f32.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true)); return new Uint8Array(v.buffer);
}
async function toBase64Wav(blob) {
  const ctx = new AudioContext(), a = await ctx.decodeAudioData(await blob.arrayBuffer()); ctx.close();
  const off = new OfflineAudioContext(1, Math.ceil(a.duration * 16000), 16000), src = off.createBufferSource(); src.buffer = a; src.connect(off.destination); src.start();
  const bytes = wav((await off.startRendering()).getChannelData(0), 16000); let out = '';
  for (let i = 0; i < bytes.length; i += 32768) out += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(out);
}
$('mic').onclick = async () => {
  if (rec) { rec.stop(); return }
  hush(); let stream;
  $('mic').disabled = true;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }) }
  catch { status('noMic'); return } finally { $('mic').disabled = false }
  try { rec = new MediaRecorder(stream) } catch { stream.getTracks().forEach(x => x.stop()); status('noRecorder'); return }
  const chunks = [], began = Date.now();
  rec.ondataavailable = e => chunks.push(e.data);
  rec.onstop = async () => {
    clearTimeout(stopTimer); navigator.vibrate?.([40, 60, 40]); stream.getTracks().forEach(x => x.stop()); const type = rec.mimeType; rec = null; $('mic').className = ''; micFace('mic');
    if (Date.now() - began < 600) return status('tooShort');
    try { understand({ audio: await toBase64Wav(new Blob(chunks, { type })) }) } catch { status('badRecording') }
  };
  rec.start(); navigator.vibrate?.(60); $('mic').className = 'on'; micFace('micOn'); status('listening'); stopTimer = setTimeout(() => rec?.stop(), 15000);
};

/* Start */
function setLang(l) {
  lang = l; store.set('lang', l); document.documentElement.lang = l; hush();
  document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === l));
  document.querySelectorAll('[data-t]').forEach(e => e.textContent = t(e.dataset.t));
  document.querySelectorAll('[data-aria]').forEach(e => e.setAttribute('aria-label', t(e.dataset.aria)));
  document.querySelectorAll('.listen').forEach(b => face(b, 'listen'));
  if (message) status(...message);
  drawDemo(); drawEarn(); drawCards(); drawOffers(); refresh();
}
function setBig(on) { store.set('big', on); document.documentElement.classList.toggle('big', on); $('bigger').setAttribute('aria-pressed', on) }
$('bigger').onclick = () => setBig($('bigger').getAttribute('aria-pressed') !== 'true');
document.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => setLang(b.dataset.lang));
document.querySelectorAll('[data-say]').forEach(b => b.onclick = () => speak({ key: b.dataset.say, lang }, b));
$('add').onclick = () => openCard();
$('sample').onclick = () => {
  const on = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d) };
  saveCards([{ brand: 'Swiggy', balance: 350, expiry: on(12) }, { brand: 'Myntra', balance: 1000, expiry: on(75) }, { brand: 'BookMyShow', balance: 240, expiry: null }].map(c => ({ id: crypto.randomUUID(), ...c }))); refresh();
};
setBig(store.get('big', false));
Promise.all([fetch('words.json').then(r => r.json()), api('catalog')]).then(([w, c]) => {
  words = w; base = c.brands;
  for (const s of [$('brand'), $('cardForm').brand]) s.replaceChildren(...Object.keys(base).map(b => new Option(b)));
  $('brands').replaceChildren(...Object.keys(base).map(b => { const li = el('li'), x = btn(''); x.append(icon(ICONS[b] || 'box'), el('span', '', b)); x.onclick = () => askAmount(b); li.append(x); return li }));
  micFace('mic'); setLang(lang);
}).catch(() => $('status').textContent = 'Ruko could not load. Refresh to try again. / Ruko नहीं खुला। पेज फिर से खोलिए।');
