# Organizer

A personal project planner that runs on Cloudflare. It holds projects with faceted tags, milestones, todos, email reminders and a calendar feed. Projects can be private or shared with another person, who uses the same interface and sees only the projects shared with them.

## Architecture

```
organizer.antoinebellemare.com        Cloudflare Access (your email + Mar's)
          |
   one Worker, one origin
   |-- static assets   React app (Vite build)
   |-- /api/*          Hono API, verifies the Access JWT on every request
   |-- /cal/<token>    private iCalendar feed (Access bypass, token in the path)
   |-- cron */5        due reminders + daily digest, sent through send_email
   `-- D1              SQLite database
```

The app and the API share one hostname, so the Access session cookie reaches every API call and no CORS is needed. `workers_dev` and `preview_urls` are off, so the custom domain is the only way in.

| Part | Choice |
|---|---|
| Hosting | Cloudflare Worker with static assets |
| API | Hono, request bodies validated with zod (`shared/schemas.ts`) |
| Database | D1, migrations in `migrations/` |
| Login | Cloudflare Access, JWT checked in `worker/auth.ts` with `jose` |
| Frontend | React 19, React Router, TanStack Query, plain CSS tokens in `src/styles.css` |
| Charts | Hand-written SVG and CSS in `src/viz/`. `scripts/palette.mjs` generates the tag colors, eleven hues around the OKLCH wheel in four lightness steps per theme. Buttons, avatars and chart marks use neutral ink |

## Data model

- `users` are created on first sign-in. Each has a time zone, email preferences, a digest hour and an optional calendar token.
- `projects` belong to an owner. Visibility comes only from `project_members` (roles `owner`, `editor`, `viewer`). Every query joins through this table for the signed-in user.
- `tag_groups` are shared, and each group is one way to slice projects. A tag belongs to the person who made it, and only they rename, recolor or delete it. A tag without an owner is common, and anyone can edit it. Each person sees common tags, their own, and any tag on a project they can see. Typing the name of another person's tag adds it to your menus (`tag_users`) without making it yours. A delete that would strip a tag from someone else's projects is refused.
- The default groups are **Category** (Research, Art, Software, Teaching, Writing, Admin) and **Output** (Paper, Grant, Talk, Installation, Performance, Exhibition, Software release, Dataset). Add groups such as Funding or Venue on the Tags page.
- One tag group marks its tags with color (Category by default). Every other group marks its tags with badges carrying an icon, round and outlined for themes or square and solid for deliverables (Output shows a page for Paper, a microphone for Talk, and so on). Each group claims its own hues and each tag its own shade. Categories hold blue, violet and magenta. Outputs hold the red to cyan side, with public work in red, coral and orange, texts in yellow and lime, and releases in green, teal and cyan, each output on its own hue or a far shade. The Tags page sets which group carries color and blocks hues another group owns. A project's dot and timeline bar take the color of its tag in the color group, and gray when it has none. Tags of the color group also carry an icon, used only in calendar event titles.
- `milestones` and `todos` belong to a project. A milestone can name the output it delivers (a Paper submission, a Dataset release). A todo can point at a milestone and at an assignee who is a member of the project.
- `reminders` belong to one user and point at a todo, a milestone or the project.

Filters combine tags with OR inside a group and AND across groups. Selecting Art and Research (both Category) with Paper (Output) shows Art-or-Research projects that produce a paper.

## Views

- **Overview**. Stat tiles, the portfolio timeline, the 12-week workload chart, the next two weeks, and the tag matrix. One filter row at the top scopes all of them.
  - *Portfolio timeline*. One bar per project. Lanes follow a tag group or the status (Output by default). Bar color follows the color group. Diamonds mark milestones, and a milestone that delivers an output shows that output's badge on its date. Outlined bars are ideas, and a faded end means the project has no end date. When a project carries two tags of the color group, the first tag in the group's order sets the color.
  - *Workload*. Open todos per due week, late ones in a separate red column, milestones under the axis.
  - *Tag matrix*. Two tag groups crossed (Category by Output by default). Each cell lists its projects, and the shade grows with the count. Margins count projects per tag.
- **Projects**. Cards with status, time elapsed, tags, next milestone and todo progress.
- **Project page**. Summary, details, tags, people and sharing, a milestone strip, milestones and todos.
- **Agenda**. Todos and milestones across projects, grouped into Late, Today, Tomorrow, this week, next week, later and undated.
- **Tags** and **Settings** (profile, reminders, digest hour, time zone, calendar feed, theme).

## Local development

```bash
npm install
```

```bash
cp .dev.vars.example .dev.vars
```

```bash
npm run db:migrate:local
```

```bash
npm run db:seed:local
```

```bash
npm run dev
```

Open http://localhost:5173. On localhost, `DEV_USER_EMAIL` stands in for Access. Settings > Local development switches the session between the two seeded users (Antoine and Mar) to test sharing. The Worker ignores `DEV_USER_EMAIL` on any other hostname.

`npm run db:seed:local` loads the two dev users and the portfolio in `seed/portfolio.sql` (the active projects, the Science, Art-science and Art categories, the Subcategory themes, and the Book, Album and Website outputs). `npm run db:reset:local` wipes the local database and reloads both (stop the dev server first). `npm run db:sample:local` wipes it and loads dated sample projects with milestones and todos instead, for trying the views. `npm run typecheck` checks the app, the Worker and the Vite config.

## First deployment

1. Sign in to Cloudflare from the CLI.
   ```bash
   npx wrangler login
   ```
2. Create the database and paste the printed `database_id` into `wrangler.jsonc`.
   ```bash
   npx wrangler d1 create meta-organizer
   ```
3. Apply the migrations to the remote database.
   ```bash
   npm run db:migrate
   ```
4. Set the hostname. `routes` in `wrangler.jsonc` uses `organizer.antoinebellemare.com`. Change it to another subdomain if you prefer, and update `APP_URL` to match. The `antoinebellemare.com` zone already uses Cloudflare DNS, so the deploy creates the DNS record.
5. Protect the app with Cloudflare Access (Zero Trust dashboard > Access > Applications).
   - Add a self-hosted application for the hostname, with an Allow policy listing your email and Mar's. One-time PIN login works without any identity provider.
   - Copy its **Application Audience (AUD) tag** into `ACCESS_AUD`, and your team domain (for example `yourteam.cloudflareaccess.com`) into `ACCESS_TEAM_DOMAIN`.
   - Optionally list the same two emails in `ALLOWED_EMAILS` as a second check inside the Worker.
6. Add a second Access application for the path `organizer.antoinebellemare.com/cal/*` with a **Bypass** policy. Calendar apps fetch the feed without a browser session, and the 64-character token in the URL protects it.
7. Set up email. Enable Email Routing on `antoinebellemare.com` (the zone has no MX records today) and add your address and Mar's as verified destination addresses. `MAIL_FROM` must be an address on that domain.
8. Deploy from your machine, or push to `main` once the deploy token is stored (Continuous deployment below).
   ```bash
   npm run deploy
   ```
9. Each person signs in once, which creates their user. After that, the owner can share a project from its People card.
10. Load the portfolio. Replace `antoine@example.com` with your sign-in email in the three owner statements of `seed/portfolio.sql`, then run it on the remote database.
    ```bash
    npx wrangler d1 execute meta-organizer --remote --file seed/portfolio.sql
    ```

Schema changes go in a new numbered file in `migrations/`. The deploy workflow applies it before the deploy that depends on it.

## Continuous deployment

Every push to `main` runs `.github/workflows/deploy.yml` on GitHub Actions. It typechecks, builds, applies new migrations to the remote database, and deploys the Worker. A failed step stops the run before anything reaches Cloudflare. The workflow also runs on demand from the repository's Actions tab.

It needs one repository secret.

1. In the Cloudflare dashboard, open My Profile > API Tokens > Create Token and start from the **Edit Cloudflare Workers** template.
2. Add the permissions **Account > D1 > Edit** and **Zone > DNS > Edit**. The deploy creates the custom domain's DNS record.
3. Limit Account Resources to your account and Zone Resources to `antoinebellemare.com`, then create the token.
4. Store it in the repository.
   ```bash
   gh secret set CLOUDFLARE_API_TOKEN
   ```

`npm run deploy` still deploys from your machine, for example to test a change before pushing it.

## Reminders and calendar

- A reminder fires at an exact time and emails only the person who set it. The bell on a todo, milestone or project offers presets (morning of, day before, week before) and a custom time.
- The daily digest goes out at each person's chosen hour in their time zone. It lists late items and the next seven days (todos assigned to them or unassigned, plus milestones) and skips days with nothing due.
- Settings > Calendar feed creates a private `.ics` link for Google, Apple or Outlook Calendar. It carries milestones and open dated todos as all-day events. Rotating the link breaks the old one.
- Calendar apps show, hide and color whole calendars, so the feed splits into one calendar per tag of the color group and kind. `?kind=milestones` or `?kind=todos` keeps one kind, and `?category=<tag id>` keeps the projects whose color comes from that tag (`?category=none` keeps projects without one). Each calendar keeps its category's hue, at the darkest palette step for milestones and the lightest for todos, so hue reads as category and brightness as kind. Projects without a category and the All projects calendars are gray at the same two steps. The Settings card lists every combination with an add button for Google or Apple, or a copy button, and the hex code of each calendar. The feed carries the color as `X-APPLE-CALENDAR-COLOR`, which Apple Calendar can take on subscription. Google and Outlook need the hex code entered by hand once per calendar.
- Event titles start with an emoji for the kind (🏁 milestone, ✅ done milestone, 📌 todo), then the emoji of the project's category icon and the project name, as in `🏁🔬 Sea Project · Submit paper`. Each category's icon is set on the Tags page, and `shared/calendar.ts` maps every tag icon to its emoji. Each event's description holds the link to its project page, since Google Calendar hides the feed's URL field. The feed is read-only, so dates change in the organizer and reach the calendar at its next refresh.

## Project layout

```
.github/       deploy workflow
shared/        types, request schemas, calendar feed options and palette hexes used by both sides
worker/        Hono API, auth, cron, mail, calendar feed
migrations/    D1 schema and default tags
seed/          dev users, the portfolio, and dated sample projects
src/lib/       API client, dates, filters, derived model
src/viz/       timeline, tag matrix, workload chart
src/pages/     Overview, Projects, ProjectDetail, Agenda, Tags, Settings
```

## Limitations

- Tags keep their creation order. Reordering, which decides lane order and the color of multi-tag projects, has no UI yet.
- Todos have no recurrence, and the timeline has no drag-to-reschedule.
- Reminders arrive by email only. Push notifications for the installed phone app would need a service worker and VAPID keys.
- Data refreshes when the window regains focus. Two people editing the same todo at once both write, and the last write wins.
- There are no automated tests. The API was checked by hand for visibility, roles, validation and the Access-only production path.
