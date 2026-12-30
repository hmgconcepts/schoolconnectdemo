# The site says "restricted" — read this first (one page)

You opened gosaportal.vercel.app (or schoolconnect) and sign-in said:

> **Service for this project is restricted due to the following violations:
> exceed_egress_quota. The project owner must upgrade their plan or remove spend caps to
> restore service.**

**Nothing is broken. Nobody's data is lost. It is not the password.**

The Supabase organization behind the site has served more of its monthly **outbound data**
("egress") than the Free plan allows — 5 GB in a cycle (plus a separate 5 GB for files served from
the CDN). When that counter passes the allowance, Supabase answers **HTTP 402** to *every* request
until the counter refills. Auth, the tables, the files, everything — together.

## The three ways out (there is no fourth, and no reset button)

| # | What to do | When it takes effect |
|---|---|---|
| 1 | Supabase dashboard → **Organization → Billing → Upgrade to Pro** | **Immediately** |
| 2 | Already on Pro? **Turn the Spend Cap off** | **Immediately** |
| 3 | Do nothing and **wait for the next billing cycle** | On the cycle start date; the dashboard can lag 24–48 h |

There is no "reset the quota" button in Supabase and no API for one. The counter only refills at the
cycle boundary or when the plan/spend cap changes. Any page that implies otherwise is wrong —
including older versions of this app, which is why the app now prints this paragraph itself.

If it stays restricted more than 48 hours past the cycle date, open a Supabase support ticket with
the organization reference and the date.

## Then stop it happening again (10 minutes, once)

1. **Deploy the round-111 build** (the ZIP in this shelf). Sign-in will now *explain* a 402/540
   instead of saying "Sign-in failed", and every page carries a banner while it lasts.
2. **Platform Health → 📶 Data budget → Calibrate**: type the GB figure Supabase's
   *Organization → Usage → Total Egress* shows for this cycle. The panel is now anchored to the real
   meter, not just to this browser.
3. On the same panel set **the day your billing cycle starts** (usually your signup date) and, if
   you want, a lower allowance. The panel starts warning at 70 %, goes lite at 85 %, essentials-only
   at 95 %, and refuses from 100 %.
4. **Free the log quota too** (it was at 169 % as well): dashboard → Project Settings → Logs, keep
   Postgres/API logs at **1 day** and level **warning**.
5. **Keep the demo in a different organization.** Egress is counted per organization — a demo
   pointed at the live project eats the live school's month.

## What the app now does on its own

* counts every byte it downloads against the month (**5 GB**, 15 % held in reserve);
* shows the admin the state, the days left, the projection and the biggest consumers **without a
  query**, so it still works while the project is restricted;
* stretches background polling as the month fills and stops it at 95 % — while **keep-alive keeps
  running**, because that is what stops a Free project pausing after 7 idle days;
* closes the realtime channels on hidden tabs and in lite mode;
* refuses an expensive read at 95 % **as an error with a sentence** — never as an empty table;
* answers a 402 ("restricted"), a 540 ("paused") and a wrong password with three different,
  actionable sentences.

Full reasoning, sources and the whole limits table: **AUDIT-v13.0-round111.md**.
The numbers: **EGRESS-AND-FREE-TIER.md**. The rest of the free-tier budget: **FREE-TIER-BUDGET.md**.
