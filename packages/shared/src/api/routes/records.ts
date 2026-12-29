import { listRecordsSchema } from '../lists.ts';
import { createExportSchema } from '../exports.ts';
import { createCommentSchema, editCommentSchema, listCommentsSchema, resolveCommentSchema, toggleReactionSchema } from '../comments.ts';
import { createRecordsSchema, deleteRecordsSchema, duplicateRecordsSchema, linkNewRecordsSchema, queryRecordsSchema, recordHistorySchema, restoreValueSchema, updateRecordsSchema, upsertRecordsSchema } from '../records.ts';
import { createTokenSchema, updateTokenSchema } from '../tokens.ts';
import type { Permission } from '../../access/permissions.ts';
import type { Route } from '../routeTypes.ts';

const needs = (...permissions: Permission[]) => ({ kind: 'permission', permissions, scope: 'tableId' }) as const;
const records = '/api/v1/bases/:baseId/tables/:tableId/records';

/** `doors`: the ones decision 017 names. Matching records by their values and removing the comment of somebody else stay with the base. */
export const recordRoutes = {
  queryRecords: { method: 'POST', path: `${records}/query`, takes: 'large', summary: 'Filter, sort and page through records', guard: needs('record.read'), doors: true, tokens: 'read', body: queryRecordsSchema },
  listRecords: { method: 'POST', path: `${records}/list`, takes: 'large', summary: 'Any part of a sorted and grouped list, for screens', guard: needs('record.read'), doors: true, body: listRecordsSchema },
  readRecord: { method: 'GET', path: `${records}/:recordId`, summary: 'One record', guard: needs('record.read'), doors: true, tokens: 'read' },
  createRecords: { method: 'POST', path: records, takes: 'bulk', summary: 'Create 1 to 50 records, all or none', guard: needs('record.create'), doors: true, tokens: 'write', body: createRecordsSchema },
  updateRecords: { method: 'PATCH', path: records, takes: 'bulk', summary: 'Change only the fields sent, all records or none', guard: needs('record.update'), doors: true, tokens: 'write', body: updateRecordsSchema },
  upsertRecords: { method: 'PUT', path: records, takes: 'bulk', summary: 'Update or create by matching fields', guard: needs('record.update', 'record.create'), tokens: 'write', body: upsertRecordsSchema },
  duplicateRecords: { method: 'POST', path: `${records}/duplicate`, summary: 'Copy 1 to 50 records with what the person can read and write in them', guard: needs('record.create'), doors: true, body: duplicateRecordsSchema },
  linkNewRecords: {
    method: 'POST', path: `${records}/:recordId/fields/:fieldId/new`, takes: 'large', summary: 'Make records in the linked table and link them, all or none',
    guard: { ...needs('record.update'), also: 'record.create in the linked table, by a role of their own and not through a page' }, doors: true, body: linkNewRecordsSchema,
  },
  deleteRecords: { method: 'POST', path: `${records}/delete`, summary: 'Move 1 to 50 records to trash', guard: needs('record.delete'), doors: true, tokens: 'write', audit: 'deleteRecords', body: deleteRecordsSchema },
  readHiddenFields: { method: 'GET', path: '/api/v1/bases/:baseId/tables/:tableId/views/:viewId/hidden/:recordId', summary: 'Which fields the conditions of a view hide for a record', guard: needs('record.read') },
  recordHistory: { method: 'GET', path: `${records}/:recordId/history`, summary: 'Changes to fields the user can see', guard: needs('record.read'), doors: true, tokens: 'read', query: recordHistorySchema },
  restoreValue: { method: 'POST', path: `${records}/:recordId/history/restore`, summary: 'Bring back one value from the history', guard: needs('record.update'), doors: true, body: restoreValueSchema },
  uploadAttachment: { method: 'POST', path: `${records}/:recordId/fields/:fieldId/attachments`, takes: 'file', summary: 'Upload one file (multipart)', guard: needs('record.update'), doors: true, tokens: 'write' },
  readAttachment: { method: 'GET', path: `${records}/:recordId/fields/:fieldId/attachments/:attachmentId`, summary: 'Download a file through its record and field', guard: needs('record.read'), doors: true, tokens: 'read' },
  listComments: { method: 'GET', path: `${records}/:recordId/comments`, summary: 'Comments, newest first, in pages', guard: needs('record.read'), doors: true, tokens: 'read', query: listCommentsSchema },
  createComment: { method: 'POST', path: `${records}/:recordId/comments`, summary: 'Write a comment', guard: needs('comment.create'), doors: true, tokens: 'write', body: createCommentSchema },
  removeComment: { method: 'DELETE', path: `${records}/:recordId/comments/:commentId`, summary: 'Delete an own comment', guard: needs('comment.create'), doors: true },
  removeCommentOfOther: { method: 'DELETE', path: `${records}/:recordId/comments/:commentId/any`, summary: 'Delete a comment of anyone; "removed by" stays', guard: needs('access.manage'), audit: 'removeComment' },
  editComment: { method: 'PATCH', path: `${records}/:recordId/comments/:commentId`, summary: 'Change the text of an own comment; the earlier one is kept', guard: needs('comment.create'), doors: true, body: editCommentSchema },
  commentVersions: { method: 'GET', path: `${records}/:recordId/comments/:commentId/versions`, summary: 'Earlier texts of a comment', guard: needs('record.read'), doors: true, tokens: 'read' },
  resolveComment: { method: 'PUT', path: `${records}/:recordId/comments/:commentId/resolved`, summary: 'Resolve or reopen the thread of a first comment', guard: needs('comment.create'), doors: true, body: resolveCommentSchema },
  toggleReaction: { method: 'PUT', path: `${records}/:recordId/comments/:commentId/reactions`, summary: 'Add or remove a reaction', guard: needs('comment.create'), doors: true, body: toggleReactionSchema },
  createExport: { method: 'POST', path: '/api/v1/bases/:baseId/tables/:tableId/exports', summary: 'Start a CSV export', guard: needs('export'), doors: true, confirm: true, audit: 'export', body: createExportSchema },
  readExportState: { method: 'GET', path: '/api/v1/bases/:baseId/tables/:tableId/exports/:exportId/state', summary: 'Whether the own export is ready; ask again while it is running', guard: needs('export'), doors: true },
  readExport: { method: 'GET', path: '/api/v1/bases/:baseId/tables/:tableId/exports/:exportId', summary: 'Download the own export until it expires', guard: needs('export'), doors: true, audit: 'downloadExport' },

  listTokens: { method: 'GET', path: '/api/v1/me/tokens', summary: 'Own API tokens, without their secret', guard: { kind: 'signedIn', why: 'own tokens' } },
  createToken: {
    method: 'POST', path: '/api/v1/me/tokens', takes: 'large', summary: 'Create a token for bases, or for single tables with rights of their own; needs token.create in every one of these bases',
    guard: { kind: 'signedIn', why: 'token.create, and script.edit for scripts, are checked for each base in the body' }, confirm: true, audit: 'createToken', body: createTokenSchema,
  },
  updateToken: {
    method: 'PATCH', path: '/api/v1/me/tokens/:tokenId', takes: 'large', summary: 'Change what an own token may do; anything more needs the password again within the last 10 minutes',
    guard: { kind: 'signedIn', why: 'own tokens; what is added is checked like a new token' }, audit: 'updateToken', body: updateTokenSchema,
  },
  removeToken: { method: 'DELETE', path: '/api/v1/me/tokens/:tokenId', summary: 'Remove an own token', guard: { kind: 'signedIn', why: 'own tokens' }, audit: 'removeToken' },
} satisfies Record<string, Route>;
