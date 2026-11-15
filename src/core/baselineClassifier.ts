import { parseCategoryOutput } from './evidenceGate';
import {
  ClassificationPrediction,
  RuleSet,
  SupportTicket,
  TICKET_CATEGORIES,
  TicketCategory,
  TicketClassifier
} from './types';

export interface KeywordLexicon {
  readonly category: TicketCategory;
  readonly terms: readonly string[];
}

export const NAIVE_LEXICON: readonly KeywordLexicon[] = Object.freeze([
  {
    category: 'BILLING_DISPUTE',
    terms: ['charged', 'invoice', 'refund', 'billed', 'fee', 'card', 'overcharge', 'vat', 'credit']
  },
  {
    category: 'SUBSCRIPTION_CANCELLATION',
    terms: ['cancel', 'subscription', 'auto-renew', 'terminate', 'discontinue', 'trial', 'renew']
  },
  {
    category: 'TECHNICAL_OUTAGE',
    terms: ['503', '502', '504', '500', 'error', 'crashed', 'timeout', 'freeze', 'down', 'broken']
  },
  {
    category: 'ACCOUNT_RECOVERY',
    terms: ['password', 'locked', '2fa', 'mfa', 'authenticator', 'passkey', 'login', 'ownership']
  }
]);

/**
 * Unbiased local lexical classifier used strictly for offline structural verification
 * of the pipeline before Firebase AI Logic integration in Stage 2.
 * Scores each category by unweighted term frequency and breaks ties in canonical category order.
 */
export class LexicalBaselineClassifier implements TicketClassifier {
  private readonly lexicon: readonly KeywordLexicon[];

  constructor(lexicon: readonly KeywordLexicon[] = NAIVE_LEXICON) {
    this.lexicon = lexicon;
  }

  async classify(
    ticketText: string,
    _rule: RuleSet
  ): Promise<{ rawOutput: string; latencyMs: number; source: 'LOCAL_DETERMINISTIC' }> {
    const start = performance.now();
    const lower = ticketText.toLowerCase();

    let bestCategory: TicketCategory = TICKET_CATEGORIES[0];
    let bestScore = -1;

    for (const entry of this.lexicon) {
      let score = 0;
      for (const term of entry.terms) {
        if (lower.includes(term)) {
          score += 1;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestCategory = entry.category;
      }
    }

    const latencyMs = Math.max(0, performance.now() - start);
    return {
      rawOutput: bestCategory,
      latencyMs,
      source: 'LOCAL_DETERMINISTIC'
    };
  }
}

export async function classifyBatch(
  tickets: readonly SupportTicket[],
  classifier: TicketClassifier,
  rule: RuleSet
): Promise<readonly ClassificationPrediction[]> {
  const results: ClassificationPrediction[] = [];
  for (const ticket of tickets) {
    const res = await classifier.classify(ticket.text, rule);
    results.push({
      ticketId: ticket.id,
      rawOutput: res.rawOutput,
      parsedCategory: parseCategoryOutput(res.rawOutput),
      latencyMs: res.latencyMs,
      source: res.source
    });
  }
  return results;
}
