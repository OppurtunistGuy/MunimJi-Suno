# Node 24 LTS: firebase-admin 14 and @google/genai 3 need Node >= 22, and the
# Firebase Web SDK packages declare Node >= 24.12.
FROM node:24-slim

WORKDIR /app

# Install dependencies from the lockfile (includes tsx for running server.ts via `npm start`)
COPY package*.json .npmrc* ./
RUN npm ci --no-audit --no-fund

# Vite inlines VITE_* values into the browser bundle at BUILD time, so they must
# be available here (runtime environment variables are too late for the client).
# Empty values fall back to firebase-applet-config.json.
ARG VITE_FIREBASE_API_KEY=""
ARG VITE_FIREBASE_AUTH_DOMAIN=""
ARG VITE_FIREBASE_PROJECT_ID=""
ARG VITE_FIREBASE_STORAGE_BUCKET=""
ARG VITE_FIREBASE_MESSAGING_SENDER_ID=""
ARG VITE_FIREBASE_APP_ID=""
ARG VITE_FIREBASE_DATABASE_ID=""
ARG VITE_FIREBASE_OAUTH_CLIENT_ID=""
ARG VITE_FIREBASE_RECAPTCHA_SITE_KEY=""
ARG VITE_LIVE_WS_URL=""
ARG VITE_ENABLE_DELEGATION="false"

# Copy application source and build the Vite frontend bundle
COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV NODE_OPTIONS="--import tsx"

EXPOSE 3000

CMD ["npm", "start"]
