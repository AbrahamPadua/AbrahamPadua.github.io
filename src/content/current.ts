import { entryPath } from './profile';
import { bookPath, reading } from './books';

// Refresh this list and date together. Labels describe current activity only.
export const snapshot = {
  month: '2026-12',
  items: [
    // The first book on the nightstand. No line while it is empty.
    ...reading.slice(0, 1).map(book => ({ label: 'Reading', title: book.title, detail: book.author, href: bookPath(book) })),
    { label: 'Building', title: 'Umwelt Lab', detail: 'Independent simulation project', href: entryPath('umwelt-lab') },
    { label: 'Research', title: 'Visual attention', detail: 'Project Aria', href: entryPath('visual-attention') },
    { label: 'Considering', title: 'Libertarian Free Will', detail: 'Dartmouth College on Coursera', href: 'https://www.coursera.org/specializations/libertarian-free-will' },
  ],
};

export function monthName(month: string) {
  const [year, n] = month.split('-').map(Number);
  if (!n) return String(year);
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(Date.UTC(year, n - 1, 1));
}
