import { Schema } from 'firebase/ai';
import { AiIntegrationError } from './errors';

export const MAX_CANDIDATES = 3;
export const MAX_INSTRUCTION_CHARS = 1200;
export const MAX_RATIONALE_CHARS = 400;

export interface RawCandidate {
  readonly systemInstruction: string;
  readonly rationale: string;
}

/** Firebase responseSchema mirroring the strict validator below. */
export const PROPOSAL_RESPONSE_SCHEMA = Schema.object({
  properties: {
    candidates: Schema.array({
      items: Schema.object({
        properties: {
          systemInstruction: Schema.string(),
          rationale: Schema.string()
        }
      })
    })
  }
});

const invalid = (why: string): AiIntegrationError =>
  new AiIntegrationError(
    'INVALID_RESPONSE',
    `Cloud proposal rejected: ${why}`,
    'Press "Generate cloud candidates" again. Malformed output is never used.'
  );

function exactKeys(obj: Record<string, unknown>, allowed: readonly string[], where: string): void {
  const keys = Object.keys(obj);
  const extra = keys.filter((k) => !allowed.includes(k));
  const missing = allowed.filter((k) => !keys.includes(k));
  if (extra.length) throw invalid(`${where} has unexpected fields: ${extra.join(', ')}`);
  if (missing.length) throw invalid(`${where} is missing fields: ${missing.join(', ')}`);
}

/** Strict validation of the model's raw text. Throws AiIntegrationError('INVALID_RESPONSE'). */
export function validateProposalJson(rawText: unknown): readonly RawCandidate[] {
  if (typeof rawText !== 'string' || rawText.trim() === '') throw invalid('empty response');
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw invalid('response is not valid JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw invalid('top level must be an object');
  }
  exactKeys(parsed as Record<string, unknown>, ['candidates'], 'response');
  const list = (parsed as { candidates: unknown }).candidates;
  if (!Array.isArray(list)) throw invalid('"candidates" must be an array');
  if (list.length < 1 || list.length > MAX_CANDIDATES) {
    throw invalid(`"candidates" must contain 1-${MAX_CANDIDATES} items (got ${list.length})`);
  }
  return list.map((item, i) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw invalid(`candidate ${i} must be an object`);
    }
    const o = item as Record<string, unknown>;
    exactKeys(o, ['systemInstruction', 'rationale'], `candidate ${i}`);
    const { systemInstruction, rationale } = o;
    if (typeof systemInstruction !== 'string' || typeof rationale !== 'string') {
      throw invalid(`candidate ${i} fields must be strings`);
    }
    const si = systemInstruction.trim();
    const ra = rationale.trim();
    if (si.length < 20 || si.length > MAX_INSTRUCTION_CHARS) {
      throw invalid(`candidate ${i} systemInstruction length must be 20-${MAX_INSTRUCTION_CHARS}`);
    }
    if (ra.length === 0 || ra.length > MAX_RATIONALE_CHARS) {
      throw invalid(`candidate ${i} rationale length must be 1-${MAX_RATIONALE_CHARS}`);
    }
    return { systemInstruction: si, rationale: ra };
  });
}
