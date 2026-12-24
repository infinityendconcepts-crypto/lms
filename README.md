# Nkanyezi LMS

A math-native, multi-tenant learning platform for schools and independent teachers. Nkanyezi
combines LaTeX lessons, math-aware assessment and grading, attendance, a gradebook, billing, and
an explainable AI success benchmark.

## Quick start

```bash
npm install
cp .env.example .env        # then edit AUTH_SECRET and AI_SECRET
npx prisma db push
npm run db:seed
npm run dev
```

Open <http://localhost:3000>.

### Demo accounts

All demo users share the password `Password123!` and sign in directly without an OTP email code.
All other accounts still complete the emailed one-time code; platform admins land on `/admin`.

| Role | Email |
| --- | --- |
| Platform admin | `admin@nkanyezi.dev` |
| School owner | `owner@northfield.edu` |
| Teacher | `teacher@northfield.edu` |
| Student | `student@northfield.edu` |
| Prospective learner (no enrolment) | `ethan@northfield.edu` |
| Solo teacher | `maya@studiomath.io` |

Demo invite links: `/join/northfield-demo-invite` and `/join/studio-demo-invite`.

### OCR lesson import

OCR is an option on the **Text** block type in the lesson editor: click the **OCR** badge on the
Text palette card, or choose **OCR / import text** in a Text block's toolbar. It can read a scanned
PDF or image (PNG, JPG, WebP, BMP, GIF, TIFF; up to 12 MB, first 8 pages of a PDF), reuse an
existing lesson/course attachment, or load a `.txt` / `.md` text file. Extracted text can be
reviewed before it replaces or appends to the Text block, or inserted as new blocks. Recognised
equations are converted to LaTeX (`$…$` inline, `$$…$$` displayed or separate Mathematics blocks),
including powers, roots, fractions, Greek symbols and chemical formulas. Image scans can also be
added as a gallery block. English OCR runs on the server with `tesseract.js` and bundled language
data; PDF page rendering additionally requires `poppler-utils` (`pdftoppm`) on the server
(`sudo apt-get install -y poppler-utils` on Ubuntu). The extracted text also feeds AI content
drafts when a scan is attached to a lesson.

### Workspace logos

Workspace admins can upload a logo under **Settings → Workspace**, and platform admins can do the
same from each workspace's **Workspace & subscription details** panel. PNG, JPG, WEBP, GIF, AVIF
and SVG images up to 5 MB are supported. Logos appear in the dashboard, invitation pages and the
workspace switcher, and can be removed at any time.

## What is included

- **Multi-tenant workspaces** — schools and solo teachers, tenant switching, roles
  (owner / admin / teacher / student), invitations, seat limits and per-workspace logos.
- **Courses & lessons** — Markdown lessons with LaTeX, attachments, publishing, learner progress.
- **Assessments** — multiple choice, multi-select, numeric, true/false, short text, long answer,
  matching and multi-part case questions; auto-grading plus a manual grading queue. Quizzes are
  restricted to closed question types, including case-study subquestions.
- **Placement pre-assessments** — closed-question diagnostics that prospective learners can take
  before enrolling; results feed the qualification decision.
- **Course organogram** — ordered structure layers showing how a course moves from foundations to
  application, with lessons and assessments assigned to each stage.
- **Course plan** — Kanban board and Gantt timeline for delivery tasks, with met / in progress /
  not-yet-done states, owners, stages, priorities and dates.
- **Course budget & expenses** — per-course budget, category, vendor, date and notes with spend and
  remaining-balance reporting.
- **Coding pads** — browser labs for HTML/CSS/JS with sandboxed previews, drafts, submissions and
  teacher review. Other languages are saved for review.
- **Learner profiles** — identity, contact, next of kin, custom fields and prior qualifications.
- **AI qualification checks** — explainable readiness decisions using placement results, grades,
  attendance, qualifications and profile completeness, optionally refined by a hosted model.
- **Gradebook & results** — per-course and per-learner results, CSV exports, attempt history.
- **Workspace reporting** — enrollment, assessment, attendance, lesson-completion and success-outlook
  overviews with course, learner and attempt CSV exports.
- **Attendance register** — one register per course per day, present / late / absent / excused,
  notes, CSV export and term summaries.
- **Billing & plans** — Starter, Growth and Scale plans, configurable monthly/quarterly/annual
  intervals, trials, usage limits, recorded invoices and a payment-confirmation workflow.
