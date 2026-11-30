// src/digest/types.ts
export type RunStatus = 'ok' | 'retry' | 'fail';

export type DigestRow = {
  job: string;
  owner: string | null; // null in the log stays null; views render it as '—'
  runs: number;          // lines for this job (parsed lines only)
  retries: number;       // lines with status 'retry'
  lastStatus: RunStatus; // status of the latest line by `at`
  lastError: string | null; // `error` of the latest line that has one
  firstAt: string;       // `at` as written in the log, offset kept
  lastAt: string;
};

export type Night = { night: string; rows: DigestRow[]; badLines: number };

// Rows sorted by job. Returns null when runs/<night>.jsonl does not exist
// or `night` is not YYYY-MM-DD. An empty file gives rows: [] and badLines: 0.
export type ReadNight = (runsDir: string, night: string) => Night | null;
