# Production image: Node.js LTS on Debian slim, with ffmpeg and ffprobe for the video checks.
#
#   docker build -t truth-weaver .
#   docker run --rm -p 3000:3000 --env-file <env file> truth-weaver
#
# Keys and settings come from the environment at run time; no .env file is copied in.

ARG NODE_IMAGE=node:24-trixie-slim

# 1. Build the app (Vite) and the server bundle (esbuild) with every dependency installed
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# 2. Production dependencies only. Their install scripts are not needed: one is a no-op and
#    the other checks the version of a protobuf command-line tool the server does not use.
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

# 3. Runtime: the built files, production dependencies, ffmpeg, and a non-root user
FROM ${NODE_IMAGE}
# tini runs as PID 1 so a stop signal from the host reaches Node
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg tini \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# The server saves its daily usage counts in .data/, the only place in /app it writes to
RUN mkdir .data && chown node:node .data
USER node
# The server listens on PORT (Render sets it; 3000 when unset)
EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/server.cjs"]
