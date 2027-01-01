# HelpDesk: AI-powered customer support ticketing

Customers raise and track tickets. Support agents triage, reply to and resolve them.

## Stack and why
| Part | Choice | Reason |
|---|---|---|
| Frontend | React + Vite, React Router, plain CSS | Small bundle, no UI framework to learn |
| API | Node + Express 5 | Async errors reach one error handler |
| Database | MongoDB + Mongoose | Ticket and its history live in one document, so they update atomically |
| Auth | JWT in an httpOnly, SameSite=Strict cookie; bcrypt | Scripts cannot read the token |
| Validation | Zod | Every request body and AI response is checked |
| AI | Gemini, with Groq as fallback | Server-side only; provider-independent |
| Email | Brevo HTTP API | Works from serverless functions |
| Hosting | One Vercel project | Frontend and API on the same origin, no CORS |

## Prerequisites
Node 20.19+ or 22.12+. For real persistence, a MongoDB database (Atlas free tier works).

## Quick demo (no database, no keys)
```bash
npm install
npm run build
npm run dev:memory      # http://localhost:4000
```
The first run downloads a MongoDB binary. Data is lost when you stop it.
Demo accounts, password `demo-pass-123` (local demo only):
`neha@example.com`, `kabir@example.com` (customers), `ravi@example.com`, `meera@example.com` (agents), `admin@example.com`.

The sign-in page has one-click **Customer**, **Agent** and **Admin** buttons, and the account menu at the top right switches between all five accounts, without a password. This mock login is for demonstration only.

## Full setup
```bash
npm install
cp .env.example .env          # fill in the values
npm run seed -- --reset       # WARNING: wipes users and tickets, then adds demo data
npm run dev                   # http://localhost:5173
npm test
```

| Variable | Required | Purpose |
|---|---|---|
| MONGODB_URI | yes | Database connection |
| JWT_SECRET | yes | 32+ random characters |
| SEED_PASSWORD | for seeding | Password of all seeded accounts |
| DEMO_SWITCH | no | For demonstration only. `true` adds one-click mock sign-in as customer, agent or admin on the sign-in page, and switching between seeded accounts, without a password. Local requests only; ignored in production and on Vercel |
| DEMO_PUBLIC | no | For deployed demo sites. `true` lets any visitor sign in as the seeded customer (`neha@example.com`) without a password. `all` adds the agents and admin, so any visitor can read and change every ticket: use it only with a database that holds nothing but demo data. Visitors share these accounts |
| GEMINI_API_KEY / GROQ_API_KEY | no | Enables AI (either one) |
| GEMINI_MODEL / GROQ_MODEL | no | Override the model |
| BREVO_API_KEY, EMAIL_FROM | no | Enables email (EMAIL_FROM must be a verified Brevo sender) |
| APP_URL | no | Link used in emails |

Database setup: none beyond the connection string. Collections and indexes are created automatically.

## Deploy to Vercel
1. Push the repo to GitHub and import it in Vercel.
2. Add the environment variables above. Set `APP_URL` to the deployed URL.
3. In Atlas, allow Vercel to connect (Network Access).
4. Seed once from your machine with the same `MONGODB_URI`. Use a strong `SEED_PASSWORD`.
5. Optional: set `DEMO_PUBLIC=true` for a one-click **Customer** demo login, or `all` for Customer, Agent and Admin, then redeploy.

## Roles and rules (`server/lib/workflow.js`)
| Action | Customer | Agent | Admin |
|---|---|---|---|
| Create ticket | yes | no | no |
| View tickets (list, detail, dashboard) | own only | assigned to them | all, including unassigned |
| Set priority | no (AI sets it first) | no | all |
| Reply, change status/category | reply; close own Resolved ticket | assigned to them | all |
| Delete ticket | own, any status | no | flagged only |
| Lock a chat to reply | no | no, read-only while locked | required before replying, except on their own tickets |
| Internal notes | never sees them | assigned to them | any ticket |
| Assign | no | release only | anyone on staff |
| Reopen a Closed ticket | no | no | yes |

Automation: a staff reply moves Open to In Progress. An admin who replies to an unassigned ticket becomes its assignee. A customer reply reopens a Resolved ticket.

## Ticket IDs and search
Every ticket has a permanent unique ID such as `HD-1001`. Search accepts an ID (`HD-1001`, `#1001`, `1001` or the start of one), words from the subject or description and, for staff, a customer name. Lists can also be filtered by status, priority, category and creation date, and sorted. Admins can filter by assignee.

## First-response deadlines
| Priority | First staff reply due within |
|---|---|
| Urgent | 4 hours |
| High | 8 hours |
| Medium | 24 hours |
| Low | 72 hours |

The clock runs around the clock from ticket creation and stops at the first staff reply; internal notes do not count. An admin changing the priority changes the deadline. Only staff see deadlines. Targets are set in `server/lib/sla.js`.

## New-ticket alerts and assignment
Admins are emailed about every new ticket (needs Brevo) and see the number of unassigned tickets on the dashboard and on the Unassigned tab. They can assign from the list, where each agent's open ticket count is shown.

