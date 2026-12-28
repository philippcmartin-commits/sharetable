import { t } from '@sharetable/shared';
import type { InstallationPermission, ScopedPermission } from '@sharetable/shared';

/** A label and one plain sentence per permission, so no screen invents its own words for the same right. */
export const PERMISSION_TEXTS: Record<ScopedPermission | InstallationPermission, { label: string; text: string }> = {
  'record.read': { label: t('Read records'), text: t('Reads records, their fields, comments and history.') },
  'record.create': { label: t('Create records'), text: t('Adds records.') },
  'record.update': { label: t('Change records'), text: t('Changes fields of records.') },
  'record.delete': { label: t('Delete records'), text: t('Moves records to the trash.') },
  'comment.create': { label: t('Write comments'), text: t('Writes comments and removes own ones.') },
  'view.personal': { label: t('Personal views'), text: t('Keeps own views.') },
  'view.manage': { label: t('Shared views'), text: t('Makes and changes views everyone can use.') },
  'schema.manage': { label: t('Tables and fields'), text: t('Creates and changes tables and fields.') },
  'interface.edit': { label: t('Interfaces'), text: t('Builds and changes interfaces.') },
  'base.manage': { label: t('Base'), text: t('Renames the base and changes its time zone.') },
  'access.manage': { label: t('Access rules'), text: t('Gives and takes roles and sets rules.') },
  export: { label: t('Export'), text: t('Exports records and views.') },
  'token.create': { label: t('API tokens'), text: t('Creates API tokens for the base.') },
  'automation.edit': { label: t('Automations'), text: t('Builds automations and reads their history. An automation reads and changes every record of the base, so this right opens fields and records that are hidden otherwise.') },
  'script.edit': {
    label: t('Scripts'),
    text: `${t('Writes scripts in automations, with their own secrets and those shared with them.')} ${
      t('A script reads and changes every record of the base and can send what it reads anywhere on the internet. Only useful together with “Automations”.')}`,
  },
  'mail.send': {
    label: t('Send emails'),
    text: t('Lets automations send emails to any address, in the name of this installation and with whatever the base has in it. Only useful together with “Automations”. No API token has this right.'),
  },
  'form.publishLink': { label: t('Publish forms'), text: t('Publishes forms that strangers may fill in.') },
  'interface.share': {
    label: t('Share interfaces by link'),
    text: t('Makes links with which anybody looks at pages of an interface without an account. Needs every right that publishing the page needs, too. No API token has this right.'),
  },
  'extension.edit': {
    label: t('Extensions'),
    text: t('Writes and publishes extensions. It counts for a whole workspace: an extension can be used in every base there, and it shows and changes what whoever adds it gives it. No API token has this right.'),
  },
  'users.manage': { label: t('Manage users'), text: t('Invites people and manages users, groups and roles.') },
  'settings.manage': { label: t('Manage settings'), text: t('Changes the settings of the installation.') },
};
