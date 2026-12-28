import type { FieldDescription, ReadCell } from '@sharetable/shared';
import type { Look } from './look.ts';

/** `line`: one line of a grid row, cut at the edge. `full`: everything, in a card or the detail of a record. */
export type CellSize = 'line' | 'full';
export interface CellViewProps { value: ReadCell | undefined; look: Look; size: CellSize }

/** Where someone goes after saving. `gone`: they are somewhere else already, and must not be called back. */
export type After = 'gone' | 'stay' | 'down' | 'up' | 'right' | 'left';
export interface CellEditorProps {
  field: FieldDescription; look: Look; value: ReadCell | undefined;
  /** What was typed to begin. It replaces the old value. null: edit what is there. */ start: string | null;
  /** `cell`: over a cell of the grid. `record`: in the detail of a record, always open. */ place: 'cell' | 'record';
  /** Files are uploaded into a record that is there. */ recordId?: string;
  /** `value` as the API takes it: null to empty it, IDs for options and people. Not called when nothing changed. */ onSave: (value: unknown, after: After) => void;
  /** Close and keep the old value. Also when it ends without a change. */ onClose: (after: After) => void;
}
