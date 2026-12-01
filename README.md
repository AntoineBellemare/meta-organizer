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
   |-- /mcp            MCP server for Claude (Access bypass, OAuth bearer token)
   |-- /oauth/*        connector sign-in through an Access for SaaS application
   |-- cron */5        due reminders + daily digest, sent through send_email
   |-- KV              OAuth clients, grants and tokens of the connector
   `-- D1              SQLite database
```

The app and the API share one hostname, so the Access session cookie reaches every API call and no CORS is needed. `workers_dev` and `preview_urls` are off, so the custom domain is the only way in.

| Part | Choice |
|---|---|
| Hosting | Cloudflare Worker with static assets |
| API | Hono, request bodies validated with zod (`shared/schemas.ts`) |
| Database | D1, migrations in `migrations/` |
| Login | Cloudflare Access, JWT checked in `worker/auth.ts` with `jose` |
| Connector | MCP server (`@modelcontextprotocol/sdk`, stateless streamable HTTP) behind `@cloudflare/workers-oauth-provider` |
| Frontend | React 19, React Router, TanStack Query, plain CSS tokens in `src/styles.css` |
| Charts | Hand-written SVG and CSS in `src/viz/`. `scripts/palette.mjs` generates the tag colors, eleven hues around the OKLCH wheel in four lightness steps per theme. Buttons, avatars and chart marks use neutral ink |

## Data model

- `users` are created on first sign-in. Each has a time zone, email preferences, a digest hour and an optional calendar token.
- `projects` belong to an owner. Visibility comes only from `project_members` (roles `owner`, `editor`, `viewer`). Every query joins through this table for the signed-in user.
- `tag_groups` are shared, and each group is one way to slice projects. A tag belongs to the person who made it, and only they rename, recolor or delete it. A tag without an owner is common, and anyone can edit it. Each person sees common tags, their own, and any tag on a project they can see. Typing the name of another person's tag adds it to your menus (`tag_users`) without making it yours. A delete that would strip a tag from someone else's projects is refused.
- The default groups are **Category** (Research, Art, Software, Teaching, Writing, Admin) and **Output** (Paper, Grant, Talk, Installation, Performance, Exhibition, Software release, Dataset). Add groups such as Funding or Venue on the Tags page.
- One tag group marks its tags with color (Category by default). Every other group marks its tags with badges carrying an icon, round and outlined for themes or square and solid for deliverables (Output shows a page for Paper, a microphone for Talk, and so on). Each group claims its own hues and each tag its own shade. Categories hold blue, violet and magenta. Outputs hold the red to cyan side, with public work in red, coral and orange, texts in yellow and lime, and releases in green, teal and cyan, each output on its own hue or a far shade. The Tags page sets which group carries color and blocks hues another group owns. A project's dot and timeline bar take the color of its tag in the color group, and gray when it has none. Tags of the color group also carry an icon, used only in calendar event titles.
- `milestones` and `todos` belong to a project. A milestone can name the output it works toward (Paper for a submission, Dataset for a release). The output says what the milestone is about, and says nothing about the output being finished. A todo can point at a milestone and at an assignee who is a member of the project.
- `reminders` belong to one user and point at a todo, a milestone or the project.
- `history` records every create, edit and delete of a project, milestone or todo with the item's state before and after, who made it, and whether it came from the app or a connector (and which one). Entries keep the project's title, so they outlive a deleted project.

Filters combine tags with OR inside a group and AND across groups. Selecting Art and Research (both Category) with Paper (Output) shows Art-or-Research projects that produce a paper.

## Views

