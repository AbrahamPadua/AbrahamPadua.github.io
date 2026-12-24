"""Make a private monthly review from Amazon exports. Standard library only.

Nothing here fetches titles, extracts ZIPs or writes to the public library.
Purchases may identify a title but never establish reading activity.
"""
import argparse
import csv
from datetime import datetime, timezone
from io import StringIO
import json
from pathlib import Path
import re
import zipfile

ROOT = Path(__file__).resolve().parents[1]
MAX_FILE = 80 * 1024 * 1024
MAX_TOTAL = 250 * 1024 * 1024


def key(value):
    return re.sub('[^a-z0-9]', '', str(value).lower())


def field(record, *names):
    for name in names:
        value = record.get(name)
        if isinstance(value, (str, int, float)) and str(value).strip():
            value = str(value).strip()
            if value.lower() not in {'not available', 'unknown', 'null', 'n/a'}:
                return value
    return ''


def month(value, order=''):
    """Keep the month as recorded. Ambiguous numeric dates require an order."""
    if re.fullmatch(r'\d{10}|\d{13}', value):
        stamp = int(value) / (1000 if len(value) == 13 else 1)
        return datetime.fromtimestamp(stamp, timezone.utc).strftime('%Y-%m')
    iso = re.match(r'^(\d{4})[-/](\d\d?)[-/](\d\d?)(?:[ T]|$)', value)
    if iso:
        return datetime(*map(int, iso.groups())).strftime('%Y-%m')
    local = re.match(r'^(\d\d?)[/-](\d\d?)[/-](\d{4})(?:[ T]|$)', value)
    if local:
        a, b, year = map(int, local.groups())
        if not order and a != b and max(a, b) <= 12:
            return None
        if order == 'dmy' or (not order and a > 12):
            a, b = b, a
        return datetime(year, a, b).strftime('%Y-%m')
    return None


def kind(source, name):
    short = key(Path(name).stem)
    if name.lower().endswith('.json') and 'digitalcontentownership' in key(name):
        return 'titles'
    if not name.lower().endswith('.csv'):
        return ''
    if source == 'Audible' and (short.endswith('listening') or 'listeninghistory' in short):
        return 'sessions'
    if source == 'Kindle' and ('readingsession' in short or short == 'readinghistory'):
        return 'sessions'
    if any(tag in short for tag in ['library', 'documentmetadata', 'digitalitems', 'digitalorderitems']):
        return 'titles'
    return ''


def sources(source, path):
    """Only read known book tables. Ignore notes, payment and account files."""
    left = MAX_TOTAL
    if path.is_dir():
        files = (p for p in path.rglob('*') if p.is_file() and not p.is_symlink())
    else:
        files = [path]
    for file in files:
        if file.suffix.lower() == '.zip':
            with zipfile.ZipFile(file) as archive:
                for info in archive.infolist():
                    role = kind(source, info.filename)
                    if not role or info.is_dir():
                        continue
                    if info.file_size > min(MAX_FILE, left):
                        raise ValueError('Book table too large. Use just the session and title files.')
                    left -= info.file_size
                    yield role, Path(info.filename).suffix.lower(), archive.read(info)
        else:
            role = kind(source, str(file))
            if not role:
                continue
            size = file.stat().st_size
            if size > min(MAX_FILE, left):
                raise ValueError('Book table too large. Use just the session and title files.')
            left -= size
            yield role, file.suffix.lower(), file.read_bytes()


def records(ext, data):
    encoding = 'utf-16' if data.startswith((b'\xff\xfe', b'\xfe\xff')) else 'utf-8-sig'
    text = data.decode(encoding)
    if ext == '.json':
        stack = [json.loads(text)]
        while stack:
            item = stack.pop()
            if isinstance(item, dict):
                row = {key(k): v for k, v in item.items()}
                if 'asin' in row or 'productasin' in row:
                    yield row
                stack.extend(item.values())
            elif isinstance(item, list):
                stack.extend(item)
        return
    header = text.partition('\n')[0]
    delimiter = max([',', '\t', ';'], key=header.count)
    for row in csv.DictReader(StringIO(text, newline=''), delimiter=delimiter):
        yield {key(k): v for k, v in row.items() if k}

