const $ = id => document.getElementById(id);
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('ruko.' + k)) ?? d } catch { return d } }, set: (k, v) => localStorage.setItem('ruko.' + k, JSON.stringify(v)) };
const rs = n => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(+n) ? 0 : 2, maximumFractionDigits: 2 });
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e };
const btn = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b };
const icon = name => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + name); s.append(u); return s };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const days = e => Math.round((new Date(e + 'T00:00') - new Date(iso(new Date()) + 'T00:00')) / 864e5);
const nice = e => new Date(e + 'T00:00').toLocaleDateString((lang === 'od' ? 'or' : lang) + '-IN-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const ICONS = { Swiggy: 'food', Zomato: 'food', Amazon: 'box', Flipkart: 'box', Myntra: 'shirt', BigBasket: 'basket', Uber: 'cab', BookMyShow: 'ticket', Nykaa: 'beauty', Croma: 'plug', Decathlon: 'ball', PVR: 'ticket' };

let words = {}, base = {}, current = null, editing = null, turn = 0;
let cards = store.get('cards', []);
const LANGS = [...$('lang').options].map(o => o.value), FONTS = { bn: 'Bengali', ta: 'Tamil', te: 'Telugu', gu: 'Gujarati', kn: 'Kannada', ml: 'Malayalam', pa: 'Gurmukhi', od: 'Oriya' };
let lang = store.get('lang', (navigator.language || 'en').slice(0, 2).replace('or', 'od')); if (!LANGS.includes(lang)) lang = 'en';
const t = (key, v = {}) => (words[lang][key] || words.en[key] || key).replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
const offersFor = b => (base[b] || []).filter(o => !o.ends || o.ends >= iso(new Date()));

async function api(path, data) {
  let r; try { r = await fetch('/api/' + path, data && { signal: AbortSignal.timeout?.(45000), method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }) }
  catch { throw Error('offline') }
  const d = await r.json().catch(() => { throw Error('sarvamDown') }); if (!r.ok) throw Error(d.error); return d;
}
/* Messages are kept as a key and values, so they change language with the page */
let message = null;
function status(key, v) { message = key ? [key, v] : null; $('choices').replaceChildren(); $('status').textContent = key ? t(key, v) : '' }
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
function face(b, state) {                    // keep the same knob, so it can slide
  if (!b.firstChild) b.append(icon('sound'), el('span'));
  b.querySelector('use').setAttribute('href', state === 'listen' ? '#i-sound' : '#i-stop'); b.lastChild.textContent = t(state); b.setAttribute('aria-pressed', state !== 'listen') }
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

/* The wallet: five ₹500 payments pour out, as plain money or as cards bought for less. Prices are the real ones in the list. */
let way = 'cards';
const VALUE = 500, best = b => Math.max(0, ...offersFor(b).filter(o => o.range ? o.range[0] <= VALUE && VALUE <= o.range[1] : o.sizes.includes(VALUE)).map(o => o.percent));
function drawFlow() {
  const list = ['Swiggy', 'Uber', 'Nykaa', 'Zomato', 'PVR', 'Decathlon', 'Myntra', 'Amazon'].map(b => [b, VALUE * (1 - best(b) / 100)]).filter(x => x[1] < VALUE).slice(0, 5), cards = way === 'cards';
  document.querySelectorAll('[data-way]').forEach(b => b.setAttribute('aria-pressed', b.dataset.way === way));
  $('flow').className = way;
  $('stream').replaceChildren(...list.map(([b, pay], i) => {
    const li = el('li'); li.style.setProperty('--i', i);
    li.append(icon(ICONS[b]), el('b', '', b), el('strong', '', rs(VALUE)), el('small', '', t('youPay', { x: rs(cards ? pay : VALUE) }))); return li;
  }));
  const value = VALUE * list.length, paid = list.reduce((s, x) => s + x[1], 0);
  $('fallSum').textContent = cards ? t('fallCards', { value: rs(value), paid: rs(paid), kept: rs(value - paid) }) : t('fallDirect', { value: rs(value) });
  $('fallNote').textContent = cards ? t('priceNote', { date: nice(Object.values(base).flat().map(o => o.checked).sort()[0]) }) : '';
}
/* One smooth pour when it comes into view, then it stays still */
const pour = () => { const f = $('flow'); f.classList.remove('out'); for (const li of $('stream').children) li.style.setProperty('--drop', li.offsetTop + li.offsetHeight + 'px'); f.offsetWidth; f.classList.add('out') };
const firstPour = new IntersectionObserver((e, o) => { if (e.at(-1).isIntersecting) { pour(); o.disconnect() } }, { threshold: .15 });
document.querySelectorAll('[data-way]').forEach(b => b.onclick = () => { if (way !== b.dataset.way) { way = b.dataset.way; drawFlow(); pour() } });

/* The picture: a bill made of ₹100 notes, covered card by card */
let step = 0;
function sums() { const order = 800, own = 350, rest = order - own, save = rest * .04; return { order, own, rest, save, pay: rest - save } }
function drawDemo() {
  const s = sums(), own = step > 0 ? s.own : 0, fresh = step > 1 ? s.rest : 0;
  if ($('notes').children.length !== s.order / 100) $('notes').replaceChildren(...Array.from({ length: s.order / 100 }, () => { const n = el('div', 'note'); n.append(el('i'), el('i'), el('b', '', '₹100')); return n }));
  $('notes').querySelectorAll('i').forEach((h, k) => h.className = k * 50 < own ? 'own' : k * 50 < own + fresh ? 'new' : '');
  $('notes').setAttribute('aria-label', t('demoNotes', { order: s.order, own, new: fresh, left: s.order - own - fresh }));
  const text = t('demo' + step, s); if ($('demoText').textContent !== text) $('demoText').textContent = text;
  $('demoGo').textContent = t('demoGo' + step);
}
$('demoGo').onclick = () => { hush(); step = (step + 1) % 4; drawDemo() };
$('demoSay').onclick = () => speak({ key: 'demo' + step, lang, values: sums() }, $('demoSay'));

/* What the savings come to: they add up, and compound only once they earn interest. RATE is an example, about what bank deposits pay. */
const RATE = 6;
function earned() {
  const spend = +$('spend').value, percent = +$('percent').value, years = +$('years').value, month = spend * percent / 100, r = RATE / 1200, saved = month * 12 * years;
  return { spend, percent, years, rate: RATE, month, saved, grown: Math.round(month * ((1 + r) ** (years * 12) - 1) / r) };
}
function drawEarn() {
  const e = earned();
  for (const [k, v] of [['spend', rs(e.spend)], ['percent', e.percent + '%'], ['years', e.years]]) { $(k + 'Out').textContent = v; $(k).setAttribute('aria-valuetext', v) }
  $('growTitle').textContent = t('growTitle', e);
  [0, e.saved, e.grown].forEach((v, i) => { const d = $('grow').children[i]; d.querySelector('dd').textContent = rs(v); d.querySelector('i').style.width = v / e.grown * 100 + '%' });
  $('earnSum').textContent = t('earnSum', Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v.toLocaleString('en-IN')])));
}
$('spend').oninput = $('percent').oninput = $('years').oninput = () => { hush(); drawEarn() };
$('earnSay').onclick = () => speak({ key: 'earnSum', lang, values: earned() }, $('earnSay'));

