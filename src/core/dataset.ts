import rawTickets from '../data/tickets.json';
import {
  DiagnosticTicket,
  HoldoutTicket,
  SupportTicket,
  TICKET_CATEGORIES,
  TicketCategory,
  ValidationTicket
} from './types';

export interface DatasetSplitCounts {
  readonly diagnostic: number;
  readonly validation: number;
  readonly holdout: number;
  readonly total: number;
}

export class DatasetIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatasetIntegrityError';
  }
}

function isValidCategory(value: unknown): value is TicketCategory {
  return (
    typeof value === 'string' &&
    (TICKET_CATEGORIES as readonly string[]).includes(value)
  );
}

/**
 * Validates dataset structure, uniqueness of IDs, and exact split counts (15 / 15 / 30).
 */
export function validateDataset(tickets: readonly unknown[]): readonly SupportTicket[] {
  const seenIds = new Set<string>();
  const seenTexts = new Set<string>();
  const validated: SupportTicket[] = [];

  for (const item of tickets) {
    if (typeof item !== 'object' || item === null) {
      throw new DatasetIntegrityError('Ticket entry must be a non-null object.');
    }
    const record = item as Record<string, unknown>;
    const id = record.id;
    const split = record.split;
    const text = record.text;
    const expectedCategory = record.expectedCategory;

    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new DatasetIntegrityError('Ticket id must be a non-empty string.');
    }
    if (seenIds.has(id)) {
      throw new DatasetIntegrityError(`Duplicate ticket id detected: ${id}`);
    }
    seenIds.add(id);

    if (split !== 'diagnostic' && split !== 'validation' && split !== 'holdout') {
      throw new DatasetIntegrityError(`Invalid split "${String(split)}" on ticket ${id}`);
    }

    if (typeof text !== 'string' || text.trim().length < 20) {
      throw new DatasetIntegrityError(`Ticket ${id} has invalid or too-short text.`);
    }
    const normalizedText = text.trim().toLowerCase();
    if (seenTexts.has(normalizedText)) {
      throw new DatasetIntegrityError(`Duplicate ticket text detected on ticket ${id}`);
    }
    seenTexts.add(normalizedText);

    if (!isValidCategory(expectedCategory)) {
      throw new DatasetIntegrityError(
        `Invalid expectedCategory "${String(expectedCategory)}" on ticket ${id}`
      );
    }

    validated.push(
      Object.freeze({
        id,
        split,
        text: text.trim(),
        expectedCategory
      })
    );
  }

  const diagCount = validated.filter((t) => t.split === 'diagnostic').length;
  const valCount = validated.filter((t) => t.split === 'validation').length;
  const holdCount = validated.filter((t) => t.split === 'holdout').length;

  if (diagCount !== 15 || valCount !== 15 || holdCount !== 30) {
    throw new DatasetIntegrityError(
      `Expected 15 diagnostic, 15 validation, 30 holdout tickets; found ${diagCount}/${valCount}/${holdCount}.`
    );
  }

  return Object.freeze(validated);
}

const ALL_TICKETS: readonly SupportTicket[] = validateDataset(rawTickets as unknown[]);

export function getDiagnosticTickets(): readonly DiagnosticTicket[] {
  return Object.freeze(
    ALL_TICKETS.filter((t): t is DiagnosticTicket => t.split === 'diagnostic').map((t) =>
      Object.freeze({ ...t, split: 'diagnostic' as const, __brand: 'DiagnosticTicket' as const })
    )
  );
}

export function getValidationTickets(): readonly ValidationTicket[] {
  return Object.freeze(
    ALL_TICKETS.filter((t): t is ValidationTicket => t.split === 'validation').map((t) =>
      Object.freeze({ ...t, split: 'validation' as const, __brand: 'ValidationTicket' as const })
    )
  );
}

export function getHoldoutTickets(): readonly HoldoutTicket[] {
  return Object.freeze(
    ALL_TICKETS.filter((t): t is HoldoutTicket => t.split === 'holdout').map((t) =>
      Object.freeze({ ...t, split: 'holdout' as const, __brand: 'HoldoutTicket' as const })
    )
  );
}

/**
 * Runtime guard preventing holdout tickets from entering rule generation
 * or candidate selection pipelines.
 */
export function assertNoHoldoutContamination(
  tickets: readonly SupportTicket[],
  stageName: 'rule-generation' | 'candidate-selection'
): void {
  for (const ticket of tickets) {
    if (ticket.split === 'holdout' || ticket.id.startsWith('HOLD-')) {
      throw new DatasetIntegrityError(
        `Holdout contamination blocked: ticket ${ticket.id} cannot be accessed during ${stageName}.`
      );
    }
    if (stageName === 'rule-generation' && ticket.split !== 'diagnostic') {
      throw new DatasetIntegrityError(
        `Split violation: ticket ${ticket.id} (${ticket.split}) is not permitted in rule-generation; only diagnostic split is allowed.`
      );
    }
    if (stageName === 'candidate-selection' && ticket.split !== 'validation') {
      throw new DatasetIntegrityError(
        `Split violation: ticket ${ticket.id} (${ticket.split}) is not permitted in candidate-selection; only validation split is allowed.`
      );
    }
  }
}

export function getDatasetSplitCounts(): DatasetSplitCounts {
  return {
    diagnostic: 15,
    validation: 15,
    holdout: 30,
    total: ALL_TICKETS.length
  };
}