- **Platform finance** — invoice register, subscription renewals, payment history and revenue
  overview, with invoice actions redirecting to `/admin/finance`.
- **Marketing CRM** — contacts, workspace-owner import, CSV import/export, saved segments, reusable
  templates, email/SMS/WhatsApp campaigns, scheduling, open/click tracking and unsubscribe handling.
- **Platform admin** — dedicated pages for workspaces, finance, CRM, plans/promotions, people,
  email outbox, logs and support, plus workspace details, subscriptions, trials, cancellation and
  suspension.
- **Support desk** — workspace users open tickets and get email/in-app replies; super admins triage,
  assign, reply and leave internal notes from the platform support desk.
- **AI success benchmark** — estimates how likely each learner is to stay on track from
  attendance, excuses, task grades, submission habits, lesson progress and engagement.

## AI success benchmark

Open **Success insights** in the sidebar.

1. Choose a cohort (all learners or one course).
2. Choose a model.
3. Run the benchmark.

Every run is stored with per-learner snapshots, so estimates are auditable and comparable over
time. Each estimate includes a 0–100 likelihood, a risk band, confidence, the signals that drove
it, and practical recommendations for the teacher.

### Local model (always available)

The built-in deterministic model needs **no API key and no network access**. It combines:

| Signal | Weight |
| --- | --- |
| Task grades | 34% |
| Attendance (present + late; excused handled separately) | 26% |
| Assessment completion | 14% |
| Lesson completion | 10% |
| Engagement recency | 9% |
| Grade trend | 5% |

Overdue assessments, late submissions, absence streaks and high excused-absence shares apply
modest behavioural penalties. The output is calibrated to risk bands:

- **On track** — 75 and above
- **Watch** — 60–74
- **At risk** — 40–59
- **Critical** — below 40

### Hosted models (optional)

Admins can add providers in **Settings → AI models**. Keys are encrypted with AES-256-GCM using
`AI_SECRET` (falling back to `AUTH_SECRET`) and masked in the UI. Supported providers:

- OpenAI
- Anthropic
- Google Gemini
- Groq
- OpenRouter
- Mistral
- Together AI
- DeepSeek
- xAI (Grok)
- Ollama (local, no key)
- Any OpenAI-compatible endpoint (`AI_BASE_URL` + `AI_MODEL`)

You can also configure providers entirely through environment variables; see `.env.example`.
Providers set in `.env` appear automatically in the benchmark model menu.

If a hosted model fails, Nkanyezi records the error and falls back to the local model, so a run
always completes. Health checks and last-error details are shown on the AI models tab.

### Privacy

Hosted models receive a learner ID, first name, course titles and numeric learning signals only.
Email addresses, free-text answers and teacher notes are never sent. The local model runs on your
server and shares nothing.

The benchmark is a decision-support tool. It is not a grade, a diagnosis or an automatic decision
about a learner.

## Video meetings (Zoom & Microsoft Teams)

Workspace admins add provider credentials under **Settings → Meetings**. Teachers can then open
**Meetings** in the workspace sidebar to create real Zoom or Microsoft Teams meetings, see their
join/host links and attach a meeting to a lesson. When a meeting is attached to a lesson, that
lesson's meeting URL is updated so learners join from their course page. Removing the meeting
clears the lesson link and cancels the provider meeting where possible.

- **Zoom** — create a Server-to-Server OAuth app with meeting write scopes. Store its account ID,
  client ID, client secret and an optional host user ID (`me` uses the account owner).
- **Microsoft Teams** — register an Entra app with the `OnlineMeetings.ReadWrite.All` application
  permission, grant admin consent and create an application access policy for the organiser. Store
  the directory tenant ID, application ID, client secret and the organiser's user object ID or UPN.

Secrets are encrypted with AES-256-GCM, shown only as a masked hint and decrypted only for an API
call. **Test connection** verifies credentials without creating a meeting. Meeting times are entered
in UTC.

## Course structure, budget and coding pads

Open a course from **Courses** and use the tabs:

- **Structure** is the organogram. Stages run top to bottom; use the arrows to reorder layers and
  the assignment controls to move lessons or assessments between them. Removing a stage leaves its
  content unassigned rather than deleting it.
