# StarSends bot server. Build from the repository root:
#   docker build -f apps/bot/Dockerfile .
# Stage 1 builds the Soroban contracts, so the server can deploy its own
# guarantee contract on first start. Stage 2 runs the bot.
FROM rust:1-bookworm AS wasm
RUN rustup target add wasm32v1-none \
 && apt-get update && apt-get install -y --no-install-recommends libdbus-1-3 curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY contracts ./contracts
RUN (curl -fsSL https://github.com/stellar/stellar-cli/releases/download/v30.1.0/stellar-cli-30.1.0-x86_64-unknown-linux-gnu.tar.gz \
      | tar xz -C /usr/local/bin stellar && stellar contract build) \
 || STELLAR_CLI_VERSION=30.1.0 cargo build --release --target wasm32v1-none
RUN ls -la target/wasm32v1-none/release/*.wasm

FROM node:22-slim
WORKDIR /app
COPY apps/bot/package.json apps/bot/package-lock.json ./
RUN npm ci --omit=dev
COPY apps/bot/tsconfig.json ./
COPY apps/bot/src ./src
COPY --from=wasm /src/target/wasm32v1-none/release/starsends_guarantee.wasm /src/target/wasm32v1-none/release/starsends_mock_oracle.wasm ./wasm/
ENV NODE_ENV=production STORE_FILE=/data/store.json MASTER_KEY_FILE=/data/master.key
EXPOSE 8080
CMD ["node", "--import", "tsx", "src/server.ts"]
