# Overnight Quality Log

## 2026-12-26 00:01 IST — mobile result-flow and keyboard accessibility

- **Problem found:** On touch layouts, vehicle and arena selectors are intentionally hidden while driving. The result screen's Change Test action closed the report but previously left the driving-state class applied, so selectors could remain hidden and prevent choosing another test. Separately, global arrow-key steering handlers could intercept arrow keys while the launch-power range input had focus.
- **Change made:** The `polish/result-flow-accessibility` branch removes the driving-state class when finishing the result flow and excludes form controls from the global keyboard steering path. The browser smoke test now checks that Change Test restores both selectors and that the focused launch-power slider responds to ArrowRight.
- **Test evidence:** GitHub Actions run [51823509241](https://github.com/aman482006-beep/Crash-Test/actions/runs/51823509241) completed successfully on commit `67dccabfe46e5e4bc078f43914ffef8c4a9b0686`. The production TypeScript/Vite build, headless Chromium desktop and portrait-mobile smoke test, screenshot upload, package-size check, and Playables ZIP packaging all passed. Artifact `Crash-Test-Lab-Playables` (ID `17862554606`, 1,722,766 bytes) was produced by that run.
- **Unresolved risks:** These are automated Chromium checks using headless rendering and mocked Playgama integration, not real-device tests, human playtesting, or Playgama approval. Physics credibility and repeatability still need hands-on evaluation across devices.
- **Next highest-priority candidate:** Validate impact consistency and replay/reset lifecycle under repeated runs; add deterministic assertions for score/destruction bounds and verify no stale debris, bodies, or event state survives reset.

## 2026-12-26 01:05 IST — repeated mobile crash and replay regression coverage

- **Problem found:** The existing browser smoke test verified that Change Test restored the mobile selectors, but stopped after selecting a different vehicle. It did not prove that a second crash in the same page could complete after the result transition; stale result flags, physics state, or debris lifecycle issues could therefore escape coverage.
- **Change made:** Extended the mobile Playwright flow to launch a second crash after Change Test and vehicle reselection, then assert that a fresh result screen appears, destructible objects move, and no browser runtime errors occur. This is a regression test addition; it does not claim that physics are deterministic across devices.
- **Test evidence:** Previous run [51829690395](https://github.com/aman482006-beep/Crash-Test/actions/runs/51829690395) passed the production build, desktop and mobile browser smoke tests, screenshot upload, and Playables ZIP packaging on the prior commit. The new repeated-run assertion is awaiting CI on this commit.
- **Unresolved risks:** The current test uses headless Chromium, software WebGL, and mocked Playgama Bridge. It does not measure frame-time stability or memory growth on physical devices, and it exercises only two sequential mobile runs.
- **Next highest-priority candidate:** If this test passes, add a longer repeated-run soak test with explicit telemetry bounds for score, debris count, and runtime errors; inspect the reset cleanup routine before changing physics behaviour.
