# SNOBIX

A social feed built with React, Vite, and Supabase.

## Local setup

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and set your Supabase project URL and publishable/anon key:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
```

4. In Supabase Dashboard → SQL Editor, run `supabase/schema.sql`.
5. In Supabase Storage, create a **public** bucket named `avatars`.
6. Run `npm run dev`.

## Deploy to Vercel

- Import this project/repository into Vercel.
- Framework preset: Vite (or let Vercel detect it).
- Build command: `npm run build`.
- Output directory: `dist`.
- Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under Project Settings → Environment Variables, then redeploy.

The included `vercel.json` configures the Vite build and SPA fallback.

## Security

- Never commit `.env` or put a Supabase `service_role` / secret key in this browser app.
- The frontend uses the public anon/publishable key; protect data with the Row Level Security policies in `supabase/schema.sql`.
- Before a public launch, add moderation/reporting, rate limits, and stronger username validation.
