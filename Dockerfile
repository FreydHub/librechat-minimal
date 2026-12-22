# syntax=docker/dockerfile:1.7@sha256:a57df69d0ea827fb7266491f2813635de6f17269be881f696fbfdf2d83dda33e
# Frontend and backend are built from the same immutable upstream release.
FROM node:24.22.3-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS frontend-deps
RUN apk add --no-cache git python3 make g++
ENV SCARF_ANALYTICS=false HUSKY=0
ADD --checksum=sha256:619e7c75b203df7e451e186ae9189faa289f3ba846afe4b11fd7a4a4abe1ee08 https://codeload.github.com/LibreChat-AI/LibreChat/tar.gz/d4e85d2205c78413ee27d631d7e3b7313556f21d /tmp/upstream.tar.gz
RUN mkdir -p /src && tar -xzf /tmp/upstream.tar.gz --strip-components=1 -C /src
WORKDIR /src
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

FROM frontend-deps AS frontend
COPY scripts/prepare-frontend.cjs /tmp/prepare-frontend.cjs
COPY localization/ru.json /tmp/ru.json
COPY localization/technical-terms.json /tmp/technical-terms.json
COPY frontend-profile.json /tmp/frontend-profile.json
COPY deployment.lock.json /tmp/deployment.lock.json
RUN node /tmp/prepare-frontend.cjs
RUN npm run frontend

FROM ghcr.io/librechat-ai/librechat-api:v0.8.9@sha256:10cffffb4925a28b7554240558da571382cd1f8922b8d7346aab5b5f5acf9739
USER root
RUN rm -rf /app/client/dist
COPY --from=frontend /src/client/dist /app/client/dist
COPY scripts/ru-default.js /app/client/dist/ru-default.js
COPY scripts/title-ru.cjs /app/title-ru.cjs
RUN mkdir -p /app/uploads /app/logs && chown -R node:node /app/uploads /app/logs
USER node
