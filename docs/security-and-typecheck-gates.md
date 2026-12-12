# TypeScript and dependency security gates

## TypeScript

The full compiler command remains `bun run typecheck` (`tsc --noEmit --strict`). At the baseline capture on 12 December 2026, CI reported **282 existing diagnostics**. They are retained in `scripts/typecheck-baseline.json` as a migration baseline, not as accepted new work.

The blocking `bun run typecheck:baseline` gate re-runs the strict compiler and compares each diagnostic by source file, TypeScript diagnostic code and message. Line and column are deliberately excluded so moving code does not disguise an unchanged issue. A new diagnostic, or an increased count for an existing fingerprint, fails CI. Removing diagnostics is allowed. Do not add to the baseline to make a new error pass. Baseline changes require a separately reviewed TypeScript-remediation PR that demonstrates a real reduction in the compiler error set.

The full compiler job remains advisory until all baseline diagnostics are eliminated. The Next.js build's `ignoreBuildErrors` setting must then be removed and the full strict compiler job made a required blocking check. The current incremental gate prevents regression but does not represent a fully type-clean codebase.

## Dependency and secret scanning

The `Security & Schema` job runs `bun audit --audit-level=high` against the committed `bun.lock`. High and critical vulnerabilities block the main CI summary gate. Audit failures, registry failures and unreadable advisory responses are not swallowed. Low and moderate findings remain visible and should be assessed in the dependency remediation register.

OSV-Scanner runs as a pull-request differential scan and a full scheduled/main-branch scan. The PR workflow checks newly introduced vulnerabilities; the scheduled workflow checks the complete lockfile inventory. Both are configured to fail on findings.

Gitleaks Action scans the PR commit range. A second pinned Gitleaks CLI step uses the full-depth checkout and `gitleaks git --log-opts="--all"` to scan every fetched ref and historical commit. The older source-only grep check remains a supplemental check, not the primary secret scanner.

## Exceptions and remediation

A vulnerability exception must document the package and advisory ID, affected version, reachable use, impact, mitigation, owner, approval date and expiry date. Expired exceptions fail the release review. A secret detection must be treated as compromised: revoke/rotate the credential and investigate its use; deleting the line from the latest commit does not remove it from Git history.

The required GitHub branch-protection checks should include `CI Pass`, `OSV Scanner PR Scan / scan-pr`, and the Gitleaks/security result. Administrators must confirm the exact status-check names after the first successful run before enabling the required-check policy.
