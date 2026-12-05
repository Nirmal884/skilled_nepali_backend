# Skilled Nepali backend

The API behind the Skilled Nepali (Kaamdaar) web site and the admin CMS. It is built on:

- Express 5
- Prisma 7 with PostgreSQL, through the `pg` adapter
- Socket.IO, for chat and live in-app notifications
- Razorpay, for subscriptions
- AWS S3, for uploads
- Gemini, for the AI helpers

## Run it

```bash
npm install
# create .env first (see "Environment variables")
node_modules/.bin/prisma migrate deploy
npm run seed           # optional: base data
npm run dev            # nodemon; `npm start` in production
```

The server reads `.env` itself (`process.loadEnvFile`), in `src/server.js` and `prisma.config.mjs`.

## Folder layout

```
src/
  server.js        Starts the HTTP server and the cron jobs.
  app.js           Express app: CORS, body parsing, route mounting.
  socket.js        Socket.IO: socket sign-in, chat events (join_chat, send_message, typing).
                   Each socket joins a room named after its user id.
  realtime.js      Holds the Socket.IO server so services can push events to users.
  config/          Database client (db.js), JWT secret, Razorpay client.
  routes/
    v1/            All API routes, served at /api/v1, one file per area (jobs.js, profiles.js, ...).
    webhooks.js    Razorpay webhooks. These need the raw request body, so they are mounted before express.json().
  middleware/      auth (authenticate, authorize), approval (requireApproved),
                   subscription (plan features and posting limits), rate limits, multer uploads.
  controllers/     Read the request and send the response. No database code.
  services/        Business rules: checks, transactions, emails, uploads.
  models/          Prisma queries only.
  jobs/            Cron jobs (job expiry, expired-token cleanup). They are started by utils/scheduler.js.
  emails/          Email layout (layout.js) and every email's content (templates.js).
  utils/           Shared helpers (course seats, feature matrix, S3 upload, scheduler).
  data/            Static data (country list).
prisma/
  schema.prisma    The database schema.
  migrations/      Migrations. Apply them with `prisma migrate deploy`.
```

## How a request flows

A request passes through these layers in order:

1. **Route** (`routes/`): the path, plus guards such as `authenticate`, `authorize('ADMIN')`, `requireApproved` and `checkPostingLimit('job')`.
2. **Controller** (`controllers/x.controller.js`): reads params and body, calls the service, and maps errors to status codes.
3. **Service** (`services/x.service.js`): enforces the rules and throws errors that carry a `statusCode` (404, 409 and so on).
4. **Model** (`models/x.model.js`): runs the Prisma queries.

Files are named after one thing, in the singular: `job.controller.js`, `job.service.js` and `job.model.js`.

Some conventions:

- The signed-in user's id always comes from `req.user`, never from the body.
- A resource the caller may not see returns 404, not 403, so ids cannot be probed.
- Deletes are soft: they set `deletedAt`, and queries filter on `deletedAt: null`.

## API routes

All routes are served at `/api/v1`, from the files in `src/routes/v1/`.

There is only one version. The CMS and the web site are the only clients, and they deploy
together with the backend. So routes are renamed in place, not copied to a new version:
change the route and its CMS and web callers in the same release. Add an `/api/v2` only once
there are clients you cannot update at the same time, such as a mobile app or a partner.

Two naming styles exist side by side:

- **Older routes** are named after actions: `POST /create-job`, `GET /get-plans`.
- **Newer routes** use resource names. New and renamed routes should follow this style:
  - Plural nouns, with ids in the path: `/job-applications/:id/status`, `/me/experiences/:itemId`.
  - The HTTP method carries the meaning: GET reads, POST creates, PATCH changes, DELETE removes.

Routes already in the newer style:

| Area | Routes |
| --- | --- |
| Current user | `GET /me` |
| Profiles | `/me/...` and `/users/:userId/...`:<br>`profile` (GET, PATCH)<br>`experiences`, `educations`, `certifications` (POST, PATCH `/:itemId`, DELETE `/:itemId`)<br>`logo` (PUT)<br>`resume` (PUT, DELETE)<br>`business-document` (POST) |
| Job applications | `GET /job-applications`<br>`GET /job-applications/export`<br>`PATCH /job-applications/:id/status` |
| Job deletion requests | `POST /jobs/:id/deletion-request`<br>`DELETE /jobs/:id/deletion-request` |
| Skills | `GET /skills/by-name/:skillName`<br>`PATCH /skills/:id` (admin)<br>`DELETE /skills/:id` (admin) |
| Applicant types (admin) | `GET /applicant-types`<br>`POST /applicant-types`<br>`PATCH /applicant-types/:id`<br>`DELETE /applicant-types/:id` |
| Admin | `GET /admin/users/export` |
| Notifications (signed-in user) | `GET /notifications?page&limit&unread=true`<br>`GET /notifications/unread-count`<br>`PATCH /notifications/:id/read`<br>`POST /notifications/read-all`<br>`DELETE /notifications/:id` |
| Announcements (admin) | `GET /announcements`<br>`POST /announcements` `{ title, body, roles }` |
| Profile requests, chat, tickets, medical and orientation centres | Already resource-style (`/tickets/:id`, `/chat/rooms`, ...). |

