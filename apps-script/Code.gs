/**
 * Interview Bookings - Google Sheets backend (Apps Script web app).
 *
 * Paste this whole file into Extensions > Apps Script of a Google Sheet, then
 * Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
 * The sheet gets two tabs, created on first use:
 *   Events   - one row per trade show (dates, daily hours, slot length, crews, brands)
 *   Bookings - one row per interview (never deleted: a cancel only sets status)
 *
 * Every write runs under a script lock and re-checks slot capacity, so two people
 * booking the last place in a slot at the same moment cannot both get it.
 */

var EVENT_COLS = ['id', 'name', 'venue', 'start_date', 'end_date', 'day_start', 'day_end',
                  'slot_minutes', 'crews', 'brands', 'notes', 'created_at', 'updated_at'];
var BOOKING_COLS = ['id', 'event_id', 'date', 'time', 'brand', 'guest_name', 'guest_title', 'company',
                    'location', 'contact', 'booked_by', 'status', 'notes', 'created_at', 'updated_at',
                    'venue_type', 'interviewer', 'duration'];
var STATUSES = ['Confirmed', 'Tentative', 'Done', 'Cancelled'];
var BUFFER_MIN = 15;   // minutes one interviewer needs between two interviews (keep in step with BUFFER_MINUTES in config.js)
var BRAND_BUFFER = { 'Business Today': 0 };   // brands with their own gap; 0 = back to back (keep in step with BRAND_BUFFER_MINUTES in config.js)
function buf_(brand) { return Object.prototype.hasOwnProperty.call(BRAND_BUFFER, brand) ? Math.max(0, Number(BRAND_BUFFER[brand]) || 0) : BUFFER_MIN; }

// Leave empty when the script is attached to the sheet (Extensions > Apps Script).
// For a standalone script (script.google.com > New project), put the sheet's ID here:
// the long code between /d/ and /edit in the sheet's address.
var SHEET_ID = '';

function ss_() { return SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet(); }

function doGet(e) {
  return respond_(function () { return list_(); });
}

function doPost(e) {
  return respond_(function () {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    switch (body.action) {
      case 'list':      return list_();
      case 'book':      return locked_(function () { return book_(body.booking || {}); });
      case 'update':    return locked_(function () { return update_(body.booking || {}); });
      case 'cancel':    return locked_(function () { return cancel_(String(body.id || ''), String(body.by || '')); });
      case 'saveEvent': return locked_(function () { return saveEvent_(body.event || {}); });
      default: throw new Error('Unknown action: ' + body.action);
    }
  });
}

/* ------------------------------------------------------------------ plumbing */

function respond_(fn) {
  var out;
  try {
    var res = fn() || {};
    res.ok = true;
    out = res;
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function locked_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('The booking sheet is busy - please try again.');
  try {
    var res = fn();
    SpreadsheetApp.flush();
    var all = list_();           // send the fresh state back with every write
    res.events = all.events;
    res.bookings = all.bookings;
    return res;
  } finally {
    lock.releaseLock();
  }
}

function sheet_(name, cols) {
  var ss = ss_();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');   // keep dates/times as plain text
  } else {
    // columns added in later versions go on the end of an existing tab
    var head = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
    var missing = cols.filter(function (c) { return head.indexOf(c) < 0; });
    if (missing.length) {
      var at = head.length;
      while (at > 0 && !head[at - 1]) at--;   // right after the last named column
      at += 1;
      sh.getRange(1, at, 1, missing.length).setValues([missing]).setFontWeight('bold');
      sh.getRange(1, at, sh.getMaxRows(), missing.length).setNumberFormat('@');
    }
  }
  return sh;
}

function tz_() { return ss_().getSpreadsheetTimeZone() || 'Asia/Dubai'; }

/** Cell -> clean string. Hand-edited cells may have become real dates/times. */
function cell_(v, col) {
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (col === 'time' || col === 'day_start' || col === 'day_end') return Utilities.formatDate(v, tz_(), 'HH:mm');
    if (col === 'created_at' || col === 'updated_at') return Utilities.formatDate(v, tz_(), "yyyy-MM-dd'T'HH:mm:ss");
    return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  }
  return v === null || v === undefined ? '' : String(v);
}

function read_(name, cols) {
  var sh = sheet_(name, cols);
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  var rows = sh.getRange(2, 1, n, head.length).getValues();
  var out = [];
  rows.forEach(function (r, i) {
    var o = { _row: i + 2 };
    head.forEach(function (h, k) { o[h] = cell_(r[k], h); });
    if (o.id) out.push(o);
  });
  return out;
}

function write_(name, cols, obj, rowIndex) {
  var sh = sheet_(name, cols);
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  var vals = head.map(function (h) { return obj[h] === undefined ? '' : String(obj[h]); });
  var row = rowIndex || sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, head.length).setNumberFormat('@').setValues([vals]);
  return row;
}

