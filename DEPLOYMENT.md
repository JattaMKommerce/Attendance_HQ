# Deploying JMK HRMS on Hostinger

## How the live site is deployed

**Push to `main` and it goes live in about a minute.** The server checks GitHub every minute
(hPanel cron job: `/bin/bash /home/u605028047/hrms-autodeploy.sh`, a copy of
`scripts/server-autodeploy.sh`). When `main` has a new commit it runs `scripts/server-deploy.sh`
from that commit: build, back up the database, switch the live site over, restart, check
`/api/health`, and put the previous version back if the check fails. A commit that fails is not
retried; push a fix. Log: `~/repos/hrms-autodeploy.log` on the server. The last 5 automatic backups
are kept in `~/backups/hrms-auto-<time>/`.

To deploy straight from this computer instead (for example to ship uncommitted work for a test),
run `scripts/deploy-live.sh`. It needs SSH access (port 65002, this computer's key is added in
hPanel > Advanced > SSH Access) and `frontend/.env.production` with
`VITE_API_URL=https://hrms.jattamkommerce.com/api`.

If the repository is made private, the server can no longer pull it: add a read-only deploy key
for the server on GitHub and switch `~/repos/hrms` to the SSH remote.

Live layout (a shared hosting account with other websites on it; touch only these two folders):

| Folder on the server | What it is |
| --- | --- |
| `~/domains/jattamkommerce.com/hrms_backend/hrms-backend` | API app (Passenger starts `app.js`). Keeps `.env`, `uploads/`, `storage/`. `.htaccess` sets `PassengerAppEnv production`. |
| `~/domains/jattamkommerce.com/public_html/hrms` | Web app and `jmk-hrms.apk` (static files; keeps its `.htaccess`). |

The database schema updates itself when the API app starts.

## Branches

- `main` holds the released code; do day-to-day work on `dev` and merge into `main` after testing.

## Alternative: Hostinger's own Node.js git deploy (not used)

Hostinger can also build from git itself, as one Node.js app serving the API, web app and APK:

| Setting | Value |
| --- | --- |
| Repository / branch | `JattaMKommerce/HRMS`, `main` |
| Node.js version | 20 or newer |
| Build command | `npm run build` |
| Start command / entry file | `npm start` (runs `backend/src/server.js`) |
| Auto-deploy | On |

`npm run build` installs the backend (production packages only) and the frontend, then builds the
web app into `frontend/dist`, which the backend serves.

## Environment variables (hPanel, never in git)

Required:

```
NODE_ENV=production
DB_HOST=  DB_PORT=3306  DB_USER=  DB_PASSWORD=  DB_NAME=
JWT_SECRET=            # long random string
JWT_REFRESH_SECRET=    # different long random string
PASSWORD_VAULT_KEY=    # long random string; back it up (HR password view depends on it)
APP_URL=https://hrms.jattamkommerce.com
GMAIL_USER=  GMAIL_APP_PASSWORD=     # or SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS
UPLOADS_DIR=/home/<user>/hrms-data/uploads    # outside the app folder, so deploys keep files
STORAGE_DIR=/home/<user>/hrms-data/storage
```

Optional: `GROQ_API_KEY` (Stella AI), `WHATSAPP_ENCRYPTION_KEY`, `APP_LATEST_VERSION_CODE`,
`CAREERS_ORG_ID`, `LOCATION_RETENTION_DAYS`. See `backend/.env.example` for the full list.
Never set `VITE_SHOW_TEST_ACCOUNTS`, `OTP_DEV_MODE` or `OTP_LOGIN_ENABLED` on the live server.

## Before the first deploy of a new version

1. Export a database backup (hPanel > Databases > phpMyAdmin > Export).
2. Move existing uploads into `UPLOADS_DIR` if you set it (copy the old `backend/uploads` folder).
3. Push to `main`, wait for the deploy, then open `https://hrms.jattamkommerce.com/api/health`.
   It must show `"database":"connected"`.

## Company testing phase (shared admin login)

While the company tests, the sign-in page shows one Admin login (`admin1@jattamkommerce.com` /
`admin123`; `admin2@` exists too). The server creates both accounts at start-up if they are missing.
Everyone can use the same login: after signing in, each person types their name once on that
computer. The top bar then shows a coloured circle for everyone online and the page they are on,
and the activity log and employee profiles show who made each change.

Before real use:
1. In hPanel set `SHARED_TEST_LOGINS=false` (the accounts are no longer created) and
   `VITE_SHOW_TEST_ACCOUNTS=false` (the sign-in page hides them), then redeploy.
2. In the HRMS, deactivate `admin1@` and `admin2@`, or give them real passwords.

## Releasing a new Android app

1. Raise `versionCode` / `versionName` in `frontend/android/app/build.gradle`.
2. `cd frontend && npm run build && npx cap sync android && cd android && ./gradlew assembleRelease`
   (the signing key lives in `frontend/android/keystores/`, which is not in git: keep a backup).
3. Copy `app/build/outputs/apk/release/app-release.apk` to `backend/public/jmk-hrms.apk`.
4. Set `APP_LATEST_VERSION_CODE` on the server to the new `versionCode`, commit and push.
   Installed apps then show an update prompt.

## Scaling beyond one server

For very large numbers of users, run on a VPS with `pm2 start backend/ecosystem.config.js --env production`
(one process per CPU core) and a managed MySQL database.
