/* Starting data shown while the page has no API_URL (not connected to the Google Sheet yet).
   Copied from the booking sheet on 8 Dec 2026 (GITEX Global 2026, from the interview tracker's Confirmed Schedule).
   Ignored once API_URL is set: the sheet is then the only source. Bump `version` to replace what visitors' browsers kept. */
(function () {
  const table = (cols, rows) => rows.map(r => Object.fromEntries(cols.map((c, i) => [c, r[i] === undefined ? '' : r[i]])));
  const EV = ['id', 'name', 'venue', 'start_date', 'end_date', 'day_start', 'day_end', 'slot_minutes', 'crews', 'brands', 'notes', 'created_at', 'updated_at'];
  const BK = ['id', 'event_id', 'date', 'time', 'brand', 'guest_name', 'guest_title', 'company', 'location', 'contact', 'booked_by', 'status', 'notes', 'created_at', 'updated_at'];
  const T = '2026-12-08T17:05:00', ENT = 'Entrepreneur Middle East', BY = 'Interview tracker import', G = 'gitex26expo';
  const b = (id, date, time, guest, title, company, location, contact, status, notes) =>
    [id, G, date, time, ENT, guest, title, company, location, contact, BY, status, notes, T, T];

  window.BOOKING_SEED = {
    version: '2026-12-08a',
    events: table(EV, [[G, 'GITEX Global 2026', 'Dubai World Trade Centre (Expo)', '2026-12-08', '2026-12-11', '09:30', '18:00', '30', '2',
      'Entrepreneur Middle East, Entrepreneur Al Arabiya, Business Today',
      'Imported from the GITEX 2026 Interview Tracker (Confirmed Schedule tab) on 8 Dec. Brand set to Ent ME where the tracker has no publication - change it per booking if needed.', T, T]]),
    bookings: table(BK, [
      b('28494b304f', '2026-12-08', '10:30', 'Saleem AlBlooshi', 'Chief Technology Officer', 'du', 'du stand', 'Naya Ghorayeb (WPP Media)', 'Confirmed', 'Time not in the tracker (agreed; time pending). Team setup 10:30.'),
      b('d9e1666873', '2026-12-08', '10:30', 'Karim Benkirane', 'Chief Commercial Officer', 'du', 'du stand', 'Naya Ghorayeb (WPP Media)', 'Confirmed', 'Time not in the tracker (agreed; time pending). Team setup 10:30.'),
      b('de6ad90e78', '2026-12-08', '12:30', 'Enzo Amur', 'CEO', 'Soika.ai', 'Hall 33, Stand C35', 'Mariyam', 'Done', 'Filmed 8 Dec (cards 04 + 05).'),
      b('b62bcb3cff', '2026-12-08', '12:30', 'Talal M. Al Kaissi', 'CEO', 'Core42', 'G42 Talks Plaza (signing) + interview', 'Yasmina Ouari (Business France)', 'Tentative', 'Tracker: CLASH. Signing time is not interview time. Available ahead of the signing, 8 Dec 13:30-13:45.'),
      b('cdec58b624', '2026-12-08', '13:00', 'Jérôme Lecat', 'CEO & Co-founder', 'Scality', 'G42 Talks Plaza (signing) + interview', 'Yasmina Ouari (Business France)', 'Tentative', 'Signing time is not interview time. Available ahead of the signing, 8 Dec 13:30-13:45.'),
      b('8ce919b901', '2026-12-08', '15:00', 'Priscila Bossi', 'Vice President Information Technology South Asia, Indochina, CIS & MEA Region', 'Philip Morris International', '', '', 'Confirmed', ''),
      b('b10cb08d03', '2026-12-08', '16:00', 'Toufic Derbass', 'Managing Director for the Middle East, Türkiye and Africa', 'Kaspersky', 'Entrepreneur stand', '', 'Confirmed', ''),
      b('dce6a17733', '2026-12-08', '16:30', 'Khalifa Al Shamsi', 'Managing Director', 'Etisalat International', 'Etisalat stand', 'Grace Eid (Omnicom)', 'Confirmed', ''),
      b('05ca3081f5', '2026-12-09', '09:30', 'OpenSignal (name TBC)', '', 'OpenSignal', 'Etisalat stand', '', 'Confirmed', 'Starts 09:50. Guest name not in the tracker.'),
      b('e7aeaf6501', '2026-12-09', '11:00', 'Hassan Khalid Sabt', 'Director of Government Services and Chief Artificial Intelligence Officer', 'UAE Ministry of Industry and Advanced Technology (MoIAT)', 'Entrepreneur stand', '', 'Confirmed', ''),
      b('be4b4f40a5', '2026-12-09', '13:00', 'Roula Ghafary', 'Vice President Middle East', 'Nokia', 'Entrepreneur stand', '', 'Confirmed', ''),
      b('8aa5284ba8', '2026-12-09', '14:00', 'Pierre Gousset', 'Vice President, Solution Consulting, EMEA', 'Workday', 'Entrepreneur stand', '', 'Confirmed', ''),
      b('42c8383b55', '2026-12-09', '15:00', 'Amol Mitra', 'Vice President and General Manager, Global Small and Medium Business', 'HPE Aruba Networking', 'Entrepreneur stand', '', 'Confirmed', ''),
      b('869bccd5d6', '2026-12-10', '10:30', 'Sarah (DCDE presentation)', '', 'Dubai Chamber', 'Dubai Chamber', '', 'Confirmed', "Listed in the tracker as 'Sarah DCDE Presentation'."),
      b('6667e0cc44', '2026-12-10', '15:00', 'Maan Al Shakarchi', 'Regional Director', 'Extreme Networks', 'Entrepreneur stand', 'Ghida', 'Confirmed', 'Starts 15:15.')
    ])
  };
})();