- **Overview**. Stat tiles, the portfolio timeline, the 12-week workload chart, the next two weeks, and the tag matrix. One filter row at the top scopes all of them.
  - *Portfolio timeline*. One line per project, thin for the time it has run and bold for what is planned ahead, up to its end date or its last open milestone or todo. Paused projects are striped, and ideas are outlined. Milestones are rings in the project's color with their titles on flags, filled once reached and red when late, with the icon of their output inside. Todos are dots. Rows sort by their next item, which each label shows. Zoom with the 1M to All buttons, Ctrl + scroll or a pinch, and pan by dragging or scrolling sideways. The strip at the bottom shows all dates. A Color menu colors projects by any tag group, with one stacked stripe per tag. Subcategory tags, which carry no colors, take a nine-color view palette. Clicking a tag in the legend brings its projects forward. Lanes follow a tag group or the status.
  - *Workload*. Open todos per due week, late ones in a separate red column, milestones under the axis.
  - *Tag matrix*. Two tag groups crossed (Category by Output by default). Each cell lists its projects, and the shade grows with the count. Margins count projects per tag.
- **Projects**. Cards with status, time elapsed, tags, next milestone and todo progress.
- **Project page**. Summary, details, tags, people and sharing, a milestone strip, milestones and todos.
- **Agenda**. Todos and milestones across projects, grouped into Late, Today, Tomorrow, this week, next week, later and undated.
- **History**. Every recorded change, newest first, filtered to connectors or the app, with an Undo button on each. The clock button on a project page opens its own history.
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

## MCP connector for Claude

`/mcp` is an MCP server, so Claude can read and change the organizer during a conversation and combine it with other connectors, such as Google Drive, and with local files, such as an Obsidian vault. The tools are `list_projects`, `get_project`, `search`, `upcoming`, `list_tags`, `create_project`, `update_project`, `create_milestone`, `update_milestone`, `create_todo`, `update_todo`, `recent_changes` and `undo_change` (`worker/mcp.ts`). Tools take a project by id or title, and every result carries the project's page URL. Each tool calls the REST routes of `worker/api.ts` as the signed-in person, so the connector sees and edits exactly what that person sees and edits in the app.

Sign-in uses OAuth 2.1. `@cloudflare/workers-oauth-provider` wraps the Worker. It serves discovery (`/.well-known/...`), client registration (`/oauth/register`) and tokens (`/oauth/token`), and it checks the bearer token on `/mcp`. `/oauth/authorize` shows a consent page that names the client and where its access goes. Approving sends the browser to an Access for SaaS application, and `/oauth/callback` (`worker/oauth.ts`) verifies the Access identity, checks `ALLOWED_EMAILS` and issues the grant for that person. Access tokens last one hour and refresh tokens 30 days.

### Setup

1. Create the Access for SaaS application (Zero Trust > Access controls > Applications > Create new application > SaaS application).
   - Name it, for example "Organizer connector", choose **OIDC** and add the application.
   - Redirect URL: `https://organizer.antoinebellemare.com/oauth/callback`.
   - Copy the **Client ID** and **Client secret**.
   - Policy: Allow, with your email and Mar's. Identity provider: One-time PIN.
2. Put the Client ID in `ACCESS_CLIENT_ID` under `vars` in `wrangler.jsonc` (it is public), and store the Client secret as a Worker secret, either in the dashboard (Workers & Pages > meta-organizer > Settings > Variables and Secrets, type Secret) or from the command line.
   ```bash
   npx wrangler secret put ACCESS_CLIENT_SECRET
   ```
3. Let MCP clients through the self-hosted Access application, as for the calendar feed. Add an Access application with the paths `organizer.antoinebellemare.com/mcp`, `organizer.antoinebellemare.com/oauth/*` and `organizer.antoinebellemare.com/.well-known/*` and a **Bypass** policy. The Worker's OAuth server guards these paths. `/mcp` needs a token, and a token comes only after the Access for SaaS sign-in.
4. Deploy. The `OAUTH_KV` namespace (`meta-organizer-oauth-kv`) already exists, and `wrangler.jsonc` names its id.
5. Check that the discovery document answers with JSON, which shows the bypass works.
   ```bash
   curl https://organizer.antoinebellemare.com/.well-known/oauth-authorization-server
   ```

