# IMPLEMENTATION_STATUS — Multiplayer v2

Factual tracker. Levels: Planned → Implemented locally → Verified locally →
Backend deployed → Frontend deployed → Production verified.

| Item                                                | Planned | Impl. local | Verified local                                                            | Backend deployed | Frontend deployed | Prod verified |
| --------------------------------------------------- | ------- | ----------- | ------------------------------------------------------------------------- | ---------------- | ----------------- | ------------- |
| Documentation package (this folder)                 | ✅      | ✅          | —                                                                         | n/a              | n/a               | n/a           |
| Phase 00 discovery                                  | ✅      | ✅          | ✅ (source + live-schema audit)                                           | n/a              | n/a               | n/a           |
| Phase 01 product decisions                          | ✅      | ✅          | ✅                                                                        | n/a              | n/a               | n/a           |
| Surrender (`surrendered` status + RPC + action)     | ✅      | ✅          | ✅ reviewed (verify green; RPC/e2e pending migration)                     | —                | —                 | —             |
| DNF-aware finalize/ranking                          | ✅      | ✅          | ✅ reviewed (code done; needs live verification)                          | —                | —                 | —             |
| Live gameplay UX (HUD/countdown/standings/panels)   | ✅      | ✅          | ✅ reviewed (verify + build + multiplayer e2e green)                      | —                | —                 | —             |
| Results redesign (header/standings/DNF/perf/review) | ✅      | ✅          | ✅ reviewed (verify + build + mp/history e2e + 70/70 suite green)         | —                | —                 | —             |
| Rematch/lobby readiness polish                      | ✅      | ✅          | ✅ reviewed (verify + build + rematch/ready-gate e2e + 70/70 suite green) | —                | —                 | —             |
| Integration/regression pass (Phase 07)              | ✅      | ✅          | ✅ reviewed (70/70 suite + 9/9 combined mp-spec run green)                | —                | —                 | —             |
| Survival Challenge spec (Phase 06)                  | ✅ spec | —           | —                                                                         | —                | —                 | —             |
| Release readiness audit (Phase 08)                  | ✅      | ✅          | ✅ local gates green; prod gates await authorization                      | —                | —                 | —             |

**Nothing has been deployed or committed for v2.** Supabase project may be
paused (free tier) — restore in dashboard before any DB inspection/migration.
