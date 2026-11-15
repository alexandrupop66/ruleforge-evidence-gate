import { classifyBatch, LexicalBaselineClassifier } from './core/baselineClassifier';
import {
  getDatasetSplitCounts,
  getDiagnosticTickets,
  getValidationTickets
} from './core/dataset';
import { evaluatePredictions } from './core/evidenceGate';
import { RuleSet, TICKET_CATEGORIES } from './core/types';
import { mountStage2 } from './ui/stage2';
import type { DiagnosticError } from './ai/cloudProposer';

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
    <div class="card">
      <h1>RuleForge — Stage 1 Core Foundation</h1>
      <p><span class="badge">Baseline Execution Source: LOCAL_DETERMINISTIC (local lexical stub, not AI)</span></p>
      <p>Dataset verified: <strong>${counts.total} tickets</strong> (Diagnostic: ${counts.diagnostic} | Validation: ${counts.validation} | Lockbox Holdout: ${counts.holdout} untouched)</p>
    </div>
    <div class="card">
      <h2>Diagnostic Split Baseline (N = ${diagEval.totalTickets})</h2>
      <p>Accuracy: <strong>${(diagEval.accuracy * 100).toFixed(1)}%</strong> (${diagEval.correctCount}/${diagEval.totalTickets}) | Macro-F1: <strong>${diagEval.macroF1.toFixed(3)}</strong> | Invalid Outputs: <strong>${diagEval.invalidOutputCount}</strong></p>
      <table>
        <thead>
          <tr>
            <th>Category</th><th>Support</th><th>TP</th><th>FP</th><th>FN</th><th>Precision</th><th>Recall</th><th>F1</th>
          </tr>
        </thead>
        <tbody>${classRows}</tbody>
      </table>
      <p>Misclassified Diagnostic IDs: <code>${diagEval.misclassifiedTicketIds.join(', ') || 'None'}</code></p>
    </div>
    <div class="card">
      <h2>Validation Split Baseline (N = ${valEval.totalTickets})</h2>
      <p>Accuracy: <strong>${(valEval.accuracy * 100).toFixed(1)}%</strong> (${valEval.correctCount}/${valEval.totalTickets}) | Macro-F1: <strong>${valEval.macroF1.toFixed(3)}</strong></p>
    </div>
  `;

  // Stage 2: errors of the local baseline on the diagnostic split (the only data the proposer may see).
  const predById = new Map(diagPreds.map((p) => [p.ticketId, p]));
  const diagnosticErrors: DiagnosticError[] = [];
  for (const t of diagTickets) {
    const p = predById.get(t.id);
    const predicted = p?.parsedCategory ?? 'INVALID_OUTPUT';
    if (predicted !== t.expectedCategory) diagnosticErrors.push({ ticket: t, predicted });
  }
  const stage2Host = document.createElement('div');
  app.appendChild(stage2Host);
  mountStage2(stage2Host, INITIAL_RULE, diagnosticErrors);
}

void renderStage1Diagnostics();