### Connecting Claude

- **Claude apps and Claude Code.** On claude.ai, open Settings > Connectors > Add custom connector and enter `https://organizer.antoinebellemare.com/mcp`. Connecting opens the consent page, then the Access PIN login. Connectors on a Claude account also reach the Claude desktop and mobile apps and Claude Code sessions signed in to that account.
- **Claude Code alone.** Add the server, then sign in from `/mcp` inside `claude`.
  ```bash
  claude mcp add --transport http organizer https://organizer.antoinebellemare.com/mcp
  ```
- Mar connects the same way with Mar's own account and sees only Mar's projects.

### Local development

On localhost with `DEV_USER_EMAIL`, `/mcp` without a token answers as the dev user (`X-Dev-User` switches user), and approving the consent page signs in as the dev user without Access. The MCP Inspector connects to `http://localhost:5173/mcp`.
```bash
npx @modelcontextprotocol/inspector
```

## Guardrails and recovery

Three layers protect the data, from a single edit to the whole database.

1. **No deletions by connectors.** The MCP server has no delete tools. Its instructions ask the agent to report what it changed and to reverse its own mistakes with `undo_change`.
2. **Change history with undo** (`worker/history.ts`). A middleware on the REST API stores the state before and after every successful write to a project, milestone or todo, from the app and from connectors alike. Undo puts the item back in its earlier state. An edit is reverted, a created item is removed, and a deleted item comes back with its id. A deleted project comes back with its tags, members, milestones and todos. When the item changed again after the entry, undo stops and asks first, since it would overwrite those later changes. Every undo is itself an entry, so it can be undone too. Editors undo changes on projects they can edit, and only the owner can bring back a deleted project. Entries are never pruned.
3. **Whole-database restore.** D1 Time Travel restores the database to any minute of the last 30 days on the Workers Paid plan (7 days on Free). Restoring replaces everything after that minute, the history included, and prints a bookmark that undoes the restore itself.
   ```bash
   npx wrangler d1 time-travel info meta-organizer --timestamp "2026-12-01T09:00:00-05:00"
   ```
   ```bash
   npx wrangler d1 time-travel restore meta-organizer --timestamp "2026-12-01T09:00:00-05:00"
   ```
   A file copy of the database, for safekeeping outside Cloudflare:
   ```bash
   npx wrangler d1 export meta-organizer --remote --output organizer-backup.sql
   ```

The history covers projects, milestones and todos. Changes to tags, tag groups, reminders and profiles go unrecorded, and so do the side effects of removing a member (their todo assignments and reminders), which Time Travel still covers.

## Project layout

```
.github/       deploy workflow
shared/        types, request schemas, calendar feed options and palette hexes used by both sides
worker/        Hono API, auth, cron, mail, calendar feed, change history, MCP server and its OAuth sign-in
migrations/    D1 schema and default tags
seed/          dev users, the portfolio, and dated sample projects
src/lib/       API client, dates, filters, derived model
src/viz/       timeline, tag matrix, workload chart
src/pages/     Overview, Projects, ProjectDetail, Agenda, History, Tags, Settings
```

## Limitations

- Tags keep their creation order. Reordering, which decides lane order and the color of multi-tag projects, has no UI yet.
- Todos have no recurrence, and the timeline has no drag-to-reschedule.
- Reminders arrive by email only. Push notifications for the installed phone app would need a service worker and VAPID keys.
- Data refreshes when the window regains focus. Two people editing the same todo at once both write, and the last write wins.
- The app has no page listing connected clients. Removing an email from `ALLOWED_EMAILS` cuts that person's connectors off at the next request.
- There are no automated tests. The API was checked by hand for visibility, roles, validation and the Access-only production path. The MCP tools, the OAuth flow up to the Access hop, and history with undo (edits, creations, deletions, whole projects, conflicts and permissions) were checked against the local dev server.