def review(inputs, order=''):
    titles, activity = {}, {}
    stats = {'sessionTables': 0, 'titleTables': 0, 'skippedSamples': 0,
             'skippedDates': 0, 'skippedEmpty': 0, 'skippedUnknown': 0}
    for source, path in inputs:
        for role, ext, data in sources(source, path):
            stats['sessionTables' if role == 'sessions' else 'titleTables'] += 1
            for row in records(ext, data):
                asin = field(row, 'asin', 'productasin', 'bookasin').upper()
                title = field(row, 'productname', 'title', 'booktitle', 'documenttitle', 'producttitle')
                author = field(row, 'author', 'authors', 'authorname')
                label = key(field(row, 'audiotype', 'contenttype', 'resourcetype', 'producttype'))
                if 'sample' in label or 'preview' in label or 'podcast' in label or 'catalogsample' in key(title):
                    stats['skippedSamples'] += 1
                    continue
                if not (asin or title):
                    stats['skippedUnknown'] += 1
                    continue
                ident = (source, asin or ('title/' + title.casefold() + '/' + author.casefold()))
                known = titles.setdefault(ident, {'title': '', 'author': ''})
                for attr, name in [('title', title), ('author', author)]:
                    if name and (role == 'titles' or not known[attr]):
                        known[attr] = name
                if role != 'sessions':
                    continue
                duration = field(row, 'totalreadingmillis', 'eventdurationmilliseconds',
                                 'durationmilliseconds', 'readingtimeinmilliseconds')
                try:
                    if duration and float(duration) <= 0:
                        stats['skippedEmpty'] += 1
                        continue
                    date = field(row, 'startdate', 'starttimestamp', 'starttime', 'sessionstarttime',
                                 'startdatetime', 'readingstartdate', 'sessionstarttimestamp', 'starttimeutc')
                    stamp = month(date, order)
                except (ValueError, OSError, OverflowError):
                    stamp = None
                if stamp is None:
                    stats['skippedDates'] += 1
                    continue
                activity.setdefault(ident, set()).add(stamp)

    books = []
    for ident, dates in activity.items():
        source, name = ident
        book = dict(titles[ident], source=source, recordedMonths=sorted(dates))
        if not book['title']:
            book['lookupASIN'] = name
        books.append(book)
    books.sort(key=lambda item: (item['recordedMonths'][0], item['title'].casefold(), item['source']))
    return {
        'review': 'Private draft. Check titles, editions, rereads and dates before updating the library.',
        'meaning': 'Recorded months indicate activity only. Completion and notes require personal confirmation.',
        'counts': stats,
        'books': books,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--audible', action='append', type=Path, default=[])
    parser.add_argument('--kindle', action='append', type=Path, default=[])
    parser.add_argument('--date-order', choices=['mdy', 'dmy'], default='')
    parser.add_argument('--output', type=Path, help='New local JSON file outside the website')
    args = parser.parse_args()
    inputs = [('Audible', p) for p in args.audible] + [('Kindle', p) for p in args.kindle]
    if not inputs:
        parser.error('Supply --kindle or --audible with a ZIP, folder or individual book table.')
    out = args.output or (Path.home() / 'reading-review.json')
    if ROOT in out.resolve().parents or out.suffix.lower() != '.json':
        parser.error('Choose a private .json path outside this website.')
    try:
        result = review(inputs, args.date_order)
        if not result['counts']['sessionTables']:
            parser.error('No supported session table was found. Check the export filenames.')
        if not result['books']:
            parser.error('No dated sessions found. Check the date order or export format.')
        with out.open('x', encoding='utf-8') as handle:
            json.dump(result, handle, indent=2, ensure_ascii=False)
            handle.write('\n')
    except FileExistsError:
        parser.error('That draft already exists. Choose another --output name to preserve your edits.')
    except (ValueError, OSError, csv.Error, zipfile.BadZipFile) as exc:
        parser.error(str(exc))
    print(len(result['books']), 'private entries for review in', out)
    print(result['counts'])


if __name__ == '__main__':
    main()
