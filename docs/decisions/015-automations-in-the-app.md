# 015 Automations in the app and in the API

**Who builds automations sees everything in the base.** An automation has no field or record rules, because it does the same whoever set it off. So with "Automations" in a base somebody can read and change every record of it. The access screen says so where the permission is given. For the same reason the history of runs hides nothing from people with this permission, and everyone else sees neither automations nor runs. One permission is enough: it covers building, testing, switching, the history and running again. Only Owners have it by default.

A draft still can't name a table or field that its author can't see, or write one they can't change (`data/automations/reach.ts`). That keeps people from doing it by accident. It is no wall: the history shows whole records, and a script can read the base. Whoever must not see something must not get this permission.

**A button** needs the right to change records of that table, and the record and the button have to be visible. Whoever clicks learns whether the run is waiting, running, done or failed, and nothing else about it.

**A draft may have gaps.** The editor saves after every change. What is still missing is listed with its step, and publishing and testing are refused until the list is empty. The published version stays as it is until the next one, so half-finished work never runs. Publishing, switching on and testing are separate steps. Two people who edit the same draft notice each other by its revision.

**When something is missing later.** If a table, field, view or option that a running automation uses is deleted, the automation stays on and its card says what is wrong. A step that needs the missing thing fails with a clear message. A trigger whose table or view is gone doesn't start. Nothing is switched off silently.

**Failed runs** are told to the Owners of the base in the inbox: one line for each automation with a number, not one for each run. Tests don't count.

**Testing** uses real data and says so before. A single step takes what the steps before it gave in the last test. In a repeating group it takes the first item.

**Trash.** A deleted automation is switched off first and comes back switched off.
