FROM node:20-slim

WORKDIR /app

# Install dependencies (includes tsx for running server.ts via `npm start`)
COPY package*.json .npmrc* ./
RUN npm install

# Copy application source and build the Vite frontend bundle
COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV NODE_OPTIONS="--import tsx"

EXPOSE 3000

CMD ["npm", "start"]
