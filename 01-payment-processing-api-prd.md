# PRD: Multi-Tenant Payment Processing API

**Level:** Advanced | **Est. duration:** 6–8 weeks | **Status:** Draft v1

## 1. Overview
A simplified payment infrastructure (think Paystack/Monnify backend) where multiple businesses ("merchants") register, get API keys, accept payments, track transactions, issue refunds and receive webhook notifications. A **mock payment provider** simulates the bank/card network so the whole system runs without real money.

## 2. Problem Statement
Businesses need a reliable way to accept payments, know the exact state of every transaction, and be notified when payment status changes. Financial data must never be inconsistent, duplicated or lost.

## 3. Goals / Non-Goals
**Goals**
- Demonstrate financial data consistency (ACID, double-entry ledger, idempotency).
- Strict tenant isolation.
- Reliable async webhook delivery with retries.

**Non-Goals**
- Real card processing / PCI compliance.
- Real bank settlement (settlements are simulated).
- Frontend beyond a minimal merchant dashboard/Swagger docs.

## 4. Personas
| Persona | Need |
|---|---|
| Merchant developer | Integrate via API keys, receive webhooks |
| Merchant admin | View transactions, balances, issue refunds |
| Platform admin | Manage merchants, view reconciliation reports |
| Customer (simulated) | Completes payment on a hosted mock checkout |

## 5. Functional Requirements
Priority: **P0** must-have, **P1** should-have, **P2** nice-to-have.

### 5.1 Merchant & Auth
- FR-1 (P0) Merchant registration and login (JWT for dashboard).
- FR-2 (P0) Generate/rotate/revoke API keys (`pk_test_...`, `sk_test_...`); store only hashed secret keys.
- FR-3 (P0) Every query scoped by `merchant_id` (tenant isolation).
- FR-4 (P1) RBAC: `OWNER`, `ADMIN`, `DEVELOPER`, `VIEWER`; platform-level `SUPER_ADMIN`.

### 5.2 Payments
- FR-5 (P0) `POST /v1/transactions/initialize` → returns reference + checkout URL.
- FR-6 (P0) Idempotency via `Idempotency-Key` header; same key + same payload returns the original response; same key + different payload returns 422.
- FR-7 (P0) `GET /v1/transactions/verify/:reference`.
- FR-8 (P0) Mock provider endpoint to simulate success / failure / abandoned.
- FR-9 (P0) Transaction state machine: `PENDING → SUCCESS | FAILED | ABANDONED`; `SUCCESS → PARTIALLY_REFUNDED | REFUNDED`. Illegal transitions rejected.
- FR-10 (P1) Fee calculation (e.g., 1.5% + ₦100, capped at ₦2,000), stored per transaction.

### 5.3 Ledger & Wallets
- FR-11 (P0) Double-entry ledger: every movement = ≥2 entries, debits = credits, enforced in a DB transaction.
- FR-12 (P0) Amounts stored as integers in minor units (kobo). Never floats.
- FR-13 (P0) Wallet per merchant: `available_balance`, `pending_balance`; derived from ledger and verifiable.
- FR-14 (P1) Ledger entries are append-only (no UPDATE/DELETE; corrections via reversing entries).
- FR-15 (P1) Simulated payout/settlement from pending → available (scheduled job).

### 5.4 Refunds
- FR-16 (P0) Full and partial refunds; cannot exceed remaining refundable amount.
- FR-17 (P0) Refund creates reversing ledger entries atomically.
- FR-18 (P1) Concurrent refund requests handled safely (row locking).

### 5.5 Webhooks
- FR-19 (P0) Merchant registers webhook URL + signing secret.
- FR-20 (P0) Events: `charge.success`, `charge.failed`, `refund.processed`.
- FR-21 (P0) HMAC-SHA256 signature header (`X-Signature`) + timestamp.
- FR-22 (P0) Retries with exponential backoff (e.g., 1m, 5m, 30m, 2h, 12h), then mark `FAILED`.
- FR-23 (P1) Delivery log (attempts, status code, response time) and manual replay endpoint.

### 5.6 Reconciliation
- FR-24 (P1) Daily job compares transactions vs. mock provider records vs. ledger; flags mismatches.
- FR-25 (P1) Reconciliation report endpoint (matched / unmatched / amount mismatch).

