import { z } from 'zod';
import { MOST_ALLOWED_ADDRESSES, SECRET_LENGTH, SECRET_NAME } from '../automation/secretRules.ts';
import { idSchema } from '../model/ids.ts';
import type { Id } from '../model/ids.ts';
import type { PeopleAnswer } from './access.ts';
import type { NamedUser } from './comments.ts';
import { phrase } from '../language/speech.ts';

/* Messages here never repeat what was sent, because it may be a value. */
const value = z.string()
  .min(SECRET_LENGTH.shortest, phrase('A secret has at least 8 characters')).max(SECRET_LENGTH.longest, phrase('A secret has at most 10000 characters'))
  .refine((text) => !/\p{Cs}/u.test(text), phrase('This value contains half a character'));
const MOST_CHOSEN = 200;
/** Who may use it in scripts, besides whoever made it. It counts only together with `script.edit`. */
export const secretSharingSchema = z.discriminatedUnion('with', [
  z.strictObject({ with: z.literal('maker') }),
  z.strictObject({ with: z.literal('chosen'), userIds: z.array(idSchema('user')).max(MOST_CHOSEN), groupIds: z.array(idSchema('group')).max(MOST_CHOSEN) })
    .refine(({ userIds, groupIds }) => userIds.length + groupIds.length > 0, phrase('Choose at least one person or group')),
  z.strictObject({ with: z.literal('everybody') }),
]);
export type SecretSharing = z.infer<typeof secretSharingSchema>;
export const createSecretSchema = z.strictObject({
  name: z.string().min(1).max(SECRET_LENGTH.name).regex(SECRET_NAME, phrase('The name of a secret has only letters from A to Z, digits and _, and does not begin with a digit')), value,
  sharing: secretSharingSchema.default({ with: 'maker' }),
});
export const replaceSecretSchema = z.strictObject({ value });
/** Every script in them that names the secret may use it from now on. `revision`: of the draft that the person has seen. */
export const allowSecretSchema = z.strictObject({ automations: z.array(z.strictObject({ id: idSchema('automation'), revision: z.int() })).min(1).max(200) });
/** null: in all where somebody allowed it who may not use it any more. */
export const stopSecretSchema = z.strictObject({ automationId: idSchema('automation').nullable() });
/** The server reads the host and answers with its usual way of writing. */
export const setAllowedAddressesSchema = z.strictObject({
  addresses: z.array(z.strictObject({ host: z.string().trim().min(1).max(255), port: z.int().min(1).max(65_535) })).max(MOST_ALLOWED_ADDRESSES),
});

/** Never with its value, nor how long that is. */
export interface SecretSummary {
  id: Id<'secret'>; name: string; /** null: the account is gone. */ createdBy: NamedUser | null; createdAt: string;
  /** Who gave it the value it has now, and when. */ setBy: NamedUser | null; setAt: string;
  sharedWith: SecretSharing['with'];
  /** Only for people who may change it. null: for the others, or if nobody was chosen. */ chosen: PeopleAnswer | null;
  /** This person can name it in scripts. false: they only manage the access to the base. */ mayUse: boolean;
  /** What this person may do with it. `narrow`: replace it, delete it, stop its use and share it with fewer people. */ mayChange: 'all' | 'narrow' | null;
  /** Automations whose draft or running version names it. */ uses: number; /** Which ones, for people who may see automations. */ usedBy: SecretUse[];
}
export interface SecretUse {
  id: Id<'automation'>; name: string; revision: number;
  /** Which scripts in it that name the secret get it. `draft`: what runs is another version and doesn't. `none`: somebody who may use it has to allow that first. */ allowed: 'all' | 'draft' | 'none';
  /** Who allowed it. null: nobody, or the account is gone. */ allowedBy: NamedUser | null;
  /** That person may still use the secret. false: it goes on all the same until somebody changes the script or stops it. */ isStillShared: boolean;
}
/** Hosts are names or addresses, IPv6 without brackets. */
export interface AllowedAddresses { addresses: { host: string; port: number }[] }
