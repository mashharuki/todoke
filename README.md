![Todoke: aid that works even when the network doesn't](docs/assets/cover.png)

# Todoke

**Aid that works even when the network doesn't.**

English | [日本語](README.ja.md)

Todoke turns disaster-relief money into ration tickets that keep working offline. After an earthquake, a household shows a pre-issued pass at a shop; the shop checks it without a network and is paid in RLUSD on the XRPL when connectivity returns. Unused funds go back to the donors automatically.

## Live demo

https://todoke-gold.vercel.app/

## Demo video

YouTube: coming soon

<!-- When the video is up, replace the line above with: [Watch on YouTube](https://www.youtube.com/watch?v=VIDEO_ID) -->

## How it works

![How Todoke works: the network goes down, the operator confirms the damage, donors lock RLUSD in escrow, a household proves eligibility, the shop accepts the pass offline, the shop is paid, unused funds return](docs/assets/flow-en.gif)

## System architecture

![System architecture](docs/architecture/todoke-aws-architecture.en.png)

Source: [draw.io](docs/architecture/todoke-aws-architecture.drawio)

## Getting started

Requires Node.js 24 and pnpm 10 (see `.nvmrc` and `packageManager`).

```sh
pnpm install
cp .env.example .env   # fill in only what you need; the app starts without XRPL seeds
pnpm dev:api           # http://localhost:8787
pnpm dev:web           # http://localhost:5173
pnpm check             # lint, unused code, duplicates, types, tests, build
```

Open http://localhost:5173/ and follow the three screens: Operator, Household, Shop. XRPL features need Testnet wallet seeds in `.env`; commands, environment variables and deployment (AWS CDK) are in [docs/development.md](docs/development.md).

## Tech stack

| Area           | Technology                                                                                                                  |
| -------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Frontend       | React 19, TypeScript, Vite 8, PWA (Service Worker, IndexedDB), hand-written i18n (English / Japanese); hosted on Vercel     |
| API            | Hono 5 on AWS Lambda behind API Gateway (HTTP API), zod 4                                                                   |
| State and jobs | Amazon DynamoDB (conditional writes, Streams, TTL), Amazon EventBridge Scheduler                                            |
| AI             | Amazon Bedrock (Nova 2 Lite) to extract figures from public reports; every figure is checked against the quoted source      |
| Ledger         | XRPL Testnet with xrpl.js 5.4: Oracle (`OracleSet`), Token Escrow (`EscrowCreate` / `EscrowFinish` / `EscrowCancel`), RLUSD |
| Zero knowledge | Noir 1.0 and Barretenberg (bb.js 6), proof generated in the browser and verified on Lambda                                  |
| Formal methods | Lean 4 (program rules and shared test vectors)                                                                              |
| Infrastructure | AWS CDK 2 (TypeScript), esbuild                                                                                             |
| Tooling        | pnpm workspaces, Biome, knip, jscpd, Vitest, lefthook                                                                       |
