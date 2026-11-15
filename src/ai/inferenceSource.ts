import { InferenceSource } from 'firebase/ai';
import type { ExecutionSource } from '../core/types';
import { AiIntegrationError } from './errors';

/**
 * Real SDK values (firebase/ai v13): InferenceSource.IN_CLOUD === 'in_cloud',
 * InferenceSource.ON_DEVICE === 'on_device'. Mapped to the RuleForge ExecutionSource vocabulary.
 */
export function mapInferenceSource(sdkValue: unknown): ExecutionSource | null {
  if (sdkValue === InferenceSource.IN_CLOUD) return 'IN_CLOUD';
  if (sdkValue === InferenceSource.ON_DEVICE) return 'ON_DEVICE';
  return null;
}

/** Throws unless the response reports exactly the expected source. Missing/unknown = rejected. */
export function verifyInferenceSource(
  sdkValue: unknown,
  expected: Extract<ExecutionSource, 'IN_CLOUD' | 'ON_DEVICE'>
): ExecutionSource {
  const mapped = mapInferenceSource(sdkValue);
  if (mapped !== expected) {
    throw new AiIntegrationError(
      'SOURCE_MISMATCH',
      `Expected inference source ${expected} but SDK reported ${JSON.stringify(sdkValue)}. Result discarded.`,
      'No fallback is performed. Result is not used.'
    );
  }
  return mapped;
}
