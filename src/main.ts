import { classifyBatch, LexicalBaselineClassifier } from './core/baselineClassifier';
import {
  getDatasetSplitCounts,
  getDiagnosticTickets,
  getValidationTickets
} from './core/dataset';
import { evaluatePredictions } from './core/evidenceGate';
import { RuleSet, TICKET_CATEGORIES } from './core/types';
import { mountStage2 } from './ui/stage2';
import './ui/theme.css';

const INITIAL_RULE: RuleSet = {
  id: 'rule-v0',
  version: '0.1.0-lexical',
  systemInstruction:
    'Classify the customer support ticket into BILLING_DISPUTE, SUBSCRIPTION_CANCELLATION, TECHNICAL_OUTAGE, or ACCOUNT_RECOVERY.',
  createdAtIso: '2026-11-14T00:00:00.000Z'
};

async function renderStage1Diagnostics(): Promise<void> {
  const app = document.getElementById('app');
  if (!app) return;

  const counts = getDatasetSplitCounts();
  const diagTickets = getDiagnosticTickets();
  const valTickets = getValidationTickets();
  const classifier = new LexicalBaselineClassifier();

  const diagPreds = await classifyBatch(diagTickets, classifier, INITIAL_RULE);
  const diagEval = evaluatePredictions(diagTickets, diagPreds);

  const valPreds = await classifyBatch(valTickets, classifier, INITIAL_RULE);
  const valEval = evaluatePredictions(valTickets, valPreds);

  const classRows = TICKET_CATEGORIES.map((cat) => {
    const m = diagEval.perClass[cat];
    return `<tr>
      <td>${cat}</td>
      <td>${m.support}</td>
      <td>${m.truePositives}</td>
      <td>${m.falsePositives}</td>
      <td>${m.falseNegatives}</td>
      <td>${(m.precision * 100).toFixed(1)}%</td>
      <td>${(m.recall * 100).toFixed(1)}%</td>
      <td>${m.f1.toFixed(3)}</td>
    </tr>`;
  }).join('');

  app.innerHTML = `
    <header class="hero">
      <h1>RuleForge</h1>
      <p class="lead">RuleForge helps a small AI sort customer support tickets more accurately. It only accepts a better rule when it is proven on tickets the AI has not seen.</p>
      <ol class="how">
        <li><span class="tier tier-device">On-device AI</span> tries the tickets and shows where it makes mistakes.</li>
        <li><span class="tier tier-cloud">Cloud AI</span> suggests improved rules based on those mistakes.</li>
        <li>The <strong>Evidence Gate</strong> tests every suggestion on separate tickets and approves a rule only if it truly performs better.</li>
      </ol>
      <p><span class="badge">Baseline Execution Source: LOCAL_DETERMINISTIC (local lexical stub, not AI)</span></p>
      <p class="muted">Dataset verified: <strong>${counts.total} tickets</strong> (Diagnostic: ${counts.diagnostic} | Validation: ${counts.validation} | Lockbox Holdout: ${counts.holdout} untouched)</p>
    </header>
    <details class="card" data-key="stage1-diag">
      <summary><h2>Stage 1 Lexical Diagnostic Baseline — LOCAL_DETERMINISTIC, display only (N = ${diagEval.totalTickets})</h2></summary>
      <p>Accuracy: <strong>${(diagEval.accuracy * 100).toFixed(1)}%</strong> (${diagEval.correctCount}/${diagEval.totalTickets}) | Macro-F1: <strong>${diagEval.macroF1.toFixed(3)}</strong> | Invalid Outputs: <strong>${diagEval.invalidOutputCount}</strong></p>
      <div class="tablewrap" tabindex="0" role="region" aria-label="Stage 1 per-category metrics"><table>
        <thead>
          <tr>
            <th>Category</th><th>Support</th><th>TP</th><th>FP</th><th>FN</th><th>Precision</th><th>Recall</th><th>F1</th>
          </tr>
        </thead>
        <tbody>${classRows}</tbody>
      </table></div>
      <p>Misclassified Diagnostic IDs: <code>${diagEval.misclassifiedTicketIds.join(', ') || 'None'}</code></p>
    </details>
    <details class="card" data-key="stage1-val">
      <summary><h2>Stage 1 Lexical Validation Baseline — LOCAL_DETERMINISTIC, display only (N = ${valEval.totalTickets})</h2></summary>
      <p>Accuracy: <strong>${(valEval.accuracy * 100).toFixed(1)}%</strong> (${valEval.correctCount}/${valEval.totalTickets}) | Macro-F1: <strong>${valEval.macroF1.toFixed(3)}</strong></p>
    </details>
  `;

  // Stage 2: the Stage 1 lexical results are display-only. The cloud proposer is fed exclusively by
  // the on-device (Nano) diagnostic workflow. It is mounted directly under the dataset header so the
  // four-step workflow is visible without scrolling past the Stage 1 tables.
  const stage2Host = document.createElement('div');
  app.insertBefore(stage2Host, app.children[1] ?? null);
  mountStage2(stage2Host, INITIAL_RULE);
}

void renderStage1Diagnostics();
