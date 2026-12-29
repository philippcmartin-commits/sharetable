# 035 Time zones

A time is stored as a moment in UTC. Which clock it is shown on is a matter of the field, and it has to be the same for everybody, or two people read two times from one cell.

**Which zone counts.** That of the field if it names one, else that of its base (`matching/zones.ts`: `zoneOf`). Date and time, Created at and Changed at can follow the base; results of formulas and rollups always name a zone. Everything asks `zoneOf`: cells, search, filters, groups by day, exports, conversions, scripts. Charts put days together by it too, so a chart and the cells below it say the same day; until 0.5.0 they went by the base. For Created at and Changed at the zone also counts if only the day is shown, because it decides which day that is.

**It is always said.** The settings of a field name the zone in words, with the time there now. A clock beside the name of a field says that it shows another zone than the base, and the zone stands beside a time that is written. Whoever gives the base another zone reads before which fields follow.

**A copy never shows other times than its source.** Until 0.5.0 a copied field without a zone followed the base of the copy, so 14:00 in New York became 20:00 in Berlin and nobody was told. Now the copy always has a zone written into it:

1. that of the field in the source, if it names one;
2. else the one that somebody chose for this field in this sync;
3. else that of the base of the source.

It is part of the shape of the copy, which every round compares before anything else. So it follows if one of the three changes, also when no record does. Step 25 of the database writes it into the copies that are there, through chains and for syncs that rest, so nobody has to do anything.

**It is asked, but nothing waits for the answer.** While the clocks of the two bases differ and a field names no zone, the window of the sync and its card name the field and show both times. The answer is kept in the sync (`sync_fields.time_zone`: `source` or a zone) or, for whoever may change the source, written into the field there. That is ticked at first, because it ends the question for every sync of the field. It goes through `updateField` with the rights of that person, tried first without saving. An answer that went into the source isn't kept in the sync as well: if somebody takes the zone out there, it is asked again.

- "Differ" means that clocks show something else at some time from 2020 to 2040 (`sameClocks`). Berlin and Paris are not asked about, London and UTC are.
- The zone of a base is told only to people who can open it.

**Dates that became text** (names of linked records, first fields of a table) are written in the zone of the source. The fingerprint of what a sync relies on (`basisOf`) has that zone in it, so they are written anew when it changes.

**Two hours a year.** Between two bases only the moment goes, so nothing is lost when an hour comes twice. Whoever types a time that comes twice gets the first one, unless the cell held the second: then it stays there. A skipped time becomes the one an hour later.

**Moving in.** A field that showed everybody their own time follows the new base, and the report names it.

**Not in it:** showing each person their own zone, and changing the zone in conditions that are saved already. They keep the one they were made with.
