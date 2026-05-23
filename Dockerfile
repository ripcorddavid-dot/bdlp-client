FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM deps AS build
COPY . .
ENV ASTRO_TELEMETRY_DISABLED=1
RUN node node_modules/astro/bin/astro.mjs build

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4321
ENV TZ=Africa/Johannesburg
ENV BDLP_TIMEZONE=Africa/Johannesburg
ENV BDLP_REQUIRE_AUTH=true
ENV BDLP_ASTRO_DB_PATH=/app/data/bdlp.sqlite
ENV BDLP_UPLOAD_DIR=/app/dist/client/uploads
COPY --from=build /app/package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
RUN mkdir -p /app/data /app/dist/client/uploads
EXPOSE 4321
CMD ["node", "dist/server/entry.mjs"]
