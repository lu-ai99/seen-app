# SEEN

Your family's health history, never lost again.

Next.js (App Router) + Supabase (Postgres, Auth, Storage), deployed on Vercel.

## What works in this version
- Email sign-in by link, or by 6-digit code if the email template includes `{{ .Token }}` (no passwords), consent, and choosing who SEEN is for
- Home, History, Doctors and Me, for one person or a whole family
- Records by type and doctor, with the original photo or PDF (up to 10 MB each, sent straight to private storage)
- Allergies, medicines, conditions, emergency details, a page for travelling
- Preparing a visit, and one page for a doctor: show, print, or share by a link that lasts 1, 7 or 30 days and can be stopped
- Pregnancy by trimester, questions for the doctor, birth (one to three babies), or closing it with no reason asked
- Children with growth measurements and vaccinations
- Inviting family to read or add, choosing who can take over, downloading everything

The look follows `src/app/globals.css` (colour tiles on white). Shared pieces are in `src/components/ui.tsx`.

## Security model
- Row-level security on every table: users only see families they belong to
- Original documents live in a private bucket, opened only through 10-minute signed links
- Doctors read shared summaries through `get_shared_summary(token)`, which returns nothing once the link expires or is revoked
- No service-role key is used by the app

## Plans and the admin page
- Limits live in the database (`supabase/migrations/0006_plans.sql`), so changing the app cannot get round them. They start switched off.
- `/admin` shows who is on which plan, with counts only, and changes what a plan includes. Make someone an admin with one SQL line, written at the top of 0006.
- No payments yet. RevenueCat's messages will go to `store_event`, which only the server's own key can call.

## Setup
1. Create a Supabase project and run the files in `supabase/migrations` in order in the SQL editor.
2. In Supabase → Authentication → URL configuration, set the Site URL to your Vercel URL and add `<site>/auth/callback` to redirect URLs.
3. Copy `.env.example` to `.env.local` (or set the same variables in Vercel).
4. `npm install && npm run dev`

## Not built yet
- Notes, profile photos, women's health beyond pregnancy, food, a support plan and school page
- Sharing only some parts with a partner or helper: anyone invited sees every record in the family
- AI reading and explaining of papers, Apple and Google sign-in, Arabic interface
- Mental health records are left out when a shared page is drawn; `get_shared_summary` still returns them and needs changing too
- Legal review of the privacy policy and consent text before real patient data
