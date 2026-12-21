# Upstream v0.8.9 (d4e85d2205c78413ee27d631d7e3b7313556f21d).
FROM ghcr.io/librechat-ai/librechat-api:v0.8.9@sha256:10cffffb4925a28b7554240558da571382cd1f8922b8d7346aab5b5f5acf9739
USER root
COPY scripts/ru-default.js /app/client/dist/ru-default.js
COPY scripts/title-ru.cjs /app/title-ru.cjs
COPY localization/minimal.css /app/client/dist/minimal.css
COPY scripts/localize.cjs /tmp/localize.cjs
COPY localization/ru.json /tmp/ru.json
RUN node /tmp/localize.cjs && rm /tmp/localize.cjs /tmp/ru.json \
    && mkdir -p /app/uploads /app/logs && chown -R node:node /app/uploads /app/logs
USER node
