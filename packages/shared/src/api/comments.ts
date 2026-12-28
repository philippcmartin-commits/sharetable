import { z } from 'zod';
import { idSchema } from '../model/ids.ts';
import type { Id } from '../model/ids.ts';
import { phrase } from '../language/speech.ts';

export const COMMENTS_PER_PAGE = 100;
/** Different emojis on one comment. */ export const MAX_REACTIONS = 20;
/** People named per emoji. `count` has all. */ export const REACTION_NAMES = 10;
/** Different people mentioned in one comment. */ export const MAX_MENTIONS = 50;
/** Earlier texts of one comment. */ export const MAX_COMMENT_VERSIONS = 100;

/**
 * Not limited to a list of emojis, because new ones appear every year. Refused are spaces, control characters, signs that turn
 * the reading direction, and a text of only invisible signs. The rest is shown as text like any other.
 */
const emojiSchema = z.string().min(1).max(40).regex(/^(?=.*[^\p{Cf}\p{M}])[^\p{Cc}\p{Cs}\p{Z}\u200e\u200f\u202a-\u202e\u2066-\u2069]+$/u, phrase('Expected an emoji'));

const text = z.string().trim().min(1).max(10_000);
export const createCommentSchema = z.strictObject({ text, replyTo: idSchema('comment').nullable().default(null) });
export const editCommentSchema = z.strictObject({ text });
export const resolveCommentSchema = z.strictObject({ resolved: z.boolean() });
export const toggleReactionSchema = z.strictObject({ emoji: emojiSchema, on: z.boolean() });
/** `before`: the `next` of the page before. */
export const listCommentsSchema = z.strictObject({ before: idSchema('comment').optional() });

/** Nothing else about a person, in particular no address. */
export interface NamedUser { id: Id<'user'>; name: string }
export interface ReadReaction { emoji: string; count: number; /** The reader is one of them. */ own: boolean; /** The first ones, without those the reader can't know. */ users: NamedUser[] }
export interface ReadComment {
  id: Id<'comment'>; replyTo: Id<'comment'> | null; createdAt: string;
  /** Both null: removed. It is still listed because of its replies or because of `removedBy`. */ text: string | null; author: NamedUser | null;
  own: boolean; reactions: ReadReaction[];
  /** When the text was last changed. The earlier ones are in `commentVersions`. */ editedAt: string | null;
  /** Only for a first comment: its thread is done. The replies stay. */ resolved: { at: string; /** null: somebody the reader can't know. */ by: NamedUser | null } | null;
  /** Somebody who manages access removed the comment of someone else. That stays. Missing if the reader can't know them. */ removedBy: NamedUser | null;
  /** It was imported: author and time are what the file or the other program said. `by`: who imported it, null for somebody the reader can't know. */ broughtIn: { by: NamedUser | null } | null;
  /** Names for the mentions in the text. Someone the reader can't know is missing here. */ mentions: NamedUser[];
}
/** `notTold`: mentioned, but can't see the record, so they were not told. Only people the writer could choose in this base anyway. */
export interface SavedComment extends ReadComment { notTold: NamedUser[] }
/** Without the text of today. Newest first. `writtenAt`: when this text was written. */
export interface CommentVersions { versions: { text: string; writtenAt: string }[]; /** For all of them. */ mentions: NamedUser[] }
/** Newest first. A reply can be on an earlier page than the comment it belongs to. */
export interface CommentPage { comments: ReadComment[]; next: Id<'comment'> | null; /** Threads of the record that are not resolved, on all pages. */ openThreads: number }
