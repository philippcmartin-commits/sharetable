import type { Invented } from './invented.ts';

/** `f(1)` is the name of a cell. */
export const f = (id: number): string => `field_${id}`;
const field = (id: number, name: string, type: string, more: object = {}): Record<string, unknown> => ({ id, table_id: 0, name, order: id, type, primary: false, read_only: false, description: null, ...more });
const choice = (id: number, value: string, color: string) => ({ id, value, color });
const ADA = { id: 7, name: 'Ada' };
const BEN = { id: 8, name: 'Ben' };
const [OPEN, DONE] = [choice(31, 'Open', 'light-blue'), choice(32, 'Done', 'dark-green')];
const [RED, WIDE] = [choice(33, 'Red', 'red'), choice(34, 'Wide', 'something new')];
const number = { number_decimal_places: 2, number_negative: true, number_prefix: '', number_suffix: '' };
const result = (formula_type: string, more: object = {}) => ({ formula_type, array_formula_type: null, error: null, nullable: true, number_decimal_places: null, date_format: null, date_include_time: null, ...more });
const tasks = (...ids: number[]) => ids.map((id) => ({ id, value: `Task ${id}`, order: `${id}.00` }));
const texts = (...values: unknown[]) => values.map((value, at) => ({ id: at + 1, value }));

