# Deploy Gari Tech HQ — step by step (no coding needed)

You need: a web browser, your GitHub login, ~30 minutes. Cost: ₹0.
Screens on Supabase/Vercel get redesigned now and then, so a button may be named slightly differently — the idea is the same.

You will do 4 things: **A.** make the database (Supabase) → **B.** copy 2 keys → **C.** put the app online (Vercel) → **D.** create your founder account.

---
## A. Create the database (Supabase)

1. Go to **supabase.com** → click **Start your project** → **Sign in with GitHub**.
2. Click **New project**.
   - **Name:** `garitech-hq`
   - **Database password:** click **Generate a password**, then **copy it and save it somewhere safe** (you rarely need it, but you can't see it again).
   - **Region:** choose **South Asia (Mumbai)**.
   - Click **Create new project**. Wait 1–2 minutes until the dashboard appears.
3. **Load the app's tables** (this replaces the "CLI / 5 files" confusion — it's ONE paste):
   1. In the **left sidebar** click **SQL Editor** (icon looks like `>_`).
   2. Click **New query** (top-left of the editor area).
   3. In a new browser tab open this file and copy everything in it:
      `https://github.com/boobesh2912/garitech_crm/blob/claude/laughing-mayer-hwzbv2/supabase/setup_all.sql`
      → click the **Copy raw file** button (two overlapping squares, top-right of the file view). If you can't see it: click **Raw**, press **Ctrl+A** then **Ctrl+C** (Mac: **Cmd+A**, **Cmd+C**).
   4. Back in Supabase, click inside the empty query box, press **Ctrl+V** (paste).
   5. Click the green **Run** button (bottom-right of the editor, or press **Ctrl+Enter**).
   6. If a popup warns about "destructive operations" / "RLS" → it's expected, click **Run this query**.
   7. You should see **Success. No rows returned**. If you see a red error, copy its text and send it to me — don't re-run.
   8. Check: left sidebar **Table Editor** → you should see tables like `profiles`, `leads`, `tasks`.
4. **Turn on safe sign-in settings:** left sidebar **Authentication** → **Sign In / Providers** (or **Providers**) → keep **Email** ON. Then **Authentication → Settings** (may be inside **Sign In / Providers**): set **Minimum password length** to **8** and turn **Confirm email** ON.

## B. Copy the two keys the app needs

1. Left sidebar: click the **gear icon (Project Settings)** at the bottom → **API Keys** (older UI: **API**).
2. Copy and keep these two values in a Notepad:
   - **Project URL** — looks like `https://abcdxyz.supabase.co` (under **Data API** / **API URL**).
   - **anon public** key (called **Publishable key** or **anon** — the long text starting `eyJ…` or `sb_publishable_…`).
   - ⚠️ Do **NOT** copy the **service_role** / **secret** key anywhere. The app never needs it.

## C. Put the app online (Vercel)

1. Go to **vercel.com** → **Sign Up** → **Continue with GitHub**.
2. Click **Add New… → Project**.
3. Find **garitech_crm** in the list → **Import**. (If it's not listed: click **Adjust GitHub App Permissions** and allow that repository.)
4. **Important — branch:** the code is on the branch `claude/laughing-mayer-hwzbv2`. Easiest path: on GitHub open the repo → **Pull requests → New pull request** → base `main` ← compare `claude/laughing-mayer-hwzbv2` → **Create pull request** → **Merge pull request**. (If the repo has no `main` yet, go to repo **Settings → Branches** and make `claude/laughing-mayer-hwzbv2` the default branch.) Ask me and I'll do this for you.
5. On Vercel's configure screen:
   - **Framework Preset:** Vite (auto-detected). Leave Build/Output settings as they are.
   - Open **Environment Variables** and add two rows:
     | Name | Value |
     |---|---|
     | `VITE_SUPABASE_URL` | your Project URL from step B |
     | `VITE_SUPABASE_ANON_KEY` | your anon/publishable key from step B |
   - Click **Deploy**. Wait ~1 minute. Click the preview image / **Visit** to open your live address, e.g. `https://garitech-crm.vercel.app`. **Copy this address.**
6. **Tell Supabase your address** (so password-reset emails work): Supabase → **Authentication → URL Configuration**:
   - **Site URL:** paste your Vercel address.
   - **Redirect URLs → Add URL:** `https://YOUR-ADDRESS/login` and `https://YOUR-ADDRESS/reset-password` → **Save**.

## D. Create YOUR founder account (one time)

1. Supabase → **SQL Editor → New query**. Paste this (change the email to YOUR real email) and click **Run**:
   ```sql
   select * from public.create_founder_invitation('your-email@gmail.com');
   ```
2. A result table appears with a column **code** like `GT-ABCD-EFGH-JKLM-NPQR`. **Copy it** (it's shown once, valid 24 hours).
3. Open your Vercel address + `/register` → paste the code → **Continue** → fill name, the **same email**, a password → **Create account**.
4. Check your inbox for the confirmation email (if you turned on Confirm email) → click the link → go to the app → **Sign in**. You land on the dashboard as Founder. 🎉

## UPDATE (29 Nov) — get the new features + your leads (you already did A–D)

**1. Update the database (once).** Supabase → **SQL Editor → New query** → paste the whole contents of
`https://github.com/boobesh2912/garitech_crm/blob/main/supabase/update_after_0005.sql` (click **Raw**, Ctrl+A, Ctrl+C) → **Run**.
You should see three rows at the bottom: `expense 15000`, `investment 10000`, `return 3000` — those are your opening money entries.
(Running it twice is safe for the money entries but the tables part errors the second time — if it does, that just means it already worked.)

**2. Redeploy the app.** Vercel picks up the new code from `main` by itself in ~1 minute. Hard-refresh the app (Ctrl+Shift+R).

**3. Import your 211 leads.** Supabase → **SQL Editor → New query** → open the file **`leads_import.sql`** I sent you (any text editor), copy everything, paste, **Run**.
Last line of the result should say `211`. Open **Sales CRM** in the app — you'll see them all as *Ready to Call*, unassigned, 🔥 Hot first when you sort by "Hottest first".
Running it twice does NOT duplicate anything.

**4. Assign when you're ready.** Sales CRM → open a lead → **Assign**. Or in **Board** view, assign from the lead page; interns can also **Claim** unowned leads.

## E. Add your interns (when they join)

1. In the app: **People → Invite** → role **Sales intern**, type their email → **Create invitation** → copy the code (or **Copy sign-up link**) and send it privately (WhatsApp is fine).
2. They register at `/register`. They then see "Waiting for approval".
3. You: **People → Waiting for approval → Activate**. They can now sign in.

## F. Test before real use (15 min)
Make a test sales intern with a second email. As founder add a lead; as the intern log a call; check the dashboard counts. Delete nothing — archive test leads.

## If something goes wrong
| Problem | Fix |
|---|---|
| App shows **"Backend not configured"** | The two Vercel variables are missing/wrong. Vercel → project → **Settings → Environment Variables**, fix, then **Deployments → ⋯ → Redeploy**. |
| SQL Editor red error | Copy the error text to me. Don't run the file twice. |
| "Registration was refused" | Code expired/used, or email differs from the invited email. Create a new invitation. |
| Can't see leads as an intern | They're still "Waiting for approval" — activate them in People. |
| Forgot to save the code | Run the founder SQL again (only works while no founder account exists). For interns, make a new invitation. |

## Backups (do monthly)
Supabase → **Database → Backups** shows what your plan includes. The free plan has no point-in-time restore, so also export CSVs from **Sales CRM → Export** and **Call activity → Export**.