## Admin replies and chat locking
An admin confirms before replying to a ticket. This locks it: the assigned agent can still read the chat, but cannot reply, add notes, change the ticket or release it. The server enforces this (423), not only the screen. The lock ends when an admin clicks **Finish and unlock** or **Remove lock** (any admin can, also for another admin's lock), when the ticket is reassigned or closed, or after 15 minutes without a reply or typing (`LOCK_MINUTES` in `server/lib/workflow.js`). Admin notes and ticket settings never need the lock, and customers are not affected or told.

## Dashboard
Shows overdue, waiting, unassigned (admins) and open tickets, the tickets where the customer is waiting for a reply, new tickets per day for the last 14 days, and open work by priority and person. Agents see only their own tickets. **Summarise** asks AI for a short overview, shared problems and what to do first, based on up to 25 waiting tickets. Only tickets that are really on the list are linked, and nothing is stored on the server.

## Home page
Signed-out visitors see one page (`client/src/pages/Landing.jsx`) that introduces the app and holds the form to sign in or create an account. Someone who opens another address gets the same page, and that address opens after signing in.

## Dark mode
The sun/moon button in the top bar and on the sign-in page switches between light and dark. The app starts in dark mode, and the choice is kept in the browser. All colours are variables at the top of `client/src/styles.css`.

## Notifications
Staff have a bell in the top bar with an unread count and a list, checked every 10 seconds, plus a short pop-up when something new arrives. Opening a ticket marks its notifications as read. They are removed after 30 days, and disappear for anyone who can no longer see the ticket.

- **Admins**: new tickets, flagged tickets, released tickets, and customer replies on unassigned tickets.
- **Whoever a ticket is assigned to**: assignment, customer replies, internal notes, changes made by someone else, and the chat being locked or unlocked.

## Flagged tickets
AI screens each new ticket. Abusive, spam or clearly unrelated ones go to a **Flagged** section that only admins see. Customers see "Under review" without the reason, and nobody can reply until it is reviewed. An admin can mark the ticket as normal and set its priority, or delete it. If nobody decides within 5 days (`FLAG_DAYS` in `server/lib/workflow.js`), MongoDB deletes it permanently through a TTL index. If AI is unavailable, nothing is flagged.

## Customer Help & Support page
Customers land on a help page with topics, recent tickets and common questions. Their tickets open in a chat layout: list on the left, conversation and status changes on the right, checked for new replies every 10 seconds. Topics are in `client/src/pages/Help.jsx` and the questions in `client/src/faqs.js`.

Starting a new ticket opens a support chat. AI answers from `faqs.js` and safe general tips only, then asks whether it solved the problem. If not, or if AI has no answer, they can raise a ticket with their question already filled in. They can also skip the AI. Questions are not stored unless a ticket is raised. A new ticket gets an automatic first reply, which does not count towards the response deadline.

## Architecture
```
React SPA ──/api──> Express (api/index.js on Vercel)
                      ├─ auth + role middleware
                      ├─ workflow rules
                      ├─ MongoDB
                      ├─ Gemini / Groq
                      └─ Brevo
```

## Data model
- **users**: name, email (unique), passwordHash, role
- **tickets**: number, customer, assignee, subject, description, category, priority, status, flag{reason, deleteAt}, lock{by, name, until}, history[{type, detail, actorName, actorRole, internal, at}], lastPublicActivityAt, version, timestamps
- **messages**: ticket, author, body, internal, timestamps
- **counters**: ticket number sequence

## Keeping internal data private
- Customer queries filter `internal: false` in the database.
- One serializer builds ticket responses and removes internal history, assignee and staff names in history.
- Customers get `lastPublicActivityAt`, so even the timing of internal notes is hidden.
- Other customers' tickets return 404. So do unassigned tickets and other agents' tickets, for agents.
- Emails carry no message text.

## AI safety
- Two automatic decisions: AI can flag a new ticket for admin review (see Flagged tickets), and it sets the first priority. The reason is kept in the internal history and an admin can change it. If AI is unavailable the priority is Medium, marked for review.
- Support chat answers go straight to the customer, labelled as AI. They are limited to the help articles by instruction, which reduces wrong answers but cannot rule them out.
- All other suggestions are labelled, editable and never applied or sent automatically.
- Reply drafts are built without internal notes. Ticket summaries (staff only) include them; the dashboard summary does not, and is sent no staff or customer names from accounts.
- Emails and long numbers are redacted before text is sent to the provider. This is pattern matching, so names and addresses still go through.
- Ticket text is passed as data with an instruction not to follow it. This reduces prompt injection but cannot rule it out, so admins should check the priority when assigning, and a human reviews every other suggestion.
- Output is validated against a schema; category and priority must be allowed values.

## AI tools used
Claude (Anthropic) generated the code, tests, screenshots and this README from the challenge brief.
*(Add your own review and changes here, plus any other tools you use.)*

## Known limitations and assumptions
- No email verification, password reset or staff management screen. Staff are created by the seed script.
- Rate limits are held in memory, so on serverless they apply per instance.
- A message and its history entry are two writes; a crash between them could leave a history entry without its message.
- Email is sent inside the request with a 5 second timeout; there is no retry queue.
- No attachments or auto-closing. New messages appear by polling in the customer chat only; staff pages need a reload.
- Only new tickets are screened, not later replies. The response clock still counts from creation while a ticket is flagged.
- Deadlines cover the first reply only, ignore business hours, and do not send an alert when missed.
- Agents cannot see each other's tickets; there are no teams, so an admin must assign every new ticket.
- Assumed: an "admin" role is a reasonable way to separate assignment powers from agents.
