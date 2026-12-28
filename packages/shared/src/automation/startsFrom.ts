/** What a run gets from its trigger depends on these two. So a run can only be repeated with a version that starts from the same. Without schemas, so the browser may use it. */
export const startsFrom = (trigger: { type?: string | null | undefined; tableId?: string | null | undefined }): string => `${trigger.type ?? ''} ${trigger.tableId ?? ''}`;
