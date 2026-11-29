# RuleForge: Hybrid AI Evidence Gate

**AI proposes. Evidence decides.**

RuleForge is a browser-based proof of concept for safer AI-assisted rule improvement. **Gemini Nano** classifies synthetic support tickets on-device through **Firebase AI Logic**. When the diagnostic run finds errors, a **Gemini cloud model** can propose replacement instructions. An independent, deterministic **Evidence Gate** tests those candidates on a separate validation set and rejects changes that regress.

**Competition:** [#BuildHybridAI 2026](https://firebasehybridaihackathon.devpost.com/) · **Platform:** Web (desktop Chrome) · **Status:** tested hackathon prototype, **not** a production service.

> **Evidence boundary:** The final interface completed a real 15/15 on-device diagnostic on 29 November 2026; it correctly made **no** cloud proposal call because there were no mistakes. The full on-device → cloud → gate sequence was demonstrated separately in the archived **independent-v1** experiment on 24 November 2026. These were **not** one continuous final-UI execution.

## Why this matters

A cloud-generated change may sound convincing but perform worse than the current rule. RuleForge prevents the generator from deciding its own success. An unverified, regressive or unavailable result does not automatically advance.

```text
Synthetic ticket  →  Gemini Nano (ON_DEVICE)  →  Diagnostic errors?
                                                    │
                                          None ──────┴── Stop: cloud not needed
                                                    │ Errors only
                                                    ▼
                                  Firebase AI Logic / Gemini Cloud
                                         candidate instructions
                                                    │
                                                    ▼
                                 Gemini Nano on validation tickets
                                                    │
                                                    ▼
                                     Deterministic Evidence Gate
                                      → ACCEPT / REJECT evidence
```

The cloud stage receives the **current instruction and the misclassified synthetic diagnostic examples** (ticket text, expected and predicted labels). The application guards against sending validation or holdout records for proposals. It does not fine-tune Nano's model weights, silently fall back from local to cloud classification or automatically publish a new rule.

## Verified results and limitations

| Real execution | What ran | Observed result |
| --- | --- | --- |
| **29 Nov 2026 — final Theo UI** | Gemini Nano locally in Chrome through Firebase AI Logic | **15/15** diagnostic tickets, `ON_DEVICE` provenance; cloud and gate correctly skipped because there were zero errors. |
| **24 Nov 2026 — archived `independent-v1`** | Gemini Nano → Gemini Cloud → Evidence Gate | Diagnostic **14/15**. One error generated **two** cloud candidate rules. Validation baseline **15/15**; each candidate **13/15**, with **0 improvements and 2 regressions**. Both **REJECTED**. |

**Historical verdict:** `NO_DEMONSTRATED_IMPROVEMENT`. We do **not** claim an accuracy improvement. The gate's demonstrated value was rejecting inferior proposals.

**Methodological limitations:** The independent-v1 primary diagnostic was executed twice and the cloud step used the second run. Both validation evaluations reused the same 15-ticket split rather than independent test sets. Independent human review of the gold labels was not documented; the frozen protocol was a draft. The original 30-ticket holdout was **not evaluated**. These data are small, synthetic and do not establish generalisation. Cloud and gate were **not** exercised end-to-end through the **final** UI.

The visual test harness uses fake models and is deliberately marked **SIMULATION HARNESS**. Its passing tests must not be mistaken for live inference.

## Try RuleForge locally

The repository contains the application source, assets, test suite and an optional independent experimental runner. There is **no hosted live demo** in this repository and **no public Firebase project configuration**.

Prerequisites:
- Node.js **22+**, npm and desktop Google Chrome with compatible Gemini Nano on-device model support.
- Your own Firebase web app with **Firebase AI Logic / Gemini Developer API** and **Firebase App Check** configured for your authorised localhost origin.
- Internet connectivity for App Check and the optional Gemini Cloud proposal stage. On-device model availability depends on Chrome, hardware and model installation; there is **no fallback**.

```powershell
git clone https://github.com/alexandrupop66/ruleforge-evidence-gate.git
cd ruleforge-evidence-gate
npm ci
Copy-Item .env.example .env.local
# Fill .env.local with your own Firebase web app and App Check values.
# Do not commit the file or share registered App Check debug tokens.
npm.cmd run dev
```

Open **http://localhost:5173/** in compatible desktop Chrome. Proceed through the four numbered stages. Cloud and gate stages remain unavailable if the local diagnostic is perfect or local provenance cannot be verified. See **[SETUP.md](SETUP.md)** for the complete procedure, safety caveats and verification commands.

A working Firebase project and Nano-capable Chrome environment are currently required for a real demo. Judges **cannot** reproduce the cloud stage merely by cloning the repository without configuring authorised Firebase access. A deployable or judge-accessible hosted demonstration has **not** been verified.

## Test without real AI calls

```powershell
npm ci
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run dev
# In a SECOND terminal, with Chrome installed:
npm.cmd run test:browser
```

The final local-release testing report recorded **106/106 unit tests**, **90/90 simulation browser checks**, successful typecheck and production build. These are historical local logs, not a GitHub Actions or newly run CI result for this branch. Use the commands above to reproduce them.

The browser harness is at `/tests/browser/harness.html`, clearly labelled as a **simulation**, and does not establish real Nano or Firebase Cloud execution.

## Implementation map

- `src/ai/firebaseClient.ts` — Firebase AI Logic, App Check, `InferenceMode.ONLY_ON_DEVICE` and `ONLY_IN_CLOUD`.
- `src/ai/onDeviceClassifier.ts` and `inferenceSource.ts` — local classification and strict source verification.
- `src/ai/diagnostic.ts` and `cloudProposer.ts` — ON_DEVICE diagnostics and error-only cloud proposals.
- `src/ai/selection.ts` and `src/core/evidenceGate.ts` — local candidate evaluation and deterministic gate.
- `src/ui/stage2.ts`, `src/ui/theme.css` — final four-step experience and Theo's visual presentation.
- `experiments/independent-v1/` — separate frozen-benchmark runner. Its canonical benchmark input is selected manually and is **not bundled** in this repository; see its README for integrity requirements and historical limitations.
- `tests/` — unit and browser-simulation checks.

## Built for the hackathon

The November 2026 work implemented the Firebase AI Logic hybrid path, on-device provenance checks, cloud rule proposer, fail-closed selection, experimental runner, evidence exports, automated tests and a refined responsive interface. The interface design includes contribution from Theo and AI-assisted implementation using Claude Code. The application was not previously a public production product.

## Security and privacy boundaries

- Never commit real `.env.local`, Firebase tokens, production keys, customer information or diagnostic exports containing sensitive data.
- **App Check debug tokens are credentials.** Register them only in your own Firebase Console, for local development. An unregistered token will not provide legitimate access.
- All included support tickets are synthetic examples. The optional cloud stage transmits synthetic diagnostic mistakes; it is not offline.
- The application is a prototype, **not** a security-certified or production-deployed decision engine.
- Public repository readiness is tracked separately from historical test success. See the review notes in the release-preparation branch.

## Licence and acknowledgements

The RuleForge application code is prepared for distribution under the **[Apache License 2.0](LICENSE)**, subject to confirmation that all contributors have authorised the release. The bundled **Atkinson Hyperlegible** and **Big Shoulders Display** fonts are separately licensed under **SIL OFL 1.1**, with complete notices in [`licenses/`](licenses/). Firebase and other third-party packages retain their respective licences.

**RuleForge: AI proposes. Evidence decides.**
