# 022 Field dependencies

"Show dependencies" in the menu of a field (right click, or the arrow in its head) says what hangs together with it, before somebody changes or deletes it. Two halves:

- **Used by:** other fields (formula, lookup, rollup, count, conditions of a link), views (condition, sort, group, colour, cover, stack, date; not merely shown there), pages and forms of interfaces, forms of a table, automations (trigger, conditions, steps, scripts), syncs in both directions, extensions, access rules, and the field that names the records of its table.
- **Uses:** what the field itself is made of, and for a field of a copy, the field it comes from.

Each group has a count, each line says what the thing does with the field ("Formula", "Condition of the view", "Trigger") and leads there. A line that itself has something behind it can be opened further, so a chain is followed step by step across tables; a circle ends where it began. Pages say whether the published version, the draft or both use the field.

**Sure and maybe.** What names the field by its ID is sure. A name in the code of a script is a guess and stands apart as "may use it". Programs outside that use the API can't be known; the window says so in one sentence and never claims that nothing uses a field.

**Who sees what.** Everybody who sees the field may ask, and gets only what they could open or read anyway: automations with `automation.edit`, access rules with `access.manage`, own personal views but not those of others, drafts of pages with `interface.edit`, the other base of a sync only if they can open it. Whoever may change fields is also told *that* something they can't see uses it, without number, kind or name, because it concerns their change. Everybody else isn't told. People with an interface only have no such menu.

**One place that knows.** Every part that can name a field has one function that lists its uses (`data/dependencies` asks them all). The warning before deleting and changing rests on the same list, so the two can't contradict each other. A test goes through everything whose saved form can hold the ID of a field and fails if a new kind is missing.
