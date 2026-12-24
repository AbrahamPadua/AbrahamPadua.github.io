# A private reading timeline

The public [book index](../src/content/books.ts) contains only entries Abraham has reviewed. One book can have several dates. The page for [When Breath Becomes Air](https://www.penguinrandomhouse.com/books/258507/when-breath-becomes-air-by-paul-kalanithi/9780812988406/) uses the official US jacket. The jacket identifies the reference edition. Abraham has not specified whether he is reading a print or digital copy.

## Collect just the reading records

1. Visit [Amazon Request My Data](https://www.amazon.com/hz/privacy-central/data-requests/preview.html) for the account and marketplace used. Request the relevant Kindle and Audible categories. Confirm the requests if prompted.
2. Keep the downloads outside this website and outside any shared folder. The tool reads a ZIP, a directory or individual book tables. There is no need to send account credentials, payment records, device registrations or highlights.
3. For Kindle, look for the reading sessions CSV and, if available, a document metadata table or a digital content ownership file with matching identifiers. The [Kindle session format](https://note.com/abay_ksg/n/n5b813e5954a1) records use of a book. A title can sometimes be recovered from the [associated inventory](https://github.com/vhata/ook/blob/main/ARCHITECTURE.md).
4. For Audible, look for the listening history and library CSVs. The [examples of Audible exports](https://listenrecap.utilpop.com/audible-wrapped) show both recent and older filenames.

## Prepare the draft

From the project folder, run this example with the local file paths. The script uses Python 3.10 or later and its standard library.

```powershell
python -B scripts/reading_history.py --kindle "D:\Books\Kindle.zip" --audible "D:\Books\Audible.zip"
```

Each flag can be used more than once. A single format also works. The default draft is `reading-review.json` in your home directory. To keep several drafts, specify `--output` with an unused JSON path outside the project. An existing draft is preserved. If dates have slashes and both numbers are at most 12, verify the export locale before choosing `--date-order mdy` or `--date-order dmy`.

The importer never extracts archive members or contacts a server. It reads known session and title tables, keeps one record per source and identifier, and collapses repeated sessions in a month. Edition identifiers with missing titles appear under `lookupASIN` in the private draft. Entries from the two services remain separate so you can check editions and rereads yourself. The counts flag missing dates and unusable records. Export formats vary. If a table is unrecognized, review the column names before changing the reader.

## Review before publishing

- Mark books to include. Remove test plays, samples that slipped through, personal documents and any titles you want kept private.
- Check title, author, edition, first reading, finish dates, rereads, and any gaps. An activity month can support a Reading or Listening event. Only Abraham can confirm a finish or an annotation.
- Transfer the reviewed entries to `src/content/books.ts`. A finished book is one line under its year, with a rough page count for the thickness of the spine. A book in progress goes on the nightstand with the month. A reread gets a line in each year. Books from before the first year go in `older`, one group to a series. Name a particular edition by ISBN under `details`, along with notes and hand-picked related courses or projects. Each string under `notes` is one paragraph, and a book that has any opens at them when it is clicked in the library.
- Run `npm run covers` and check that each jacket is the right edition.
- The nightstand, bookcase, covers, list, book pages and the Reading line under Currently all read that file. No private export or review draft belongs in Git or in the build.

Run `python -B tests/reading_history.py` for the synthetic ZIP, CSV, date and privacy checks.