## In-app notifications

The bell in the CMS and web headers shows rows from the `notifications` table, one row per user.

- **What sends one:** `src/services/notificationEvents.js`, one function per event (job approved,
  application status changed, new ticket, payment failed, ...). Services call it after their change
  is saved. A notification that fails is logged and never fails the action.
- **Live delivery:** after saving, `notification.service.js` pushes `notification:new` to the user's
  Socket.IO room. Reading pushes `notification:read`, so other open tabs update their badge.
  A user who is offline sees the notification on their next visit.
- **Links** are CMS paths (`/my-applications`). The web site opens them in the CMS.
- **Announcements:** an admin sends a title and message to one or more roles (jobseekers,
  employers, training centres). It creates one notification for every active user in those roles.
- **Adding an event:** add a function to `notificationEvents.js` that calls `notifyUsers` or
  `notifyAdmins`, and call it from the service after the change. Give it a new `type`; the CMS and
  web pick the icon and colour from words in the type (CMS: `src/components/NotificationIcon.jsx`;
  web: `src/components/layout/NotificationBell.jsx`).

## Environment variables

| Variable | Used for |
| --- | --- |
| `PORT` | HTTP port. |
| `NODE_ENV` | `production` turns on secure cookies. |
| `DATABASE_URL` | Postgres connection string. |
| `JWT_ACCESS_SECRET` | Signs access tokens. `JWT_SECRET` is the fallback. Required. |
| `JWT_RESET_SECRET` | Signs password-reset tokens. `JWT_SECRET` is the fallback. |
| `PAYMENT_GATEWAY_KEY_ID` | Razorpay key id. |
| `PAYMENT_GATEWAY_KEY_SECRET` | Razorpay key secret. |
| `RAZORPAY_WEBHOOK_SECRET` | Verifies Razorpay webhook signatures. |
| `AWS_REGION` | Uploads to S3. |
| `AWS_ACCESS_KEY_ID` | Uploads to S3. |
| `AWS_SECRET_ACCESS_KEY` | Uploads to S3. |
| `AWS_S3_BUCKET_NAME` | Uploads to S3. |
| `CLOUDFRONT_DOMAIN` | Public URL of uploaded files. |
| `EMAIL_USER` | Account that sends email. |
| `EMAIL_USER_PASS` | Password for the sending account. |
| `ADMIN_EMAIL` | Receives admin notifications. |
| `SUPPORT_EMAIL` | Shown in email footers as the contact address. `EMAIL_USER` is the fallback. |
| `EMAIL_LOGO_URL` | Logo shown at the top of emails. Defaults to `kamdaar_f.png` on the web site (`CLIENT_URL`). |
| `CLIENT_URL` or `FRONTEND_URL` | Web site URL, for links in emails, including the email confirmation link. |
| `CMS_URL` or `ADMIN_URL` | CMS URL, for links in emails. |
| `GEMINI_API_KEY` | AI helpers. `TRANSLATION_API_KEY` is the fallback. |
| `GEMINI_MODEL` | Which Gemini model the AI helpers call. |
| `TRANSLATION_API_KEY` | Voice-to-text and translation. |

The allowed browser origins (CORS and Socket.IO) are in `ALLOWED_ORIGINS` in `src/app.js`.

## Database changes

1. Edit `prisma/schema.prisma`.
2. Create the migration:

   ```bash
   node_modules/.bin/prisma migrate dev --name what_changed
   ```

3. On servers, apply migrations with:

   ```bash
   node_modules/.bin/prisma migrate deploy
   ```

Use the project's own `node_modules/.bin/prisma`. `npx` can pick up a different Prisma version.

## Deploying

Deploy the backend before, or together with, the CMS and the web site.
They call routes that only exist in this version.
