import type { ExecutionSource, RuleSet, TicketClassifier } from '../core/types';
import { TICKET_CATEGORIES } from '../core/types';
import { AiIntegrationError } from './errors';
import { verifyInferenceSource } from './inferenceSource';

/** Structural view of a GenerativeModel created with InferenceMode.ONLY_ON_DEVICE. */
export interface OnDeviceModelLike {
  initializeDeviceModel(onDownloadProgress?: (p: number) => void): Promise<void>;
  generateContent(prompt: string): Promise<{
    response: { text(): string; inferenceSource?: unknown };
  }>;
}

export interface BrowserEnv {
  /** True when Chrome's built-in Prompt API (LanguageModel) exists. */
  hasLanguageModelApi(): boolean;
  /** navigator.userActivation.isActive, or null when the browser does not expose it. */
  userActivationActive(): boolean | null;
}

export const defaultBrowserEnv: BrowserEnv = {
  hasLanguageModelApi: () => typeof (globalThis as { LanguageModel?: unknown }).LanguageModel !== 'undefined',
  userActivationActive: () =>
    typeof navigator !== 'undefined' && navigator.userActivation ? navigator.userActivation.isActive : null
};

export type OnDeviceState = 'NOT_PREPARED' | 'READY' | 'UNAVAILABLE';

/**
 * On-device executor. Uses ONLY the on-device model supplied by the caller; it holds no reference
 * to any cloud model, so it cannot fall back to cloud. Any failure surfaces as an error.
 * STATUS: NOT TESTED on real hardware (unit-tested with fakes only).
 */
export class OnDeviceClassifier implements TicketClassifier {
  private state: OnDeviceState = 'NOT_PREPARED';

  constructor(
    private readonly model: OnDeviceModelLike,
    private readonly env: BrowserEnv = defaultBrowserEnv
  ) {}

  getState(): OnDeviceState {
    return this.state;
  }

  /** Must be called from a user gesture (button click): the first call may trigger a model download. */
  async prepare(onProgress?: (p: number) => void): Promise<void> {
    if (!this.env.hasLanguageModelApi()) {
      this.state = 'UNAVAILABLE';
      throw new AiIntegrationError(
        'ON_DEVICE_UNAVAILABLE',
        'This browser does not expose the on-device Prompt API (LanguageModel).',
        'Use desktop Chrome with built-in AI enabled and sufficient hardware. No cloud fallback is performed.'
      );
    }
    if (this.env.userActivationActive() === false) {
      throw new AiIntegrationError(
        'ON_DEVICE_NEEDS_USER_ACTIVATION',
        'On-device model initialisation requires a user interaction.',
        'Click the "Prepare on-device model" button directly.'
      );
    }
    try {
      await this.model.initializeDeviceModel(onProgress);
      this.state = 'READY';
    } catch (err) {
      this.state = 'UNAVAILABLE';
      const msg = err instanceof Error ? err.message : String(err);
      throw new AiIntegrationError(
        'ON_DEVICE_UNAVAILABLE',
        `On-device model could not be initialised: ${msg}`,
        'Check chrome://on-device-internals, free disk space and hardware requirements. No cloud fallback is performed.'
      );
    }
  }

  async classify(
    ticketText: string,
    rule: RuleSet
  ): Promise<{ rawOutput: string; latencyMs: number; source: ExecutionSource }> {
    if (this.state !== 'READY') {
      throw new AiIntegrationError(
        'ON_DEVICE_UNAVAILABLE',
        'On-device model is not ready.',
        'Press "Prepare on-device model" first. No cloud fallback is performed.'
      );
    }
    const prompt = [
      rule.systemInstruction,
      `Answer with exactly one of: ${TICKET_CATEGORIES.join(', ')}.`,
      `Ticket: ${JSON.stringify(ticketText)}`
    ].join('\n');
    const start = performance.now();
    try {
      const { response } = await this.model.generateContent(prompt);
      const source = verifyInferenceSource(response.inferenceSource, 'ON_DEVICE');
      return { rawOutput: response.text(), latencyMs: Math.max(0, performance.now() - start), source };
    } catch (err) {
      if (err instanceof AiIntegrationError) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      throw new AiIntegrationError(
        'ON_DEVICE_FAILED',
        `On-device inference failed: ${msg}`,
        'Retry. No cloud fallback is performed.'
      );
    }
  }
}
