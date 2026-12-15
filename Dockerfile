FROM node:24-bookworm-slim AS base
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-fund --no-audit

FROM base AS painel
COPY src ./src
COPY db ./db
COPY config ./config
COPY public ./public
USER node
CMD ["node", "src/main.js"]

FROM base AS coletor
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers
RUN npx playwright install --with-deps --only-shell chromium
COPY src ./src
COPY db ./db
COPY config ./config
USER node
CMD ["node", "src/monitor.js"]
