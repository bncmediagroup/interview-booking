/* Settings for the booking page. Edit, commit and push - GitHub Pages updates in a minute. */
window.BOOKING_CONFIG = {
  // The Google Apps Script web-app URL (README, step 2). Leave empty for demo mode:
  // bookings are then kept only in the visitor's own browser.
  API_URL: "https://script.google.com/macros/s/AKfycbw9BEAzPtmHHyjHnJytB2HjDUsQGgQ_4ZRwYyQx6J6p2Y4Qc4rM-imZmr0hbUbuPHw9SQ/exec",

  TITLE: "Interview Bookings",
  ORG: "BNC Media Group",

  // Brands offered when an event is created. Colour = the chip colour on the calendar.
  BRANDS: [
    { name: "Entrepreneur Middle East", short: "Ent ME", color: "#2E6EFF" },
    { name: "Entrepreneur Al Arabiya", short: "Ent AR", color: "#8F539A" },
    { name: "Business Today", short: "BT", color: "#D7263D" },
    { name: "Logistics Middle East", short: "LME", color: "#E07B12" },
    { name: "Hotel & Catering", short: "H&C", color: "#0E9384" },
    { name: "Construction Business News", short: "CBN", color: "#C49A00" },
    { name: "Design Middle East", short: "DME", color: "#3B3B3B" },
    { name: "ETV", short: "ETV", color: "#958ABA" },
    { name: "Entrepreneur UK", short: "Ent UK", color: "#0E162C" }
  ],

  // Where an interview can happen, and who runs it there. The first interviewer is the default.
  // `askLocation`: the booker types where it is (hall, stand number, how to find it).
  VENUES: [
    { name: "Entrepreneur booth", short: "Ent booth", interviewers: ["Amal", "Mina"] },
    { name: "Client's booth", short: "Client's booth", interviewers: ["Mina"], askLocation: true }
  ],

  // Brands with their own interviewers: they run that brand's interviews at any location (instead of the location's list above).
  BRAND_INTERVIEWERS: { "Business Today": ["Kasun"] },

  // Minutes one interviewer needs between two interviews (to move, reset and brief). Times closer than this are greyed out.
  BUFFER_MINUTES: 15,

  // Brands that need a different gap (minutes) between one interviewer's interviews. 0 = back to back is fine (still never two at once).
  // Keep in step with BRAND_BUFFER in apps-script/Code.gs.
  BRAND_BUFFER_MINUTES: { "Business Today": 0 },

  // Each interviewer's colour on the calendar (anyone not listed gets a grey tag).
  INTERVIEWERS: { Amal: "#0F7B6C", Mina: "#7A4AA0", Kasun: "#B42318" },

  // Starting values for the "New event" form.
  DEFAULTS: { day_start: "10:00", day_end: "18:00", slot_minutes: 30, crews: 1 },

  // How often the page re-reads the sheet so everyone sees new bookings.
  REFRESH_SECONDS: 30
};
