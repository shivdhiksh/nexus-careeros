import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface QuotaState {
  dayKey: string;
  dayCount: number;
  minuteTimestamps: number[];
}

export interface QuotaStore {
  load(): QuotaState | null;
  save(state: QuotaState): void;
}

/**
 * Best-effort atomic tmpfs quota checkpoint so warm process restarts on a single
 * container remember consumed free-tier Gemini RPM/RPD budget.
 */
export class TempFileQuotaStore implements QuotaStore {
  private readonly filePath: string;

  constructor(filePath = path.join(os.tmpdir(), 'nexus-gemini-quota.json')) {
    this.filePath = filePath;
  }

  public load(): QuotaState | null {
    try {
      if (!fs.existsSync(this.filePath)) return null;
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<QuotaState>;
      if (
        typeof parsed.dayKey === 'string' &&
        typeof parsed.dayCount === 'number' &&
        Array.isArray(parsed.minuteTimestamps)
      ) {
        return {
          dayKey: parsed.dayKey,
          dayCount: parsed.dayCount,
          minuteTimestamps: parsed.minuteTimestamps.filter(
            (t): t is number => typeof t === 'number',
          ),
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  public save(state: QuotaState): void {
    try {
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(state), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      // Best-effort persistence on single container; never fail inference on tmpfs error.
    }
  }
}
