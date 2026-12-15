import type { SayLevel } from './say';

/** One line of the game log (see App.tsx and the log drawer). */
export interface LogMessage {
  message: string;
  level: SayLevel;
  timestamp: number;
  /** Same topic and actor as the previous line: merged into it (see App.tsx). */
  topic?: string;
  actor?: string;
  /** A line of the turn summary (see game/turnSummary.ts), shown when the log is set to summary. */
  summary?: boolean;
  /** Logged during a turn of a human on this device (or meant for them alone): shown in summary mode too. */
  own?: boolean;
}
