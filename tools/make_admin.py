"""admin.html = index.html + the admin flag (New event / Edit event buttons).
Run after every change to index.html:  python3 tools/make_admin.py"""
import re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
s = (root / "index.html").read_text()
s = re.sub(r'\s*<meta (property="og:|name="twitter:)[^>]*>', '', s)                      # no link preview for the admin page
s = s.replace("<title>Interview Bookings</title>", "<title>Interview Bookings – Admin</title>", 1)
s, n = re.subn(r'(\s*)(<script src="config\.js)', r'\1<script>window.BOOKING_ADMIN = true;</script>\1\2', s, count=1)
assert n == 1, "config.js script tag not found"
head, rest = s.split("\n", 1)                                                            # keep <!doctype html> first
(root / "admin.html").write_text(head + "\n<!-- GENERATED from index.html by tools/make_admin.py - edit index.html, then re-run it -->\n" + rest)
print("admin.html written")
