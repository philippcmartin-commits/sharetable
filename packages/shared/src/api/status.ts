import type { NamedUser } from './comments.ts';

/** `asked`: it is starting. `notPossible`: the system refused or has no such function. It is tried again every minute. */
export type AwakeState = 'off' | 'asked' | 'on' | 'notPossible';
/** What whoever runs the server wants to see first. More about copies, and warnings, are in `readBackups`, addresses for others in `readNetwork`. */
export interface StatusAnswer {
  version: string; startedAt: string; system: 'windows' | 'mac' | 'linux' | 'other';
  /** What links in mails begin with. */ address: string; dataFolder: string;
  /** null: the system doesn't say. */ disk: { freeBytes: number; totalBytes: number } | null;
  /** `lastGood`: the newest copy in any folder. */ backups: { folders: number; lastGood: string | null };
  /** Bytes. `files`: attachments and exports. */ used: { database: number; files: number };
  /** Who has the app open now, with how many windows. */ connected: { user: NamedUser; windows: number; since: string }[];
  /** Whether the computer is kept from going to sleep by itself (setting `keepAwake`). */ awake: AwakeState;
}
