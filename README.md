# Kadewala — Shop Ledger

A private credit ledger for one paint and hardware shop. Includes customer profiles, credit sales, payment receipts, outstanding and overdue balances, weekly cash-flow charts, account statements, CSV, and recurring WhatsApp payment reminders (Meta Cloud API).

## 1. Development and verification

Use Node 22. Run `npm ci`, `npm test`, `npm run build` or `npm run dev`. Without the two public variables in `.env.example`, the site opens a clearly marked sample workspace. Its data is stored only in the browser; it does not send WhatsApp messages. Do not put real information in the demo.

CI tests JavaScript money/date/report calculations and runs the actual SQL against Postgres via PGlite. It checks anonymous and non-member access, idempotent posting, prevention of overpayment, immutable ledger entries, duplicate reminder claims, and suppression after settlement.

## 2. Supabase: database and shop login

The migration is in `supabase/migrations/20261231000100_kadewala.sql`. It was applied through the Supabase connector to project `yscykvbkymshludexrby`; do not re-run the baseline on that project. A new project can apply it through the SQL Editor or `supabase db push`. The connector records its own migration version, so reconcile migration history before later switching that existing project to CLI migrations.

- This is **one shop ledger**, not a multi-tenant service. All approved shop members can see and post to that ledger. Do not grant access to unrelated shops.
- Public registration is disabled on the connected project. Create the shop owner's account in **Authentication → Users → Add user**, set a strong unique password through the dashboard and mark the email as confirmed only after verifying ownership. Share the initial password through an approved secure channel, never in GitHub or chat. If using email invites or recovery, configure the live Site URL and SMTP separately; the current app's sign-in screen uses email/password.
- Copy the new user's UUID and allow that exact user from the SQL Editor:

  ```sql
  insert into public.kadewala_members (user_id) values ('<auth-user-uuid>') on conflict do nothing;
  ```

- Revoke access by removing that UUID from `kadewala_members`. Test with an approved account and a non-approved account. Never put a Supabase service-role key in Vercel's browser variables. The Supabase URL and publishable key are intentionally public; RLS and grants, not secrecy of those values, protect the ledger.
- Ledger rows cannot be edited or deleted by shop accounts. Credit and payments use integer paise and transaction dates in IST. This is a credit ledger, not GST invoicing or inventory; void/reversal workflows are not implemented. Back up through Supabase, verify a restore away from production, and treat exported CSVs as customer data.

## 3. Vercel

- In a team entitled to host a commercial deployment, authorize the Vercel GitHub App on `techstudio-88/Kadewala`. Import it as **Vite**, root `.`, Node 22, install `npm ci`, build `npm run build`, output `dist`. Use the verified branch for a preview; publish the approved release through your GitHub/Vercel production workflow.
- In the applicable Vercel environments set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the Supabase project's API settings, then redeploy. For shared preview environments, prefer a separate Supabase database or leave the variables absent for demo-only behavior. Production builds on Vercel require both variables. On the live site verify sign-in, the allowlist, one sample credit/payment flow, and the exported CSV before entering real balances.
- The connected Vercel account rejected permission to link this repo and then returned an invalid-connection error. Reconnect Vercel and authorize repository access before continuing; no Vercel deployment URL has been verified.

### Optional: single-owner, password-only screen

Set `VITE_OWNER_PASSWORD_LOGIN=true` and server-only `OWNER_LOGIN_EMAIL` to the email of the existing allowlisted Supabase user in the applicable Vercel environment. Redeploy. Only the password is entered at sign-in; the same-origin Vercel function forwards it to Supabase Auth using the configured owner account. The fixed email must **not** use a `VITE_` prefix. Never configure a default/common password or a password already shared in chat. For password-only testing use a Vercel deployment or `vercel dev`; ordinary `npm run dev` does not run Vercel functions.

The signed-in client can open **Change password** in the sidebar, enter the current password and set a new one. Enable the current-password requirement in the Supabase Authentication email settings and configure an appropriate password length and rate limits there. Keep the owner's email and an administrator-assisted recovery process available even though the owner does not type the email at sign-in. Verify in staging that the old password no longer works after replacement.

## 4. WhatsApp activation (off until configured)

The `whatsapp-reminders` Edge Function is deployed on the connected Supabase project, but **no automated messages are active**. The frontend can store schedules before the sending service is configured. The function is intentionally called without Supabase gateway JWT verification, and rejects calls unless they pass an independent server-side bearer secret. Do not enable public access by removing that check. For another Supabase project deploy `supabase functions deploy whatsapp-reminders --no-verify-jwt` using the checked-in source.

1. In Meta Business, connect the WhatsApp Cloud API phone number and request approval for a utility template in the chosen language. Example body: `Hello {{1}}, this is a payment reminder from {{2}}. Your outstanding shop balance is {{3}}. Please contact the shop if you have questions or want to stop these reminders. Thank you.` The three **positional body** variables must be customer name, shop name, and amount, in that order. Use only recipients who opted in; verify the template and use against Meta's policy. Capture consent before scheduling and remove consent promptly on opt-out.
2. In **Supabase → Edge Functions → Secrets**, set `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANGUAGE` (must exactly match Meta), `WHATSAPP_GRAPH_VERSION` (a currently supported version, e.g. the one listed in Meta's API Setup), `WHATSAPP_SHOP_NAME`, and `KWC_CRON_SECRET` (a unique high-entropy value, at least 32 characters). Do not put these values in Vercel, GitHub or chat. Supabase sets `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for the Edge runtime.
3. Test with one opted-in number you control, with a positive test balance and a schedule due today. From a trusted machine or Supabase, POST to this project's `/functions/v1/whatsapp-reminders` with `Authorization: Bearer <KWC_CRON_SECRET>` during 09:00–19:00 IST. Also verify missing credentials are rejected. Confirm the message on the test device and confirm the dispatch log. The app does not ingest delivery/read webhooks. “Accepted” means accepted by Meta, not confirmed delivery.
4. Enable `pg_cron` and `pg_net`, store the exact worker URL and the same bearer secret in Supabase Vault under the names in `supabase/ops/enable-reminder-cron.sql`, and run that script. Verify successful cron execution and recent dispatch logs. Pause by unscheduling the cron job. Users can pause individual schedules or remove consent directly in the app.
5. A schedule of 1 day sends at most once each day while outstanding and opted in. The worker checks live consent and balance immediately before calling Meta. Full payment clears the active schedule. Jobs missed during downtime resume at the next eligible window, without sending all missed reminders. Failed/ambiguous sends remain visible and are not retried the same day to avoid duplicates; investigate provider errors and monitor runs. Adjust scheduling capacity with operational testing if the shop grows.
