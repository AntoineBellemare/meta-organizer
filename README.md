# Organizer

A personal project planner that runs on Cloudflare. It holds projects with faceted tags, milestones, todos, email reminders and a calendar feed. Projects can be private or shared with other people, who use the same interface and see only the projects shared with them. Anyone can run their own copy on a Cloudflare account (Deploy your own).

## Architecture

```
organizer.example.com                 Cloudflare Access (the people you allow)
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
  - *Portfolio timeline*. One line per project, thin for the time it has run and bold for what is planned ahead, up to its end date or its last open milestone or todo. Paused projects are striped, and ideas are outlined. Milestones are rings in the project's color with their titles on flags, filled once reached and red when late, with the icon of their output inside. Todos are dots. Rows sort by their next item, which each label shows. Zoom with the 1M to All buttons, Ctrl + scroll or a pinch, and pan by dragging or scrolling sideways. The strip at the bottom shows all dates. A Color menu colors projects by any tag group, with one stacked stripe per tag. A group whose tags carry no colors takes a nine-color view palette. Clicking a tag in the legend brings its projects forward. Lanes follow a tag group or the status.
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

Open http://localhost:5173. On localhost, `DEV_USER_EMAIL` stands in for Access. Settings > Local development switches the session between the two seeded users (Alex and Sam) to test sharing. The Worker ignores `DEV_USER_EMAIL` on any other hostname.

`npm run db:seed:local` loads the two dev users and dated sample projects with milestones and todos (`seed/`). `npm run db:reset:local` wipes the local database and reloads them (stop the dev server first). `npm run typecheck` checks the app, the Worker and the Vite config.

The tracked `wrangler.jsonc` holds example settings, which local development uses as they are.

## Deploy your own

The code holds no deployment's settings. Each deployment keeps them as Actions variables in its own GitHub repository, and the deploy workflow fills them into `wrangler.jsonc` with `scripts/configure.mjs`. Every push to `main` typechecks, builds, applies new migrations to the remote database and deploys the Worker, and a failed step stops the run before anything reaches Cloudflare. A fork deploys to its own Cloudflare account with its own variables, and GitHub's **Sync fork** brings in later changes without conflicts.

You need a Cloudflare account and a domain on Cloudflare DNS. In the steps, `organizer.example.com` stands for your hostname.

1. Create the database and note the printed `database_id`.
   ```bash
   npx wrangler login
   ```
   ```bash
   npx wrangler d1 create meta-organizer
   ```
2. Pick the hostname, a subdomain of a zone in your account. The deploy creates its DNS record.
3. Protect it with Cloudflare Access (Zero Trust > Access > Applications).
   - Add a self-hosted application for the hostname, with an Allow policy listing the email of each person. One-time PIN login works without any identity provider.
   - Note its **Application Audience (AUD) tag** and your team domain, such as `yourteam.cloudflareaccess.com`.
   - Add a second self-hosted application with the paths `organizer.example.com/cal/*`, `organizer.example.com/mcp`, `organizer.example.com/oauth/*` and `organizer.example.com/.well-known/*`, and a **Bypass** policy. Calendar apps and MCP clients arrive without a browser session. The 64-character token in a feed URL guards the calendar, and the Worker's OAuth server guards the connector.
4. Set up email. Enable Email Routing on the domain and add each person as a verified destination address. The sender address (`MAIL_FROM`) is an address on that domain.
5. Create the deploy token. In the Cloudflare dashboard, open My Profile > API Tokens > Create Token, start from the **Edit Cloudflare Workers** template, add **Account > D1 > Edit** and **Zone > DNS > Edit**, and limit it to your account and zone. Store it in the repository.
   ```bash
   gh secret set CLOUDFLARE_API_TOKEN
   ```
6. Store the settings as Actions variables, in the repository's Settings > Secrets and variables > Actions > Variables, or with `gh variable set NAME --body VALUE`.

   | Variable | Value |
   |---|---|
   | `CLOUDFLARE_ACCOUNT_ID` | Your account id, shown by `npx wrangler whoami` |
   | `ORGANIZER_DOMAIN` | The hostname, such as `organizer.example.com` |
   | `D1_DATABASE_ID` | The `database_id` from step 1 |
   | `ACCESS_TEAM_DOMAIN` | The team domain from step 3 |
   | `ACCESS_AUD` | The AUD tag from step 3 |
   | `MAIL_FROM` | The sender address from step 4 |
   | `KV_NAMESPACE_ID` | Optional. The first deploy creates the connector's namespace and prints its id. Set it then, so later deploys keep the same one |
   | `ACCESS_CLIENT_ID` | Optional, for the Claude connector (MCP connector for Claude > Setup) |

7. Deploy by pushing to `main`, or run the **Deploy** workflow from the Actions tab. A fork enables Actions in its Actions tab first.
8. Each person signs in once, which creates their user. After that, the owner shares a project from its People card.
9. Optionally add a second lock inside the Worker. In the dashboard, open Workers & Pages > meta-organizer > Settings > Variables and secrets, and add the secret `ALLOWED_EMAILS` with the emails separated by commas. Without it, Access alone decides who gets in.

Adding a person later happens in the Cloudflare dashboard: their email goes into the Access policies (the app's and the connector's), into `ALLOWED_EMAILS` when it is set, and into Email Routing's destination addresses.

`npm run deploy` and `npm run db:migrate` stop while `wrangler.jsonc` holds the example settings, so a deploy from a computer never sends them over a live app. To see what the workflow will deploy, set the variables in your shell and write the filled config to a file.
```bash
node scripts/configure.mjs --out wrangler.filled.json
```

Schema changes go in a new numbered file in `migrations/`. The deploy workflow applies it before the deploy that depends on it.

## Reminders and calendar

- A reminder fires at an exact time and emails only the person who set it. The bell on a todo, milestone or project offers presets (morning of, day before, week before) and a custom time.
- The daily digest goes out at each person's chosen hour in their time zone. It lists late items and the next seven days (todos assigned to them or unassigned, plus milestones) and skips days with nothing due.
- Settings > Calendar feed creates a private `.ics` link for Google, Apple or Outlook Calendar. It carries milestones and open dated todos as all-day events. Rotating the link breaks the old one.
- Calendar apps show, hide and color whole calendars, so the feed splits into one calendar per tag of the color group and kind. `?kind=milestones` or `?kind=todos` keeps one kind, and `?category=<tag id>` keeps the projects whose color comes from that tag (`?category=none` keeps projects without one). Each calendar keeps its category's hue, at the darkest palette step for milestones and the lightest for todos, so hue reads as category and brightness as kind. Projects without a category and the All projects calendars are gray at the same two steps. The Settings card lists every combination with an add button for Google or Apple, or a copy button, and the hex code of each calendar. The feed carries the color as `X-APPLE-CALENDAR-COLOR`, which Apple Calendar can take on subscription. Google and Outlook need the hex code entered by hand once per calendar.
- Event titles start with an emoji for the kind (🏁 milestone, ✅ done milestone, 📌 todo), then the emoji of the project's category icon and the project name, as in `🏁🔬 Field study · Submit paper`. Each category's icon is set on the Tags page, and `shared/calendar.ts` maps every tag icon to its emoji. Each event's description holds the link to its project page, since Google Calendar hides the feed's URL field. The feed is read-only, so dates change in the organizer and reach the calendar at its next refresh.

## MCP connector for Claude

`/mcp` is an MCP server, so Claude can read and change the organizer during a conversation and combine it with other connectors, such as Google Drive, and with local files, such as an Obsidian vault. The tools are `list_projects`, `get_project`, `search`, `upcoming`, `list_tags`, `create_project`, `update_project`, `create_milestone`, `update_milestone`, `create_todo`, `update_todo`, `recent_changes` and `undo_change` (`worker/mcp.ts`). Tools take a project by id or title, and every result carries the project's page URL. Each tool calls the REST routes of `worker/api.ts` as the signed-in person, so the connector sees and edits exactly what that person sees and edits in the app.

Sign-in uses OAuth 2.1. `@cloudflare/workers-oauth-provider` wraps the Worker. It serves discovery (`/.well-known/...`), client registration (`/oauth/register`) and tokens (`/oauth/token`), and it checks the bearer token on `/mcp`. `/oauth/authorize` shows a consent page that names the client and where its access goes. Approving sends the browser to an Access for SaaS application, and `/oauth/callback` (`worker/oauth.ts`) verifies the Access identity, checks `ALLOWED_EMAILS` and issues the grant for that person. Access tokens last one hour and refresh tokens 30 days.

### Setup

1. Create the Access for SaaS application (Zero Trust > Access controls > Applications > Create new application > SaaS application).
   - Name it, for example "Organizer connector", choose **OIDC** and add the application.
   - Redirect URL: `https://organizer.example.com/oauth/callback`, with your hostname.
   - Copy the **Client ID** and **Client secret**.
   - Policy: Allow, with the email of each person. Identity provider: One-time PIN.
2. Store the Client ID as the `ACCESS_CLIENT_ID` Actions variable (it is public), and the Client secret as a Worker secret, either in the dashboard (Workers & Pages > meta-organizer > Settings > Variables and secrets, type Secret) or from the command line.
   ```bash
   npx wrangler secret put ACCESS_CLIENT_SECRET
   ```
3. Deploy. The bypass application from Deploy your own (step 3) already lets MCP clients reach `/mcp`, `/oauth/*` and `/.well-known/*`.
4. Check that the discovery document answers with JSON, which shows the bypass works.
   ```bash
   curl https://organizer.example.com/.well-known/oauth-authorization-server
   ```

### Connecting Claude

- **Claude apps and Claude Code.** On claude.ai, open Settings > Connectors > Add custom connector and enter `https://organizer.example.com/mcp`, with your hostname. Connecting opens the consent page, then the Access PIN login. Connectors on a Claude account also reach the Claude desktop and mobile apps and Claude Code sessions signed in to that account.
- **Claude Code alone.** Add the server, then sign in from `/mcp` inside `claude`.
  ```bash
  claude mcp add --transport http organizer https://organizer.example.com/mcp
  ```
- Each person connects the same way with their own Claude account and sees only their own projects.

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
seed/          dev users and dated sample projects
scripts/       tag palette generator, deploy settings filler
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

## License

MIT, see `LICENSE`.
