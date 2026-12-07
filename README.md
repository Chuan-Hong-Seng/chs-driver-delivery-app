# chs-driver-delivery-app

Delivery app for CHS drivers. Built with Next.js 16, TypeScript, Tailwind CSS and Neon Postgres.

## What you need

- [Node.js](https://nodejs.org) 22 or later (`node -v` to check)
- Git
- Access to this GitHub repo and the Neon database connection strings

## Set up

1. Clone the repo and install packages:

   ```bash
   git clone https://github.com/Chuan-Hong-Seng/chs-driver-delivery-app.git
   cd chs-driver-delivery-app
   npm install
   ```

2. Create your environment file:

   ```bash
   cp .env.example .env.local
   ```

   Open `.env.local` and replace the two example values with the real connection strings from the Neon dashboard (project → **Connect**). Never commit this file.

3. Set up the database (first time only, or after pulling new migrations):

   ```bash
   npm run db:migrate
   npm run db:seed
   ```

   `db:seed` creates the admin login and one login per driver. Their temporary passwords are saved to a `temp-passwords-*.txt` file in the project folder (never committed). Give each driver only their own password; everyone must change it at first login. Admin can reset a forgotten password from the admin page.

4. Start the app:

   ```bash
   npm run dev
   ```

   Open http://localhost:3000.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with live reload |
| `npm run build` | Production build |
| `npm run start` | Run the production build |
| `npm run lint` | Check code with ESLint |
| `npm run db:migrate` | Apply new database migrations |
| `npm run db:seed` | Create missing logins (temporary passwords to a git-ignored file) |

## Working with Claude Code

Run `claude` inside the project folder. Claude Code reads `CLAUDE.md` automatically, so it already knows the stack, commands and project rules.