function now_() { return Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd'T'HH:mm:ss"); }
function id_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
function clean_(v, max) { return String(v === undefined || v === null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 200); }
function need_(v, label) { if (!v) throw new Error(label + ' is required.'); return v; }

function strip_(o) {
  var c = {};
  Object.keys(o).forEach(function (k) { if (k !== '_row') c[k] = o[k]; });
  return c;
}

/* ------------------------------------------------------------------ slot maths */

function mins_(hhmm) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]);
}

function hhmm_(mins) {
  var h = Math.floor(mins / 60), m = mins % 60;
  return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
}

function days_(ev) {
  var out = [];
  var a = new Date(ev.start_date + 'T00:00:00Z'), b = new Date(ev.end_date + 'T00:00:00Z');
  for (var d = a; d <= b && out.length < 62; d = new Date(d.getTime() + 86400000)) out.push(d.toISOString().slice(0, 10));
  return out;
}

function slots_(ev) {
  var step = Number(ev.slot_minutes) || 30, out = [];
  for (var t = mins_(ev.day_start); t + step <= mins_(ev.day_end); t += step) out.push(hhmm_(t));
  return out;
}

function dur_(b, ev) { return Math.max(5, Number(b.duration) || Number(ev.slot_minutes) || 30); }

// exact times: a booking starts at `time` (any minute) and runs `duration` minutes. At most `crews` interviews at once,
// and one interviewer's interviews at least BUFFER_MIN minutes apart (an unchanged booking is left alone).
// Clashes never stop a booking (user 8 Dec: "for any bookings only give a warning dont prevent any bookings"): out of hours, a full slot and an
// interviewer who is busy or too close to another interview come back as warnings. Only a day outside the event or a missing time is refused.
function checkSlot_(ev, b, ignoreId, cur) {
  if (days_(ev).indexOf(b.date) < 0) throw new Error(b.date + ' is not a day of ' + ev.name + '.');
  var s = mins_(b.time);
  if (isNaN(s)) throw new Error('Pick a start time.');
  var d = dur_(b, ev), e = s + d, warn = [];
  if (s < mins_(ev.day_start) || e > mins_(ev.day_end)) {
    warn.push('Outside the interview hours (' + ev.day_start + '-' + ev.day_end + '): ' + b.time + '-' + hhmm_(e) + '.');
  }
  if (b.status === 'Cancelled') return warn;
  var xs = function (x) { return mins_(x.time); }, xe = function (x) { return mins_(x.time) + dur_(x, ev); };
  var day = read_('Bookings', BOOKING_COLS).filter(function (x) {
    return x.event_id === ev.id && x.date === b.date && x.status !== 'Cancelled' && x.id !== ignoreId && !isNaN(xs(x));
  });
  var over = day.filter(function (x) { return xs(x) < e && s < xe(x); });
  var cap = Math.max(1, Number(ev.crews) || 1), peak = 0;
  [s].concat(over.map(xs).filter(function (t) { return t > s && t < e; })).forEach(function (t) {
    peak = Math.max(peak, over.filter(function (x) { return xs(x) <= t && t < xe(x); }).length);
  });
  if (peak >= cap) {
    warn.push((cap > 1 ? 'All ' + cap + ' videographers were' : 'The videographer was') + ' already occupied then (' + over.map(function (x) { return x.time + ' ' + x.guest_name; }).join(', ') + ').');
  }
  var unchanged = cur && cur.date === b.date && cur.time === b.time && dur_(cur, ev) === d && cur.interviewer === b.interviewer;
  if (b.interviewer && !unchanged) {
    var busy = day.filter(function (x) { var g = Math.min(buf_(b.brand), buf_(x.brand)); return x.interviewer === b.interviewer && xs(x) < e + g && s < xe(x) + g; });
    if (busy.length) {
      warn.push(b.interviewer + ' also has ' + busy.map(function (x) { return x.guest_name + ' (' + x.company + ') at ' + x.time + '-' + hhmm_(xe(x)); }).join(' and ') +
        (buf_(b.brand) ? ' (less than ' + buf_(b.brand) + ' minutes apart)' : ' (at the same time)') + '.');
    }
  }
  return warn;
}

/* ------------------------------------------------------------------ actions */

function list_() {
  return {
    events: read_('Events', EVENT_COLS).map(strip_),
    bookings: read_('Bookings', BOOKING_COLS).map(strip_),
    serverTime: now_()
  };
}

function eventById_(id) {
  var ev = read_('Events', EVENT_COLS).filter(function (e) { return e.id === id; })[0];
  if (!ev) throw new Error('Event not found - it may have been removed. Refresh the page.');
  return ev;
}

