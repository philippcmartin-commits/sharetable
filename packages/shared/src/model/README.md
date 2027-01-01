# model

Shapes of everything a base contains. Start at `fields.ts` (field types and their settings), then `cells.ts` (stored and read values).

- `versions.ts` which version is newer. `ids.ts` IDs and prefixes. `names.ts` what a name may contain, `cutShort.ts` the beginning of one. `summaries.ts` which sums a field can have. `dates.ts` time zones and date operands. `numbers.ts` rounding for display.
- `fieldKinds.ts` which field types the server fills, calculates, or takes as the name of a record. Without schemas, so the browser may use it.
- `buttons.ts` which addresses a button may open, and that such a button is worked out like a formula.
- `pageButtons.ts` the buttons of a page and what each can do. `asField` in `buttonFields.ts` (without schemas, for the browser) is how one stands beside fields, in the browser and in what the server says is hidden.
- `optionColors.ts` the colour of a new option.
- `fieldDefaults.ts` what a new record has in a field if nothing is said about it.
- `limits.ts` how many fields a base takes.
- `operators.ts` which conditions a field type offers and what the right side must be.
- `filterGroups.ts` groups of conditions inside each other, without schemas. `depth.ts` refuses what is nested too deeply, before a schema walks through it.
- `filters.ts` one filter shape with one checked schema per place: views, access rules, stored lookups, triggers and forms. `fieldsInFilter` and `fieldsInView` (in `views.ts`) are what the access layer checks.
- `interfaceIcons.ts` the icons an interface can have, without schemas. `interfacePictures.ts` its picture: icon and colour. `looks.ts` how a form, an interface or a base looks, and where an interface has its navigation; `lookPictures.ts` its pictures, without schemas.
- `syncs.ts` how a field goes along in a sync between bases, why one rests, and what a person is missing for one.
- `views.ts` views. `forms.ts` what a form asks, the same for a view and for a page. `pages.ts` interface pages, `pageItems.ts` which parts of a dashboard have records, `pageSources.ts` which records and fields a part of a page draws on, `fieldRows.ts` which of them stand beside each other in an open record (without schemas, for the browser). `extensionPlaces.ts` how an extension is connected on a page or in a base; its files and what it needs are in `../extensions`. `events.ts` what a change leaves behind for automations and live updates. `mentions.ts` how a comment names a person. `marks.ts` the marks of formatted text (bold, lists, links) as a tree, never as HTML. `mailAddress.ts` what counts as one address. `revision.ts` the short text that stands for one state of a field, a view or a group.

Rule: a filter has no meaning without a time zone in its date operands. Never use the server's zone.
