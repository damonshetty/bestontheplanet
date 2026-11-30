# Local preview image. Not a production deploy.
FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl unzip postgresql-client \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json .npmrc ./
RUN npm ci

COPY . .
# Docker Desktop on Windows can still hand the script over with CR if a checkout ignored .gitattributes.
RUN sed -i 's/\r$//' scripts/preview-entrypoint.sh && chmod +x scripts/preview-entrypoint.sh

# Page data collection imports Payload, which refuses to load without these.
# They are build-time placeholders. Compose and the entrypoint set the real
# DATABASE_URL and PAYLOAD_SECRET when the container starts. Next does not
# inline these server variables into the built files.
ENV SITE_NOINDEX=true
ENV SITE_URL=http://127.0.0.1:4317
ENV DATABASE_URL=postgres://bestontheplanet:bestontheplanet@127.0.0.1:5432/bestontheplanet
ENV PAYLOAD_SECRET=preview-build-placeholder
ENV PAYLOAD_DB_PUSH=false
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

ENV NODE_ENV=production
ENV PORT=4317

EXPOSE 4317
ENTRYPOINT ["sh", "scripts/preview-entrypoint.sh"]