function bookingFields_(src) {
  var status = clean_(src.status, 20) || 'Confirmed';
  if (STATUSES.indexOf(status) < 0) status = 'Confirmed';
  var dur = Math.round(Number(src.duration) || 0);
  return {
    event_id: need_(clean_(src.event_id, 40), 'Event'),
    date: need_(clean_(src.date, 10), 'Day'),
    time: need_(clean_(src.time, 5), 'Time'),
    brand: need_(clean_(src.brand, 80), 'Brand'),
    guest_name: need_(clean_(src.guest_name, 120), 'Guest name'),
    guest_title: clean_(src.guest_title, 160),
    company: need_(clean_(src.company, 160), 'Company'),
    location: clean_(src.location, 160),
    contact: clean_(src.contact, 200),
    booked_by: need_(clean_(src.booked_by, 80), 'Booked by'),
    status: status,
    notes: clean_(src.notes, 1000),
    venue_type: clean_(src.venue_type, 60),
    interviewer: clean_(src.interviewer, 60),
    duration: dur > 0 ? String(Math.min(240, Math.max(5, dur))) : ''
  };
}

function book_(src) {
  var b = bookingFields_(src);
  var ev = eventById_(b.event_id);
  if (String(ev.brands || '').split(',').map(function (s) { return s.trim(); }).indexOf(b.brand) < 0 && ev.brands) {
    throw new Error(b.brand + ' is not a brand of this event.');
  }
  var warnings = checkSlot_(ev, b, null);
  b.id = id_();
  b.created_at = now_();
  b.updated_at = b.created_at;
  write_('Bookings', BOOKING_COLS, b);
  return { booking: b, warnings: warnings };
}

function update_(src) {
  var id = need_(clean_(src.id, 40), 'Booking id');
  var cur = read_('Bookings', BOOKING_COLS).filter(function (x) { return x.id === id; })[0];
  if (!cur) throw new Error('Booking not found - refresh the page.');
  var b = bookingFields_(src);
  if (b.event_id !== cur.event_id) throw new Error('A booking cannot move to another event.');
  var ev = eventById_(b.event_id);
  var warnings = checkSlot_(ev, b, id, cur);
  b.id = id;
  b.created_at = cur.created_at;
  b.updated_at = now_();
  write_('Bookings', BOOKING_COLS, b, cur._row);
  return { booking: b, warnings: warnings };
}

function cancel_(id, by) {
  var cur = read_('Bookings', BOOKING_COLS).filter(function (x) { return x.id === id; })[0];
  if (!cur) throw new Error('Booking not found - refresh the page.');
  var b = strip_(cur);
  b.status = 'Cancelled';
  b.updated_at = now_();
  if (by) b.notes = (b.notes ? b.notes + ' | ' : '') + 'Cancelled by ' + clean_(by, 80) + ' ' + b.updated_at.slice(0, 16).replace('T', ' ');
  write_('Bookings', BOOKING_COLS, b, cur._row);
  return { booking: b };
}

function saveEvent_(src) {
  var ev = {
    name: need_(clean_(src.name, 120), 'Event name'),
    venue: clean_(src.venue, 160),
    start_date: need_(clean_(src.start_date, 10), 'Start date'),
    end_date: need_(clean_(src.end_date, 10), 'End date'),
    day_start: need_(clean_(src.day_start, 5), 'Day start'),
    day_end: need_(clean_(src.day_end, 5), 'Day end'),
    slot_minutes: String(Number(src.slot_minutes) || 30),
    crews: String(Math.max(1, Math.min(20, Number(src.crews) || 1))),
    brands: (Array.isArray(src.brands) ? src.brands : String(src.brands || '').split(','))
      .map(function (s) { return clean_(s, 80); }).filter(String).join(', '),
    notes: clean_(src.notes, 1000)
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ev.start_date) || !/^\d{4}-\d{2}-\d{2}$/.test(ev.end_date)) throw new Error('Dates must be YYYY-MM-DD.');
  if (ev.end_date < ev.start_date) throw new Error('The end date is before the start date.');
  if (!(mins_(ev.day_end) > mins_(ev.day_start))) throw new Error('The day must end after it starts.');
  if (!ev.brands) throw new Error('Pick at least one brand.');
  var id = clean_(src.id, 40);
  if (id) {
    var cur = read_('Events', EVENT_COLS).filter(function (e) { return e.id === id; })[0];
    if (!cur) throw new Error('Event not found - refresh the page.');
    ev.id = id;
    ev.created_at = cur.created_at;
    ev.updated_at = now_();
    write_('Events', EVENT_COLS, ev, cur._row);
  } else {
    ev.id = id_();
    ev.created_at = now_();
    ev.updated_at = ev.created_at;
    write_('Events', EVENT_COLS, ev);
  }
  return { event: ev };
}
