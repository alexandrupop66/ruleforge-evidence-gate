# RuleForge — 29 Nov 2026 submission checkpoint (private archive)

**Purpose:** preserve the project's current state and evidence provenance without changing the stable source, publishing, deploying, or rewriting archived experiments. This is a private archive branch: the final Theo UI presentation files, bundled fonts and font licences are now committed byte-identically from the verified ZIP, but have **not been merged to main**.

## Exact archive and provenance

- **Complete RuleForge UI FINAL package** (source, build, fonts and SIL OFL 1.1 notices, tests/logs, screenshots and diffs): [Google Drive private ZIP](https://drive.google.com/file/d/1TT0aFjh1MWNEgJwlOeMeNwnbSQg6v_A-/view?usp=drivesdk).
- Filename: `RuleForge_UI_Integration_2026-11-29_FINAL.zip`
- Size: **9,221,559 bytes**.
- SHA-256: `188b5070ee26dfb6a028e40e83874a5dc5930c0acf8aebcb86997a052468c889`.
- ZIP CRC check and 176-file SHA-256 manifest checked independently on 29 Nov. Zip has 177 entries including the manifest.
- No `.env.local` file in the ZIP.
- **Previously approved stable UX V2**: GitHub branch `feature/ruleforge-ux-v2-approved-20261128`, commit `1177a8da725cbbd6308a29c97b4421786f6c7477`. [V2 Drive ZIP](https://drive.google.com/file/d/1PnRfbEJeVX1zOo47XexTlEGggqWhOJBH/view?usp=drivesdk).
- **Historical real hybrid evidence** (separate from final UI): GitHub branch `archive/hybrid-run2-20261124` and [archived Drive evidence](https://drive.google.com/file/d/1GQQ3Vml5bPCLCD-pngAZiE9-8ti1CURA/view).
- This checkpoint branch derives from approved UX V2 and adds the final Theo UI files (`index.html`, `src/ui/theme.css`, three bundled fonts and three licence/attribution files). The unchanged `src/main.ts` and `src/ui/stage2.ts` remain from V2. All eight committed files were verified byte-for-byte against the FINAL ZIP through matching Git blob SHA-1 values. Full build, screenshots, diffs, logs and packaged source remain preserved in the private Drive ZIP. Original and V2 Git history are untouched.

## Final UI: what was reported and what was checked

Theo's light-theme layer was applied on top of approved UX V2, with three local WOFF2 fonts and two matching SIL OFL notices. The UI integration report says `src/main.ts` and `src/ui/stage2.ts` were byte-identical to UX V2; visual changes are chiefly `src/ui/theme.css` and `index.html`. The distribution contains full source, build, diff and test logs. Claude reported 106/106 unit tests, 90/90 browser simulation checks, typecheck and build success, plus font load checks. Logs are in the Drive ZIP. These results are **not** a live Firebase/Nano end-to-end validation.

## Real execution: 29 Nov 2026 (final Theo UI)

Claude's local real-run report (currently on Theo's desktop; **raw 18-file evidence package has not been uploaded here**):
- Genuine Gemini Nano on-device: 15/15 diagnostic tickets, all `ON_DEVICE`, without model cloud fallback.
- No errors, so Firebase proposal and Evidence Gate steps correctly remained disabled.
- App Check/reCAPTCHA network exchanges are separate from model inference.
- Status: Nano **PASS**; Cloud, Gate and complete final-UI hybrid integration **INCONCLUSIVE**.
- Do **not** claim the final Theo UI has executed a full Nano → Cloud → Gate run.

Local-only evidence folder: `E:\Proiect tata\RuleForge_REAL_HYBRID_TEST_2026-11-29`. It must be separately uploaded to preserve the raw new-run screenshots/exports; this checkpoint cannot stand in for them.

## Real execution: 24 Nov 2026 (historical independent-v1)

Per verified historical exports and subsequent local review:
- Real Nano `ON_DEVICE` diagnostic: 14/15; error RF-ID06.
- Cloud `gemini-3.5-flash-lite` received the diagnostic error and produced **two** candidate rules.
- Evidence Gate validation baseline **15/15**; each candidate **13/15** with 0 improved and 2 regressed cases.
- Both candidates were **REJECTED**; final `NO_DEMONSTRATED_IMPROVEMENT`. Holdout **NOT** executed.
- Protocol limitation: diagnostic was run twice on 24 Nov (approximately 18:30 and 19:11) and cloud used the latter; predictions were reported identical. This deviation must be disclosed, and repeated evaluations on the same validation split are not independent validation sets.
- Do not claim an accuracy improvement or independent human gold-label verification without separate evidence.
- Frozen protocol rules out a selective extra `independent-v1` run; none was run on 29 Nov.

## Submission video guardrails (not yet rendered/published)

- Goal: an English video under **3 minutes**; target approximately 130–145 seconds, 1920×1080 MP4.
- Start with genuine historical `15/15 → 13/15 → REJECTED` evidence: compelling hook in first 3–5 seconds; distinct mechanism clear within 20–30 seconds.
- RuleForge's message: **AI proposes. Evidence decides.**
- Show final-UI genuine 29 Nov Nano 15/15 separately from archived 24 Nov Nano → Cloud → Gate outcome, with prominent date/source labels. Never stitch them into a fictional single live run.
- **No scrolling** in recording; frame actions and confirmations near each other, check legibility at 1366×768; accessible minimal captions, natural English narration or clear subtitles, fast purposeful editing without generic AI stock imagery.
- No fake ACCEPTED run, invented users, new experiments, unreviewed holdout, or implication of production deployment.
- Claude local video production was authorised, but **no actual video artifact has been uploaded or verified here**. Publication to YouTube and final Devpost submission require separate user approval.

## Outstanding work at this checkpoint

1. Upload the 18-file 29 Nov local real-test evidence (as a ZIP with redaction and manifest) and any submission evidence package created locally.
2. Render/review the honest competition video and verify its technical claims; video is **not yet saved** here.
3. Review Devpost project submission, judge access, repo/public release/license and deadlines against current official rules **before** publishing. This private archive is not the public submission.
4. Do not merge or alter stable sources without an approved and tested integration. No deployment was performed.

All links above are private or access-controlled, unless the owner later changes sharing.