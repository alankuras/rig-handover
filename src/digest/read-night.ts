import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DigestRow, ReadNight, RunStatus } from './types.js';

type RunLine = {
  at: string;
  time: number;
  job: string;
  status: RunStatus;
  owner: string | null;
  error: string | null;
};

const NIGHT_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES: readonly string[] = ['ok', 'retry', 'fail'];

function isRunStatus(value: unknown): value is RunStatus {
  return typeof value === 'string' && STATUSES.includes(value);
}

// One log line in, one typed RunLine out, or null when the line is unusable.
function parseLine(text: string): RunLine | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;

  const { at, job, status, owner, error } = value as Record<string, unknown>;
  if (typeof at !== 'string' || Number.isNaN(Date.parse(at))) return null;
  if (typeof job !== 'string' || job === '') return null;
  if (!isRunStatus(status)) return null;

  return {
    at,
    time: Date.parse(at),
    job,
    status,
    owner: typeof owner === 'string' ? owner : null,
    error: typeof error === 'string' ? error : null,
  };
}

function toRow(job: string, lines: RunLine[]): DigestRow {
  // Stable sort: lines with the same `at` keep their order in the file.
  const byTime = [...lines].sort((a, b) => a.time - b.time);
  const first = byTime[0];
  const last = byTime[byTime.length - 1];
  return {
    job,
    owner: last.owner,
    runs: lines.length,
    retries: lines.filter((line) => line.status === 'retry').length,
    lastStatus: last.status,
    lastError: byTime.findLast((line) => line.error !== null)?.error ?? null,
    firstAt: first.at,
    lastAt: last.at,
  };
}

export const readNight: ReadNight = (runsDir, night) => {
  return readNightLines(runsDir, night)?.night ?? null;
};

export type StatusCounts = Record<RunStatus, number>;

// Lines per status for one night (parsed lines only), or null when there is no log.
export function countStatuses(runsDir: string, night: string): StatusCounts | null {
  return readNightLines(runsDir, night)?.counts ?? null;
}

function readNightLines(runsDir: string, night: string) {
  if (!NIGHT_PATTERN.test(night)) return null;
  const file = join(runsDir, `${night}.jsonl`);
  if (!existsSync(file)) return null;

  const linesByJob = new Map<string, RunLine[]>();
  const counts: StatusCounts = { ok: 0, retry: 0, fail: 0 };
  let badLines = 0;
  for (const text of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (text.trim() === '') continue;
    const line = parseLine(text);
    if (line === null) {
      badLines += 1;
      continue;
    }
    const jobLines = linesByJob.get(line.job) ?? [];
    jobLines.push(line);
    linesByJob.set(line.job, jobLines);
    counts[line.status] += 1;
  }

  const rows = [...linesByJob].map(([job, lines]) => toRow(job, lines));
  rows.sort((a, b) => (a.job < b.job ? -1 : a.job > b.job ? 1 : 0));
  return { night: { night, rows, badLines }, counts };
}
