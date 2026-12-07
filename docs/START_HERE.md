# START HERE — Gari Tech HQ, step by step

Written for someone who has never touched a database. Follow it top to bottom. Every button is named exactly as it appears.

---

## ✅ The 5 golden rules (read once)

| DO | DON'T |
|---|---|
| Use **only one** SQL file: `supabase/setup_latest.sql`. It is safe to run again and again. | Don't use any other `.sql` file from the repo (`migrations/…`, old `update_…`, `leads_import.sql`). They're for developers. |
| Paste the **whole** file (Ctrl+A, Ctrl+C) — never half of it. | Don't edit the SQL. Don't delete tables in Supabase "Table Editor". |
| Import leads **inside the app** (Sales CRM → Import). | Don't import the same file twice "to be safe" — it works, but you'll see duplicate warnings. |
| Add LinkedIn people one by one (**LinkedIn → Add prospect**). | Don't use LinkedIn scraping bots — LinkedIn bans accounts. |
| Give people access through **People** (invite, approve, extra access). | Don't share your login. Never paste the Supabase **service_role / secret** key anywhere. |

---

## STEP 1 — Update the database (do this first, and every time I say "there's an update")

**Where:** Supabase → left sidebar → **SQL Editor** (icon `>_`) → **New query**.

1. Open this link in a new tab: `https://github.com/boobesh2912/garitech_crm/blob/main/supabase/setup_latest.sql`
2. Click **Raw** (top-right of the file box). A page of plain text opens.
3. Press **Ctrl+A** (select everything) then **Ctrl+C** (copy). *(Mac: Cmd instead of Ctrl.)*
4. Go back to Supabase. Click inside the big empty query box. Press **Ctrl+V** (paste).
5. Click the green **Run** button (bottom-right, or press Ctrl+Enter). A warning about "destructive operations" may appear → click **Run this query**.
6. Wait 5–20 seconds. At the bottom you must see a small table:

   | your database is now at version | latest version | status |
   |---|---|---|
   | 17 | 17 | ✅ UP TO DATE |

   **That ✅ is your proof it worked.** It doesn't matter if you already ran older files — this file skips what you already have.

**If you see a red error:** take a screenshot of it and send it to me. Nothing is broken by an error — it just stops. Do not try random fixes.

## STEP 2 — Open the app and check it

1. Open your app (`garitech-crm.vercel.app`) and press **Ctrl+Shift+R** (hard refresh).
2. Sign in. Left menu should show: Overview, **Founder Radar** (gold "BOSS" tag), Sales CRM, **LinkedIn**, Follow-ups, Tasks, Check-ins, Money, People, Reports, Settings.
3. If a **yellow bar** at the top says "The database is behind this version of the app" → go back to STEP 1.

## STEP 3 — Bring in your leads (inside the app)

**First check:** open **Sales CRM**. Do you already see ~211 leads (because you ran `leads_import.sql` earlier)? Then **skip 3A** and go to 3B.

