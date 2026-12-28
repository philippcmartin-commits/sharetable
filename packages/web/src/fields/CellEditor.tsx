import { AttachmentEditor } from './editors/AttachmentEditor.tsx';
import { CheckboxEditor } from './editors/CheckboxEditor.tsx';
import { ChoiceEditor } from './editors/ChoiceEditor.tsx';
import { DateEditor } from './editors/DateEditor.tsx';
import { LinkEditor } from './editors/LinkEditor.tsx';
import { LongTextEditor } from './editors/LongTextEditor.tsx';
import { NumberEditor } from './editors/NumberEditor.tsx';
import { PeopleEditor } from './editors/PeopleEditor.tsx';
import { RatingEditor } from './editors/RatingEditor.tsx';
import { RichTextEditor } from './editors/RichTextEditor.tsx';
import { TextEditor } from './editors/TextEditor.tsx';
import type { CellEditorProps } from './types.ts';

/** The editor for the type of the field. Fields that are calculated have none. */
export function CellEditor(props: CellEditorProps) {
  switch (props.field.type) {
    case 'text': case 'url': case 'email': case 'phone': return <TextEditor {...props} />;
    case 'longText': return props.place === 'record' && props.field.options.rich ? <RichTextEditor {...props} /> : <LongTextEditor {...props} />;
    case 'number': case 'currency': case 'percent': case 'duration': return <NumberEditor {...props} />;
    case 'rating': return <RatingEditor {...props} />;
    case 'checkbox': return <CheckboxEditor {...props} />;
    case 'date': case 'dateTime': return <DateEditor {...props} />;
    case 'singleSelect': case 'multiSelect': return <ChoiceEditor {...props} />;
    case 'singleUser': case 'multiUser': return <PeopleEditor {...props} />;
    case 'link': return <LinkEditor {...props} />;
    case 'attachment': return <AttachmentEditor {...props} />;
    default: return null;
  }
}
