# RuleForge — preserved checkpoint (29/11/2026)

**Status:** Final UI release archived, real Nano confirmed on final UI, complete hybrid evidence exists from an older independent experiment. Video, publication and Devpost submission are NOT yet completed.

## Approved final UI
- Archive: `RuleForge_UI_Integration_2026-11-29_FINAL.zip` (9,221,559 bytes), SHA-256 `188b5070ee26dfb6a028e40e83874a5dc5930c0acf8aebcb86997a052468c889`.
- Contains the complete source/build, UI design integration by Theo, three WOFF2 files and required OFL licences, tests, screenshot evidence and manifest (176/176 verified).
- Claude reported 106/106 unit tests, 90/90 simulated-browser checks, typecheck PASS and production build PASS. Those test suites have not been independently rerun by ChatGPT.
- This Git branch is based on the **approved UX V2** and adds only byte-matched presentation changes, font binaries, licensing and release notes. No core AI, Firebase, Evidence Gate, dataset or benchmark code has been changed. Stable branches are preserved.
- Private Drive FINAL release: https://drive.google.com/file/d/1TT0aFjh1MWNEgJwlOeMeNwnbSQg6v_A-/view

## Live final-UI test — 29/11/2026
- Local operator/Claude reported actual Chrome Gemini Nano classification 15/15 diagnostic tickets, all **ON_DEVICE**, with no model-cloud fallback.
- With zero mistakes, cloud generation was correctly **NOT NEEDED** and Evidence Gate **LOCKED**. This did NOT test a complete cloud/gate cycle through the final UI.
- Auth traffic (App Check/reCAPTCHA) was observed. Holdout was not run. The temporary `.env.local` was removed from the isolated test workspace.
- Evidence directory reported on Theo's desktop: `E:\Proiect tata\RuleForge_REAL_HYBRID_TEST_2026-11-29` (18-file manifest). **The complete directory has not been uploaded here**; this summary is report-derived, not an independent audit of those files.

## Historic genuine hybrid run — 24/11/2026
- Frozen archive: `RuleForge_Hybrid_Run2_COMPLETE_Evidence_2026-11-24.zip`, SHA-256 `2060e80d54e9945a2f5ee91450d21a1b4ed4a79933945fe572c43d91fa84bcf1`.
- The archive's `REPORT.json` and exported evidence record: Nano **14/15 ON_DEVICE** (RF-ID06), Firebase AI Logic `gemini-3.5-flash-lite` **IN_CLOUD** generated two rule candidates, validation baseline **15/15**, each candidate **13/15**, both **REJECTED**, final `NO_DEMONSTRATED_IMPROVEMENT`. Holdout never run.
- Two validation passes used the same validation cohort; these are not independent data sets. A prior run saw a cloud HTTP 500 and a separate cloud-only smoke test obtained HTTP 200; both are preserved.
- Protocol caveats: the diagnostic was run twice on 24/11 and the cloud step used the second diagnostic; matching predictions were reported. Independent human gold-label review was not documented. Do NOT claim full protocol compliance or improved performance.
- This run establishes **regression rejection in the historical independent experiment**, NOT final-UI full end-to-end verification.
- Private Drive: https://drive.google.com/file/d/1GQQ3Vml5bPCLCD-pngAZiE9-8ti1CURA/view

## Submission and boundaries
- Recorded deadline: **30/11/2026 22:00 GMT**; check current official submission requirements before final publication.
- No completed/uploaded video or confirmed Devpost submission as of this checkpoint.
- No data/model fabrications, no merging historical and final-UI runs into one fictional run, no forced ACCEPTED verdict. Do not rerun the frozen protocol for a convenient result.
- Do not publish repository, upload video, deploy, or expose credentials without separate express authorisation.
- Remaining items: upload separate 29/11 live-run evidence from Theo's desktop; finalise/verify video; prepare judge access, licence/README and submission.
