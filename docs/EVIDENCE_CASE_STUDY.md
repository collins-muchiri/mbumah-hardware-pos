# Mbumah Hardware POS and ERP: reconciling stock and sales

**Research case study | 1 January 2027 | Muchiri Collins Kamama**

**Evidence status:** Executed standalone SQLite business-invariant reference; POS integration not validated. Independent portfolio work; no institutional endorsement or measured client benefit is implied.

## Research question

Can atomic inventory and sale updates preserve branch-specific stock when a payment or checkout is retried or attempted with insufficient stock?

## Problem and significance

Multi-branch hardware retailers need reliable stock positions and sales totals, especially when a network retry or a concurrent cashier action risks duplicate sales or overselling.

## Methodology and comparison

Use a synthetic in-memory SQLite model with two branches, a unique sale ID and conditional stock deduction in a single transaction. Start with 20 and 8 units; sell five at KES 800, replay the sale ID, then attempt nine units at the second branch. Compare recorded stock, sale count and total to arithmetic expectations. This is a reference specification, not an invocation of the real application.

## Architecture and design decisions

Actual project: Next.js API and role checks -> server-resolved store context -> Prisma and database -> sales, inventory and accounting -> reporting. Reference: transaction -> unique sale insert -> conditional branch stock write -> commit or rollback.

## Reproducible experiment

Clone this repository, check out the commit containing this case study, use a clean Python 3.10+ environment, and run from the repository root. Python 3.11/3.12 or later compatible dependencies are recommended; the local SDG run used pandas 2.2.3 and the DQ run used openpyxl 3.1.5. All data used here are fictional. 

```bash
python docs/evidence_experiment.py
# Actual application integration (requires local isolated test setup):
# npm install; npm run env:doctor; npm test
```

See [experiment source](evidence_experiment.py). Capture the output, dependency versions and commit SHA. Compare the JSON values with the baseline below; differences require investigation, not silent updating.

## Results and interpretation

Reference checkout committed one KES 4,000 sale, reduced A from 20 to 15, kept B at 8, rejected duplicate sale and rejected oversell. Failed operations rolled back. These are model-level invariants, not POS acceptance or production financial results.

Observed output, executed locally on 1 January 2027:

```json
{
  "committed_sales": 1,
  "duplicate_rejected": true,
  "oversell_rejected": true,
  "sales_kes": 4000,
  "stock_A": 15,
  "stock_B": 8
}
```

## Limitations and ethical boundaries

SQLite serial reference cannot validate PostgreSQL concurrency, actual POS transaction boundaries, tenant authorisation, Daraja callback authentication, double-entry posting, returns or fiscal integration. The application README documents broader modules; this experiment does not establish production readiness or regulatory compliance.

## Improvement tracking

Translate the invariant into existing Vitest integration tests on isolated databases. Add concurrent checkout, duplicate payment callback, store isolation, cash drawer and journal balance cases. Measure daily physical stock variance, sale-to-ledger mismatch and reconciliation time during an authorised pilot.

| ID | Indicator | Baseline (2027-01-01) | Proposed acceptance target | Next action |
|---|---|---|---|---|
| POS-01 | Duplicate sale commits | 0 in reference | 0 in actual integration/concurrent tests | Test idempotency keys |
| POS-02 | Negative stock | 0 in reference | 0 in checkout and returns tests | Exercise concurrent stock deduction |
| POS-03 | Stock and cash reconciliation discrepancy | Not measured | Agreed pilot tolerance; log exceptions | Compare physical counts vs ledger |

Maintain an evidence register for each change: issue ID, hypothesis, input fixture/version, commit SHA, baseline, proposed target, observed retest, delta, pass/fail, reviewer, evidence link, date and next decision. For missing baselines record “not measured,” never zero. Keep the baseline fixed until the change is assessed. Review each release and after an approved pilot; do not present targets as achieved outcomes.

## References and traceability

- [Branch workspaces](../docs/branch-workspaces.md)
- [Application scripts](../package.json)
- [Repository README](../README.md)

The experiment is deliberately small and free to run. A reproducible synthetic result demonstrates a specific technical property, not an independently audited operational outcome.
