import { t } from '@sharetable/shared';
import type { Step, TriggerType } from '@sharetable/shared';
import type { IconName } from '../../parts/Icon.tsx';
import type { Guarded } from '../draft/guarded.ts';

interface Words { /** In a menu and on a card without settings. */ name: string; help: string; icon: IconName }
/** One entry for each way an automation can start. The compiler asks for a new one. */
export const TRIGGER_WORDS: Readonly<Record<TriggerType, Words>> = {
  recordMatches: { name: t('When a record matches conditions'), help: t('Runs when a record begins to match. One that already matches doesn\'t count.'), icon: 'filter' },
  recordCreated: { name: t('When a record is created'), help: t('By a person, a form, an import or another automation.'), icon: 'plus' },
  recordUpdated: { name: t('When a record is changed'), help: t('In any field, or only in those you choose.'), icon: 'pencil' },
  cellChanged: { name: t('When one field changes from something to something'), help: t('For example the status from "Waiting" to "Done".'), icon: 'select' },
  recordEntersView: { name: t('When a record comes into a view'), help: t('Because of an edit, or because time has passed.'), icon: 'eye' },
  formSubmitted: { name: t('When a form is sent'), help: t('The new record is there already when the steps run.'), icon: 'form' },
  buttonClicked: { name: t('When a button is clicked'), help: t('A button of a record, in the table or in its details.'), icon: 'button' },
  schedule: { name: t('At certain times'), help: t('Every few minutes, every day, on weekdays, once a month or only once.'), icon: 'clock' },
  commentCreated: { name: t('When somebody comments'), help: t('On any record of a table.'), icon: 'comment' },
  reactionAdded: { name: t('When somebody reacts to a comment'), help: t('With any emoji, or with a certain one.'), icon: 'smile' },
};
/** One entry for each kind of step. */
export const STEP_WORDS: Readonly<Record<Step['type'], Words>> = {
  findRecords: { name: t('Find records'), help: t('By conditions or from a view, for the steps after it.'), icon: 'search' },
  createRecord: { name: t('Create a record'), help: t('If you want, only when there is no such record yet.'), icon: 'plus' },
  updateRecord: { name: t('Change a record'), help: t('Only the fields you name.'), icon: 'pencil' },
  deleteRecord: { name: t('Delete a record'), help: t('It goes to the trash.'), icon: 'trash' },
  sortList: { name: t('Sort a list'), help: t('For example the records that were found.'), icon: 'sort' },
  conditional: { name: t('Only if …'), help: t('Other steps for each case. The first case that is true counts.'), icon: 'branch' },
  repeat: { name: t('Repeat for each'), help: t('The same steps for every entry of a list.'), icon: 'repeat' },
  notify: { name: t('Notify people'), help: t('In their notifications, and by email for those who want that.'), icon: 'bell' },
  sendEmail: { name: t('Send an email'), help: t('To any address, also outside of this installation.'), icon: 'mail' },
  runScript: { name: t('Run a script'), help: t('JavaScript that can read and change this base.'), icon: 'code' },
};
/** What can be added. A script and an email only by people with the right for it. */
export const offeredSteps = (closed: readonly Guarded[]): readonly Step['type'][] =>
  (['findRecords', 'createRecord', 'updateRecord', 'deleteRecord', 'notify', 'sendEmail', 'sortList', 'runScript', 'conditional', 'repeat'] as const).filter((type) => !(closed as readonly string[]).includes(type));
export const OFFERED_TRIGGERS = Object.keys(TRIGGER_WORDS) as TriggerType[];
