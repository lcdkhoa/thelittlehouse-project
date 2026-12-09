# CI coverage report (report-only) — plan

Part of the D-479 close-out of the dependency wave
(`docs/superpowers/plans/2026-12-08-deps-wave-and-pr-workflow.md`, Task 9).

## Why

`coverage-baseline.json` (branches 95.64) was banked on 2026-07-20, but CI never ran the ratchet, so
`master` drifted to branches 90.23 unnoticed. **Owner decision 2026-12-09:** keep the baseline (no
downward re-bank), run the ratchet in CI **report-only**, and pay the gap back in issue #23. When
`master` passes the ratchet again, a later PR makes the step blocking.

## Goal

Every CI run (PR to `master`, push to `master` / `deploy/**`) shows the merged coverage of all 4 shards
and the ratchet result against `coverage-baseline.json`. The coverage job **never turns the run red**:
it reports through the job summary and a `::warning::` annotation.

## Scope

Files: `.github/workflows/ci.yml` only. No change to `vitest.config.ts`, `coverage-baseline.json`,
`scripts/coverage-ratchet.ts` or `package.json` unless a step below proves it necessary (then say why
in the commit body).

## Task 1 — shards write blob reports with coverage

In job `test`, change the vitest step to:

```yaml
- run: npx vitest run --shard=${{ matrix.shard }}/4 --coverage --coverage.reportOnFailure --reporter=default --reporter=blob
```

Then upload the blob:

```yaml
- uses: actions/upload-artifact@v4
  if: ${{ !cancelled() }}
  with:
    name: blob-${{ matrix.shard }}
    path: .vitest-reports/*
    include-hidden-files: true # upload-artifact@v4 skips dot-folders by default
    retention-days: 1
```

**Traps to verify locally before committing (paste the evidence in the digest):**

1. Run `npx vitest run --shard=1/4 --coverage --coverage.reportOnFailure --reporter=default --reporter=blob`
   and record: exit code, wall time, and whether `.vitest-reports/` now holds a blob file.
   The shard must **not** fail on the 90% thresholds of `vitest.config.ts` (one shard covers ~25 %
   of the code). If it does, stop and report — do not lower or disable thresholds.
2. Compare the wall time with the same shard without `--coverage` (CI step timeout is 20 min; local
   2026-12-08 was 100–127 s per shard without coverage). Report both numbers.
3. Delete `.vitest-reports/` and `coverage/` afterwards; they must not be committed (check
   `.gitignore`; add `.vitest-reports/` to it if missing — the one allowed extra file).

## Task 2 — new job `coverage` (report-only)

````yaml
coverage:
  name: coverage (report-only)
  needs: test
  if: ${{ !cancelled() }}
  runs-on: ubuntu-latest
  env: same fake DATABASE_URL / DIRECT_URL block as the other jobs (postinstall needs them)
  steps:
    - checkout, setup-node (same versions as job `test`), npm ci
    - uses: actions/download-artifact@v4
      with:
        pattern: blob-*
        path: .vitest-reports
        merge-multiple: true
    - name: Merge shard coverage
      id: merge
      continue-on-error: true
      run: npx vitest --merge-reports --coverage --coverage.reportOnFailure --coverage.reporter=json-summary --coverage.reporter=text
    - name: Coverage ratchet (report-only, issue #23)
      if: ${{ always() }}
      continue-on-error: true
      run: |
        set -o pipefail
        npx tsx scripts/coverage-ratchet.ts 2>&1 | tee ratchet.txt || echo "::warning title=Coverage below baseline::see job summary (issue #23)"
        { echo '## Coverage ratchet (report-only)'; echo '```'; cat ratchet.txt; echo '```'; } >> "$GITHUB_STEP_SUMMARY"
````

Adjust the shell so the warning fires exactly when the ratchet exits non-zero, and the summary is
written in both cases. Add a Vietnamese comment above the job in the style of the file: what it is,
why it is report-only (owner 2026-12-09, issue #23, D-479), and that making it blocking is a separate
decision once `master` passes.

**Local check:** after running all 4 shards with the Task 1 command, run the merge command and the
ratchet locally; record the merged totals (expected ≈ statements 94.33 / branches 90.23 / functions
91.15 / lines 95.56) and the ratchet output. Those totals must match a plain
`npm run test:coverage:summary` within 0.1 — if they differ more, the merge is wrong: stop and report.

## Acceptance

- `ci.yml` is valid YAML (`npx --yes yaml-lint .github/workflows/ci.yml` or a node `yaml` parse).
- Evidence in the digest: shard exit code + timings with/without coverage, merged totals vs. single-run
  totals, ratchet output.
- One commit: `ci: báo coverage gộp 4 shard + ratchet ở chế độ chỉ báo (D-479, #23)`.
