import type {
  DataResult,
  KeywordResearchInput,
  ProgressEvent,
  TrackContributorInput,
} from '../../shared/types.ts';
import { keywordResearchFree } from './freeAdobe.ts';
import { keywordResearchApify, trackContributorApify } from './apify.ts';
import { getApiKey } from '../settings.ts';

type ProgressFn = (event: ProgressEvent) => void;

// Free Adobe first. If it throws / returns no download counts and an API key is configured,
// retry the same request through the Apify provider and clearly mark the source.
export async function trackContributorWithFallback(input: TrackContributorInput, progress: ProgressFn): Promise<DataResult> {
  const started = Date.now();
  progress({ stage: 'free-start', label: 'Trying free Adobe data…', done: false });
  try {
    const result = await keywordFreeTrack(input, progress);
    progress({ stage: 'free-start', label: 'Free Adobe data', done: true });
    return { ...result, tookMs: Date.now() - started };
  } catch (freeErr) {
    const key = getApiKey();
    if (!key) throw new Error(`Free provider failed and no API key is set. Add one in Settings. (${msg(freeErr)})`);
    progress({ stage: 'free-start', label: 'Free provider failed — using API key…', done: true });
    const result = await trackContributorApify(input, key, progress);
    return { ...result, warnings: [...result.warnings, `Free provider failed (${msg(freeErr)}); used API key provider.`], tookMs: Date.now() - started };
  }
}

export async function keywordResearchWithFallback(input: KeywordResearchInput, progress: ProgressFn): Promise<DataResult> {
  const started = Date.now();
  progress({ stage: 'free-start', label: 'Trying free Adobe data…', done: false });
  try {
    const result = await keywordResearchFree(input, progress);
    progress({ stage: 'free-start', label: 'Free Adobe data', done: true });
    return { ...result, tookMs: Date.now() - started };
  } catch (freeErr) {
    const key = getApiKey();
    if (!key) throw new Error(`Free provider failed and no API key is set. Add one in Settings. (${msg(freeErr)})`);
    progress({ stage: 'free-start', label: 'Free provider failed — using API key…', done: true });
    const result = await keywordResearchApify(input, key, progress);
    return { ...result, warnings: [...result.warnings, `Free provider failed (${msg(freeErr)}); used API key provider.`], tookMs: Date.now() - started };
  }
}

async function keywordFreeTrack(input: TrackContributorInput, progress: ProgressFn): Promise<DataResult> {
  const { trackContributorFree } = await import('./freeAdobe.ts');
  return trackContributorFree(input, progress);
}

function msg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
