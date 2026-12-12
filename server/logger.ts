import fs from 'node:fs';
import path from 'node:path';

export type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'FATAL';

const MAX_LOG_BYTES = 1_048_576; // 1 MB rotation cap

export function getDiagnosticsLogPath(baseDir = process.cwd()): string {
  return path.resolve(baseDir, 'data', 'dev-server-errors.log');
}

export function formatDiagnosticsEntry(
  level: LogLevel,
  subsystem: string,
  message: string,
  err?: unknown,
): string {
  const timestamp = new Date().toISOString();
  const cleanSubsystem = subsystem.replace(/[\r\n]+/g, ' ').trim() || 'server';
  const cleanMessage = message.replace(/[\r\n]+/g, ' ').trim();
  const lines = [`[${timestamp}] [${level}] [${cleanSubsystem}] ${cleanMessage}`];

  if (err instanceof Error) {
    const stackOrMsg = err.stack || `${err.name}: ${err.message}`;
    lines.push(`  Cause: ${stackOrMsg.replace(/\n/g, '\n  ')}`);
  } else if (err !== undefined && err !== null) {
    lines.push(`  Cause: ${String(err).replace(/\n/g, ' ')}`);
  }

  return `${lines.join('\n')}\n`;
}

export function logServerEvent(
  level: LogLevel,
  subsystem: string,
  message: string,
  err?: unknown,
  baseDir = process.cwd(),
): void {
  try {
    const logPath = getDiagnosticsLogPath(baseDir);
    const dir = path.dirname(logPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (fs.existsSync(logPath)) {
      const stat = fs.statSync(logPath);
      if (stat.size >= MAX_LOG_BYTES) {
        const backupPath = `${logPath}.prev`;
        if (fs.existsSync(backupPath)) {
          fs.unlinkSync(backupPath);
        }
        fs.renameSync(logPath, backupPath);
      }
    }

    const line = formatDiagnosticsEntry(level, subsystem, message, err);
    fs.appendFileSync(logPath, line, 'utf8');
  } catch {
    // Logging must never throw and destabilize request handling.
  }
}