- **Course plan** holds delivery tasks. The Kanban board has **Not yet done**, **In progress** and
  **Met** columns — drag a card or use its status control. The Gantt view places each task on a
  start-to-due timeline with a today marker. Tasks can link to a stage, an assignee, a priority and
  a description.
- **Budget** shows the course budget, spend, remaining balance and every expense. Add costs in the
  same tab; set or change the budget under **Settings**.
- **Coding pads** are course-scoped labs. HTML, CSS and JavaScript run in a sandboxed iframe;
  other languages are stored for teacher review. Learners save drafts or submit work, and teachers
  score and comment on submissions in the same tab.

Quizzes (`type = QUIZ`) cannot use open-ended questions. The **Open ended** type is hidden in the
question builder and rejected by the server for both top-level and nested case-study questions. Use
an **Exam** or **Assignment** when a written response is required.

## Workspace reporting

Open **Reporting** in the sidebar. It covers the whole workspace or a single course:

- Learner, assessment and attendance totals, average scores and lesson completion.
- Segmented charts for assessment outcomes, attendance mix and explainable success-outlook bands.
- Course performance and learner outcome tables, with links into course details, profiles and
  individual success insights.
- CSV exports for courses, learners and attempts. Each export uses the same course scope as the page.

The success-outlook chart reuses the local explainable benchmark, so it works with no API key.

## Platform admin workspaces

Sign in with the one-click **Platform admin** demo button and open `/admin/dashboard`. The platform
admin area has a persistent side menu; `/admin` redirects to the overview.

- **Overview** (`/admin/dashboard`) shows workspace, people, learning and revenue metrics, plan mix,
  workspace owners, open support tickets and current operational warnings.
- **Support desk** (`/admin/support`) lists tickets from every workspace with status filters,
  assignment, priority, public replies, internal admin notes and requester notifications.
- **Logs** (`/admin/logs`) combines persisted errors/warnings, audit events, email activity and
  workspace health alerts, with level/source filters and search.
- **Workspaces** (`/admin/workspaces`) creates workspaces, edits details and subscriptions, extends
  trials and suspends/restores access.
- **Payments & billing** (`/admin/billing`) uses tabs for gateway/default settings and payment-request
  confirmation. Invoice management lives in `/admin/finance`, and `/admin/billing?tab=invoices`
  redirects there. Invoices can be created, edited, deleted and marked paid, unpaid or void.
- **Finance** (`/admin/finance`) is the invoice and revenue hub: overview metrics, subscriptions,
  payment history, renewals and the invoice manager.
- **CRM & marketing** (`/admin/crm`) holds contacts, campaigns, templates and saved segments. Contacts
  can be created manually, imported from CSV, exported back to CSV, bulk-edited or synced from
  workspace owners. Campaigns can be drafted, tested, sent immediately, scheduled, retried, canceled
  or duplicated.
- **Plans & promotions** (`/admin/plans`) manages the shared plan catalogue: add, edit, hide and
  delete plans, set prices/limits/features, billing intervals and the featured plan, and manage promo
  codes and the site ribbon.
- **Team & roles** (`/admin/team`) replaces the old People page. It assigns platform roles, manages a
  permission catalogue with role CRUD, and schedules time-based cover when someone is off or on leave.
  `/admin/people` redirects here.
