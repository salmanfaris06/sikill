# Cache derived facts instead of conversation text

Reading every transcript on each refresh repeats work for unchanged sessions. Keeping a second copy of the conversations in SQLite would also retain private prompts, code and tool output. Sikill caches only the [session facts](../../src/model.ts) needed to rebuild reports, such as skill loads, task classifications and check outcomes.

## Consequences

Report calculations can change without rereading logs if the existing facts suffice. The cache cannot recover evidence the parser discarded. If a change would produce different facts from the same log, bump the extraction version in the [scanner's cache stamp](../../src/scan.ts). The next scan must reparse the original files, even if their timestamps have not changed. The [cache test](../../test/scan.test.ts) covers this case.

Two agents can interpret the same file differently. Keep their cache entries separate. The current inventory can also change how Sikill interprets a log. If a symbolic link changes target, a repeated load can become a new installation and [clear earlier checks](../metrics.md#what-qualifies-as-an-outcome). Include the alias mapping in the cache stamp.

Keep the writable cache separate from agent history. Reject an unexpected database schema rather than creating tables in another application's database. Read live SQLite history again on each scan because its write-ahead log can change without changing the main file. See [cache and refresh](../architecture.md#cache-and-refresh).

The retained identifiers can still reveal private information. See [Identity and privacy](../architecture.md#identity-and-privacy).
