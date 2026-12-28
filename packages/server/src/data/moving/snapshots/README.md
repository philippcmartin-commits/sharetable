# snapshots

| File | Job |
|---|---|
| `sealed.ts` | One encrypted file with named parts, written and read a piece at a time |
| `folder.ts` | `SnapshotFolder`: the files on the disk, free space, files without a row |
| `parcel.ts` | A parcel in such a file |
| `sealedRights.ts` | Rules and roles from then, for what was deleted for good since |
| `rights.ts` | `needWholeBase`: a snapshot shows everything, so whoever uses one must see everything |
| `state.ts` | Whether a base changed since the last one |
| `automatic.ts` | Once a day, before a table is deleted for good, and which ones go |
| `rows.ts` | The tables `snapshots` and `snapshot_files` |

- Files of cells aren't copied. As long as `snapshot_files` names one, `data/attachments` doesn't remove it. They count once for the storage, sealed files count too.
- What a restored base opens to whom is in `packages/server/src/access/restored.ts`.
- With the key file lost, snapshots are lost too.
