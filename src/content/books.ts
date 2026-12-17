export type BookEvent = {
  month: string; // YYYY or YYYY-MM. Never estimate a finish from the last session.
  status: 'Reading' | 'Listening' | 'Started' | 'Finished' | 'Revisited' | 'Paused';
  format?: 'Kindle' | 'Audible' | 'Print' | 'Ebook' | 'Audio';
};
export interface Book {
  slug: string;
  title: string;
  author: string;
  subject: string;
  cover: { src: string; width: number; height: number };
  publisher: { name: string; url: string };
  events: BookEvent[]; // Chronological, including any rereads.
  notes?: string[]; // Abraham’s own words only.
  links?: { label: string; href: string }[];
}

// Only reviewed entries belong here. Amazon downloads stay outside public/.
export const books: Book[] = [
  {
    slug: 'when-breath-becomes-air',
    title: 'When Breath Becomes Air',
    author: 'Paul Kalanithi',
    subject: 'Memoir',
    cover: { src: '/covers/9780812988406.jpg', width: 474, height: 700 },
    publisher: {
      name: 'Penguin Random House',
      url: 'https://www.penguinrandomhouse.com/books/258507/when-breath-becomes-air-by-paul-kalanithi/9780812988406/',
    },
    events: [{ status: 'Reading', month: '2026-12' }],
    links: [{ label: 'Systems Neuroscience', href: '/#course-cogs-107b' }],
  },
];
export const bookPath = (book: Book) => '/library/' + book.slug + '/';
export const latest = (book: Book) => book.events.at(-1)!;
export const events = books.flatMap(book => book.events.map(event => ({ book, ...event })))
  .sort((a, b) => b.month.localeCompare(a.month));
export const years = [...new Set(events.map(event => event.month.slice(0, 4)))];
