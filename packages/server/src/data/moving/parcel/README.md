# parcel

What packing and unpacking share.

| File | Job |
|---|---|
| `source.ts` | `ParcelSource` and `ParcelTarget`: a parcel wherever it is kept. `BrokenParcel`: it can't be read as a whole |
| `folder.ts` | Reads a parcel in a folder, as readers of other programs write it. Links in the file system are never followed |
| `lines.ts` | Cuts a file into lines without keeping a long one in memory |
| `json.ts` | JSON from outside, refused if it is nested too deep |
| `renew.ts` | `Renewal`: new IDs for everything, wherever they stand |
| `left.ts` | `Leftovers`: what didn't come along, counted together |
| `plain.ts` | A result as `shown` has it, for the comparison |
