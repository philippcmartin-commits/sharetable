# 014 Two people change the same thing

**Status:** in use.

## Problem

Fields, views and groups were sent back as a whole, from a copy the browser had loaded earlier. Whoever only changed a description also put back the old options, and with them deleted values that somebody else had just written.

## Decision

- **A change says only what changes.** `updateField` takes name, description, and type with options. `updateView` takes name, personal, locked and config. `updateGroup` takes `add` and `remove`. What is missing stays as it is.
- **What can only be changed as a whole has a revision.** Fields, views and groups have a `revision`: a hash of their content, calculated when they are read, so there is no column for it. A change may send it as `ifRevision`. If another one is current, the answer is `conflict` with the path `ifRevision`, and nothing changes. The app always sends it with type and options.
- **The revision covers only what the asking person sees.** Otherwise someone could try out values of a hidden condition until the hash fits.
- **Nothing is lost without a yes.** If a change of a field would take away values, also of records in the trash, or end the link on the other side, the server refuses it with `conflict` and the path `acceptLoss`. `dryRun` says what would be lost. The app sends `acceptLoss` only after it has shown that.

## Not done

Without `ifRevision` the last one wins, as before. Scripts and tokens may do that, and so do views that save by themselves: there the settings are seen at once and can be set again.
