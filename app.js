/* Interview Bookings - static front end (GitHub Pages). Talks to the Apps Script in apps-script/Code.gs,
   or runs on localStorage in demo mode when config.js has no API_URL. No build step, no dependencies. */
(() => {
  'use strict';

  const CFG = window.BOOKING_CONFIG || {};
  const ADMIN = !!window.BOOKING_ADMIN;   // admin.html sets this: only there can events be created or edited
  const BRANDS = CFG.BRANDS || [];
  const DEF = Object.assign({ day_start: '09:00', day_end: '17:00', slot_minutes: 30, crews: 1 }, CFG.DEFAULTS || {});
  const VENUES = Array.isArray(CFG.VENUES) ? CFG.VENUES.filter(v => v && v.name) : [];
  const LS_NAME = 'ib-booked-by', LS_EVENT = 'ib-last-event', LS_DEMO = 'ib-demo-v1';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');

  /* ------------------------------------------------------------ time + slots (all plain strings, no time zones) */
  const mins = t => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '')); return m ? +m[1] * 60 + +m[2] : NaN; };
  const hhmm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const utc = iso => new Date(iso + 'T00:00:00Z');
  const dayLabel = iso => { const d = utc(iso); return `${DOW[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
  const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const addDays = (iso, n) => new Date(utc(iso).getTime() + n * 86400000).toISOString().slice(0, 10);

  function eventDays(ev) {
    const out = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ev.start_date) || !/^\d{4}-\d{2}-\d{2}$/.test(ev.end_date)) return out;
    for (let d = ev.start_date; d <= ev.end_date && out.length < 62; d = addDays(d, 1)) out.push(d);
    return out;
  }
  function eventSlots(ev) {
    const step = +ev.slot_minutes || 30, out = [];
    for (let t = mins(ev.day_start); t + step <= mins(ev.day_end); t += step) out.push(hhmm(t));
    return out;
  }
  const slotEnd = (ev, t) => hhmm(mins(t) + (+ev.slot_minutes || 30));
  const capacity = ev => Math.max(1, +ev.crews || 1);
  const eventBrands = ev => String(ev.brands || '').split(',').map(s => s.trim()).filter(Boolean);
  function dateRange(ev) {
    const a = utc(ev.start_date), b = utc(ev.end_date);
    if (ev.start_date === ev.end_date) return `${a.getUTCDate()} ${MON[a.getUTCMonth()]} ${a.getUTCFullYear()}`;
    const sameMonth = a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear();
    return sameMonth ? `${a.getUTCDate()}–${b.getUTCDate()} ${MON[b.getUTCMonth()]} ${b.getUTCFullYear()}`
                     : `${a.getUTCDate()} ${MON[a.getUTCMonth()]} – ${b.getUTCDate()} ${MON[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  }

  /* ------------------------------------------------------------ brand colours */
  const PALETTE = ['#2E6EFF', '#8F539A', '#0E9384', '#E07B12', '#5B6CD8', '#B4417A', '#3B7D23', '#7A5C3E', '#1F8FBF'];
  function brandInfo(name) {
    const b = BRANDS.find(x => x.name === name);
    if (b) return b;
    let h = 0;
    for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const short = String(name).split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 4).toUpperCase() || '?';
    return { name, short, color: PALETTE[h % PALETTE.length] };
  }
  function onColor(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '#fff';
    const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 165 ? '#111' : '#fff';
  }
  const brandStyle = name => { const b = brandInfo(name); return `--c:${b.color};--on-c:${onColor(b.color)}`; };

  /* ------------------------------------------------------------ booking rules (shared by demo mode and the form) */
  const active = b => b.status !== 'Cancelled';
  // exact times: a booking starts at its `time` (any 5-minute mark) and runs `duration` minutes (default: the event's slot length)
  const BUFFER = CFG.BUFFER_MINUTES === undefined || CFG.BUFFER_MINUTES === '' ? 15 : Math.max(0, +CFG.BUFFER_MINUTES || 0);
  // brands with their own gap (config BRAND_BUFFER_MINUTES, e.g. Business Today: 0 = back to back is fine); two bookings need the smaller of their brands' gaps
  const BRAND_BUF = CFG.BRAND_BUFFER_MINUTES || {};
  const bufFor = brand => Object.prototype.hasOwnProperty.call(BRAND_BUF, brand) ? Math.max(0, +BRAND_BUF[brand] || 0) : BUFFER;
  const gapOf = (a, b) => Math.min(bufFor(a), bufFor(b));
  const BUFFER_MAX = Math.max(BUFFER, ...Object.keys(BRAND_BUF).map(bufFor));
  const gapText = g => g ? `less than ${g} minutes apart` : 'at the same time';
  const evOf = id => (S.events || []).find(e => e.id === id) || {};
  const durOf = (b, e) => Math.max(5, +b.duration || +(e || evOf(b.event_id)).slot_minutes || 30);
  const sMin = b => mins(b.time), eMin = (b, e) => sMin(b) + durOf(b, e);
  const endOf = (b, e) => hhmm(eMin(b, e));
  const span = (b, e) => `${b.time}–${endOf(b, e)}`;
  // active bookings of one event day overlapping [s, e), widened by `buf` minutes either side
  const near = (list, evId, date, s, e, ignoreId, buf = 0) => list.filter(x => x.event_id === evId && x.date === date && active(x) && x.id !== ignoreId && sMin(x) < e + buf && s < eMin(x) + buf);
  // the most of them running at the same moment inside [s, e)
  const peak = (list, s, e) => [s, ...list.map(sMin).filter(t => t > s && t < e)].reduce((m, t) => Math.max(m, list.filter(x => sMin(x) <= t && t < eMin(x)).length), 0);
  const clean = (v, max = 200) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

  /* where + who: each venue has its interviewers (config.js VENUES); the first one is the default */
  const venueBy = name => VENUES.find(v => v.name === name) || null;
  const ivsOf = name => ((venueBy(name) || {}).interviewers || []).filter(Boolean);
  // a brand with its own interviewers (config BRAND_INTERVIEWERS, e.g. Business Today -> Kasun) uses them at any location
  const BRAND_IVS = CFG.BRAND_INTERVIEWERS || {};
  const brandIvs = brand => (BRAND_IVS[brand] || []).filter(Boolean);
  const ivsFor = (venue, brand) => brandIvs(brand).length ? brandIvs(brand) : ivsOf(venue);
  function venueOf(b) {
    if (b.venue_type || !VENUES.length) return b.venue_type || '';
    // older rows have only a free-text location: "Entrepreneur stand" means the booth, anything else the client's booth
    const booth = VENUES.find(v => !v.askLocation), client = VENUES.find(v => v.askLocation);
    const key = booth ? booth.name.split(/\s+/)[0].toLowerCase() : '';
    return booth && key && String(b.location || '').toLowerCase().includes(key) ? booth.name : (client || VENUES[0]).name;
  }
  const interviewerOf = b => b.interviewer || ivsFor(venueOf(b), b.brand)[0] || '';
  const ivColor = name => ((CFG.INTERVIEWERS || {})[name]) || '#5B6472';
  const ivTag = (iv, warn) => `<span class="ivp" style="--iv:${ivColor(iv)}">${warn ? '⚠ ' : ''}${esc(iv)}</span>`;
  const plainWhere = b => { const v = venueBy(venueOf(b)); return v ? (v.askLocation ? (b.location || `${v.short || v.name} – location not given`) : (v.short || v.name) + (b.location ? ` (${b.location})` : '')) : (b.location || ''); };
  // an interviewer's other interviews that overlap [s, e) or sit closer to it than the gap the two brands need
  const ivBusy = (evId, date, s, e, iv, ignoreId, list = S.bookings, brand = '') => iv ? near(list, evId, date, s, e, ignoreId, BUFFER_MAX)
    .filter(x => { const g = gapOf(brand, x.brand); return interviewerOf(x) === iv && sMin(x) < e + g && s < eMin(x) + g; }) : [];
  const clashes = b => active(b) && interviewerOf(b) ? ivBusy(b.event_id, b.date, sMin(b), eMin(b), interviewerOf(b), b.id, S.bookings, b.brand) : [];
  function venueText(b) {
    const v = venueBy(venueOf(b));
    if (!v) return esc(b.location);
    if (v.askLocation) return b.location ? esc(b.location) : `<span class="nolo">${esc(v.short || v.name)} – location not given</span>`;
    return esc(v.short || v.name) + (b.location && !String(b.location).toLowerCase().includes(v.name.split(/\s+/)[0].toLowerCase()) ? ` (${esc(b.location)})` : '');
  }

  // the hint under the start time follows the picked brand's gap (Business Today: back to back)
  function setTimeHint() {
    const gap = bufFor(curBrand()), e = ev() || DEF;
    $('#timeHint').textContent = `${+e.slot_minutes || 30}-minute slots, ${e.day_start}–${e.day_end}. Slots that clash${gap ? ` (or leave the interviewer less than ${gap} minutes between interviews)` : ''} are marked ⚠ – you can still book them.`;
  }

  // Missing details and a day outside the event are refused. Clashes are never refused (user 8 Dec: "for any bookings only give a warning
  // dont prevent any bookings"): out of hours, a full slot and a busy interviewer come back as warnings, and the booking goes through.
  function checkBooking(ev, b, all, ignoreId, prev) {
    const need = (v, label) => { if (!v) throw new Error(`${label} is required.`); };
    need(b.brand, 'Brand'); need(b.guest_name, 'Guest name'); need(b.company, 'Company'); need(b.booked_by, 'Booked by');
    if (!eventDays(ev).includes(b.date)) throw new Error(`${b.date} is not a day of ${ev.name}.`);
    if (!/^\d{1,2}:\d{2}$/.test(b.time || '')) throw new Error('Pick a start time.');
    const s = mins(b.time), d = durOf(b, ev), e = s + d, warn = [];
    if (s < mins(ev.day_start) || e > mins(ev.day_end)) warn.push(`Outside the interview hours (${ev.day_start}–${ev.day_end}): ${b.time}–${hhmm(e)}.`);
    if (b.status === 'Cancelled') return warn;
    const over = near(all, ev.id, b.date, s, e, ignoreId);
    if (peak(over, s, e) >= capacity(ev)) warn.push(`${capacity(ev) > 1 ? `All ${capacity(ev)} videographers are` : 'The videographer is'} already occupied then (${over.map(x => `${span(x, ev)} ${x.guest_name}`).join(', ')}).`);
    const iv = b.interviewer, unchanged = prev && prev.date === b.date && prev.time === b.time && durOf(prev, ev) === d && interviewerOf(prev) === iv;
    const busy = iv && !unchanged ? ivBusy(ev.id, b.date, s, e, iv, ignoreId, all, b.brand) : [];
    if (busy.length) warn.push(`${iv} also has ${busy.map(x => `${x.guest_name} (${x.company}) at ${span(x, ev)}`).join(' and ')} – ${gapText(gapOf(b.brand, busy[0].brand))}.`);
    return warn;
  }

  /* ------------------------------------------------------------ API: Apps Script, or localStorage demo */
  function remoteApi(url) {
    async function parse(r) {
      if (!r.ok) throw new Error(`The booking server answered ${r.status}. Try again in a moment.`);
      let j;
      try { j = await r.json(); } catch (_) {
        throw new Error('The booking server did not answer with data. Check API_URL in config.js and that the Apps Script is deployed for "Anyone".');
      }
      if (!j.ok) throw new Error(j.error || 'The request failed.');
      return j;
    }
    return {
      demo: false,
      list: () => fetch(`${url}${url.includes('?') ? '&' : '?'}action=list&t=${Date.now()}`, { cache: 'no-store' }).then(parse),
      post: body => fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) }).then(parse)
    };
  }

  function demoApi() {
    const now = () => new Date().toISOString().slice(0, 19);
    const id = () => Math.random().toString(36).slice(2, 12);
    const SEED = window.BOOKING_SEED;
    const KEY = SEED ? `${LS_DEMO}:${SEED.version || 'seed'}` : LS_DEMO;
    function load() {
      try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.events) return s; } catch (_) { /* fresh start */ }
      if (SEED) {
        const s = JSON.parse(JSON.stringify({ events: SEED.events || [], bookings: SEED.bookings || [] }));
        localStorage.setItem(KEY, JSON.stringify(s));
        return s;
      }
      const start = todayISO(), ev = {
        id: 'demo', name: 'Demo Expo', venue: 'Sample venue', start_date: start, end_date: addDays(start, 2),
        day_start: '10:00', day_end: '18:00', slot_minutes: '30', crews: '2',
        brands: BRANDS.slice(0, 4).map(b => b.name).join(', ') || 'Brand A, Brand B', notes: 'Demo data - only in this browser.', created_at: now(), updated_at: now()
      };
      const bs = eventBrands(ev), mk = (date, time, brand, guest_name, guest_title, company, location, status) =>
        ({ id: id(), event_id: 'demo', date, time, brand, guest_name, guest_title, company, location, contact: '', booked_by: 'Demo', status: status || 'Confirmed', notes: '', created_at: now(), updated_at: now() });
      const s = {
        events: [ev], bookings: [
          mk(start, '10:30', bs[0], 'Sample Guest', 'CEO', 'Example Robotics', 'Hall 1, A10'),
          mk(start, '10:30', bs[1] || bs[0], 'Second Sample', 'Founder', 'Demo Labs', 'Hall 2, B4'),
          mk(start, '12:00', bs[2] || bs[0], 'Third Sample', 'Managing Director', 'Placeholder Group', 'Hall 4, C2', 'Tentative'),
          mk(addDays(start, 1), '11:00', bs[0], 'Fourth Sample', 'CTO', 'Mock Systems', 'Hall 3, D7')
        ]
      };
      localStorage.setItem(KEY, JSON.stringify(s));
      return s;
    }
    const save = s => localStorage.setItem(KEY, JSON.stringify(s));
    const reply = (s, extra) => Promise.resolve(Object.assign({ ok: true, events: s.events, bookings: s.bookings }, extra || {}));
    return {
      demo: true,
      seeded: !!SEED,
      list: () => reply(load()),
      post: body => new Promise(resolve => setTimeout(resolve, 150)).then(() => {
        const s = load();
        if (body.action === 'book' || body.action === 'update') {
          const src = body.booking || {}, ev = s.events.find(e => e.id === src.event_id);
          if (!ev) throw new Error('Event not found.');
          const b = fields(src);
          if (body.action === 'book') {
            if (VENUES.length && !b.venue_type) throw new Error('Pick where the interview is.');
            checkBooking(ev, b, s.bookings, null);
            Object.assign(b, { id: id(), created_at: now(), updated_at: now() }); s.bookings.push(b);
          } else {
            const i = s.bookings.findIndex(x => x.id === src.id);
            if (i < 0) throw new Error('Booking not found.');
            checkBooking(ev, b, s.bookings, src.id, s.bookings[i]);
            s.bookings[i] = Object.assign(b, { id: src.id, created_at: s.bookings[i].created_at, updated_at: now() });
          }
          save(s); return reply(s, { booking: b });
        }
        if (body.action === 'cancel') {
          const b = s.bookings.find(x => x.id === body.id);
          if (!b) throw new Error('Booking not found.');
          b.status = 'Cancelled'; b.updated_at = now();
          if (body.by) b.notes = (b.notes ? b.notes + ' | ' : '') + `Cancelled by ${clean(body.by, 80)} ${now().slice(0, 16).replace('T', ' ')}`;
          save(s); return reply(s, { booking: b });
        }
        if (body.action === 'saveEvent') {
          const e = body.event || {};
          const ev = { name: clean(e.name, 120), venue: clean(e.venue, 160), start_date: e.start_date, end_date: e.end_date, day_start: e.day_start, day_end: e.day_end,
            slot_minutes: String(+e.slot_minutes || 30), crews: String(Math.max(1, Math.min(20, +e.crews || 1))), brands: (e.brands || []).join(', '), notes: clean(e.notes, 1000) };
          validateEvent(ev);
          if (e.id) { const i = s.events.findIndex(x => x.id === e.id); Object.assign(s.events[i], ev, { updated_at: now() }); save(s); return reply(s, { event: s.events[i] }); }
          Object.assign(ev, { id: id(), created_at: now(), updated_at: now() }); s.events.push(ev); save(s); return reply(s, { event: ev });
        }
        throw new Error('Unknown action');
      })
    };
  }

  function fields(src) {
    return {
      event_id: clean(src.event_id, 40), date: clean(src.date, 10), time: clean(src.time, 5), brand: clean(src.brand, 80),
      duration: +src.duration > 0 ? String(Math.min(240, Math.max(5, Math.round(+src.duration)))) : '',
      guest_name: clean(src.guest_name, 120), guest_title: clean(src.guest_title, 160), company: clean(src.company, 160),
      location: clean(src.location, 160), contact: clean(src.contact, 200), booked_by: clean(src.booked_by, 80),
      venue_type: clean(src.venue_type, 60), interviewer: clean(src.interviewer, 60),
      status: ['Confirmed', 'Tentative', 'Done'].includes(src.status) ? src.status : 'Confirmed', notes: clean(src.notes, 1000)
    };
  }
  function validateEvent(ev) {
    if (!ev.name) throw new Error('Event name is required.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ev.start_date || '') || !/^\d{4}-\d{2}-\d{2}$/.test(ev.end_date || '')) throw new Error('Pick the first and last day.');
    if (ev.end_date < ev.start_date) throw new Error('The last day is before the first day.');
    if (eventDays(ev).length > 31) throw new Error('An event can be at most 31 days long.');
    if (!(mins(ev.day_end) > mins(ev.day_start))) throw new Error('The day must end after it starts.');
    if (!String(ev.brands || '').trim()) throw new Error('Tick at least one brand.');
  }

  const API = CFG.API_URL ? remoteApi(CFG.API_URL) : demoApi();

  /* ------------------------------------------------------------ state */
  const S = { events: [], bookings: [], eventId: null, day: null, brand: '', iv: '', q: '', lastSync: null, busy: false };
  const ev = () => S.events.find(e => e.id === S.eventId) || null;

  function setData(res) {
    S.events = (res.events || []).slice().sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));
    S.bookings = res.bookings || [];
    S.lastSync = new Date();
    S.loaded = true;
  }

  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    return { e: h.get('e'), d: h.get('d') };
  }
  function writeHash() {
    if (!S.eventId) return;
    const h = `#e=${encodeURIComponent(S.eventId)}&d=${encodeURIComponent(S.day || '')}`;
    if (location.hash !== h) history.replaceState(null, '', h);
  }

  function pickEvent(preferId) {
    if (preferId && S.events.some(e => e.id === preferId)) return preferId;
    if (S.eventId && S.events.some(e => e.id === S.eventId)) return S.eventId;
    const last = localStorage.getItem(LS_EVENT);
    if (last && S.events.some(e => e.id === last)) return last;
    const t = todayISO();
    const live = S.events.find(e => e.start_date <= t && t <= e.end_date);
    if (live) return live.id;
    const next = S.events.filter(e => e.start_date > t).sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
    return (next || S.events[0] || {}).id || null;
  }
  function pickDay(e, prefer) {
    const ds = eventDays(e);
    if (prefer === 'all' || ds.includes(prefer)) return prefer;
    if (ds.includes(S.day)) return S.day;
    const t = todayISO();
    return ds.includes(t) ? t : (ds[0] || 'all');
  }

  /* ------------------------------------------------------------ sync */
  async function refresh(quiet) {
    if (!quiet) sync('Loading…');
    try {
      setData(await API.list());
      sync();
      return true;
    } catch (err) {
      sync('Offline – will retry', true);
      if (!S.events.length) S.loaded = true;
      if (!quiet) toast(err.message, true);
      return false;
    }
  }
  function sync(text, err) {
    const el = $('#sync');
    el.classList.toggle('err', !!err);
    el.textContent = text || (S.lastSync ? `Updated ${pad(S.lastSync.getHours())}:${pad(S.lastSync.getMinutes())}` : '');
  }
  let toastTimer;
  function toast(msg, err) {
    const t = $('#toast');
    t.textContent = msg; t.classList.toggle('err', !!err); t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), err ? 6000 : 3500);
  }

  /* ------------------------------------------------------------ render */
  function render() {
    $('#appTitle').textContent = CFG.TITLE || 'Interview Bookings';
    document.title = (ADMIN ? 'Admin · ' : '') + (ev() ? `${ev().name} – ` : '') + (CFG.TITLE || 'Interview Bookings');
    $('#appOrg').textContent = CFG.ORG || '';
    $('#demoBanner').hidden = !API.demo;
    if (API.seeded) $('#demoBanner').innerHTML = '<strong>Not connected to the booking sheet yet.</strong> This is the GITEX schedule from the interview tracker. Anything you book or change here stays on this device only until the Google Sheet is connected.';

    const sel = $('#eventSel');
    sel.innerHTML = S.events.map(e => `<option value="${esc(e.id)}">${esc(e.name)} · ${esc(dateRange(e))}</option>`).join('');
    sel.value = S.eventId || '';
    sel.hidden = !S.events.length;
    $('#editEventBtn').hidden = !ADMIN || !ev();
    $('#newEventBtn').hidden = !ADMIN;

    const e = ev();
    $('#empty').hidden = !!e || !S.loaded;
    $('#emptyNewEvent').hidden = !ADMIN;
    $('#emptyText').textContent = ADMIN ? 'Create the trade show first: its days, daily hours, how many videographers you have, and which brands are booking.'
      : 'There is no event to book yet. Ask the organiser to set one up.';
    $('#eventView').hidden = !e;
    if (!e) return;

    const cap = capacity(e), days = eventDays(e), slots = eventSlots(e);
    const evBookings = S.bookings.filter(b => b.event_id === e.id && active(b));
    $('#evName').textContent = e.name;
    $('#evMeta').innerHTML = [e.venue && esc(e.venue), esc(dateRange(e)), `${esc(e.day_start)}–${esc(e.day_end)}`,
      `${+e.slot_minutes || 30}-min slots`, `${cap} videographer${cap > 1 ? 's' : ''}`,
      `<strong>${evBookings.length}</strong> booked`].filter(Boolean).join(' · ') + (e.notes ? `<br>${esc(e.notes)}` : '');

    const counts = {};
    evBookings.forEach(b => { counts[b.brand] = (counts[b.brand] || 0) + 1; });
    const brands = eventBrands(e);
    Object.keys(counts).forEach(b => { if (!brands.includes(b)) brands.push(b); });
    $('#legend').innerHTML = brands.map(b => `<button type="button" data-brand="${esc(b)}" class="${S.brand === b ? 'on' : ''}" style="${brandStyle(b)}" aria-pressed="${S.brand === b}">
      <i></i>${esc(brandInfo(b).short)} <b>${counts[b] || 0}</b></button>`).join('') +
      [...new Set(VENUES.flatMap(v => v.interviewers || []).concat(brands.flatMap(brandIvs), evBookings.filter(active).map(interviewerOf)).filter(Boolean))].map(i =>
        `<button type="button" data-iv="${esc(i)}" class="ivkey ${S.iv === i ? 'on' : ''}" style="--c:${ivColor(i)}" aria-pressed="${S.iv === i}"><i></i>${esc(i)} <b>${evBookings.filter(b => active(b) && interviewerOf(b) === i).length}</b></button>`).join('');
    const bf = $('#brandFilter');
    bf.innerHTML = '<option value="">All brands</option>' + brands.map(b => `<option>${esc(b)}</option>`).join('');
    bf.value = S.brand;
    const ivList = [...new Set(VENUES.flatMap(v => v.interviewers || []).concat(brands.flatMap(brandIvs), evBookings.map(interviewerOf)).filter(Boolean))];
    const ivCount = i => evBookings.filter(b => interviewerOf(b) === i).length;
    $('#ivFilter').innerHTML = '<option value="">Everyone</option>' + ivList.map(i => `<option value="${esc(i)}">${esc(i)} (${ivCount(i)})</option>`).join('');
    $('#ivFilter').value = S.iv;
    $('#ivFilter').closest('label').hidden = !ivList.length;

    const perDay = slots.length * cap;
    $('#dayTabs').innerHTML = [`<button type="button" class="day-tab" data-day="all" aria-current="${S.day === 'all'}"><strong>All days</strong><span>${evBookings.length} of ${perDay * days.length}</span></button>`]
      .concat(days.map(d => {
        const n = evBookings.filter(b => b.date === d).length;
        const done = evBookings.filter(b => b.date === d && b.status === 'Done').length;
        return `<button type="button" class="day-tab" data-day="${d}" aria-current="${S.day === d}"><strong>${d === todayISO() ? '<em class="today">Today</em> ' : ''}${esc(dayLabel(d))}</strong>
          <span>${n} of ${perDay} booked${done ? ` · ${done} done` : ''}</span><span class="bar"><i style="width:${perDay ? Math.min(100, n / perDay * 100) : 0}%"></i></span></button>`;
      })).join('');

    $('#printBtn').hidden = S.day === 'all';
    $('#grid').innerHTML = S.day === 'all' ? renderOverview(e, days, slots, cap) : renderDay(e, S.day, slots, cap);
    writeHash();
  }

  function matches(b) {
    if (S.brand && b.brand !== S.brand) return false;
    if (S.iv && interviewerOf(b) !== S.iv) return false;
    if (!S.q) return true;
    const q = S.q.toLowerCase();
    return [b.guest_name, b.guest_title, b.company, b.location, b.contact, b.booked_by, b.notes, b.brand, venueOf(b), interviewerOf(b)].some(v => String(v || '').toLowerCase().includes(q));
  }

  function chip(b) {
    const info = brandInfo(b.brand), m = matches(b);
    const iv = interviewerOf(b), clash = clashes(b);
    const cls = ['chip', b.status === 'Tentative' ? 'tentative' : '', b.status === 'Done' ? 'done' : '', clash.length ? 'clash' : '', (S.brand || S.iv || S.q) && !m ? 'dim' : '', S.q && m ? 'hit' : ''].join(' ');
    const sub = [esc(b.company), esc(b.guest_title)].filter(Boolean).join(' · ');
    const tip = `${span(b)} ${b.brand} – ${b.guest_name}${b.status === 'Tentative' ? ' (tentative)' : b.status === 'Done' ? ' (done)' : ''}${iv ? ` · interviewer: ${iv}` : ''}${plainWhere(b) ? ` · ${plainWhere(b)}` : ''}` +
      (clash.length ? ` · ${iv} also has ${clash.map(x => `${x.guest_name} at ${span(x)}`).join(', ')} (${gapText(gapOf(b.brand, clash[0].brand))})` : '');
    return `<button type="button" class="${cls}" style="${brandStyle(b.brand)}" data-view="${esc(b.id)}" title="${esc(tip)}">
      <span class="who"><span class="tm">${esc(span(b))}</span><span class="tag">${esc(info.short)}</span>${b.status === 'Done' ? '<span class="tick" aria-label="Done">✓</span>' : ''}${esc(b.guest_name)}</span>
      <span class="sub">${sub || '&nbsp;'}</span>
      ${iv || venueText(b) ? `<span class="where">${iv ? ivTag(iv, clash.length) : ''}<span class="loc">📍 ${venueText(b) || '–'}</span></span>` : ''}</button>`;
  }

  function renderDay(e, d, slots, cap) {
    const day = S.bookings.filter(b => b.event_id === e.id && b.date === d && active(b)).sort((a, b) => sMin(a) - sMin(b) || (a.created_at || '').localeCompare(b.created_at || ''));
    const step = +e.slot_minutes || 30, inHours = b => sMin(b) >= mins(e.day_start) && eMin(b, e) <= mins(e.day_end);
    const rows = slots.map(t => {
      const rs = mins(t), re = rs + step;
      const bs = day.filter(b => inHours(b) && sMin(b) >= rs && sMin(b) < re);
      const cont = day.filter(b => inHours(b) && sMin(b) < rs && eMin(b, e) > rs);
      const running = peak(near(day, e.id, d, rs, re, null), rs, re), free = Math.max(0, cap - running);
      const cells = cont.map(b => `<button type="button" class="chip cont" style="${brandStyle(b.brand)}" data-view="${esc(b.id)}" title="${esc(`${span(b, e)} ${b.guest_name} – still running`)}">
          <span class="who">↳ ${esc(b.guest_name)} until ${esc(endOf(b, e))}${interviewerOf(b) ? ` · ${esc(interviewerOf(b))}` : ''}</span></button>`)
        .concat(bs.map(chip)).concat(Array.from({ length: free }, () =>
        `<button type="button" class="free" data-book="${t}" aria-label="Book ${esc(dayLabel(d))} from ${t}">+ Book</button>`))
        .concat(free ? [] : [`<button type="button" class="free over" data-book="${t}" aria-label="Book ${esc(dayLabel(d))} from ${t} (all videographers occupied)" title="All ${cap} videographers are occupied then – you can still book">+ Book ⚠</button>`]).join('');
      const lanes = Math.max(cap, cont.length + bs.length + Math.max(free, 1));
      return `<div class="slot ${free ? '' : 'full'} ${t.endsWith(':00') ? 'hour' : ''}" id="slot-${t.replace(':', '')}">
        <div class="time">${t}<small>to ${slotEnd(e, t)}</small></div>
        <div class="lanes" style="--lanes:${Math.min(lanes, 4)}">${cells}</div>
        <div class="cap" title="${running} of ${cap} videographers occupied">${running}/${cap}</div></div>`;
    }).join('');
    const orphans = day.filter(b => !inHours(b));
    return `<h3 class="print-day">${esc(e.name)} – ${esc(dayLabel(d))}</h3>${rows}` + (orphans.length ? `<div class="orphans"><h4>Booked outside the interview hours</h4>
      <div class="lanes">${orphans.map(chip).join('')}</div></div>` : '');
  }

  function renderOverview(e, days, slots, cap) {
    const all = S.bookings.filter(b => b.event_id === e.id && active(b));
    const head = `<tr><th class="t">Time</th>${days.map(d => `<th>${d === todayISO() ? '<em class="today">Today</em> ' : ''}${esc(dayLabel(d))}</th>`).join('')}</tr>`;
    const step = +e.slot_minutes || 30;
    const body = slots.map(t => `<tr><td class="t">${t}</td>${days.map(d => {
      const rs = mins(t), re = rs + step, bs = all.filter(b => b.date === d && sMin(b) >= rs && sMin(b) < re);
      const free = cap - peak(near(all, e.id, d, rs, re, null), rs, re);
      const dots = bs.map(b => { const iv = interviewerOf(b);
        return `<span class="dot ${iv ? 'ivd' : ''} ${clashes(b).length ? 'clash' : ''} ${b.status === 'Tentative' ? 'tentative' : ''} ${b.status === 'Done' ? 'done' : ''}" style="${brandStyle(b.brand)}${iv ? `;--iv:${ivColor(iv)}` : ''}" title="${esc(`${span(b, e)} ${b.brand} – ${b.guest_name}, ${b.company}${iv ? ` · ${iv}` : ''}${plainWhere(b) ? ` · ${plainWhere(b)}` : ''}`)}">${esc(iv ? iv.slice(0, 1) : brandInfo(b.brand).short.slice(0, 3))}</span>`; }).join('');
      return `<td><button type="button" class="ov-cell ${free <= 0 ? 'full' : ''}" data-goto="${d}|${t}" aria-label="${esc(dayLabel(d))} ${t}: ${bs.length} of ${cap} booked">${dots}<span class="freeN">${free <= 0 ? 'Full' : (bs.length ? `${free} free` : '')}</span></button></td>`;
    }).join('')}</tr>`).join('');
    const orphans = all.filter(b => !days.includes(b.date) || sMin(b) < mins(e.day_start) || eMin(b, e) > mins(e.day_end));
    return `<table class="overview">${head}${body}</table>` + (orphans.length ? `<div class="orphans"><h4>Booked outside the event's days or hours</h4>
      <div class="lanes">${orphans.map(chip).join('')}</div></div>` : '');
  }

  /* ------------------------------------------------------------ booking dialog */
  let editing = null;   // booking being edited, or null for a new one

  function openBook(date, time, existing) {
    const e = ev(); if (!e) return;
    editing = existing || null;
    const f = $('#bookForm');
    f.reset();
    $('#bookError').textContent = '';
    $('#bookTitle').textContent = existing ? 'Edit interview' : 'Book an interview';
    $('#bookSubmit').textContent = existing ? 'Save changes' : 'Book';
    f.date.innerHTML = eventDays(e).map(d => `<option value="${d}">${esc(dayLabel(d))}</option>`).join('');
    f.date.value = date;
    if (existing && !eventDays(e).includes(existing.date)) f.date.value = eventDays(e)[0];
    // every interview is one slot (user 8 Dec: "keep the time slots as 30-minute slots only ... from 9 a.m. to 5 p.m."); an older booking keeps its own length
    const slot = +e.slot_minutes || 30, dur0 = existing ? durOf(existing, e) : slot, durs = dur0 === slot ? [slot] : [slot, dur0];
    f.duration.innerHTML = durs.map(m => `<option value="${m}">${m} min</option>`).join(''); f.duration.value = String(dur0);
    f.duration.closest('label').hidden = durs.length === 1;
    const brands = eventBrands(e);
    if (existing && !brands.includes(existing.brand)) brands.push(existing.brand);
    $('#brandRadios').innerHTML = brands.map((b, i) => `<label style="${brandStyle(b)}"><input type="radio" name="brand" value="${esc(b)}" ${brands.length === 1 && !i ? 'checked' : ''}><i></i>${esc(b)}</label>`).join('');
    const v = existing || {};
    // pick the brand BEFORE working out the free times: the gap between interviews depends on it
    if (v.brand) $$('input[name="brand"]', f).forEach(r => { r.checked = r.value === v.brand; });
    if (S.brand && !existing) $$('input[name="brand"]', f).forEach(r => { r.checked = r.value === S.brand; });
    setTimeHint();
    ['guest_name', 'guest_title', 'company', 'location', 'contact', 'notes'].forEach(k => { f[k].value = v[k] || ''; });
    const venues = VENUES.map(x => x.name), cur = existing ? venueOf(existing) : (venues[0] || '');
    if (cur && !venues.includes(cur)) venues.push(cur);
    $('#venueRadios').innerHTML = venues.map(n => `<label><input type="radio" name="venue_type" value="${esc(n)}" ${n === cur ? 'checked' : ''}><i></i>${esc(n)}</label>`).join('');
    $('#venueRadios').closest('fieldset').hidden = !venues.length;
    fillTimes(time);
    fillIv(existing ? interviewerOf(existing) : '');
    f.booked_by.value = v.booked_by || localStorage.getItem(LS_NAME) || '';
    f.status.value = ['Tentative', 'Done'].includes(v.status) ? v.status : 'Confirmed';
    $('#bookDlg').showModal();
    (existing ? f.guest_name : ($('input[name="brand"]:checked', f) ? f.guest_name : $('input[name="brand"]', f)))?.focus();
  }

  const curVenue = () => ($('input[name="venue_type"]:checked', $('#bookForm')) || {}).value || '';
  const curBrand = () => ($('input[name="brand"]:checked', $('#bookForm')) || {}).value || '';
  const curDur = () => +$('#bookForm').duration.value || 30;
  const isCurrent = (d, t) => !!editing && editing.date === d && editing.time === t && durOf(editing) === curDur();

  function fillTimes(want) {
    const e = ev(), f = $('#bookForm'), d = f.date.value, cap = capacity(e), ivs = ivsFor(curVenue(), curBrand()), id = editing && editing.id, dur = curDur();
    const html = [];
    // starts on the slot grid only (day_start, +30 min ... last slot ending at day_end); an existing booking's off-grid time stays offered as itself
    const d0 = mins(e.day_start), d1 = mins(e.day_end), step = +e.slot_minutes || 30, starts = [];
    for (let s = d0; s + step <= d1; s += step) starts.push(s);
    if (want && !starts.includes(mins(want))) starts.push(mins(want));
    starts.sort((a, b) => a - b);
    for (const s of starts) {
      const t = hhmm(s), cur = isCurrent(d, t), left = cap - peak(near(S.bookings, e.id, d, s, s + dur, id), s, s + dur);
      const freeIv = ivs.filter(i => !ivBusy(e.id, d, s, s + dur, i, id, S.bookings, curBrand()).length || (cur && interviewerOf(editing) === i));
      const why = [s < d0 ? `before ${e.day_start}` : s + dur > d1 ? `ends after ${e.day_end}` : '', left <= 0 ? 'all videographers occupied' : '', ivs.length && !freeIv.length ? `${ivs.join(' & ')} busy` : ''].filter(Boolean).join(', ');
      html.push(`<option value="${t}" data-warn="${why && !cur ? 1 : ''}">${t}–${hhmm(s + dur)}${why ? `  (${cur ? 'current' : `⚠ ${why}`})` : ''}</option>`);
    }
    f.time.innerHTML = html.join('');
    const opts = $$('option', f.time);
    const ok = opts.find(o => o.value === want) || opts.find(o => !o.dataset.warn && mins(o.value) >= d0) || opts.find(o => !o.dataset.warn) || opts[0];
    if (ok) f.time.value = ok.value; else f.time.value = want || '';
    fillIv(f.interviewer.value);
  }

  // interviewer list for the chosen venue; anyone already booked in this slot is greyed out
  function fillIv(prefer) {
    const e = ev(), f = $('#bookForm'), venue = curVenue(), v = venueBy(venue), d = f.date.value, t = f.time.value, id = editing && editing.id, s = mins(t), dur = curDur();
    const brand = curBrand(), own = brandIvs(brand).length > 0, ivs = ivsFor(venue, brand).slice();
    if (prefer && !ivs.includes(prefer) && editing && interviewerOf(editing) === prefer && venueOf(editing) === venue) ivs.push(prefer);
    const busy = i => !!t && ivBusy(e.id, d, s, s + dur, i, id, S.bookings, curBrand()).length > 0 && !(isCurrent(d, t) && interviewerOf(editing) === i);
    f.interviewer.innerHTML = ivs.length ? ivs.map(i => `<option value="${esc(i)}" data-warn="${busy(i) ? 1 : ''}">${esc(i)}${busy(i) ? ' – ⚠ busy then' : ''}</option>`).join('')
      : '<option value="">–</option>';
    const opts = $$('option', f.interviewer);
    const ok = opts.find(o => o.value === prefer) || opts.find(o => !o.dataset.warn) || opts[0];
    f.interviewer.value = ok ? ok.value : '';
    f.interviewer.disabled = ivs.length < 2;
    const ask = !!(v && v.askLocation);
    $('#locLabel').textContent = ask ? `${venue} location` : `${venue || 'Location'} details (optional)`;
    f.location.placeholder = ask ? 'Hall, stand number, how to find it' : 'Only if there is something to add';
    $('#venueHint').textContent = !ivs.length ? '' : own ? `${brand} interviews are done by ${ivs.join(' or ')}.${ask ? ` Say where the booth is so ${ivs[0]} can find it.` : ''}` : ivs.length > 1 ? `${ivs[0]} runs the ${venue}; ${ivs.slice(1).join(' or ')} can also take it.`
      : `${venue} interviews are done by ${ivs[0]}.${ask ? ` Say where the booth is so ${ivs[0]} can find it.` : ''}`;
    slotNote();
  }

  function slotNote() {
    const e = ev(), f = $('#bookForm'), d = f.date.value, t = f.time.value, s = mins(t), dur = curDur(), id = editing && editing.id;
    const others = t ? near(S.bookings, e.id, d, s, s + dur, id) : [];
    const iv = f.interviewer.value, ivClash = t && iv && !(isCurrent(d, t) && interviewerOf(editing) === iv) ? ivBusy(e.id, d, s, s + dur, iv, id, S.bookings, curBrand()) : [];
    const el = $('#slotNote'), warn = [];
    if (t && (s < mins(e.day_start) || s + dur > mins(e.day_end))) warn.push(`Outside the interview hours (${e.day_start}–${e.day_end}).`);
    if (t && peak(others, s, s + dur) >= capacity(e)) warn.push(`${capacity(e) > 1 ? `All ${capacity(e)} videographers are` : 'The videographer is'} already occupied then.`);
    if (ivClash.length) warn.push(`${iv} also has ${ivClash.map(x => `${x.guest_name} (${x.company}) at ${span(x)}`).join(' and ')} – ${gapText(gapOf(curBrand(), ivClash[0].brand))}.`);
    const next = warn.length ? $$('option', f.time).find(o => !o.dataset.warn && o.value > t && mins(o.value) >= mins(e.day_start)) : null;
    el.classList.toggle('warn', warn.length > 0);
    el.textContent = warn.length ? `⚠ ${warn.join(' ')} You can still book it${next ? ` – the next time without a clash is ${next.value}` : ''}.`
      : others.length ? `Videographers occupied then (${Math.min(peak(others, s, s + dur), capacity(e))} of ${capacity(e)}): ${others.map(x => `${span(x)} ${x.guest_name}${interviewerOf(x) ? ` (${interviewerOf(x)})` : ''}`).join(', ')}` : '';
    const btn = $('#bookSubmit'); if (btn && !btn.disabled) btn.textContent = (editing ? 'Save changes' : 'Book') + (warn.length ? ' anyway' : '');
  }

  async function submitBook(evt) {
    evt.preventDefault();
    const f = $('#bookForm'), e = ev(), btn = $('#bookSubmit'), err = $('#bookError');
    const brand = ($('input[name="brand"]:checked', f) || {}).value || '';
    const b = fields({
      event_id: e.id, date: f.date.value, time: f.time.value, duration: f.duration.value, brand, guest_name: f.guest_name.value, guest_title: f.guest_title.value,
      company: f.company.value, location: f.location.value, contact: f.contact.value, booked_by: f.booked_by.value, status: f.status.value, notes: f.notes.value,
      venue_type: curVenue(), interviewer: f.interviewer.value
    });
    err.textContent = ''; let warns = [];
    try {
      if (VENUES.length && !b.venue_type) throw new Error('Pick where the interview is.');
      warns = checkBooking(e, b, S.bookings, editing && editing.id, editing);
    } catch (x) { err.textContent = x.message; return; }
    btn.disabled = true; btn.textContent = 'Saving…'; sync('Saving…');
    try {
      const res = await API.post(editing ? { action: 'update', booking: Object.assign(b, { id: editing.id }) } : { action: 'book', booking: b });
      setData(res); sync();
      localStorage.setItem(LS_NAME, b.booked_by);
      $('#bookDlg').close();
      S.day = b.date;
      render();
      // the server (Apps Script v5) still words a full slot as 'N interviews were already running then' - say videographers (user 10 Dec)
      const w = (res && res.warnings && res.warnings.length ? res.warnings : warns).map(t => String(t).replace(/^(\d+) interviews were already running then/, (m, n) => +n > 1 ? `All ${n} videographers were already occupied then` : 'The videographer was already occupied then'));
      toast(`${editing ? 'Saved' : 'Booked'}: ${b.guest_name} (${brandInfo(b.brand).short}), ${dayLabel(b.date)} ${span(b, e)}${b.interviewer ? ` with ${b.interviewer}` : ''}${w.length ? ` – ⚠ ${w.join(' ')}` : ''}`, w.length > 0);
      flash(b.time);
    } catch (x) {
      err.textContent = x.message; sync();
      if (await refresh(true)) { fillTimes(f.time.value); render(); }   // someone may have just taken the slot
    } finally {
      btn.disabled = false; btn.textContent = editing ? 'Save changes' : 'Book';
    }
  }

  function flash(t) {
    const e = ev(), step = +(e || {}).slot_minutes || 30, s0 = e ? mins(e.day_start) : 0;
    const row = document.getElementById(`slot-${hhmm(s0 + Math.max(0, Math.floor((mins(t) - s0) / step)) * step).replace(':', '')}`);
    if (row) row.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  /* ------------------------------------------------------------ booking details */
  let viewing = null;
  function openView(id) {
    const b = S.bookings.find(x => x.id === id), e = ev();
    if (!b || !e) return;
    viewing = b;
    $('#viewError').textContent = '';
    $('#viewTitle').textContent = b.guest_name;
    const rows = [
      ['Brand', `<span class="pill" style="${brandStyle(b.brand)}">${esc(b.brand)}</span>`],
      ['When', `${esc(dayLabel(b.date))}, ${esc(span(b, e))} <span class="meta">(${durOf(b, e)} min)</span>`],
      ['Guest', esc(b.guest_name) + (b.guest_title ? `, ${esc(b.guest_title)}` : '')],
      ['Company', esc(b.company)],
      ['Where', venueBy(venueOf(b)) ? `${esc(venueOf(b))}${b.location ? ` – ${esc(b.location)}` : venueBy(venueOf(b)).askLocation ? ' – <span class="nolo">location not given</span>' : ''}` : esc(b.location) || '–'],
      ['Interviewer', interviewerOf(b) ? esc(interviewerOf(b)) + (clashes(b).length ? ` <span class="nolo">⚠ also has ${esc(clashes(b).map(x => `${x.guest_name} at ${span(x, e)}`).join(', '))} – ${gapText(gapOf(b.brand, clashes(b)[0].brand))}</span>` : '') : '–'],
      ['PR / contact', esc(b.contact) || '–'],
      ['Status', `<span class="status-${esc(b.status)}">${esc(b.status)}</span>`],
      ['Booked by', esc(b.booked_by) + (b.created_at ? ` <span class="meta">· ${esc(b.created_at.slice(0, 16).replace('T', ' '))}</span>` : '')],
      ['Notes', esc(b.notes) || '–']
    ];
    $('#viewBody').innerHTML = `<dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
    $('#viewDlg').showModal();
  }

  async function cancelBooking() {
    const b = viewing; if (!b) return;
    if (!confirm(`Cancel the interview with ${b.guest_name} (${b.brand}) on ${dayLabel(b.date)} at ${b.time}?\nThe slot becomes free again. The row stays in the sheet, marked Cancelled.`)) return;
    let by = localStorage.getItem(LS_NAME) || '';
    if (!by) { by = (prompt('Your name (recorded on the cancellation):') || '').trim(); if (!by) return; localStorage.setItem(LS_NAME, by); }
    const btn = $('#cancelBookingBtn'); btn.disabled = true; sync('Saving…');
    try {
      setData(await API.post({ action: 'cancel', id: b.id, by })); sync();
      $('#viewDlg').close(); render(); toast(`Cancelled: ${b.guest_name}, ${dayLabel(b.date)} ${b.time}`);
    } catch (x) { $('#viewError').textContent = x.message; sync(); } finally { btn.disabled = false; }
  }

  /* ------------------------------------------------------------ event dialog */
  let eventEditing = null, extraBrands = [];
  function openEvent(existing) {
    eventEditing = existing || null; extraBrands = [];
    const f = $('#eventForm'), v = existing || {};
    f.reset(); $('#eventError').textContent = '';
    $('#eventTitle').textContent = existing ? 'Edit event' : 'New event';
    f.name.value = v.name || ''; f.venue.value = v.venue || ''; f.notes.value = v.notes || '';
    f.start_date.value = v.start_date || todayISO(); f.end_date.value = v.end_date || addDays(todayISO(), 2);
    f.day_start.value = v.day_start || DEF.day_start; f.day_end.value = v.day_end || DEF.day_end;
    f.crews.value = v.crews || DEF.crews;
    const chosen = existing ? eventBrands(existing) : [];
    extraBrands = chosen.filter(b => !BRANDS.some(x => x.name === b));
    drawBrandChecks(chosen);
    $('#eventDlg').showModal(); f.name.focus();
  }
  function drawBrandChecks(chosen) {
    const all = BRANDS.map(b => b.name).concat(extraBrands);
    $('#eventBrands').innerHTML = all.map(b => `<label style="${brandStyle(b)}"><input type="checkbox" name="brands" value="${esc(b)}" ${chosen.includes(b) ? 'checked' : ''}><i></i>${esc(b)}</label>`).join('');
  }
  function addBrand() {
    const inp = $('#extraBrand'), name = clean(inp.value, 80);
    if (!name) return;
    const chosen = $$('input[name="brands"]:checked').map(x => x.value).concat(name);
    if (!BRANDS.some(x => x.name === name) && !extraBrands.includes(name)) extraBrands.push(name);
    drawBrandChecks(chosen); inp.value = ''; inp.focus();
  }
  async function submitEvent(evt) {
    evt.preventDefault();
    const f = $('#eventForm'), err = $('#eventError'), btn = $('#eventSubmit');
    const e = { id: eventEditing ? eventEditing.id : '', name: clean(f.name.value, 120), venue: clean(f.venue.value, 160), start_date: f.start_date.value, end_date: f.end_date.value,
      day_start: (f.day_start.value || '').slice(0, 5), day_end: (f.day_end.value || '').slice(0, 5), slot_minutes: 30, crews: +f.crews.value || 1,
      brands: $$('input[name="brands"]:checked', f).map(x => x.value), notes: clean(f.notes.value, 1000) };
    err.textContent = '';
    try { validateEvent(Object.assign({}, e, { brands: e.brands.join(', ') })); } catch (x) { err.textContent = x.message; return; }
    if (eventEditing) {
      const stranded = S.bookings.filter(b => b.event_id === e.id && active(b) &&
        (!eventDays(e).includes(b.date) || sMin(b) < mins(e.day_start) || eMin(b, e) > mins(e.day_end) || !e.brands.includes(b.brand)));
      if (stranded.length && !confirm(`${stranded.length} booking(s) fall outside the new days, hours or brands. They are kept and listed under the calendar so you can move them. Save anyway?`)) return;
    }
    btn.disabled = true; sync('Saving…');
    try {
      const res = await API.post({ action: 'saveEvent', event: e });
      setData(res); sync();
      S.eventId = (res.event || {}).id || S.eventId; localStorage.setItem(LS_EVENT, S.eventId);
      S.day = pickDay(ev(), eventEditing ? S.day : null);
      $('#eventDlg').close(); render(); toast(eventEditing ? 'Event saved' : `Event created: ${e.name}`);
    } catch (x) { err.textContent = x.message; sync(); } finally { btn.disabled = false; }
  }

  /* ------------------------------------------------------------ CSV */
  function downloadCsv() {
    const e = ev(); if (!e) return;
    const rows = S.bookings.filter(b => b.event_id === e.id && active(b)).sort((a, b) => a.date.localeCompare(b.date) || sMin(a) - sMin(b));
    const cols = [['Date', b => b.date], ['Day', b => dayLabel(b.date)], ['Starts', b => b.time], ['Ends', b => endOf(b, e)], ['Length (min)', b => durOf(b, e)], ['Brand', b => b.brand],
      ['Guest name', b => b.guest_name], ['Job title', b => b.guest_title], ['Company', b => b.company],
      ['Where', b => venueOf(b)], ['Location details', b => b.location], ['Interviewer', b => interviewerOf(b)],
      ['PR / contact', b => b.contact], ['Status', b => b.status], ['Booked by', b => b.booked_by], ['Notes', b => b.notes]];
    const q = v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const csv = '﻿' + [cols.map(c => c[0]).join(',')].concat(rows.map(b => cols.map(c => q(c[1](b))).join(','))).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `${e.name.replace(/[\\/:*?"<>|]/g, '')} - interview bookings.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ------------------------------------------------------------ wiring */
  function wire() {
    $('#eventSel').addEventListener('change', x => { S.eventId = x.target.value; localStorage.setItem(LS_EVENT, S.eventId); S.day = pickDay(ev(), null); S.brand = ''; render(); });
    $('#newEventBtn').addEventListener('click', () => openEvent(null));
    $('#emptyNewEvent').addEventListener('click', () => openEvent(null));
    $('#editEventBtn').addEventListener('click', () => ev() && openEvent(ev()));
    $('#refreshBtn').addEventListener('click', async () => { if (await refresh()) { S.eventId = pickEvent(S.eventId); if (ev()) S.day = pickDay(ev(), S.day); render(); } });
    $('#dayTabs').addEventListener('click', x => { const t = x.target.closest('[data-day]'); if (t) { S.day = t.dataset.day; render(); } });
    $('#legend').addEventListener('click', x => {
      const t = x.target.closest('[data-brand]'); if (t) { S.brand = S.brand === t.dataset.brand ? '' : t.dataset.brand; render(); }
      const k = x.target.closest('[data-iv]'); if (k) { S.iv = S.iv === k.dataset.iv ? '' : k.dataset.iv; render(); }
    });
    $('#brandFilter').addEventListener('change', x => { S.brand = x.target.value; render(); });
    $('#ivFilter').addEventListener('change', x => { S.iv = x.target.value; render(); });
    let st; $('#search').addEventListener('input', x => { clearTimeout(st); st = setTimeout(() => { S.q = x.target.value.trim(); render(); }, 120); });
    $('#grid').addEventListener('click', x => {
      const book = x.target.closest('[data-book]'), view = x.target.closest('[data-view]'), go = x.target.closest('[data-goto]');
      if (view) return openView(view.dataset.view);
      if (book) return openBook(S.day, book.dataset.book, null);
      if (go) {
        const [d, t] = go.dataset.goto.split('|'); S.day = d; render(); flash(t);
        const e = ev(), rs = mins(t), re = rs + (+e.slot_minutes || 30);
        openBook(d, t, null);
      }
    });
    $('#csvBtn').addEventListener('click', downloadCsv);
    $('#printBtn').addEventListener('click', () => window.print());
    $('#bookForm').addEventListener('submit', submitBook);
    $('#bookForm').date.addEventListener('change', () => fillTimes($('#bookForm').time.value));
    $('#bookForm').time.addEventListener('change', () => { fillIv($('#bookForm').interviewer.value); });
    $('#bookForm').interviewer.addEventListener('change', slotNote);
    $('#bookForm').duration.addEventListener('change', () => fillTimes($('#bookForm').time.value));
    $('#venueRadios').addEventListener('change', () => fillTimes($('#bookForm').time.value));
    $('#brandRadios').addEventListener('change', () => { setTimeHint(); fillTimes($('#bookForm').time.value); });
    $('#eventForm').addEventListener('submit', submitEvent);
    $('#addBrandBtn').addEventListener('click', addBrand);
    $('#extraBrand').addEventListener('keydown', x => { if (x.key === 'Enter') { x.preventDefault(); addBrand(); } });
    $('#editBookingBtn').addEventListener('click', () => { const b = viewing; $('#viewDlg').close(); if (b) openBook(b.date, b.time, b); });
    $('#cancelBookingBtn').addEventListener('click', cancelBooking);
    $$('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
    $$('dialog').forEach(d => d.addEventListener('click', x => { if (x.target === d) d.close(); }));   // click on the backdrop
    window.addEventListener('hashchange', () => {
      const h = readHash();
      if (h.e && h.e !== S.eventId && S.events.some(e => e.id === h.e)) { S.eventId = h.e; S.day = pickDay(ev(), h.d); render(); }
      else if (h.d && h.d !== S.day && ev()) { S.day = pickDay(ev(), h.d); render(); }
    });
    const every = Math.max(10, +CFG.REFRESH_SECONDS || 30) * 1000;
    setInterval(async () => {
      if (document.visibilityState !== 'visible' || $$('dialog').some(d => d.open)) return;
      if (await refresh(true)) { if (!ev()) S.eventId = pickEvent(); if (ev()) S.day = pickDay(ev(), S.day); render(); }
    }, every);
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState === 'visible' && !$$('dialog').some(d => d.open) && await refresh(true)) render();
    });
  }

  async function start() {
    wire();
    render();
    await refresh();
    const h = readHash();
    S.eventId = pickEvent(h.e);
    if (ev()) { S.day = pickDay(ev(), h.d); localStorage.setItem(LS_EVENT, S.eventId); }
    render();
  }
  start();
})();
