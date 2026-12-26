import type { SayLevel } from './say';

/** One line of the game log (see App.tsx and the log drawer). */
export interface LogMessage {
  message: string;
  level: SayLevel;
  timestamp: number;
  /** Same topic and actor as the previous line: merged into it (see App.tsx). */
  topic?: string;
  actor?: string;
  /** Set on topics whose lines supersede each other: true replaces the actor's last line on it, false starts a new one. */
  replace?: boolean;
  /** A line of the turn summary (see game/turnSummary.ts), shown when the log is set to summary. */
  summary?: boolean;
  /** Logged during a turn of a human on this device (or meant for them alone): shown in summary mode too. */
  own?: boolean;
}

const LEVEL_RANK: Record<string, number> = { debug: 0, default: 1, info: 2, success: 3, warning: 4, error: 5 };

/** Appends `entry`, or folds it into the last line when both share an actor and topic (a `replace` entry
 * supersedes the actor's last line on its topic):
 * "X upgraded A, upgraded B" rather than two lines. */
export function mergeLogEntry(log: LogMessage[], entry: LogMessage): LogMessage[] {
  if (entry.replace !== undefined) {
    let at = log.length - 1;
    while (at >= 0 && (log[at].topic !== entry.topic || log[at].actor !== entry.actor)) at--;
    return entry.replace && at >= 0 ? [...log.slice(0, at), ...log.slice(at + 1), entry] : [...log, entry];
  }

  const last = log[log.length - 1];
  if (!entry.topic || !entry.actor || !last || last.topic !== entry.topic || last.actor !== entry.actor) {
    return [...log, entry];
  }

  const part = entry.message.startsWith(`${entry.actor} `) ? entry.message.slice(entry.actor.length + 1) : entry.message;
  const level = LEVEL_RANK[entry.level] > LEVEL_RANK[last.level] ? entry.level : last.level;
  return [...log.slice(0, -1), { ...last, message: `${last.message}, ${part}`, level, timestamp: entry.timestamp }];
}
