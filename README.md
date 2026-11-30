# MunimJi Suno (Munim Ji - by Team Sakhi Speaks product by Thinkable & Co)

**MunimJi Suno** is a Hinglish and 8-language native-script voice operations, inventory, hisaab-kitab (udhaar), and analytics assistant built for small retail and kirana shop owners.

## Quick Start (Docker)

Run the app with a single command (works cleanly even with no `.env` file):

```bash
docker compose up --build
```

Then open **http://localhost:3000** in your browser.

### Event Jury Test Window (No Login Required)

On the welcome screen, click **Open Event Jury Test Window (No Login)** to explore the complete application immediately using a preloaded, isolated multi-shop sandbox (`sessionStorage`-backed):
- 3 isolated shops (`Patil Kirana & General`, `Shree Ganesh Supermart`, `Lakshmi Medical & Kirana`)
- 6 clickable Counter sample presets (Sales + inline 4-week chart, Cashflow Receivables/Payables, Multi-branch Stock, Read-back confirmation, Branch Transfer, and Guardrail check)
- Multi-branch inventory, 1-click **Load Sample Sheet** CSV import in Excel Upload, Udhaar/Hisaab tracking, Undoable History, 4-card Analytics tab, 8 native-script Indian languages, Invite code `JURY-2026`, and Owner (`1234`) / Staff (`0000`) role switching (Admin Panel disabled in Jury Mode).

## Environment Variables

See `.env.example` for all supported variables. None are required just to boot and explore the UI or Event Jury Test Window:

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Gemini Live & text/bill-scan AI inference |
| `APP_URL` | Hosted application URL |
| `NODE_ENV` | Runtime mode (`development` or `production`) |
| `DISABLE_HMR` | Disable Vite HMR/watching when `true` |
| `FIREBASE_PROJECT_ID` | Server-side Firebase token verification project ID |
| `VITE_FIREBASE_API_KEY` | Firebase Web SDK API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase Auth domain |
| `VITE_FIREBASE_PROJECT_ID` | Firebase Web SDK project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase Storage bucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase Messaging sender ID |
| `VITE_FIREBASE_APP_ID` | Firebase Web App ID |
| `VITE_FIREBASE_DATABASE_ID` | Optional named Firestore database ID |
| `VITE_FIREBASE_OAUTH_CLIENT_ID` | Google Workspace Sheets/Drive OAuth client ID |
| `SQL_HOST` | Optional PostgreSQL host (Drizzle) |
| `SQL_USER` | Optional PostgreSQL user |
| `SQL_PASSWORD` | Optional PostgreSQL password |
| `SQL_DB_NAME` | Optional PostgreSQL database name |
| `SQL_ADMIN_USER` | Optional PostgreSQL admin user for schema push |
| `SQL_ADMIN_PASSWORD` | Optional PostgreSQL admin password |

> **Note:** Features whose keys are missing or unset never crash the server or UI — they gracefully display a clear **`key not set`** notice wherever that feature is used.
