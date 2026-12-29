# looks

Pictures for the look of bases, interfaces and forms (decision 037). The look itself is JSON where the thing is stored: `bases.look`, `interfaces.look`, and in the settings of a form.
The content of a picture is in `../files`, its row in `pictures`. A picture belongs to one base, and every look in that base can name it.

| File | Job |
|---|---|
| `upload.ts` | `uploadPicture`, and `needPicture`: what counts as a picture |
| `pixels.ts` | How large a picture says it is |
| `rows.ts` | The rows, `needOwnPictures` before a look is saved, and `isUsed`: all places that can name a picture |
| `read.ts` | `readPicture` for people. For strangers see `../forms/byLink.ts` and `../viewLinks/stranger.ts` |
| `cleanUp.ts` | What the hourly job of `../attachments/cleanUp.ts` does with them |

A new place for a look has to be added to `isUsed`, or its pictures are removed after a while.