/* The phone: the same digital card, in an app or at a counter */
let place = 'app', shops = [];
const HOW = { app: ['app1', 'app2', 'app3'], shop: ['app1', 'shop2', 'shop3'] };
function drawPhone() {
  const shop = place === 'shop';
  document.querySelectorAll('[data-place]').forEach(b => b.setAttribute('aria-pressed', b.dataset.place === place));
  $('how').replaceChildren(...HOW[place].map(k => el('li', '', t(k))));
  $('screen').className = place; $('screenText').textContent = t(shop ? 'phoneShow' : 'phoneAdded'); $('screenBrand').textContent = shop ? 'Croma' : 'Swiggy';
  $('whereTitle').textContent = t(shop ? 'whereShop' : 'whereApp');
  $('where').replaceChildren(...(shop ? shops : Object.keys(base)).map(b => { const li = el('li'); li.append(icon(ICONS[b] || 'box'), el('span', '', b)); return li }));
}
document.querySelectorAll('[data-place]').forEach(b => b.onclick = () => { hush(); place = b.dataset.place; drawPhone() });
$('howSay').onclick = () => speak({ key: [...HOW[place], 'codeSafe'].join('+'), lang }, $('howSay'));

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
    offersFor(brand).forEach(o => {
      const a = el('a', 'offer', o.store + ' '), low = o.range ? o.range[0] : Math.min(...o.sizes); a.href = o.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.append(el('b', '', t('off', o)), el('small', '', ' ' + t('cardsFrom', { x: rs(low) }))); a.setAttribute('aria-label', `${brand}, ${t('off', o)}, ${t('cardsFrom', { x: rs(low) })}. ${t('openStore', o)}`); li.append(a);
    });
    return li;
  }));
  $('checked').textContent = t('checked', { date: nice(Object.values(base).flat().map(o => o.checked).sort()[0]) });
}
function wrong(f, field, key) { f.querySelector('.err').textContent = key ? t(key) : ''; f.querySelectorAll('input').forEach(i => i.removeAttribute('aria-invalid')); if (field) { field.setAttribute('aria-invalid', 'true'); field.focus() } }
function openCard(c = {}) {
  const f = $('cardForm'); editing = c.id ? c : null;
  $('cardTitle').textContent = t(c.id ? 'editTitle' : 'addTitle'); $('remove').hidden = !c.id;
  f.brand.value = c.brand || Object.keys(base)[0]; f.balance.value = c.balance || ''; f.expiry.value = c.expiry || ''; $('cardNote').textContent = ''; $('photoRow').hidden = !!c.id; wrong(f);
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
/* A card photo. The visitor paints over the code here, so it never leaves the phone. */
let picture;
$('pick').onclick = () => $('file').click();
function drawPhoto() { const c = $('photo'); c.getContext('2d').drawImage(picture, 0, 0, c.width, c.height) }
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { picture = await createImageBitmap(f) } catch { return wrong($('cardForm'), null, 'photoBad') }
  const c = $('photo'), fit = Math.min(1, 1280 / Math.max(picture.width, picture.height)); c.width = picture.width * fit; c.height = picture.height * fit;
  drawPhoto(); $('hidden').checked = false; $('photoErr').textContent = ''; $('photoBox').showModal();
};
$('photoClear').onclick = () => { drawPhoto(); $('hidden').checked = false };
$('photo').onpointerdown = $('photo').onpointermove = e => {
  if (!e.buttons) return;
  const c = $('photo'), g = c.getContext('2d'), box = c.getBoundingClientRect(), k = c.width / box.width, x = (e.clientX - box.left) * k, y = (e.clientY - box.top) * k;
  if (e.type === 'pointerdown') { c.setPointerCapture?.(e.pointerId); g.beginPath(); g.moveTo(x, y) }
  g.lineWidth = 34 * k; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#000'; g.lineTo(x, y); g.stroke();
};
$('photoForm').onsubmit = async e => {
  if (e.submitter?.value === 'cancel') return; e.preventDefault();
  if (!$('hidden').checked) { $('photoErr').textContent = t('photoTick'); return $('hidden').focus() }
  const b = $('photoRead'), f = $('cardForm'); b.disabled = true; b.textContent = t('photoReading'); $('photoErr').textContent = '';
  try {
    const d = await api('card', { photo: $('photo').toDataURL('image/jpeg', .85).split(',')[1] });
    if (!$('photoBox').open) return;
    if (d.brand) f.brand.value = d.brand; if (d.amount) f.balance.value = d.amount; if (d.expiry) f.expiry.value = d.expiry;
    $('photoBox').close(); $('cardNote').textContent = t('photoCheck'); wrong(f); f.balance.focus();
  } catch (x) { $('photoErr').textContent = t(words.en[x.message] ? x.message : 'photoNone') }
  finally { b.disabled = false; b.textContent = t('photoRead') }
};

