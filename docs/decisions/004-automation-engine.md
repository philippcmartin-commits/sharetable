# 004 Automation engine

**Runs of one automation follow each other by default.** Different automations run side by side, 4 at a time. Airtable's order is not documented, and running several at once is what creates duplicate month records (test E of the brief). An automation can be set to more at once; runs for the same record still never overlap.
Two different automations can still both find nothing and both create a record. For that, "create record" has a unique key: search and creation are one transaction, and an existing record is used instead. By default only "add" fields are written into it, so a month that is already "Invoiced" doesn't go back to "Open". An empty key value fails the step with a clear message. Link fields have an "add" write, so two runs never overwrite each other's list.

**The matcher works on the event, not on the live record.** Events carry the whole record afterwards, with the names of its linked records. By the time an event is matched the record may have changed again, and a short visit to a status would be missed. Renaming a record leaves an event for every record that links to it.

**From which event an automation counts.** `active_from_seq` is set together with the silent fill of the membership: on switching on, resuming, publishing, and when the filter of its view changes. Older events never start it. When a running automation is published again or the filter of its view changes, the matcher first finishes all waiting events with the old version, in the same transaction. So nothing is lost if it was behind.

**Order of the queue** is `runs.seq`, a number that only goes up.

**Button clicks.** While a click for the same automation and record waits or runs, and for 2 seconds after the last accepted one, another click is refused with `alreadyRunning`, and the button shows that. The check is in the transaction that saves the click. Running the two one after the other would not be enough: the second click's snapshot still says "timer is running" and would book the hours again. The 2 seconds are for double-clicks: such a run takes milliseconds, so the second half would otherwise start or stop the timer again.

**After a crash**
- Queued runs start normally. A running one continues after its last finished step. Steps that write records go through one function of the data layer that saves the records and the step result together.
- A script saves "running" before it starts. Found after a restart, it is not repeated, because parts of it may have happened. The run is marked "interrupted" with a "run again" button. A run whose script had not started continues normally.

**Trash.** Restoring refills the membership silently and never counts as "created" or as "matches now". So an approved record that was deleted by mistake doesn't create a second invoice. A queued run whose record is in the trash still starts, because it has its snapshot; a step that wants to change the record fails with "record is in the trash".
Restoring a record whose "single" link has been used otherwise leaves that link empty and says so.

**What counts as what.** A record from a form is "record created" and "form submitted". A renamed linked record is "record updated" for the records pointing to it only if a formula or lookup there changed; otherwise it counts just for conditions and views.

**No current user.** Triggers and steps can't use a view whose filter asks for the current user, and such a condition can't be added to a view that an automation uses.

**Tests and "run again".** A test saves the draft it runs as a version of kind "test". "Run again" takes the original trigger data and the version that is live now, because people usually fix the automation first. For a test run that is the current draft. The history links the two runs.

**Size of the event table.** The whole record is only saved if an active automation of the table can start with this kind of event, and removed once matched. Recalculations caused only by the clock are marked `clock`, matched, and then removed. They run in slices of 1,000 records, each its own transaction, so a `NOW()` field in a large table doesn't block others. The formula editor warns about `NOW()` in tables over 10,000 records. The rest is removed after the time in the settings (365 days).

**Time.** A timer re-checks conditions that depend on the clock: date conditions at midnight of their own time zone, `NOW()` every 5 minutes. Only fields and automations that contain such a condition are checked. The check first lets the matcher finish waiting events and then runs in the same transaction, so it never overtakes an edit. The clock is passed in, so tests can move it.

**Schedules.** The next time is stored. After sleep the engine compares it with the clock: missed times lead to one late run or are skipped, as set. In spring a time that doesn't exist runs at the next valid minute; in autumn a time that exists twice runs once, the first time.

**Loops.** Each run has a depth, one more than the run that caused it. At 10 the next run is stopped and says which automations formed the chain. More than 100 runs a minute for one record pause the automation.

**What automations in real use showed**
- Finding a record by "field contains ID" to read it again is common. The matcher for text on a link or formula must handle it quickly.
- Setting a checkbox to null clears it. Lists of one item are written into number, date and record ID settings.
- Conditions compare `length` of a list and lists of lookup values with option IDs.
- A schedule without a time zone is UTC. The importer keeps that.
- A condition on a formula's result can name an option instead of a text. The importer must translate it.
