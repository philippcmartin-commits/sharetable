# moving

How a base looks outside of ShareTable (decision 018).

| File | Job |
|---|---|
| `backupFormat.ts` | A copy of the whole installation: its list, the file with its key, and which places a file may come back to |
| `importLimits.ts` | How much one import takes. Without schemas, so the app can read it too |
| `leftOut.ts` | What didn't come along, in English and so that it can be told in another language (`toldLeft`) |
| `parcel.ts` | The parcel: its description, one line per record and its files |