/* The answer */
function show() { $('answer').hidden = false; $('answer').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' }) }
async function check(brand, amount, aloud) {
  const mine = ++turn; hush();
  const a = await api('plan', { brand, amount, lang, wallet: cards });
  if (mine !== turn) return;
  if (['needAmount', 'tooMuch'].includes(message?.[0])) status();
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
    s.at(-1).append(el('small', '', t(shops.includes(p.brand) ? 'howShop' : 'howApp', p)));
    if (p.buy.url) { const a = el('a', '', t('openStore', p.buy)); a.href = p.buy.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; s.at(-1).append(a) }
  }
  if (p.pay_directly) s.push(row('', t('payRest'), p.pay_directly));
  $('steps').replaceChildren(...s);
  $('bar').replaceChildren(...[['own', p.used], ['new', p.buy?.total], ['', p.pay_directly]].filter(x => x[1]).map(([c, n]) => { const i = el('i', c); i.style.flex = n; return i }));
  const today = p.pay_directly + (p.buy ? p.buy.total - p.buy.saving : 0);
  $('sum').textContent = today < p.amount ? t('today', { x: rs(today), y: rs(p.amount) }) : '';
  $('example').textContent = p.buy ? t('priceNote', { date: nice(p.buy.checked) }) : '';
  $('paid').hidden = !p.used;
}
function askAmount(brand, keep) {
  turn++; hush(); current = null; status('needAmount', { brand }); $('brand').value = brand; if (!keep) $('amount').value = '';
  $('answerTitle').textContent = t('enterAmount'); for (const k of ['steps', 'bar', 'sum', 'example']) $(k).replaceChildren(); $('acts').hidden = true;
  show(); $('amount').focus({ preventScroll: true });
}
const typedAmount = () => Math.ceil(Number($('amount').value.replace(/[,\s₹]/g, ''))) || 0;      // paise round up
const amountNow = () => { const n = typedAmount(); return n > 0 && n <= 100000 ? n : 0 };
function refresh() { if ($('answer').hidden) return; if (amountNow()) check($('brand').value, amountNow()).catch(failed); else if (typedAmount() > 100000) { askAmount($('brand').value, true); status('tooMuch') } else if (!current) $('answerTitle').textContent = t('enterAmount') }
$('brand').onchange = refresh; $('amount').oninput = refresh; $('play').onclick = () => current && speak(current, $('play'));
$('quick').append(...[200, 500, 800, 1500].map(n => { const b = btn('', rs(n)); b.onclick = () => { $('amount').value = n; refresh() }; return b }));
$('paid').onclick = () => {
  const before = cards, spent = Object.fromEntries(current.plan.use.map(u => [u.id, u.amount]));
  saveCards(cards.map(c => spent[c.id] ? { ...c, balance: c.balance - spent[c.id] } : c).filter(c => c.balance > 0));
  $('answer').hidden = true; current = null; hush(); status(); toast('updated', () => saveCards(before)); $('mic').focus();
};

