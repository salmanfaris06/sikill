# Cache derived facts instead of conversation text

Reading every OMP transcript on each refresh repeats work for unchanged sessions. Keeping a second copy of the conversations in SQLite would also retain private prompts, code and tool output. Sikill caches only the [session facts](../../src/model.ts) needed to rebuild reports, such as skill loads, task classifications and check outcomes.

## Consequences

Report calculations can change without rereading logs if the existing facts suffice. The cache cannot recover evidence the parser discarded. If a change would produce different facts from the same log, bump the extraction version in the [scanner's cache stamp](../../src/scan.ts). The next scan must reparse the original files, even if their timestamps have not changed. The [cache test](../../test/scan.test.ts) covers this case.

The retained identifiers can still reveal private information. See [Identity and privacy](../architecture.md#identity-and-privacy).
