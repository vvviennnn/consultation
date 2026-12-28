# Class consultation

A ticketing and consultation booking site for high school classes, one per teacher. Desktop only.
The look follows design 2B, "Mint to lemon".
Students raise class questions or concerns and book 30 minute meetings; the teacher answers, accepts,
declines, reschedules and resolves them.

Built with React, Vite and Supabase (accounts, database, file storage), hosted on Vercel.

## Video calls

A confirmed consultation shows **Join video call**, which opens a free meet.jit.si room in a new tab.
The teacher joins first and signs in there (Google or GitHub) to start the meeting.

## Setup (once)

1. In the Supabase SQL editor, run the files in `supabase/migrations/` in order.
2. Authentication > Users > Add user: create the teacher's account. Then in the SQL editor run
   `select make_teacher('teacher@example.com');`
3. On vercel.com, import this repository. The defaults work (Vite; the database values are in `.env.production`).
4. Supabase > Authentication > URL configuration: set the Site URL to the Vercel address.
Add more teachers the same way as step 2. Each teacher gets their own class code, students, tickets and schedule, and cannot see another teacher's.

5. Log in as the teacher, fill in the class details, open some dates in Calendar, and share the class code.

Supabase's built-in email sender allows only a few messages an hour. Before a whole class joins, add your
own email sender under Authentication > Emails > SMTP.

## Run locally

    cp .env.example .env    # fill in the two values
    npm install
    npm run dev

`npm run test:db` checks the privacy and double-booking rules on a throwaway local Postgres.

## Not built yet

- Email notifications about ticket updates (updates show inside the site).

## Sign in with Google (optional)

1. console.cloud.google.com > APIs & Services > OAuth consent screen: set up as External, then publish it.
2. Credentials > Create credentials > OAuth client ID > Web application. Authorised redirect URI:
   `https://bftmmafinqshawpmbvrg.supabase.co/auth/v1/callback`
3. Supabase > Authentication > Sign In / Providers > Google: enable, paste the Client ID and Client secret.
4. Supabase > Authentication > URL configuration: Site URL and Redirect URLs = the live site address.

The button appears by itself once the provider is on. New Google accounts enter the class code, then wait for approval.
