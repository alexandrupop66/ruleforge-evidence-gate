# RuleForge | Hybrid Run 2 | Frozen evidence (24/11/2026)

## Archive (private Google Drive)

[Complete immutable evidence ZIP](https://drive.google.com/file/d/1GQQ3Vml5bPCLCD-pngAZiE9-8ti1CURA/view?usp=drivesdk)

- ZIP filename: `RuleForge_Hybrid_Run2_COMPLETE_Evidence_2026-11-24.zip`
- ZIP size: **27,922 bytes**
- ZIP SHA-256: `2060e80d54e9945a2f5ee91450d21a1b4ed4a79933945fe572c43d91fa84bcf1`
- Archive is private in `RuleForge - BuildHybridAI 2026`.
- This GitHub branch contains an evidence index only. Raw, byte-for-byte JSON exports and the benchmark / cloud probe source bundles are in the ZIP. Original JSON files were not altered.

## Experimental results

1. **Run 1 (frozen):** Real ON_DEVICE Nano: 14/15 correct, diagnostic error RF-ID06. Firebase cloud generation failed; HTTP 500 independently observed. The older failure JSON labelled it `NETWORK_UNAVAILABLE`; retain the original export, do not rewrite history.
2. **Separate cloud-only check:** Firebase AI Logic `gemini-3.5-flash-lite` returned HTTP 200, `IN_CLOUD`, 1 structured candidate. This is a smoke test, NOT a substitute for the failed Run 1.
3. **Run 2 (frozen):** ON_DEVICE Nano diagnostic 14/15. Firebase AI Logic `IN_CLOUD` produced two candidates from RF-ID06. The ON_DEVICE validation baseline scored **15/15** in both runs. Both candidates scored **13/15** in each validation, each with net −2 classifications and regression failures.
4. **Final:** `NO_DEMONSTRATED_IMPROVEMENT`, both candidates rejected; `baselineFlipCount=0`; `holdoutExecuted=false`.

Important: The baseline has macro-F1 = 1.0 on this targeted validation cohort. The strictly-positive-gain requirement is impossible to meet on this cohort. Both candidates did show actual, reproducible negative changes. **The demonstrated achievement is real hybrid execution and fail-closed rejection of regressions, not an accuracy improvement.**

## Reproducibility

- Export-embedded benchmark ID: `RF-EDGE-20261122-V1`.
- Benchmark dataset SHA-256: `7b63b948004438fb6535acb00f6771dc509708d83ad43a425a18a2a5ec82852c`.
- Export-embedded baseline commit: `bcacbd2d40d61bdfcc3a999a9890207e7d141809`.
- Error-classification patch (separate branch): `43034474b701aac40db96ff3cbc1fdc673732c31`.
- SHA-256 manifest for all individual evidence files is contained in `MANIFEST.json` and `SHA256SUMS.txt` in the ZIP.
- No holdout executed; no selective reruns; no new candidates; no changes to code, tests, benchmark, model settings or original exports.
