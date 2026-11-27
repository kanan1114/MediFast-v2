# MediFast API
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

# Install dependencies first so Docker can cache this layer between code changes.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY migrations ./migrations
COPY scripts ./scripts
RUN chown -R node:node /app
USER node

EXPOSE 5000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s CMD wget -qO- http://localhost:5000/api/health || exit 1
# Apply any new migrations (and seed demo data into an empty database), then start.
CMD ["sh", "-c", "node scripts/db.js setup && node src/server.js"]
