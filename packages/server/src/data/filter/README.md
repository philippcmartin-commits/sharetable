# filter

`compile.ts` hands on `compileFilter`, the one place that decides whether a record matches a filter: views, access rules, lookups, "find records", triggers and forms. The code is in `packages/shared/src/matching`, because the browser asks the questions of a form by the same rules.

A filter is compiled once and then run per record. Access rules and automations see full values. For a person's own filter pass `see`, which leaves out hidden linked records.
