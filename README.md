# Class consultation

A ticketing and consultation booking site for one teacher and one high school class. Desktop only.
The look follows design 2B, "Mint to lemon".
Students raise class questions or concerns and book 20 minute meetings; the teacher answers, accepts,
declines, reschedules and resolves them.

Built with React, Vite and Supabase (accounts, database, file storage), hosted on GitHub Pages.

## Setup (once)

1. Create a free project at supabase.com (region: Southeast Asia).
2. In the SQL editor, run `supabase/migrations/0001_init.sql`.
3. Authentication > Users > Add user: create the teacher's account. Then in the SQL editor run
   `select make_teacher('teacher@example.com');`
4. Authentication > URL configuration: set the Site URL to the published site address.
5. In GitHub: Settings > Secrets and variables > Actions > Variables, add `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY` (Supabase > Project settings > API). Never use the `service_role` key.
6. In GitHub: Settings > Pages > Source: GitHub Actions. Then run the Deploy workflow.
7. Log in as the teacher, fill in the class details and weekly hours, and share the class code.

Supabase's built-in email sender allows only a few messages an hour. Before a whole class joins, add your
own email sender under Authentication > Emails > SMTP.

## Run locally

    cp .env.example .env    # fill in the two values
    npm install
    npm run dev

`npm run test:db` checks the privacy and double-booking rules on a throwaway local Postgres.

## Not built yet

- Email notifications about ticket updates (updates show inside the site).
