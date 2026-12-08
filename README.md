# Interview Bookings

**Live:** https://bncmediagroup.github.io/interview-booking/ (moved from beanz2188.github.io on 8 Dec 2026; the old link forwards here).

A shared booking calendar for trade-show interviews. Whoever books an interview (sales, PR, editorial) opens one link, picks the **brand**, the **day** and the **exact start time** (5-minute steps) and length, and fills in the guest. Everyone sees the same calendar. No more interviews can run at once than the event has crews, and each interviewer gets a **15-minute buffer** between interviews.

- **The page** is a static site in this repo, served by GitHub Pages. No build step and no dependencies.
- **The data** lives in a Google Sheet you own, read and written by a small Apps Script (`apps-script/Code.gs`). It has an **Events** tab and a **Bookings** tab, and you can sort, filter and export them like any sheet.
- **Without the Sheet** connected, the page runs in demo mode: bookings are kept in each visitor's own browser.

## What it does

- **Events:** each event has its days, daily hours, 30-minute slots, a number of interviews that can run at once, and the brands booking at it.
- **Day view:** one row per 30 minutes. Each booking shows its exact time (e.g. `09:50–10:20`) in the row it starts in, with a `↳ … until` line in any later row it runs into, free places as **+ Book** buttons, and a booked count such as `1/2`.
- **All-days view:** the whole event at a glance. Click any cell to open that day and slot.
- **Booking form:** brand, guest name, job title, company, where the interview is, the interviewer, location details, PR contact, who booked it, status (Confirmed or Tentative), and notes. Starts go in 5-minute steps and lengths from 15 to 90 minutes (default: the event's slot length). Times that are already full, or where every interviewer for that location is inside their buffer, can't be picked.
- **Location and interviewer:** the booker picks a location from `VENUES` in `config.js`, and the interviewer follows from it (at GITEX: the Entrepreneur booth is Amal's, and Mina can take it too; at the client's booth it's Mina, and the booker says where the booth is). Each interviewer needs `BUFFER_MINUTES` (15) between the end of one interview and the start of the next, so times too close to one of theirs are greyed out; the Sheet script enforces the same buffer. Amal and Mina can still run interviews at the same time. A brand can have its own interviewers (`BRAND_INTERVIEWERS` in `config.js`): at GITEX, Business Today interviews are Kasun's, at either location. Older bookings that break the buffer are flagged with a ⚠.
- **No double-booking:** the Sheet script re-checks capacity under a lock on every write. If two people grab the last place at the same moment, the second one is told the slot is full.
- **Cancelling** frees the slot but keeps the row in the sheet, marked `Cancelled` with who cancelled it and when.
- **Find tools:** filter by brand or interviewer, and search across guests, companies, locations and bookers.
- **Exports:** a CSV of the event's bookings for Excel, and a printable run sheet of one day.
- **Updates:** the page re-reads the sheet every 30 seconds. Each day and event has its own shareable link (`#e=<event>&d=<day>`).

## Setup (about 10 minutes, once)

### 1. Put the page on GitHub Pages
1. Push this folder to a GitHub repository. A free account needs the repo to be **public** for Pages; no booking data is kept in the repo.
2. In the repository go to **Settings → Pages**. Under **Source** pick **Deploy from a branch**, then branch `main`, folder `/ (root)`, and **Save**.
3. After a minute the page is live at `https://<your-user>.github.io/<repo>/`. Until step 2 is done it runs in demo mode.

### 2. Connect the Google Sheet
1. Create a new Google Sheet, for example "Interview Bookings", with the Google account that should own the data.
2. In the sheet, open **Extensions → Apps Script**. Delete what's there, paste the whole of `apps-script/Code.gs`, and click **Save**.
3. Click **Deploy → New deployment**. Choose the type **Web app**, set **Execute as: Me** and **Who has access: Anyone**, then click **Deploy**.
4. Google asks you to authorise the script. It only touches this one spreadsheet. If you see "Google hasn't verified this app", choose **Advanced → Go to … (unsafe)**: it's your own script.
5. Copy the **Web app URL** (it ends in `/exec`), paste it into `config.js` as `API_URL: "https://script.google.com/macros/s/…/exec"`, then commit and push.

The **Events** and **Bookings** tabs are created on the first visit.

**If Extensions → Apps Script won't open** (or you want the script outside the sheet), make a standalone project at script.google.com → **New project**, paste `Code.gs`, and set `SHEET_ID` at the top to the sheet's ID (the long code between `/d/` and `/edit` in its address). Then deploy as above. The account that deploys needs edit access to the sheet.

**Changing the script later:** use **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. The URL stays the same. If you make a *new* deployment instead, you get a new URL and have to update `config.js`.

## Everyday use

1. **New event:** enter the name, venue, first and last day, daily hours, how many interviews can run at once, and tick the brands. You can add brands that aren't on the list.
2. **To book:** pick the day, click **+ Book** in a free slot, choose the brand, and fill in the guest. "Booked by" is remembered in your browser.
3. **To change or cancel:** click the booking, then **Edit** or **Cancel interview**.
4. **On the day:** **Print day** gives a run sheet for the crew, and **Download CSV** gives the full list.

**After changing styles.css, config.js or app.js:** bump the `?v=` stamp on their tags in `index.html`, so browsers load the new files instead of a cached copy (GitHub Pages caches files for 10 minutes).

**Admin page:** events are created and edited only on `admin.html` (https://bncmediagroup.github.io/interview-booking/admin.html); the public page has no New event / Edit event buttons. `admin.html` is generated: after editing `index.html`, run `python3 tools/make_admin.py`. It hides the buttons, it doesn't lock anything: the Sheet script still accepts event changes from anyone who calls it.

## Settings (`config.js`)

| Setting | What it does |
|---|---|
| `API_URL` | The Apps Script web-app URL. Leave it empty for demo mode. |
| `TITLE`, `ORG` | The heading at the top of the page. |
| `BRANDS` | The brands offered for new events, with their short labels and chip colours. |
| `DEFAULTS` | Starting values for the New event form. |
| `REFRESH_SECONDS` | How often the page re-reads the sheet. |

## Privacy

With **Who has access: Anyone**, anyone who has the page link can see and add bookings, which include guest names, companies and contacts. The Apps Script URL also appears in this public repo's `config.js`, so anyone who finds the repo can read the bookings too. Share the link only with the people who book. If that stops being enough, the next step is a shared passcode or a company Google sign-in.

## Files

```
index.html          the page
styles.css          the look (print styles included)
app.js              calendar, forms and sync; demo mode when API_URL is empty
config.js           settings
apps-script/Code.gs the Google Sheets backend (paste into Apps Script)
```