**3A — Calling leads (about 700, already sorted into clean categories)**
1. In our chat, download **`leads_sync.sql`** (the file I send you each time you share a lead list).
2. Supabase → **SQL Editor → New query** → open the file → Ctrl+A, Ctrl+C → paste → **Run**. It is safe to run again and never deletes leads or call history.
3. At the bottom you get a table: **category → number of leads**. Then open **Sales CRM**: the category cards at the top show how many are left to call in each. Tap one to filter.
*(Don't use the in-app Import for these; the sync file also fixes categories of leads you already have.)*

**3B — LinkedIn people (298, from your LinkedIn tab)**
1. Download **`linkedin_prospects.csv`** from our chat.
2. App → **LinkedIn → Import** → choose the file → leave the defaults → **Check rows** → sample of 10 → then the rest.

## STEP 4 — Set up your team (onboarding)

### 4A. Check your departments and role defaults (2 minutes)
- **Settings → Lists → Departments** shows: Leadership, Sales, Content, Operations. Add your own with the **Add** box.
- **Settings → Roles & permissions** → pick a role → **Default department for this role**. When you invite someone to that role, their department is pre-filled (you can still change it per person):
  - Co-founder → Leadership · Manager → Operations · Sales intern → Sales · Content intern → Content.
- Want a brand-new kind of job (e.g. "Video Editor")? **Settings → Roles & permissions → New role**, then tick what it can do.

### 4B. Invite your co-founder
1. **People → Invite**.
2. **Role: Co-founder** (department fills in as *Leadership*). Type their **email**. Job title is pre-filled (change it, e.g. "Co-founder & COO").
3. **Type: Full-time**, **Starts:** today, leave **Ends** empty (ongoing).
4. **Code works for:** 3 days. *(That's only how long the sign-up code stays valid — it is NOT the internship length.)*
5. Click **Create invitation** → **Copy sign-up link** → send it to them privately (WhatsApp is fine).
6. They open the link, create an account → they see "Waiting for approval".
7. You: **People → Waiting for approval → Activate**. Done.

**What a co-founder can do:** everything you can — leads, tasks, money (add/archive), people, invitations, extra-access approvals, Founder Radar.
**What only YOU can do:** change someone's role, edit what each role can do, change daily targets, and you can never be deactivated.

### 4C. Invite the interns (1 Dec and 17 Dec)
Same as above, but: **Role: Sales intern** (dept *Sales*), **Type: Internship**, **Starts: 2026-12-01** (and 2026-12-17 for the second one), **Ends:** their last day (you can extend later: open their profile → **+1 month / +3 months**).
Share the sign-up link → they register → **Activate** them on their start date. They can now sign in and see only what a Sales intern may see.

### 4D. When someone needs more access
**They:** see "This one's locked for your role 🔒 → **Ask for access**" (or **My profile → Ask for access**), tick what they need, write why → **Send request**.
**You:** a notification appears, the **Founder Radar** counts it, and **People → Access requests** lists it. Click **Approve…** → choose **how long** (1 day / 1 week / 1 month / 3 months / until you remove it) → **Give access**. Or **Decline** with a short reason.
**Or give access yourself:** **People → (person) → Extra access → Give access.** Remove it any time with **Remove**. Temporary access switches off by itself.

### 4E. Daily targets
**Settings → Daily targets 🎯.** Starting values: 25 calls/day (from your SOP) and 20 LinkedIn touches/day. Interns see a progress ring + streak 🔥 on their dashboard. Change them after you see real numbers.

## STEP 4F — Invoices (a separate place, in your template)

**Where:** left menu → **Invoices 🧾** (only you and a co-founder see it; you can give someone access through *Extra access*).

**First time only:** click **Business details** and check the name, phone, email, website and city (they're pre-filled from your existing invoices). Optional: add your **UPI/bank details** (printed on invoices only if you fill them), your **invoice number prefix** (GT → numbers like GT-2026-001), and the **default notes** that appear on new invoices.

**Make an invoice (about a minute):**
1. **Invoices → New invoice** (or open a lead → **Create invoice** — it fills the client's details for you).
2. **Bill to:** the client's name, and optionally their business/role (prints under the name, like *"Founder of Essential Counseling"*).
3. **Items:** type the description (suggestions appear), quantity and price. Add more lines with **Add another item**. Optional **Discount**, and **Round the total** if you want whole rupees.
4. **Layout:** *Standard* (Item · Qty · Total — your usual one) or *Commission* (price × percentage — your referral invoices).
5. **Note:** tap the small chips to add your usual lines ("50% Advance…", "Remaining payment after Google indexing…", "1 month free maintenance…").
6. A **live preview** on the right shows exactly what will print. Click **Save as draft**.

**Send it:**
1. On the invoice page click **Download PDF** → a print window opens → **Destination: Save as PDF** → **Save**. (Tick *Background graphics* if the navy bars look white.)
2. Send the PDF by **WhatsApp message / Email** (buttons are right there with the message pre-written — attach the PDF).
3. Click **Mark as sent**.

**Get paid:** when money arrives → **Record payment** (amount, date, UPI/bank/cash, reference). Part payments are fine. When it's fully paid you get confetti and a green **PAID** stamp on the PDF. Mistake? **Void** the payment (it stays visible, struck through). Totals at the top of the Invoices page show *Billed / Collected / Still to collect / Overdue*.

**Good to know:** Gari Tech isn't GST registered, so **no tax is ever added**. Invoice numbers are never reused. Once a payment is recorded the invoice is locked (void the payment first, or make a new invoice). Money here is separate from the **Money board** (your investment/returns/expenses) — they don't double count.

## STEP 4G — The Motivation wall 🔥
Everyone gets a daily picture + line on their dashboard and a full wall at **Motivation** in the menu. It ships with 6 original illustrated posters.
**To add your own images** (you / co-founder): **Motivation → Add picture** → choose a PNG/JPG/WebP (up to 5 MB) → add an optional caption (it becomes that day's line on dashboards) → **Add picture**. They rotate daily for the whole team. Remove any time with the trash icon.
⚠️ Only upload images **you made or have the right to use** (e.g. art you generated yourself). Pinterest images belong to their creators — I can't copy them for you.

## STEP 4H — Logging calls (what to tell your interns) 📞
- **Easiest:** left menu / bottom bar → **Call queue**. It lists follow-ups that are due, then the hottest leads still to call. Tap **Call**, talk, then tap **what happened** (No answer / Busy / Spoke / Not interested / Wrong number). One tap = logged. For *Interested* or anything detailed tap **Interested / more…**.
- **Forgot to log a few calls?** **Call queue → Log several calls** (or **Calls → Log several calls**). Search the business, tap the outcome, add more rows, **Save**. Pick the day if it was yesterday.
- **Logging for someone else (you / co-founder / manager):** in **Log several calls** choose **Who made these calls?** and the day. Those calls count for that person, they get a notification, and the audit log shows who entered them.
- New leads move forward automatically (New → Attempted contact → Connected). It never moves a lead backwards.

## STEP 4I — Phone alerts & installing the app 🔔 (free)
**Everyone (once, on their phone):**
1. Open `garitech-crm.vercel.app` in **Chrome** (Android) or **Safari** (iPhone).
2. Open **My profile** → card **Get the app + instant alerts**. Android: tap **Install app**. iPhone: **Share → Add to Home Screen → Add**, then open the app from the home screen (iPhone only allows alerts from the installed app, iOS 16.4+).
3. Tap **Turn on alerts → Allow**. Tap **Send me a test** — a notification should pop up.

**You (founder), one-time setup — Settings → Alerts 🔔:**
1. Supabase → **Database → Extensions** → search `pg_net` → switch on.
2. Re-run `setup_latest.sql` (STEP 1) so the database is at version 17.
3. In the app: **Settings → Alerts → Create keys**. Copy the **private key** shown (only shown once).
4. Supabase → **Edge Functions → Deploy a new function → Via Editor**, name it `send-push`, paste the code from `supabase/functions/send-push/index.ts` on GitHub (open → Raw → copy all), **Deploy**. In the function's settings turn **Verify JWT off**.
5. Supabase → **Edge Functions → Secrets** → add `VAPID_PRIVATE_KEY` = the private key from step 3.
6. Back in the app: **Turn on alerts** on your own phone → **Send me a test**.

**WhatsApp?** The official WhatsApp Business API needs Meta approval and charges per message, so it isn't built in. Free alternative: push alerts above (they work like WhatsApp pings). Later we can add a "Nudge on WhatsApp" button that opens a pre-written message.

---

## STEP 5 — What the interns do every day (print this)
1. Open the app → **Check in** (dashboard). *Check out* when finished — closing the tab does NOT check you out.
2. **Follow-ups** → do everything overdue first.
3. **Call queue** → call top to bottom → tap what happened after each call (or **Sales CRM → lead → Log call** for notes and follow-ups).
4. LinkedIn: **LinkedIn → Add prospect** for new people; **Log LinkedIn activity** after every request/message/reply.
5. **Tasks → My tasks**: start, then **Submit for review** with a link.
6. Watch the ring fill up. Hit the goal → confetti 🎉.

## STEP 6 — Your day as founder (5 minutes)
Open **Founder Radar** → clear the "Needs your decision" tiles → look at "Warm leads going cold" and call/assign them → glance at Momentum and Money → done.

---

## 🛰️ The special feature only leadership gets: Founder Radar
You asked for something interns and employees won't get in any app. I built the **Founder Radar** (menu item with the gold *BOSS* tag; a teaser card on your dashboard):
- **One-line brief** — "4 things need you…" in plain English.
- **Needs your decision** — access requests, new people to approve, task proposals, submissions to review, hot leads with no owner, forgotten check-outs. Each tile opens exactly the right screen.
- **Warm leads going cold 🧊** — interested / replied leads nobody touched for 3+ days (money slipping away).
- **Momentum** — calls today vs yesterday, connected calls, new leads, LinkedIn replies, meetings booked, money balance.
- **Internships ending soon** and **who's checked in right now.**
Only the Founder and Co-founder roles can open it — it's blocked in the database, not just hidden. Don't love the name? Tell me what to call it.

---

## 🆘 If something goes wrong
| What you see | Do this |
|---|---|
| Yellow bar: "database is behind" | STEP 1 again (paste `setup_latest.sql`, Run). |
| "Oops — this page hit a snag" | Click **Reload**. If it repeats, send me a screenshot of the grey box. |
| Red error in Supabase | Screenshot → me. Don't re-run random files. |
| Intern says "I can't see X" | They're probably still "Waiting for approval" (People → Activate) or X needs **Extra access**. |
| Someone forgot to check out | Check-ins → **Close session** (set their real finish time). |
| App says "Backend not configured" | Vercel → Settings → Environment Variables → check the two `VITE_SUPABASE_…` values → Redeploy. |

---

## STEP 4J — Watching your interns 👀
- **Team activity** (left menu): per person per day — calls, connected, interested, first/last call time, check-in/out and time in. Click a name to see their individual call logs. (It shows check-ins from the Check-ins page, not raw Supabase sign-in times.)
- **Intern requests** (left menu): everything interns flagged on calls — send pricing/portfolio, meeting booked, interested, call back, or any "next action" they typed — most urgent first, with their call notes. Do it, then tap **Mark done**.
- **Sales CRM → Filters**: *Never called / Already called*, *Last called by*, *Last outcome* (or **Needs action**).
