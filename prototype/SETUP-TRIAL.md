# Putting the CHS Driver trial online

Two free accounts: **Supabase** (database) and **Netlify** (the web link drivers open).
Takes about 15 minutes. Sign up with a company email.

## Step 1: Database (Supabase)
1. Go to https://supabase.com, then Sign up, then **New project**.
   - Name: `chs-driver`
   - Region: **Southeast Asia (Singapore)**
   - Database password: choose one and keep it safe (the app does not need it).
2. Wait until the project is ready, then open **SQL Editor**, then **New query**.
3. Open `supabase/setup.sql`, copy all of it, paste, and click **Run**.
4. The result table lists every user with a **temporary password**. **Copy it now**: it is shown only once.
   (Each person must change it at first login.) If you see a red error instead, send Claude the error text.
5. Go to **Project Settings**, then **API** (or **API Keys**), and copy two values:
   - **Project URL** (looks like `https://abcd1234.supabase.co`)
   - **Publishable key** (starts with `sb_publishable_`), or the **anon public** key.
   Never use the **secret** or **service_role** key.

Send those two values to Claude. Claude puts them into `js/config.js` and makes the upload file.

## Step 2: Web link (Netlify)
1. Go to https://app.netlify.com and sign up.
2. Open **Sites**, then **Add new site**, then **Deploy manually**, and drag in the `chs-driver-site.zip` file that Claude made.
3. Netlify gives a link like `https://something.netlify.app`. In **Site configuration**, then **Change site name**, you can rename it, e.g. `chs-driver`.

## Step 3: Install the app (phones and computers)
Send each driver the Netlify link and their temporary password. The login screen has an **Install** card that shows the right steps for each device.

| Device | How to install |
|---|---|
| Android phone | Open the link in **Chrome** and tap **Install** on the login screen. If the button doesn't show, use Chrome menu ⋮, then **Install app** (or **Add to Home screen**). |
| iPhone / iPad | Open the link in **Safari** (not Chrome), tap **Share** ⬆️, then **Add to Home Screen**. |
| Windows / Mac computer | Open the link in **Chrome** or **Edge** and click **Install** on the login screen, or the install icon ⊕ at the right end of the address bar. The app then appears in the Start menu / Applications with its own window. |

- After installing, the CHS icon opens the app full screen, and it works without signal.
- Updates are automatic: when Claude puts a new version on Netlify, the app picks it up the next time it opens with signal. No reinstalling.
- Allow **Location** when asked. Every action records GPS.

## Good to know for the trial
- Invoices are **sample data** (real invoices from 5 Dec, dates moved to today and tomorrow) until Inistate gives the API key.
  Only 曉中 and 士跃 have sample invoices. Other drivers will see an empty list.
- Work done without signal is kept on the phone and uploads automatically when signal returns.
  A driver should not log out while the top badge shows items waiting to sync.
- Admin needs internet to see the dashboard.
- Supabase's free plan pauses a project after 7 days with no use. Open the app at least once a week, or upgrade (about US$25/month) for real use.
- Login is checked only by password. Do not reuse these passwords elsewhere.
