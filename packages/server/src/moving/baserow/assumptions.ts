import { phrase } from '@sharetable/shared';
import { amount, anything, byKey, flag, list, name, optional, thing, thingWith, whole, words } from './shapes.ts';
import type { Of } from './shapes.ts';

/**
 * EVERYTHING THAT WE TAKE FOR GRANTED ABOUT BASEROW. No real server was asked: this comes from its public API description (api.baserow.io/api/schema.json)
 * and its user documentation, read on 2026-12-26. "Guess" marks what neither of them says. If an import from a real server goes wrong, look here first.
 */

/** The hosted version answers at another name than its app. A server of one's own answers below /api at the address of the app. */
export const HOSTED = { app: ['baserow.io', 'www.baserow.io'], api: 'api.baserow.io', /** Guess: its files come from a host below this name. */ files: '*.baserow.io' } as const;

export const PATHS = {
  signIn: '/api/user/token-auth/', refresh: '/api/user/token-refresh/', workspaces: '/api/workspaces/', applications: '/api/applications/',
  /** With a database token only. */ allTables: '/api/database/tables/all-tables/',
  fields: (table: number) => `/api/database/fields/table/${table}/`,
  rows: (table: number, query: Readonly<Record<string, string>>) => `/api/database/rows/table/${table}/?${new URLSearchParams(query).toString()}`,
  views: (table: number) => `/api/database/views/table/${table}/?include=filters,sortings,group_bys,decorations`,
  viewFields: (view: number) => `/api/database/views/${view}/field-options/`,
} as const;
/** In the header "authorization". */
export const byToken = (token: string): string => `Token ${token}`; // no text
export const bySession = (token: string): string => `JWT ${token}`;

/** The most rows that one request gives. Rows come in the order of the table, so without a sort and never with one. */
export const PAGE = 200;
/** The hosted version allows ten requests at the same time. We send one after the other, and no more than this. */
export const PER_SECOND = 10;
/** The documentation says that a session lasts 60 minutes, and that a used refresh token ends after 30 seconds. We renew long before. */
export const RENEW_AFTER_MS = 5 * 60_000;
/** Guess: asking for a page behind the last one is refused with one of these. That happens if rows are deleted while we read. */
export const NO_SUCH_PAGE = [400, 404] as const;

/** Guess: numbers of tables stay below two billion, and all others below these. They become part of our IDs, which have 14 places. */
const id = whole(0, 99_999_999_999_999);
const table = whole(0, 2_147_483_647);
const rowId = whole(1, 2_000_000_000_000);

export const sessionShape = thing({ access_token: words, refresh_token: words });
/** Instead of a session: the first half of signing in with a second factor. */
export const secondFactorShape = thing({ two_factor_auth: words });
/** `users` has the address of everybody in the workspace. Guess: also for people who aren't admins there. */
export const workspacesShape = list(thing({ id, name, users: optional(list(thing({ user_id: id, name, email: optional(words) }))) }));
/** All kinds of applications. Only those with the type "database" have tables. */
export const applicationsShape = list(thing({ id, name, type: words, workspace: optional(thing({ id })), tables: optional(list(thing({ id: table, name, order: optional(amount) }))) }));
export const allTablesShape = list(thing({ id: table, name, order: optional(amount), database_id: id }));

const places = whole(0, 100);
/** One field. Which of these there are depends on `type`; what a type doesn't have is null. */
const fieldShape = thing({
  id, name, order: optional(amount), type: words, primary: optional(flag), description: optional(words),
  long_text_enable_rich_text: optional(flag), number_decimal_places: optional(places), number_negative: optional(flag), number_prefix: optional(words), number_suffix: optional(words),
  max_value: optional(places), date_format: optional(words), date_include_time: optional(flag), date_time_format: optional(words), date_force_timezone: optional(words),
  duration_format: optional(words), select_options: optional(list(thing({ id, value: name, color: name }))),
  /** null for the related field: the other table doesn't show the link. Guess: a link to its own table can name itself. */
  link_row_table_id: optional(table), link_row_related_field_id: optional(id), link_row_multiple_relationships: optional(flag),
  through_field_id: optional(id), target_field_id: optional(id), rollup_function: optional(words),
  /** Guess: with the names of the fields in it, as people write it. */ formula: optional(words), formula_type: optional(words),
  ai_output_type: optional(words),
  /** What a new row begins with. The number is a text. Guess: the options are the IDs from `select_options`. */
  text_default: optional(words), number_default: optional(words), boolean_default: optional(flag), single_select_default: optional(id), multiple_select_default: optional(list(id)),
});
export type BaserowField = Of<typeof fieldShape>;
export const fieldsShape = list(fieldShape);