/* Listening */
/* Two models disagreed about the brand, so ask instead of guessing */
function askBrand(d, x) {
  status('whichBrand', { x }); const go = brand => () => d.intent === 'add_card' ? (status(), openCard({ brand, balance: d.amount, expiry: d.expiry })) : d.amount ? (status(), check(brand, d.amount, true).catch(failed)) : askAmount(brand);
  const none = btn('', t('noneOfThese')); none.onclick = () => { status(); $('mic').focus() };
  offer(d.choices.map(b => [b, go(b)]), none);
}
function offer(list, none) {
  $('choices').replaceChildren(...list.map(([label, pick]) => { const e = btn('', label); e.onclick = pick; return e }), none); setTimeout(() => $('choices').firstChild?.focus());
}
/* The two models disagreed about an amount said in words */
function askWhichAmount(d, x) {
  status('whichAmount', { x }); const use = n => d.intent === 'add_card' ? (status(), openCard({ brand: d.brand, balance: n, expiry: d.expiry })) : n ? (status(), check(d.brand, n, true).catch(failed)) : askAmount(d.brand);
  const none = btn('', t('noneOfThese')); none.onclick = () => use(null);
  offer(d.amounts.map(n => [rs(n), () => use(n)]), none);
}
/* Answer in the language they used, unless they picked one themselves */
async function follow(l) {
  if (!l || l === lang || store.get('picked', false)) return;
  const before = lang; await setLang(l); if (lang === l) toast('switched', () => { store.set('picked', true); setLang(before) });
}
const micFace = key => { $('micLabel').dataset.t = key; $('micLabel').textContent = t(key) };
async function understand(data) {
  $('mic').disabled = true; micFace('micWait'); status();
  try {
    const d = await api('hear', data), x = d.heard; await follow(d.lang); status('heard', { x });
    if (d.choices?.length && d.intent !== 'unknown') askBrand(d, x);
    else if (d.amounts?.length) askWhichAmount(d, x);
    else if (d.intent === 'add_card' && d.brand) openCard({ brand: d.brand, balance: d.amount, expiry: d.expiry });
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
async function setLang(l) {
  if (!words[l]) try { words[l] = await (await fetch(`words/${l}.json`)).json() } catch { $('lang').value = lang; return status('offline') }
  if (FONTS[l] && !$('font-' + l)) { const f = el('link'); f.id = 'font-' + l; f.rel = 'stylesheet'; f.href = `https://fonts.googleapis.com/css2?family=Noto+Sans+${FONTS[l]}:wght@400;500;600;700&display=swap`; document.head.append(f) }
  document.documentElement.style.setProperty('--script', `"Noto Sans ${FONTS[l] || 'Devanagari'}"`);
  lang = l; store.set('lang', l); document.documentElement.lang = l === 'od' ? 'or' : l; $('lang').value = l; hush();
  document.querySelectorAll('[data-t]').forEach(e => e.textContent = t(e.dataset.t));
  document.querySelectorAll('[data-aria]').forEach(e => e.setAttribute('aria-label', t(e.dataset.aria)));
  if (!rec) micFace('mic');
  document.querySelectorAll('.listen').forEach(b => face(b, 'listen'));
  if (message) status(...message);
  { const seen = $('flow').classList.contains('out'); drawFlow(); $('flow').classList.toggle('out', seen) } drawDemo(); drawEarn(); drawPhone(); drawCards(); drawOffers(); refresh();
}
function setBig(on) { store.set('big', on); document.documentElement.classList.toggle('big', on); $('bigger').setAttribute('aria-pressed', on) }
$('bigger').onclick = () => setBig($('bigger').getAttribute('aria-pressed') !== 'true');
$('lang').onchange = () => { store.set('picked', true); setLang($('lang').value) };
document.querySelectorAll('[data-say]').forEach(b => b.onclick = () => speak({ key: b.dataset.say, lang }, b));
$('add').onclick = () => openCard();
$('sample').onclick = () => {
  const on = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d) };
  saveCards([{ brand: 'Swiggy', balance: 350, expiry: on(12) }, { brand: 'Myntra', balance: 1000, expiry: on(75) }, { brand: 'BookMyShow', balance: 240, expiry: null }].map(c => ({ id: crypto.randomUUID(), ...c }))); refresh();
};
setBig(store.get('big', false));
Promise.all([fetch('words/en.json').then(r => r.json()), api('catalog')]).then(async ([w, c]) => {
  words.en = w; base = c.brands; shops = c.shops;
  for (const s of [$('brand'), $('cardForm').brand]) s.replaceChildren(...Object.keys(base).map(b => new Option(b)));
  $('brands').replaceChildren(...Object.keys(base).map(b => { const li = el('li'), x = btn(''); x.append(icon(ICONS[b] || 'box'), el('span', '', b)); x.onclick = () => askAmount(b); li.append(x); return li }));
  const wanted = lang; lang = 'en'; await setLang(wanted); if (wanted !== lang) await setLang('en');
  firstPour.observe($('flow'));
}).catch(() => $('status').textContent = 'Ruko could not load. Refresh to try again. / Ruko नहीं खुला। पेज फिर से खोलिए।');
