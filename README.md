# SmartMatch Campus

AI-powered campus lost & found platform built with React, Vite, Tailwind CSS, Express, Supabase (Auth, PostgreSQL, Storage), and Google Gemini.

## Features

- **Student Authentication & Profiles**: Campus student registration, login, and profile management via Supabase Auth (`profiles` table).
- **Lost & Found Reporting**: Report lost or found items with category, color, campus location, date, ownership verification prompt, and photo upload to Supabase Storage (`item-images` bucket).
- **Gemini AI Item Matching**: Server-side multimodal comparison (`gemini-4-hydrogen`) across descriptions and uploaded images with confidence scores, explanations, verification caveats, and Accept / Reject actions.
- **Recovery Verification Workflow**: Submit ownership verification answers, review claims, request additional details, set campus pickup locations, and track handover to recovery.
- **In-App Notifications**: Real-time alerts for potential AI matches and recovery workflow updates.

## Tech Stack

- **Frontend**: React 19, Vite, Tailwind CSS v4, Lucide Icons
- **Backend**: Node.js, Express, TypeScript (`tsx`), Zod
- **Database, Auth & Storage**: Supabase PostgreSQL (with Row Level Security), Supabase Auth, Supabase Storage (`item-images`)
- **AI**: `@google/genai` (`gemini-4-hydrogen`)

## Environment Variables

Configure these server-side environment variables (never commit real secrets):

- `GEMINI_API_KEY`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `APP_URL` (optional)

## Database Setup (Supabase)

1. Open your Supabase project &rarr; **SQL Editor &rarr; New Query**.
2. Paste and run `supabase/schema.sql` to create/update `profiles`, `items`, `matches`, `recoveries`, `notifications`, Row Level Security policies, and the `item-images` storage bucket.

## Local Development

```bash
npm install
cp .env.example .env
# Fill in SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, and GEMINI_API_KEY in .env
npm run dev
```

## Google Cloud Run Deployment

```bash
gcloud run deploy smartmatch-campus \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --port 8080

gcloud run services update smartmatch-campus \
  --region asia-south1 \
  --set-env-vars "GEMINI_API_KEY=...,SUPABASE_URL=...,SUPABASE_ANON_KEY=...,SUPABASE_SERVICE_ROLE_KEY=..."
```

Health check endpoint: `GET /api/health`
