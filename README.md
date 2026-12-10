# SEEN

Your family's health history, never lost again.

Next.js (App Router) + Supabase (Postgres, Auth, Storage), deployed on Vercel.

## What works in this version
- Email sign-in link (no passwords)
- Onboarding with consent; the person who signs up becomes the family keeper
- Family members, each with a health timeline filtered by record type
- Add records (type, date, provider, country, original language, key details) with a photo/PDF of the original in a private bucket
- Medicines (name on the box + generic name), conditions, allergies
- One-page doctor summary: print / save as PDF, or a secure link that expires after 48 hours (revocable)

## Security model
- Row-level security on every table: users only see families they belong to
- Original documents live in a private bucket, opened only through 10-minute signed links
- Doctors read shared summaries through `get_shared_summary(token)`, which returns nothing once the link expires or is revoked
- No service-role key is used by the app

## Setup
1. Create a Supabase project and run `supabase/migrations/0001_init.sql` in the SQL editor.
2. In Supabase → Authentication → URL configuration, set the Site URL to your Vercel URL and add `<site>/auth/callback` to redirect URLs.
3. Copy `.env.example` to `.env.local` (or set the same variables in Vercel).
4. `npm install && npm run dev`

## Not built yet (next steps)
- AI reading of uploaded documents (photo → organised, translated record)
- Medication matching suggestions
- Inviting family members and choosing the next keeper
- Arabic interface
- Legal review of the privacy policy and consent text before real patient data
