# Deploying JMK HRMS on Hostinger (Git)

One Node.js app serves everything: the API under `/api`, the web app, and the Android APK
(`/jmk-hrms.apk`). MySQL holds the data. The database schema updates itself when the server starts.

## Branches

- `main` is **live**: every push deploys to production.
- Do day-to-day work on `dev` and merge into `main` only after testing.

## Hostinger Node.js app settings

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
