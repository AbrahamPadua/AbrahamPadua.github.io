"""Synthetic fixtures only. Run with python -B tests/reading_history.py."""
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from reading_history import month, review  # noqa: E402


class ReadingReview(unittest.TestCase):
    def setUp(self):
        work = TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        self.kindle = self.root / 'kindle.zip'
        with zipfile.ZipFile(self.kindle, 'w') as archive:
            archive.writestr('Kindle.Devices.ReadingSession/Kindle.Devices.ReadingSession.csv',
                'ASIN,start_timestamp,total_reading_millis,device\n'
                'B-SAMPLE,2025-01-20T00:03:00Z,124000,test-device\n'
                'B-SAMPLE,2025-01-28 01:00:00,2300,test-device\n'
                'B-SAMPLE,2026-03-02,12500,test-device\n'
                'B-UNKNOWN,2026-05-14,55500,test-device\n'
                'B-ZERO,2025-01-01,0,test-device\n'
                'B-UNDATED,Not Available,100,test-device\n')
            archive.writestr('Digital.Content.Ownership/Books.json', json.dumps({
                'items': [{'ASIN': 'B-SAMPLE', 'title': 'Fixture One', 'author': 'Author A'},
                          {'ASIN': 'B-BOUGHT', 'title': 'Purchase only', 'acquiredDate': '2020-02-12'}]}))
            archive.writestr('Notes.csv', 'Title,Highlight\nFixture One,Private note\n')
            archive.writestr('../never-extract.txt', 'ignore')
        self.audible = self.root / 'audio'
        self.audible.mkdir()
        (self.audible / 'Listening History.csv').write_text(
            'Start Date,Event Duration Milliseconds,Product Name,ASIN,Audio Type\n'
            '2025-02-18,1000,Fixture Part 1,B-SAMPLE,Book\n'
            '2025-02-18,1000,Fixture Part 2,B-SAMPLE,Book\n'
            '2026-01-01,5000,Preview only,B-NO,CatalogSample\n', encoding='utf-8-sig')
        (self.audible / 'Library.csv').write_text(
            'ASIN,Product Name,Author\nB-SAMPLE,"Fixture Two, audiobook",Author B\n'
            'B-BOUGHT,No evidence,Author C\n', encoding='utf-8')

    def test_draft(self):
        draft = review([('Audible', self.audible), ('Kindle', self.kindle)])
        self.assertEqual(len(draft['books']), 3)
        a, b, c = draft['books']
        self.assertEqual(a, dict(source='Kindle', title='Fixture One', author='Author A',
                                 recordedMonths=['2025-01', '2026-03']))
        self.assertEqual(b, dict(source='Audible', title='Fixture Two, audiobook', author='Author B',
                                 recordedMonths=['2025-02']))
        self.assertEqual(c['lookupASIN'], 'B-UNKNOWN')
        self.assertEqual(draft['counts']['skippedSamples'], 1)
        self.assertEqual(draft['counts']['skippedDates'], 1)
        for text in ['test-device', 'Private note', 'B-BOUGHT', 'Finished', 'Part 2', 'Preview only', 'B-ZERO']:
            self.assertNotIn(text, json.dumps(draft))

    def test_dates(self):
        self.assertIsNone(month('01/02/2024'))
        self.assertEqual(month('01/02/2024', 'mdy'), '2024-01')
        self.assertEqual(month('01/02/2024', 'dmy'), '2024-02')
        self.assertEqual(month('13/09/2024'), '2024-09')
        self.assertEqual(month('1704067200000'), '2024-01')

    def test_output(self):
        output = self.root / 'review.json'
        run = [sys.executable, '-B', str(ROOT/'scripts'/'reading_history.py'),
               '--kindle', str(self.kindle), '--output']
        result = subprocess.run(run+[str(output)], capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(len(json.loads(output.read_text(encoding='utf-8'))['books']), 2)
        self.assertNotEqual(subprocess.run(run+[str(output)], capture_output=True).returncode, 0)
        refused = subprocess.run(run+[str(ROOT/'public'/'test-private.json')], capture_output=True)
        self.assertNotEqual(refused.returncode, 0)
        self.assertIn(b'outside this website', refused.stderr)


if __name__ == '__main__':
    unittest.main()