/** The cells of a row are named "field_" and the ID of the field. */
export const pageShape = thing({ count: whole(0, Number.MAX_SAFE_INTEGER), next: optional(words), results: list(thingWith({ id: rowId })) });
export type BaserowRow = Of<typeof pageShape>['results'][number];
export const cellIn = (row: BaserowRow, field: number): unknown => (Object.hasOwn(row, `field_${field}`) ? row[`field_${field}`] : null);

/** `order` is "ASC" or "DESC". The last five are the settings of the types that need a field. Guess: `filter_groups` comes with the filters, and `decorations` are the colours of rows. We only count both. */
const sorted = optional(list(thing({ field: id, order: words })));
const viewShape = thing({
  id, name, type: words, filters_disabled: optional(flag), filter_type: optional(words), filters: optional(list(thing({ field: id, type: words, value: anything }))),
  filter_groups: optional(list(anything)), decorations: optional(list(anything)), sortings: sorted, group_bys: sorted, row_height_size: optional(words),
  single_select_field: optional(id), card_cover_image_field: optional(id), date_field: optional(id), start_date_field: optional(id), end_date_field: optional(id),
});
export type BaserowView = Of<typeof viewShape>;
export const viewsShape = list(viewShape);
/** Guess: by the ID of the field. */
export const viewFieldsShape = thing({ field_options: byKey(thing({ hidden: optional(flag), order: optional(amount), width: optional(amount) })) });
export type ViewFields = Of<typeof viewFieldsShape>['field_options'];

/* Cells. Numbers are texts with a point ("12.50"), durations are seconds, days "2026-12-26", times ISO in UTC, a checkbox true or false. */
export const choiceShape = thing({ id });
export const choicesShape = list(choiceShape);
export const linkedShape = list(thing({ id: rowId }));
export const personShape = thing({ id, name });
export const peopleShape = list(personShape);
/** `name` is the name on the server and the same for the same file. `url` is complete and open to everybody who knows it, without signing in. */
export const filesShape = list(thing({ url: words, name: words, visible_name: name, size: optional(whole(0, Number.MAX_SAFE_INTEGER)) }));

/** Sentences for refusals that people can do something about. Everything else is only its status. */
export const SIGN_IN_REFUSALS: Readonly<Record<string, string>> = {
  ERROR_INVALID_CREDENTIALS: phrase('Baserow does not know this email address with this password'),
  ERROR_DEACTIVATED_USER: phrase('This account is switched off in Baserow'),
  ERROR_AUTH_PROVIDER_DISABLED: phrase('This Baserow server does not take passwords. Use a database token'),
  ERROR_EMAIL_VERIFICATION_REQUIRED: phrase('Baserow wants this email address to be confirmed first'),
};
export const refusalShape = thing({ error: words });

/** Guess: names of colours hold one of these words, such as "light-blue" or "darker-green". */
export const COLORS: readonly (readonly [word: string, ours: string])[] = [
  ['cyan', 'cyan'], ['blue', 'blue'], ['green', 'green'], ['yellow', 'yellow'], ['orange', 'orange'], ['brown', 'orange'], ['red', 'red'], ['pink', 'pink'], ['purple', 'purple'], ['gray', 'gray'],
];
/** To the closest of ours. Those with days have none. */
export const DURATIONS: Readonly<Record<string, 'h:mm' | 'h:mm:ss' | 'h:mm:ss.S'>> = {
  'h:mm': 'h:mm', 'h:mm:ss': 'h:mm:ss', 'h:mm:ss.s': 'h:mm:ss.S', 'h:mm:ss.ss': 'h:mm:ss.S', 'h:mm:ss.sss': 'h:mm:ss.S', 'd h': 'h:mm', 'd h:mm': 'h:mm', 'd h mm': 'h:mm', 'd h:mm:ss': 'h:mm:ss', 'd h mm ss': 'h:mm:ss',
};
export const DAY_FORMATS: Readonly<Record<string, 'iso' | 'us' | 'european'>> = { EU: 'european', US: 'us', ISO: 'iso' };
