# 010 Moving in from Airtable, Baserow and others

Asked on 2026-12-25: easy migration from Baserow and Airtable, perhaps with an AI.

**Decision.** Programs copy the data, an AI helps with what has no exact counterpart.

A record that an AI drops or changes on the way looks like any other record; nobody would notice. A program does the same thing every time and can be compared with the source. So the import is code, and its last step is always a comparison.

## One format in the middle

```
Airtable (token)  ─┐
Baserow (token)   ─┼─> parcel: tables, fields, records, files ─> check ─> ShareTable ─> compare
CSV, or any tool  ─┘
```

A **parcel** is a folder with one JSON description and one file of records per table. Its schema lives in `shared`, its IDs are those of the source. A reader for a source only writes a parcel; everything hard (links in both directions, options, order of formulas, files) is done once, behind it. An AI can write a parcel for a source we don't know, and the check tells it what is wrong.

## Rules

- **Look first, then copy.** A dry run lists tables, fields and records, and everything that can't come along as it is. Nothing is left out in silence.
- **Computed values are compared.** Formulas, rollups and lookups are calculated here and compared with the value the source showed. Differences are listed per field with examples.
- The end counts tables, fields, records, links and files on both sides.
- Automations arrive switched off. A field type without a counterpart becomes text, and the report says so.
- A second import makes a second base. It never writes into one that people already use.
- Source tokens are used for the import and then forgotten. The source is only read.
- The report can be given to an AI over the MCP server (008): it proposes formulas, automations and scripts for the open points, and a person accepts them.
- Baserow: only its public API and the MIT part of its code may be looked at, never `premium/` or `enterprise/`. What a token can read there (views, order of select options, files) stands in `docs/guides/moving-in.md`.
