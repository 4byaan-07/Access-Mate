import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { formatDiagnosticsEntry, getDiagnosticsLogPath, logServerEvent } from './logger';

test('server error logger formats causes and persists entries to data/dev-server-errors.log', (t) => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'accessmate-logger-test-'));
  t.after(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  const sampleErr = new Error('Port 3000 EADDRINUSE');
  const formatted = formatDiagnosticsEntry('ERROR', 'boot', 'Listen failed', sampleErr);
  assert.match(formatted, /\[ERROR\] \[boot\] Listen failed/);
  assert.match(formatted, /Cause: Error: Port 3000 EADDRINUSE/);

  logServerEvent('INFO', 'boot', 'AccessMate server initialized', undefined, tempRoot);
  logServerEvent('FATAL', 'process', 'Uncaught exception observed', sampleErr, tempRoot);

  const logPath = getDiagnosticsLogPath(tempRoot);
  assert.equal(fs.existsSync(logPath), true);
  const content = fs.readFileSync(logPath, 'utf8');
  assert.match(content, /\[INFO\] \[boot\] AccessMate server initialized/);
  assert.match(content, /\[FATAL\] \[process\] Uncaught exception observed/);
  assert.match(content, /Port 3000 EADDRINUSE/);
});