/** One database with every type of field that the public description names. */
export const studio = (files: { plan: string; elsewhere?: string }): Invented => ({
  workspace: { id: 3, name: 'Studio' }, database: { id: 50, name: 'Projects' },
  users: [{ user_id: 7, name: 'Ada', email: 'ada@example.com' }, { user_id: 8, name: 'Ben', email: 'ben@example.com' }, { user_id: 9, name: 'Unused', email: 'unused@example.com' }],
  files: { 'plan.txt': 'hello' },
  tables: [
    {
      id: 101, name: 'Projects', order: 2,
      fields: [
        field(2, 'Notes', 'long_text', { long_text_enable_rich_text: true }), field(1, 'Name', 'text', { primary: true, order: 99, text_default: 'New one' }),
        field(3, 'Page', 'url'), field(4, 'Mail', 'email'), field(5, 'Phone', 'phone_number'), field(6, 'Budget', 'number', { ...number, number_prefix: '€', number_default: '12.50' }), field(7, 'Share', 'number', { ...number, number_decimal_places: 0, number_suffix: '%' }),
        field(8, 'Stars', 'rating', { max_value: 5 }), field(9, 'Active', 'boolean', { boolean_default: true }), field(10, 'Start', 'date', { date_format: 'EU', date_include_time: false }),
        field(11, 'Meeting', 'date', { date_format: 'US', date_include_time: true, date_time_format: '12', date_force_timezone: 'Europe/Berlin' }), field(12, 'Effort', 'duration', { duration_format: 'd h' }),
        field(13, 'State', 'single_select', { select_options: [OPEN, DONE], single_select_default: 32 }), field(14, 'Tags', 'multiple_select', { select_options: [RED, WIDE, choice(35, 'red', 'pink')], multiple_select_default: [33, 999] }),
        field(15, 'Team', 'multiple_collaborators'), field(16, 'Papers', 'file'), field(17, 'Key', 'uuid'), field(18, 'No', 'autonumber'), field(19, 'Made', 'created_on', { date_include_time: true }),
        field(20, 'Changed', 'last_modified', { date_include_time: true }), field(21, 'Made by', 'created_by'), field(22, 'Changed by', 'last_modified_by'), field(23, 'Secret word', 'password'), field(24, 'Go', 'button', { label: 'Go' }),
        field(25, 'Edit', 'form_view_edit_row'), field(26, 'Summary', 'ai', { ai_output_type: 'text' }), field(27, 'Something new', 'hologram'),
        field(28, 'Tasks', 'link_row', { link_row_table_id: 102, link_row_related_field_id: 62, link_row_multiple_relationships: true }),
        field(29, 'Hidden link', 'link_row', { link_row_table_id: 999, link_row_related_field_id: null }), field(30, 'Parent', 'link_row', { link_row_table_id: 101, link_row_related_field_id: 30, link_row_multiple_relationships: false }),
        field(40, 'Task names', 'lookup', { ...result('array', { array_formula_type: 'text' }), through_field_id: 28, target_field_id: 61 }),
        field(41, 'Hours', 'rollup', { ...result('number', { number_decimal_places: 1 }), through_field_id: 28, target_field_id: 63, rollup_function: 'sum' }),
        field(42, 'How many', 'count', { ...result('number', { number_decimal_places: 0 }), through_field_id: 28 }),
        field(43, 'With tax', 'formula', { ...result('number', { number_decimal_places: 2 }), formula: "round(field('Budget') * 1.19, 2)" }),
        field(44, 'Label', 'formula', { ...result('text'), formula: "concat(upper(left(field('Name'), 2)), '-', if(field('Active'), 'on', 'off'))" }),
        field(45, 'Deadline', 'formula', { ...result('date', { date_format: 'ISO', date_include_time: false }), formula: "field('Start') + date_interval('2 weeks')" }),
        field(46, 'All hours', 'formula', { ...result('number', { number_decimal_places: 1 }), formula: "sum(lookup('Tasks', 'Hours'))" }),
        field(47, 'Twice', 'formula', { ...result('number', { number_decimal_places: 1 }), formula: "field('All hours') * 2" }),
        field(48, 'Backwards', 'formula', { ...result('text'), formula: "reverse(field('Name'))" }), field(49, 'Of that', 'formula', { ...result('text'), formula: "upper(field('Backwards'))" }),
        field(51, 'Median', 'rollup', { ...result('number', { number_decimal_places: 1 }), through_field_id: 28, target_field_id: 63, rollup_function: 'stddev_pop' }), field(52, 'More than that', 'formula', { ...result('number'), formula: "field('Median') + 1" }),
      ],
      rows: [
        {
          id: 1, order: '1.0', [f(1)]: 'House', [f(2)]: 'One\nTwo', [f(3)]: 'https://example.com', [f(4)]: 'a@example.com', [f(5)]: '+49 30 123', [f(6)]: '1200.50', [f(7)]: '40', [f(8)]: 4, [f(9)]: true, [f(10)]: '2026-02-01',
          [f(11)]: '2026-02-01T09:30:00Z', [f(12)]: 90_000, [f(13)]: OPEN, [f(14)]: [RED, WIDE], [f(15)]: [ADA, BEN], [f(17)]: '11111111-2222-3333-4444-555555555555', [f(18)]: 5,
          [f(16)]: [{ url: files.plan, name: 'abc_def.txt', visible_name: 'plan.txt', size: 5 }, ...(files.elsewhere ? [{ url: files.elsewhere, name: 'x_y.txt', visible_name: 'far.txt', size: 3 }] : [])],
          [f(19)]: '2025-01-05T08:00:00.123456Z', [f(20)]: '2025-03-01T08:00:00Z', [f(21)]: ADA, [f(22)]: BEN, [f(23)]: true, [f(24)]: null, [f(25)]: 'https://example.com/form', [f(26)]: 'A house', [f(27)]: { value: 'blue' },
          [f(28)]: tasks(1, 2), [f(29)]: [{ id: 4, value: 'Far away' }, { id: 5, value: 'Farther' }], [f(30)]: [], [f(40)]: texts('Draw', 'Build'), [f(41)]: '5.5', [f(42)]: '2', [f(43)]: '1428.60', [f(44)]: 'HO-on', [f(45)]: '2026-02-15',
          [f(46)]: '5.5', [f(47)]: '11.0', [f(48)]: 'esuoH', [f(49)]: 'ESUOH', [f(51)]: '0.8', [f(52)]: '1.8',
        },
        {
          id: 2, order: '2.0', [f(1)]: 'Roof', [f(6)]: null, [f(8)]: 0, [f(9)]: false, [f(14)]: [], [f(15)]: [], [f(16)]: [], [f(18)]: 6, [f(19)]: '2025-01-06T08:00:00Z', [f(20)]: '2025-01-06T08:00:00Z', [f(21)]: BEN, [f(22)]: null,
          [f(28)]: [], [f(30)]: [{ id: 1, value: 'House' }], [f(40)]: [], [f(41)]: '0.0', [f(42)]: '0', [f(43)]: '0.00', [f(44)]: 'RO-off', [f(45)]: null, [f(46)]: '0.0', [f(47)]: '0.0', [f(48)]: 'fooR', [f(49)]: 'FOOR', [f(51)]: '0.0', [f(52)]: '1.0',
        },
      ],
      views: [
        { id: 71, name: 'By budget', type: 'grid', filter_type: 'AND', filters_disabled: false, filters: [{ id: 1, field: 9, type: 'boolean', value: '1' }], sortings: [{ id: 1, field: 6, order: 'DESC' }], group_bys: [{ id: 1, field: 13, order: 'ASC' }], row_height_size: 'large' },
        { id: 72, name: 'Board', type: 'kanban', filters: [], sortings: [], group_bys: [], single_select_field: 13, card_cover_image_field: 16 }, { id: 73, name: 'Ask', type: 'form', filters: [], sortings: [] },
        { id: 74, name: 'Days', type: 'calendar', filters: [], sortings: [], date_field: 10 }, { id: 75, name: 'Lost', type: 'timeline', filters: [], sortings: [], start_date_field: null, end_date_field: null },
        { id: 76, name: 'Cards', type: 'gallery', filters: [], sortings: [], card_cover_image_field: null },
      ],
    },
    {
      id: 102, name: 'Tasks', order: 1,
      fields: [
        field(61, 'Task', 'text', { primary: true }), field(62, 'Project', 'link_row', { link_row_table_id: 101, link_row_related_field_id: 28, link_row_multiple_relationships: false }), field(63, 'Hours', 'number', { ...number, number_decimal_places: 1 }),
        field(64, 'Budget there', 'formula', { ...result('array', { array_formula_type: 'number' }), formula: "lookup('Project', 'Budget')" }),
      ],
      rows: [
        { id: 1, order: '1.0', [f(61)]: 'Draw', [f(62)]: [{ id: 1, value: 'House' }], [f(63)]: '2.0', [f(64)]: texts('1200.50') },
        { id: 2, order: '2.0', [f(61)]: 'Build', [f(62)]: [{ id: 1, value: 'House' }], [f(63)]: '3.5', [f(64)]: texts('1200.50') },
      ],
    },
  ],
  looks: { 71: { 1: { hidden: false, order: 1, width: 300 }, 3: { hidden: true, order: 2, width: 200 } } },
});
