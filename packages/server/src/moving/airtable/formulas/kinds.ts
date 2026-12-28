import type { Node } from './parse.ts';

/** What a part gives, as far as the text tells. `other`: nobody knows before it is worked out. */
export type Kind = 'text' | 'number' | 'checkbox' | 'date' | 'list' | 'blank' | 'other';

const TEXT = [
  'ARRAYJOIN', 'CONCATENATE', 'DATESTR', 'DATETIME_FORMAT', 'ENCODE_URL_COMPONENT', 'FROMNOW', 'LEFT', 'LOWER', 'MID', 'RECORD_ID', 'REGEX_EXTRACT',
  'REGEX_REPLACE', 'REPLACE', 'REPT', 'RIGHT', 'SUBSTITUTE', 'T', 'TIMESTR', 'TONOW', 'TRIM', 'UPPER',
];
const NUMBER = [
  'ABS', 'AVERAGE', 'CEILING', 'COUNT', 'COUNTA', 'COUNTALL', 'DATETIME_DIFF', 'DAY', 'EVEN', 'EXP', 'FIND', 'FLOOR', 'HOUR', 'INT', 'LEN', 'LOG', 'MINUTE', 'MOD', 'MONTH', 'ODD', 'POWER',
  'ROUND', 'ROUNDDOWN', 'ROUNDUP', 'SEARCH', 'SECOND', 'SQRT', 'SUM', 'VALUE', 'WEEKDAY', 'WEEKNUM', 'WORKDAY_DIFF', 'YEAR',
];
const CHECKBOX = ['AND', 'FALSE', 'ISERROR', 'IS_AFTER', 'IS_BEFORE', 'IS_SAME', 'NOT', 'OR', 'REGEX_MATCH', 'TRUE', 'XOR'];
const DATE = ['CREATED_TIME', 'DATEADD', 'DATETIME_PARSE', 'LAST_MODIFIED_TIME', 'NOW', 'SET_LOCALE', 'SET_TIMEZONE', 'TODAY', 'WORKDAY'];
const LIST = ['ARRAYCOMPACT', 'ARRAYFLATTEN', 'ARRAYSLICE', 'ARRAYUNIQUE'];
const OF_FUNCTION: ReadonlyMap<string, Kind> = new Map<string, Kind>([
  ...TEXT.map((name) => [name, 'text'] as const), ...NUMBER.map((name) => [name, 'number'] as const), ...CHECKBOX.map((name) => [name, 'checkbox'] as const),
  ...DATE.map((name) => [name, 'date'] as const), ...LIST.map((name) => [name, 'list'] as const), ['BLANK', 'blank'],
]);

/** `fieldKind`: undefined if there is no such field. */
export function kindOf(node: Node, fieldKind: (id: string) => Kind | undefined): Kind {
  switch (node.kind) {
    case 'number': case 'negative': return 'number';
    case 'text': return 'text';
    case 'field': return fieldKind(node.id) ?? 'other';
    case 'word': return 'list';
    case 'brackets': return kindOf(node.inside, fieldKind);
    case 'binary': {
      if (node.operator === '&') return 'text';
      if (node.operator === '+') return joinsTexts(node.left, node.right, fieldKind) ? 'text' : 'number';
      return '-*/'.includes(node.operator) ? 'number' : 'checkbox';
    }
    case 'call': {
      const results = node.name === 'IF' ? node.args.slice(1) : node.name === 'SWITCH' ? node.args.slice(1).filter((_, index, all) => index % 2 === 1 || index === all.length - 1) : null;
      if (!results) return OF_FUNCTION.get(node.name) ?? 'other';
      const kinds = new Set(results.map((one) => kindOf(one, fieldKind)).filter((kind) => kind !== 'blank'));
      return kinds.size === 1 ? [...kinds][0]! : kinds.size === 0 ? 'blank' : 'other';
    }
  }
}
/** A plus with a text on one side puts texts together there. Ours only adds. */
export const joinsTexts = (left: Node, right: Node, fieldKind: (id: string) => Kind | undefined): boolean => [left, right].some((one) => kindOf(one, fieldKind) === 'text');