## 6. Non-Functional Requirements
- **Consistency:** all money movement inside serializable/repeatable-read DB transactions.
- **Concurrency:** no double-spend or double-refund under parallel requests (tested).
- **Security:** hashed API keys, rate limiting, Helmet, input validation (Zod), no secrets in logs.
- **Observability:** structured logs (pino) with request IDs.
- **Performance:** p95 < 300ms for initialize/verify on free tier (excluding cold start).

## 7. Architecture
```
Merchant App ──► API (Express) ──► PostgreSQL (Neon)
                    │                  ▲
                    ├─► Redis (Upstash) ┤
                    │       │
                    │   BullMQ Workers ─► Webhook delivery
                    │                  └► Settlement / Reconciliation jobs
Mock Provider (internal module) ──► callback ──► API
```

## 8. Data Model (core tables)
- `merchants`, `users`, `api_keys` (hashed_key, prefix, last_used_at, revoked_at)
- `transactions` (id, merchant_id, reference UNIQUE, amount, fee, currency, status, customer_email, metadata JSONB)
- `ledger_accounts` (merchant wallet, platform fee, provider clearing)
- `ledger_entries` (transaction_id, account_id, direction DEBIT/CREDIT, amount, created_at)
- `refunds`, `idempotency_keys` (key, merchant_id, request_hash, response, expires_at)
- `webhook_endpoints`, `webhook_events`, `webhook_deliveries`
- `reconciliation_runs`, `reconciliation_items`

## 9. API Surface (summary)
| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/auth/register`, `/auth/login` | Merchant auth |
| POST | `/v1/api-keys` | Create key |
| POST | `/v1/transactions/initialize` | Start payment |
| GET | `/v1/transactions/verify/:ref` | Verify |
| GET | `/v1/transactions` | List with filters/pagination |
| POST | `/v1/refunds` | Refund |
| GET | `/v1/wallet`, `/v1/wallet/ledger` | Balance, history |
| POST | `/v1/webhooks/endpoints` | Register URL |
| POST | `/v1/webhooks/deliveries/:id/replay` | Replay |
| GET | `/v1/reconciliation/reports` | Reports |

## 10. Free-Tier Stack
| Concern | Service | Notes |
|---|---|---|
| Runtime | Node.js + Express + TypeScript | |
| ORM / DB | Prisma + **Neon** Postgres (free) | Autosuspends; handle cold connections |
| Cache/Queue | **Upstash Redis** (free) + BullMQ | Free command limits; keep polling low (`drainDelay`, `stalledInterval` tuned) |
| Hosting | **Render** free web service (or Koyeb) | Spins down after inactivity |
| CI | GitHub Actions | Free for public repos |
| Docs | Swagger UI / OpenAPI | |
| Local | Docker Compose (Postgres + Redis) | Develop locally for unlimited usage |

> Free tiers change. Verify limits before deploying; keep Docker Compose as the primary dev environment.

## 11. Milestones
1. **Wk 1** Project setup, auth, merchants, API keys, tenant middleware.
2. **Wk 2** Transactions, state machine, mock provider, idempotency.
3. **Wk 3** Ledger + wallets + fee calc.
4. **Wk 4** Refunds + concurrency tests.
5. **Wk 5** Webhooks + BullMQ retries + delivery logs.
6. **Wk 6** Reconciliation, settlement job, RBAC.
7. **Wk 7–8** Docs, load tests, README, deployment, demo video.

## 12. Testing Strategy
- Unit: state machine, fee calc, signature generation.
- Integration: full payment → webhook → refund flow.
- **Concurrency:** fire 50 parallel refund/initialize requests with same key; assert one effect.
- Invariant test: sum of all debits == sum of all credits.
- Tenant isolation test: merchant A cannot read B's data.

## 13. Success Metrics
- 0 ledger imbalances after stress test.
- Duplicate idempotent requests produce exactly one transaction.
- ≥80% coverage on money-handling modules.
- Webhooks delivered or exhausted retries with full audit trail.

## 14. Risks
| Risk | Mitigation |
|---|---|
| Free DB suspends → slow first request | Health-check ping, retry logic |
| Redis free command cap | Tune BullMQ polling; local Redis in dev |
| Scope creep | Ship P0 first; P1/P2 after |

## 15. Portfolio Checklist
- [ ] Architecture diagram and ledger explanation in README
- [ ] Postman/OpenAPI collection
- [ ] Live demo link + seeded test merchant
- [ ] "Design decisions" doc (why integers, why append-only ledger)
- [ ] Concurrency test results documented