- **Settings** (`/admin/settings`) stores platform-wide SMTP delivery, SMS providers (Twilio,
  Africa's Talking or a custom endpoint) and WhatsApp providers (Meta Cloud API or Twilio). Passwords
  and tokens are encrypted with `AI_SECRET`/`AUTH_SECRET` and are never shown again.
- **Email outbox** (`/admin/outbox`) inspects the most recent messages.

Plans are database-backed and are the single source for signup, workspace billing and platform
workspace management. The protected **Starter** plan cannot be deleted; deleting another plan moves
its workspaces to Starter and clears their saved effective price while keeping payment history.
Plan-scoped promo codes are paused and unscoped when their plan is deleted, so an admin must review
them before they can apply to any plan again.

Workspace users get **Support** in the dashboard sidebar (`/dashboard/support`) where they can open
requests, reply, close/reopen them and see platform responses. New tickets email everyone with
support permission;
public admin replies create an in-app notification and email the requester. Internal notes stay
inside the support desk.

Platform access is permission-based: super admins keep full access, while roles such as Billing
manager, Support lead, Operations and Auditor grant only the areas they need. Permission checks run
inside every Server Action as well as on pages. Time-boxed delegations add a role to a stand-in only
while the cover window is active, so leave cover expires automatically. All admin mutations are
audited. Operational errors and warnings are persisted to `SystemLog` so they can be reviewed after
the fact.

## Marketing campaigns and channel dispatch

Platform admins with `platform.crm.manage` open `/admin/crm`. Contacts store stage, source, tags and
per-channel marketing consent. CSV imports are deduplicated by email or phone and only overwrite the
columns a file actually supplies, so partial re-imports do not blank out existing details.

Campaigns can target all contacts, a tag, a stage, a workspace or a saved segment. Email campaigns
use the configured SMTP transport and add open tracking, click tracking and an unsubscribe footer.
SMS and WhatsApp campaigns use the providers saved under **Settings → SMS / WhatsApp**, and every
send is recorded in the delivery log. Test sends use sample merge values without creating recipient
rows.

Draft campaigns can be sent immediately, scheduled for later or duplicated. Recipients are prepared
once and dispatched in batches, so a large campaign does not block the admin request. Scheduled and
in-progress campaigns are processed by `GET`/`POST /api/crm/dispatch`; protect it with
`CRM_CRON_SECRET` and call it from cron every few minutes:

```bash
*/5 * * * * curl -fsS -H "Authorization: Bearer $CRM_CRON_SECRET" https://example.com/api/crm/dispatch >/dev/null
```

Tracking pixels, click redirects and unsubscribe pages live under `/api/crm/track/*` and
`/unsubscribe/[token]` and do not require a login. Set `APP_URL` to the public site URL so those
links resolve correctly. Unsubscribing from one channel turns off all marketing consent for the
contact; essential account and billing email is unaffected.

## Payment confirmation workflow

Workspace owners choose a plan, billing interval and one of the enabled gateways on
`/dashboard/billing`. Prices multiply the catalogue's monthly price by the interval. This creates a
`Payment` record with a unique invoice number and moves the subscription to **Pending payment**;
the payment link, bank details and gateway instructions come from the platform configuration. No
money is charged automatically.

When the money arrives, a user with billing permission confirms the payment in `/admin/billing`. That activates the
subscription for one full interval, clears the trial and notifies the workspace owners by email and
in-app notification. Rejecting the payment marks the subscription past due. Both paths are audited
and visible in the admin logs; workspace owners can add a note or cancel the request from their
billing page.

Gateway secrets are encrypted at rest with `AI_SECRET`/`AUTH_SECRET` and never rendered again after
saving. In-app outbox entries are created for every billing message, so the full flow is testable
without SMTP credentials.

## Learner profiles and qualification checks

Open **Learners** and select a learner to see their profile. The page has four tabs:

1. **Profile** — learner ID, legal name, date of birth, contact details, address, next of kin,
   emergency notes, internal notes and an expandable list of custom fields.
2. **Qualifications** — certificates, transcripts and prior study.
3. **Qualification checks** — choose a course and model, then run a persisted readiness decision.
   The local result is always produced and includes an overall score, confidence and explainable
   reasons. A hosted provider can refine the narrative but stays close to the local score.
4. **Pre-assessments** — every published placement assessment for this workspace, with a copyable
   learner link. Placement attempts work without enrolment.

Course settings include **Entry requirements** and a **Minimum entry score (%)** used by the
qualification scorer. The seeded prospective learner `ethan@northfield.edu` has a placement attempt
but no course enrolment, so the whole pre-enrolment path can be inspected.

## Useful scripts

```bash
npm run dev        # development server
npm run build      # production build
npm run start      # production server
npm run lint       # ESLint
npm run db:push    # apply Prisma schema
npm run db:seed    # reset and seed demo data
npm run db:studio  # Prisma Studio
```

## Production notes

- The datasource uses PostgreSQL for both local development and production.
  All IDs and enums are string-based.
- Set strong `AUTH_SECRET` and `AI_SECRET` values.
- Configure a transactional email provider in Platform admin → Settings, with `SMTP_*` env vars as
  a fallback, or per workspace under Settings → Email delivery. Resolution order is workspace SMTP,
  platform SMTP, environment SMTP, then the in-app outbox. Workspace settings can override the
  transport while inheriting platform credentials.
- Uploaded files live under `storage/uploads` by default. Use object storage and a CDN in
  production.
