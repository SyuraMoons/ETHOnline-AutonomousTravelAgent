# AutoVoyage

**AutoVoyage** is an autonomous travel-planning agent that pays for real flight, stay, and
activity data over **x402 on Hedera**, per query, in native HBAR — no API keys, no subscriptions.
A human authorizes a spending budget once (a single HashPack **HIP-336 HBAR allowance** approval);
after that the agent quotes, checks its mandate against the real price, and pays the supplier
directly from the user's own account with no further signing. Every payment, refusal, human
approval, and booking is written to a public **Hedera Consensus Service (HCS)** audit trail.

This is a real, working build on Hedera testnet — not a mockup. Payments settle on-chain and are
verifiable on [HashScan](https://hashscan.io/testnet).

## Live demo

| | |
| --- | --- |
| **App (planner)** | https://autovoyage.vercel.app/ |
| **Demo video** (Agentic Markets) | Uploaded on the ETHGlobal submission page |
| **Old demo video** (ETHOnline baseline) | https://youtu.be/_Jos9u6NhWI |
| **Supplier** — Meridian Flight Data, x402-gated | https://ethglobalsuplier-production.up.railway.app ([`/health`](https://ethglobalsuplier-production.up.railway.app/health), [`/.well-known/x402`](https://ethglobalsuplier-production.up.railway.app/.well-known/x402)) — `PAY_TO` `0.0.10440381` |
| **Self-hosted facilitator** | https://ethglobal-facilitator-production.up.railway.app ([`/supported`](https://ethglobal-facilitator-production.up.railway.app/supported)) |
| **Agent books (P&L)** | https://autovoyage.vercel.app/books ([`/api/books`](https://autovoyage.vercel.app/api/books)) |
| **Supplier P&L ledger** (HCS topic) | [`0.0.11757154`](https://hashscan.io/testnet/topic/0.0.11757154) |
| **Agent registry + identity** (HCS topic) | [`0.0.11763786`](https://hashscan.io/testnet/topic/0.0.11763786) — read live at [`/api/registry`](https://autovoyage.vercel.app/api/registry) |
| **Audit trail** (HCS topic) | [`0.0.11764593`](https://hashscan.io/testnet/topic/0.0.11764593) — shown in the app at `/audit` (after sign-in) |
| **Blocky402 facilitator** (hosted) | https://api.testnet.blocky402.com |

## Agentic Markets update — Meridian becomes a self-funding agent

This project was first built for ETHOnline 2026 (tag [`ethonline-2026-baseline`](https://github.com/SyuraMoons/ETHOnline-AutonomousTravelAgent/tree/ethonline-2026-baseline), commit `043a258`).
For ETHGlobal Agentic Markets (Hedera **Continuity** + **Most Profitable Agent**) the new work is
the supplier agent's economics. **Everything below is new since the baseline:**
[full diff](https://github.com/SyuraMoons/ETHOnline-AutonomousTravelAgent/compare/ethonline-2026-baseline...main).

| Before (ETHOnline) | After (Agentic Markets) |
| --- | --- |
| Supplier `PAY_TO` only receives; it holds no key and records nothing | The agent holds its `PAY_TO` key and **spends from the same account it earns into** |
| All data is a local cache, so a sale costs nothing to serve | `GET /v1/trips/brief` **buys a written summary per request from another agent over x402**, paid in HBAR from its own balance |
| No record of sales or costs | Every sale and every cost is published to a **public HCS ledger** (`RevenueReceived`, `CostPaid`, `ModeChanged`) |
| Prices are fixed at startup | **Adaptive**: `active` → `frugal` (prices up) → `dormant` (stops spending) as its balance falls |
| Nothing shows the books | **[`/books`](packages/frontend/app/(app)/books/page.tsx)**: P&L read from the ledger and **verified against Mirror Node transfers**, one HashScan link per row |
| Network hardcoded to testnet in many places | HashScan links and HCS clients follow `X402_NETWORK` (testnet → mainnet) |

### Economic model

- **Revenue:** metered x402 searches (flights / stays / activities) and the trip brief, credited to `PAY_TO`.
- **Costs the agent pays itself, on-chain:** (1) the vendor it buys the brief's summary from; (2) its own HCS fees for publishing the ledger (derived from Mirror Node, not self-reported, so it cannot understate them).
- **Margin:** the brief is priced `vendor quote × (1 + BRIEF_MARGIN_BPS) + flights data price`, so each brief sale is margin-positive by construction.
- **Safety:** `spendGuard` checks the vendor's *quoted* price against a per-transaction ceiling, a daily budget and the current mode before any HBAR moves. Vendors are an operator allow-list (`VENDORS_JSON`), never discovered at runtime.
- **If the vendor fails, the buyer is not charged:** the handler errors before the buyer's payment settles.
- **Adaptive:** below `FRUGAL_FLOOR_HBAR` prices rise by `FRUGAL_MULTIPLIER_BPS`; below `DORMANT_FLOOR_HBAR` it stops buying inputs and keeps selling zero-cost cached data so the balance can recover. Each quote freezes its multiplier, so the 402 price and the paid price always agree.
- **Not on-chain, disclosed:** Railway hosting and the planner's OpenRouter calls are paid by the builders.

### Honest status

- Revenue counts only from non-builder payers: `/books` separates builder-wallet payments (`BUILDER_ACCOUNT_IDS`) and shows owner top-ups as "other inflows" rather than hiding them.
- The flight data is a generated cache and bookings stay `CONFIRMED_SIMULATED`; the HCS-14 identity is self-attested.
- Ledger topic: [`0.0.11757154`](https://hashscan.io/testnet/topic/0.0.11757154), written by the supplier's `PAY_TO` `0.0.10440381`.
- Vendor: **Rhizo** (`https://api.rhizo.reza.dev/v1/chat/completions`), an OpenAI-compatible LLM service another team runs that charges per call over x402 in HBAR (`payTo` `0.0.11716689`, not ours). First input bought (2026-12-06): `PAY_TO` paid Rhizo 0.06134191 HBAR for the brief's summary, [`0.0.7162784@1796565924.009171958`](https://hashscan.io/testnet/transaction/0.0.7162784-1796565924-009171958), recorded as `CostPaid · inference` on the ledger. The brief it fed sold for 0.37361029 HBAR, [`0.0.7162784@1796565922.750592473`](https://hashscan.io/testnet/transaction/0.0.7162784-1796565922-750592473). That buyer was a builder account (`0.0.10440385`), so it is a rehearsal sale, not external revenue. Both ran on a local supplier instance with the same `PAY_TO`, settled through Blocky402.
- Live on the deployed Railway supplier (2026-12-06): `PAY_TO` paid Rhizo 0.06134191 HBAR, [`0.0.7162784@1796567903.716216828`](https://hashscan.io/testnet/transaction/0.0.7162784-1796567903-716216828) (`CostPaid · inference`). The brief sold for 0.37361029 HBAR, [`0.0.10440385@1796567900.129871825`](https://hashscan.io/testnet/transaction/0.0.10440385-1796567900-129871825), paid under an HBAR allowance: the planner agent `0.0.10440385` signed, and builder account `0.0.10286792` was debited (a rehearsal sale, not external revenue).
- Books snapshot (2026-12-06, live at [`/books`](https://autovoyage.vercel.app/books)): builder revenue 2.987 HBAR, input costs −0.123 HBAR, HCS/network fees −0.466 HBAR, **net +2.398 HBAR**, external revenue **0**. Owner top-ups are listed separately as "other inflows" and excluded from the net.
- First external sale: **TBD**.

## Hackathon qualification

| Requirement | How this repo meets it |
| --- | --- |
| Live x402-gated service on Hedera testnet, settled through **Blocky402** | The Railway-deployed supplier (ETHOnline deployment, `PAY_TO` `0.0.10440357`), pointed at Blocky402, settled a real paid flight search: [`0.0.7162784@1789314270.640883616`](https://hashscan.io/testnet/transaction/0.0.7162784-1789314270-640883616) — `SUCCESS`, buyer `0.0.10286792` → supplier `PAY_TO` `0.0.10440357` 0.3 HBAR in full, Blocky402's fee-payer `0.0.7162784` paid only the network fee. See [Blocky402 settlement](#blocky402-settlement). |
| Platform/agent that consumes the service, one real paid request end to end | The planner (`POST /api/plan`) quotes, checks the mandate, pays, and returns real data — e.g. [`0.0.10440385@1789312290.086572549`](https://hashscan.io/testnet/transaction/0.0.10440385-1789312290-086572549): the user `0.0.10286792` is debited under their allowance, the agent `0.0.10440385` signs, `PAY_TO` is credited. |
| Public GitHub repo, README covering setup, architecture, payment flow | [Setup](#setup) · [Architecture](#architecture) · [Payment flow](#payment-flow) |
| Demo video ≤ 5 minutes | Agentic Markets demo: uploaded on the ETHGlobal submission page. Old ETHOnline demo: https://youtu.be/_Jos9u6NhWI |

## Extra points

| Extra point | Status | Where |
| --- | --- | --- |
| Pay-per-call data metering (not a flat charge) | **Built** — every search is priced `clamp(resultCount × perResult, min, max)`, one band per domain: flights 0.05/0.10/2.50 HBAR, stays 0.04/0.10/2.00, activities 0.02/0.05/1.00. The unpaid 402 quote and the paid response share one quote cache, so the price can't drift between them. | [`packages/supplier/src/lib/pricing.ts`](packages/supplier/src/lib/pricing.ts), [`routes/paidSearch.ts`](packages/supplier/src/routes/paidSearch.ts) |
| On-chain agent identity (HCS-14) | **Built and live (HCS-14-style)** — `AgentIdentityClaimed` on registry topic [`0.0.11763786`](https://hashscan.io/testnet/topic/0.0.11763786) binds `meridian-flight-data` to its Ed25519 key, signed over canonical JSON. Any reader re-verifies the signature instead of trusting the writer ([`/api/registry`](https://autovoyage.vercel.app/api/registry) returns `verified: true`). Proves key possession, not real-world identity. | [`packages/contracts/src/registry.ts`](packages/contracts/src/registry.ts), [`services/hedera/registry.ts`](packages/frontend/services/hedera/registry.ts) |
| Agent discovery directory | **Built and live** — registry topic [`0.0.11763786`](https://hashscan.io/testnet/topic/0.0.11763786) carries `AgentRegistered` (the supplier's full agent card: `payTo`, services, pricing). Cards over 1 KB are split by HCS into chunks; the reader joins them back. The planner discovers the supplier from it, falling back to a static URL. Read it at `GET /api/registry`. | [`app/api/registry/route.ts`](packages/frontend/app/api/registry/route.ts), [`services/autovoyage/supplierClient.ts`](packages/frontend/services/autovoyage/supplierClient.ts) |
| Verifiable payment audit trail on HCS | **Built** — `DataPayment`, `ActionRefused`, `HumanApproval`, `BookingExecuted`, one plaintext JSON message each, readable on HashScan without a decoder. Topic [`0.0.11764593`](https://hashscan.io/testnet/topic/0.0.11764593), read live via Mirror Node at `GET /api/audit/:planId` and on the app's `/audit` page (each row links to its HashScan message). | [`packages/contracts/src/audit.ts`](packages/contracts/src/audit.ts), [`services/hedera/hcsAudit.ts`](packages/frontend/services/hedera/hcsAudit.ts) |
| Multi-agent negotiation via A2A / ACP | Not built | — |
| HTS tokens / custom fee schedules | Not built — settlement is native HBAR | — |
| Recurring payments via Scheduled Transactions | Not built | — |

## Architecture

```
                 ┌──────────────────────────┐
  Human (once)   │  HashPack: approve a      │
  ───────────────▶  HIP-336 HBAR allowance   │
                 └──────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────┐
│  Planner (packages/frontend, Next.js — Vercel)        │
│  POST /api/plan                                       │
│    1. parse brief (LLM, never sees a price)           │
│    2. quote the supplier (real price, no payment yet) │
│    3. check spending mandate against that price       │
│    4. pay from the user's account (agent signs,       │
│       user's HBAR moves) — or refuse, no fallback data│
└───────────────────┬──────────────────────────────────┘
                    │ x402 (402 → sign → retry → settle)
                    ▼
┌──────────────────────────────────────────────────────┐
│  Facilitator — verify + settle                        │
│  self-hosted (facilitator/, Railway) or Blocky402     │
└───────────────────┬──────────────────────────────────┘
                    ▼
┌──────────────────────────────────────────────────────┐
│  Supplier (packages/supplier, Railway)                │
│  "Meridian Flight Data"                               │
│  GET  /v1/flights/search     — 402-gated, metered     │
│  GET  /v1/stays/search       — 402-gated, metered     │
│  GET  /v1/activities/search  — 402-gated, metered     │
│  GET  /v1/trips/brief        — 402-gated, cost + 20%  │
│  POST /v1/booking            — no HBAR, simulated card│
│  GET  /.well-known/x402      — agent card             │
└───────────────────┬──────────────────────────────────┘
                    │ x402, paid from its own PAY_TO balance
                    ▼
┌──────────────────────────────────────────────────────┐
│  Vendor agent — Rhizo (another team), LLM summary     │
└──────────────────────────────────────────────────────┘

Every sale / cost / mode change → HCS ledger topic → /books (checked against Mirror Node)

Every payment / refusal / approval / booking → HCS audit topic (public, HashScan-readable)
The supplier's agent card + identity claim  → HCS registry topic (discoverable, self-attested)
```

**HBAR buys data; a card buys the ticket.** Searches are metered and settle over x402. Booking
takes no payment header and moves no HBAR — it settles against a simulated card token and returns
one Ed25519-signed `CONFIRMED_SIMULATED` confirmation for the whole itinerary.

## Payment flow

1. **Discover** — the planner resolves the supplier's endpoint via the **HCS agent registry**
   (falling back to a static URL if the registry has no entry yet), then reads its
   `GET /.well-known/x402` agent card.
2. **Quote** — the planner requests the search unpaid and reads the real price from the 402
   response. No HBAR moves.
3. **Check the mandate** — the *real* quoted price is checked against the user's spending
   ceilings (per-transaction, total, expiry) before any HBAR moves. A pay-then-check design would
   let an over-ceiling payment settle anyway — this repo checks first.
4. **Pay or refuse** — if the mandate clears, the agent signs an HBAR transfer that debits the
   **user's** account (under their HIP-336 allowance) and credits the supplier. The facilitator
   verifies and settles it on-chain, and the supplier returns the data. If the mandate doesn't
   clear, `/api/plan` returns a refusal with **no data** — never a silent fallback.
5. **Audit** — the payment (or refusal) is written as a plaintext JSON message to a public HCS
   topic, readable live via Mirror Node at `GET /api/audit/:planId`.
6. **Confirm before booking** — booking requires an explicit human confirm bound to the exact
   itinerary hash (`itineraryHash`, re-derived server-side, never trusted from the client).

See [`AGENTS.md`](AGENTS.md) for the full route table, refusal-reason schema, and every
architectural invariant (three distinct accounts, tinybar math, allowance vs. treasury mode).

### Blocky402 settlement

The planner and the supplier speak the same x402 protocol to either facilitator. They're used for
different purposes:

- **[Blocky402](https://blocky402.com)** (hosted, `https://api.testnet.blocky402.com`, no API key)
  — the qualifying settlement above: the ETHOnline Railway supplier deployment with
  `FACILITATOR_URL=https://api.testnet.blocky402.com`, paid by the CLI buyer. Blocky402 acts as
  fee-payer and submits the transfer; the buyer pays `PAY_TO` in full.
- **Self-hosted** (`facilitator/`, wraps the official `@x402/hedera` scheme) — powers the app's
  **allowance mode** ("user authorizes once"). A HIP-336 allowance transfer only settles when the
  **spender (the agent) owns the transaction id**, so the facilitator must advertise the agent's
  account as fee-payer. Blocky402 always advertises its own fixed account (`0.0.7162784`), so it
  can't power this mode — only a facilitator you configure can. This rule was measured on testnet
  (`packages/frontend/scripts/allowance-probe*.ts`), not assumed.

Reproduce the Blocky402 settlement:

```bash
# 1. Supplier pointed at Blocky402 (locally, or set the same env var on the deployed service)
FACILITATOR_URL=https://api.testnet.blocky402.com npm run supplier:dev

# 2. The 402 quote should advertise Blocky402's fee-payer, 0.0.7162784
curl -si "http://localhost:4100/v1/flights/search?origin=SIN&destination=NRT&departDate=2026-10-12&paxCount=1" \
  | grep -i payment-required | cut -d' ' -f2 | base64 -d

# 3. Pay it from a funded testnet account that is NOT the supplier's PAY_TO
RESOURCE_URL="http://localhost:4100/v1/flights/search?origin=SIN&destination=NRT&departDate=2026-10-12&paxCount=1" \
BUYER_ACCOUNT_ID=0.0.x BUYER_PRIVATE_KEY=0x... npm run x402:buy
```

Then confirm on Mirror Node: `result: SUCCESS`, buyer debited, `PAY_TO` credited the same amount,
`0.0.7162784` paying only the network fee.

## Setup

A live deployment already exists — see [Live demo](#live-demo) — so you don't need to run this
locally just to try it. These steps are for local development.

```bash
npm install
cp .env.example .env                              # facilitator credentials
cp packages/supplier/.env.example packages/supplier/.env
cp packages/frontend/.env.example packages/frontend/.env

npm run supplier:gen-signing-key   # paste into SUPPLIER_SIGNING_KEY
npm run infra:up                   # self-hosted facilitator (Docker), :4020
npm run supplier:dev               # Meridian Flight Data, :4100
npm run next:dev                   # planner, :3000
```

You'll need **funded ECDSA Hedera testnet accounts** (get one at the
[Hedera Portal](https://portal.hedera.com/)) for the facilitator's fee-payer, the supplier's
`PAY_TO`, and the planner's `AGENT_ACCOUNT_ID` — **three distinct accounts**, see `AGENTS.md` for
why. For allowance mode, set `FACILITATOR_ADVERTISED_FEE_PAYER` to `AGENT_ACCOUNT_ID`.

Optional one-time HCS setup: `npm run audit:create-topic`, `npm run registry:create-topic`, then
`npm run registry:register-supplier` (all in `packages/frontend`), and
`npm run ledger:create-topic -w @sh/supplier` for the agent's P&L ledger. Full step-by-step verification (curl commands, expected
responses, common errors) is in [`RUNBOOK.md`](RUNBOOK.md).

## What's real vs. simulated

| | Status |
| --- | --- |
| Search pricing, x402 402-gating, on-chain HBAR settlement | **Real** — settles on Hedera testnet, verifiable on HashScan |
| Settlement through Blocky402 | **Real** — see [Blocky402 settlement](#blocky402-settlement) |
| Flight / stay / activity inventory | Cached sample data, not a live GDS |
| Booking | **Simulated** — no HBAR moves, test card token only (`tok_test_…`; real card numbers are refused), Ed25519-signed `CONFIRMED_SIMULATED` confirmation, never a real reservation |
| Agent ledger + `/books` | **Real** — HCS ledger published by the agent, verified against Mirror Node |
| HCS audit trail | **Real** — a live `TopicMessageSubmitTransaction` per event, readable via Mirror Node |
| HCS agent registry + identity claim | **Real** — self-attested Ed25519 identity, independently verifiable |
| Public deployment | **Real** — planner on Vercel, facilitator and supplier on Railway |

## Roadmap

What we'd build next, in order:

1. **External buyers.** List Meridian in public x402 / Hedera agent directories, and publish an SDK snippet so another agent can buy a flight search in a few lines.
2. **More vendors, chosen on price.** Today the brief buys from one allow-listed vendor. Next: several vendors per input, picked by quoted price and reliability, still within `spendGuard` limits.
3. **Real inventory.** Replace the generated cache with a live flight/hotel data source, paid for out of the agent's own revenue, so the costs on `/books` match real-world unit costs.
4. **Standard HCS-14 / HCS-10.** Move from our HCS-14-style claim to the published standard and agent-to-agent messaging (HCS-10), so other agents can discover and negotiate with Meridian directly.
5. **Recurring and token payments.** Scheduled Transactions for subscriptions (e.g. a daily fare watch), and HTS stablecoin pricing next to HBAR.
6. **Mainnet.** Network is already one env var (`X402_NETWORK`); the remaining work is funding, key management and a mainnet facilitator.

## Repo layout

| Package | Role |
| --- | --- |
| [`packages/frontend`](packages/frontend) | The planner: Next.js app, wallet connect, x402 buyer, mandate/consent/audit/registry routes |
| [`packages/supplier`](packages/supplier) | Meridian Flight Data — the x402-gated search and booking service |
| [`facilitator`](facilitator) | Self-hosted x402 verify/settle service |
| [`packages/contracts`](packages/contracts) | Shared zod schemas (mandate, audit, registry, refusal, itinerary hash) |
| [`packages/hardhat`](packages/hardhat) | Generic Hardhat/Hedera tooling — no contract deployed |

## More docs

- [`AGENTS.md`](AGENTS.md) — the authoritative technical reference: every route, invariant,
  refusal reason, and architectural decision
- [`RUNBOOK.md`](RUNBOOK.md) — step-by-step local setup and verification
