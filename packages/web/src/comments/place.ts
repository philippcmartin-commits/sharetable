import type { Id } from '@sharetable/shared';

/** The record that the comments belong to, as the server wants it. */
export interface CommentsPlace { baseId: Id<'base'>; tableId: Id<'table'>; recordId: Id<'record'> }
/** `canManage`: may remove the comments of others. */
export interface CommentRights { canWrite: boolean; canManage: boolean }
