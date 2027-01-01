import { AppError, asField, phrase } from '@toastable/shared';
import type { StoredRecord } from '@toastable/shared';
import type { WriteRequest } from './request.ts';

/** The condition of a button on a page. It counts here, too: whoever sends the request by hand gets no further than somebody who doesn't see the button. */
export function needButton({ sight }: Pick<WriteRequest, 'sight'>, record: StoredRecord, buttonId: string): void {
  if (sight.hides(record)?.includes(asField(buttonId))) throw new AppError('conflict', phrase('This button is not there for this record at the moment'));
}
