import type { z } from 'zod';
import type { InstallationPermission, Permission } from '../access/permissions.ts';

/** Where the object named in the path sits, so the server knows which rules decide. */
export type ScopeParam = 'workspaceId' | 'baseId' | 'tableId' | 'interfaceId';

export type Guard =
  /** No login. Rate limited by address. `often`: one screen asks many of them, so an address may ask more. */
  | { kind: 'public'; often?: true }
  /** Any signed-in user, for their own data or for lists that are filtered by access. `why` says which. */
  | { kind: 'signedIn'; why: string }
  /**
   * All of `permissions`. `also` names a check that depends on the body; the route's own test must cover it.
   * `grants`: the route gives, takes or lists roles, separate permissions or links for strangers, so access.manage on the base or the workspace above is enough.
   * `or`: whoever has this one may too, whatever they have in the scope. If it is one of the installation, the handler has to check that the object exists.
   */
  | { kind: 'permission'; permissions: readonly Permission[]; scope: ScopeParam | 'installation'; also?: string; grants?: true; or?: InstallationPermission | 'access.manage' };

/** Largest body in bytes. `public`: strangers send an address, a password or a code, and nothing long. A file has its own limit in the settings. */
export const BODY_LIMITS = { public: 8 * 1024, usual: 64 * 1024, large: 1024 * 1024, bulk: 10 * 1024 * 1024 } as const;

export interface Route {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  /** `:name` marks a parameter. */ path: `/api/v1/${string}`;
  summary: string;
  guard: Guard;
  /** Takes `doorSchema` in its query: the same request through a page of an interface. Any other route refuses it. */ doors?: true;
  /** What an API token may do here. Default: tokens are refused. */ tokens?: 'read' | 'write';
  /** Needs the password again within the last 10 minutes. */ confirm?: true;
  /** Written to the audit log when the work is done or has failed, with its result. An export writes it when the file is ready, with the number of records. */ audit?: string;
  /**
   * How much the body may be, more than usual. `usual`: of a public route, for lists of fields and conditions, or one record. `large`: fields with thousands of options, views, filters, long lists of people. `bulk`: many records at once.
   * `file`: one file as multipart, which may take as long as it needs to arrive. Reading JSON holds up everyone else, so give no more than needed.
   */
  takes?: 'usual' | 'large' | 'bulk' | 'file';
  query?: z.ZodType; body?: z.ZodType;
}
