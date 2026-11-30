import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

const normalLines = [
  { at: '2026-11-02T01:00:00+01:00', job: 'lane/sync', status: 'ok', owner: 'rook', error: null },
  { at: '2026-11-02T01:10:00+01:00', job: 'digest/render', status: 'ok', owner: null, error: null },
  { at: '2026-11-02T01:20:00+01:00', job: 'notes/backup', status: 'fail', owner: 'rook', error: 'quota exceeded' },
];
const normalJobs = ['digest/render', 'lane/sync', 'notes/backup'];

describe('digest routes', () => {
  let runsDir: string;
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    runsDir = mkdtempSync(join(tmpdir(), 'rig-routes-'));
    writeFileSync(join(runsDir, '2026-11-02.jsonl'), normalLines.map((line) => JSON.stringify(line)).join('\n') + '\n');
    writeFileSync(join(runsDir, '2026-11-03.jsonl'), JSON.stringify(normalLines[0]) + '\nnot json\n');
    writeFileSync(join(runsDir, '2026-11-04.jsonl'), '');
    app = createApp({ adapter: 'shim', installed: '2026-10-29T14:06:00+01:00', beatEverySeconds: 60, runsDir });
  });

  afterAll(() => {
    rmSync(runsDir, { recursive: true, force: true });
  });

  it('page lists the jobs of a normal night in order', async () => {
    const res = await app.request('/digest/2026-11-02');
    const html = await res.text();
    expect(res.status).toBe(200);
    const pageJobs = [...html.matchAll(/<td>([^<]+)<\/td>/g)].map((m) => m[1]).filter((cell) => normalJobs.includes(cell));
    expect(pageJobs).toEqual(normalJobs);
  });

  it('JSON lists the jobs of a normal night in order', async () => {
    const res = await app.request('/api/digest/2026-11-02');
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.rows.map((row: { job: string }) => row.job)).toEqual(normalJobs);
    expect(body.badLines).toBe(0);
  });

  it('page answers 404 for a night with no file', async () => {
    const res = await app.request('/digest/2026-01-01');
    expect(res.status).toBe(404);
    expect(await res.text()).toContain('no run log');
  });

  it('JSON answers 404 for a night with no file', async () => {
    const res = await app.request('/api/digest/2026-01-01');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'no run log', night: '2026-01-01' });
  });

  it('page says nothing ran for an empty night', async () => {
    const res = await app.request('/digest/2026-11-04');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('nothing ran');
  });

  it('JSON gives no rows for an empty night', async () => {
    const res = await app.request('/api/digest/2026-11-04');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ night: '2026-11-04', rows: [], badLines: 0 });
  });

  it('page stays 200 and says a line did not parse', async () => {
    const res = await app.request('/digest/2026-11-03');
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('1 line(s) in the log did not parse');
    expect(html).toContain('lane/sync');
  });

  it('JSON counts the bad line and keeps the good one', async () => {
    const res = await app.request('/api/digest/2026-11-03');
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.badLines).toBe(1);
    expect(body.rows.map((row: { job: string }) => row.job)).toEqual(['lane/sync']);
  });
});
