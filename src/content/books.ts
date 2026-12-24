export type BookEvent = {
  month: string; // YYYY or YYYY-MM, or nothing if it was before the first year listed.
  status: 'Reading' | 'Finished';
};
export interface Book {
  slug: string;
  title: string;
  author: string;
  pages: number; // Approximate. Sets the thickness of the spine and is never shown.
  spine: string; // A shorter title for the spine, if the full one is long.
  isbn?: string; // Asks scripts/covers.mjs for a particular edition.
  events: BookEvent[]; // Chronological, including any rereads.
  notes?: string[]; // Abraham’s own words only, one paragraph each. In the library the book opens at them.
  links?: { label: string; href: string }[];
}
type Entry = [title: string, author: string, pages: number, spine?: string];

// On the nightstand. The first one stands in the middle, under the lamp.
const nightstand: { since: string; book: Entry }[] = [
  { since: '2026-12', book: ['When Breath Becomes Air', 'Paul Kalanithi', 230] },
  { since: '2026-12', book: ['Slow Productivity', 'Cal Newport', 256] },
  { since: '2026-12', book: ['The Wolves of Eternity', 'Karl Ove Knausgård', 800] },
];

// One line per finish, in the order they stand on the shelf. A reread gets
// a line in each year. A year with no list yet keeps an empty shelf.
const finished: Record<number, Entry[]> = {
  2026: [
    ['Digital Minimalism', 'Cal Newport', 300],
    ['The Mind’s Eye', 'Oliver Sacks', 260],
    ['Flowers for Algernon', 'Daniel Keyes', 310],
    ['The Power of Vulnerability', 'Brené Brown', 210],
    ['Linear Algebra Done Right', 'Sheldon Axler', 400],
    ['Homo Deus', 'Yuval Noah Harari', 450],
    ['Linear Algebra: Theory, Intuition, Code', 'Mike X Cohen', 580],
    ['Careless People', 'Sarah Wynn-Williams', 390],
    ['An Immense World', 'Ed Yong', 450],
    ['The Brain That Changes Itself', 'Norman Doidge', 430],
    ['The Drunkard’s Walk', 'Leonard Mlodinow', 250],
    ['The Socrates Express', 'Eric Weiner', 330],
    ['The Extended Mind', 'Annie Murphy Paul', 340],
    ['Humble Pi', 'Matt Parker', 320],
    ['Fearfully and Wonderfully Made', 'Maureen Seaberg', 260],
    ['The Craft of Research, Fifth Edition', 'Booth, Colomb, Williams, Bizup and FitzGerald', 340, 'The Craft of Research'],
  ],
  2025: [
    ['When Everyone Knows That Everyone Knows…', 'Steven Pinker', 370],
    ['Love Triangle', 'Matt Parker', 330],
    ['Thinking in Systems', 'Donella Meadows', 220],
    ['How the Mind Works', 'Steven Pinker', 660],
    ['Life’s Edge', 'Carl Zimmer', 350],
    ['The Inner Clock', 'Lynne Peeples', 368],
    ['Deep Work', 'Cal Newport', 300],
    ['How to Become a Straight-A Student', 'Cal Newport', 210],
    ['Relationship OCD', 'Sheva Rajaee', 190],
    ['The Alchemist', 'Paulo Coelho', 200],
    ['Everything in Its Place', 'Oliver Sacks', 280],
    ['Algorithms to Live By', 'Brian Christian and Tom Griffiths', 360],
    ['The Art of Thinking Clearly', 'Rolf Dobelli', 380],
    ['Noise', 'Daniel Kahneman, Olivier Sibony and Cass R. Sunstein', 460],
    ['The Great Gatsby', 'F. Scott Fitzgerald', 180],
    ['Quantum Physics for Beginners, Into the Light', 'John Stoddard', 240, 'Quantum Physics for Beginners'],
    ['Boy’s Life', 'Robert R. McCammon', 580],
  ],
  2024: [
    ['Everything in Its Place', 'Oliver Sacks', 280],
    ['The Power of Vulnerability', 'Brené Brown', 210],
    ['Ex Libris', 'Michiko Kakutani', 300],
    ['Semicolon', 'Cecelia Watson', 210],
    ['The Angel and the Assassin', 'Donna Jackson Nakazawa', 320],
    ['How to Win Friends and Influence People', 'Dale Carnegie', 290, 'How to Win Friends & Influence People'],
    ['The Self-Driven Child', 'William Stixrud and Ned Johnson', 370],
    ['Emotional', 'Leonard Mlodinow', 270],
    ['How Emotions Are Made', 'Lisa Feldman Barrett', 440],
    ['Fundamentals: Ten Keys to Reality', 'Frank Wilczek', 270, 'Fundamentals'],
    ['Being You', 'Anil Seth', 350],
    ['Dark and Magical Places', 'Christopher Kemp', 256],
  ],
  2023: [
    ['A Thousand Brains', 'Jeff Hawkins', 280],
    ['Existential Physics', 'Sabine Hossenfelder', 270],
    ['The Myth of Artificial Intelligence', 'Erik J. Larson', 320],
    ['Elon Musk', 'Walter Isaacson', 690],
    ['I’ve Been Thinking', 'Daniel C. Dennett', 430],
    ['Immune', 'Philipp Dettmer', 370],
    ['The Singularity Is Near', 'Ray Kurzweil', 650],
    ['The Molecule of More', 'Daniel Z. Lieberman and Michael E. Long', 250],
    ['Ego Is the Enemy', 'Ryan Holiday', 250],
    ['Hyperspace', 'Michio Kaku', 380],
    ['Cosmos', 'Carl Sagan', 400],
    ['The Emperor of All Maladies', 'Siddhartha Mukherjee', 590],
    ['The Gene', 'Siddhartha Mukherjee', 600],
  ],
  2022: [
    ['Steve Jobs', 'Walter Isaacson', 630],
    ['The Story of My Experiments with Truth', 'M. K. Gandhi', 530],
    ['Bill Clinton', 'Michael Tomasky', 208],
  ],
  2021: [
    ['The Spy', 'Paulo Coelho', 200],
    ['Masterminds', 'David Ewing Duncan', 300],
    ['Excellent Sheep', 'William Deresiewicz', 250],
    ['Norwegian Wood', 'Haruki Murakami', 300],
    ['Colorless Tsukuru Tazaki and His Years of Pilgrimage', 'Haruki Murakami', 390, 'Colorless Tsukuru Tazaki'],
    ['The Lucifer Effect', 'Philip Zimbardo', 550],
    ['The End of Faith', 'Sam Harris', 350],
    ['Why We Sleep', 'Matthew Walker', 360],
  ],
  2020: [
    ['The Alchemist', 'Paulo Coelho', 200],
    ['Brida', 'Paulo Coelho', 210],
    ['Veronika Decides to Die', 'Paulo Coelho', 210],
    ['Warrior of the Light', 'Paulo Coelho', 150],
    ['The Zahir', 'Paulo Coelho', 300],
    ['By the River Piedra I Sat Down and Wept', 'Paulo Coelho', 210],
    ['Man’s Search for Meaning', 'Viktor E. Frankl', 180],
    ['The Subtle Art of Not Giving a F*ck', 'Mark Manson', 220],
    ['Beyond Good and Evil', 'Friedrich Nietzsche', 240],
    ['Psych 101', 'Paul Kleinman', 290],
    ['The Prince', 'Niccolò Machiavelli', 140],
    ['The Firm', 'John Grisham', 430],
    ['The Street Lawyer', 'John Grisham', 350],
  ],
};

// Read before the first of those years, with no date. Each series stays
// together on a shelf.
const older: Entry[][] = [
  [
    ['The Da Vinci Code', 'Dan Brown', 490],
    ['Inferno', 'Dan Brown', 480],
    ['Origin', 'Dan Brown', 460],
  ],
  [
    ['Harry Potter and the Sorcerer’s Stone', 'J. K. Rowling', 310],
    ['Harry Potter and the Chamber of Secrets', 'J. K. Rowling', 340],
    ['Harry Potter and the Prisoner of Azkaban', 'J. K. Rowling', 435],
    ['Harry Potter and the Goblet of Fire', 'J. K. Rowling', 734],
    ['Harry Potter and the Order of the Phoenix', 'J. K. Rowling', 870],
    ['Harry Potter and the Half-Blood Prince', 'J. K. Rowling', 652],
    ['Harry Potter and the Deathly Hallows', 'J. K. Rowling', 759],
  ],
  [
    ['The Fellowship of the Ring', 'J. R. R. Tolkien', 420],
    ['The Two Towers', 'J. R. R. Tolkien', 350],
    ['The Return of the King', 'J. R. R. Tolkien', 430],
  ],
  [
    ['Artemis Fowl', 'Eoin Colfer', 280],
    ['The Arctic Incident', 'Eoin Colfer', 280],
    ['The Eternity Code', 'Eoin Colfer', 310],
    ['The Opal Deception', 'Eoin Colfer', 340],
    ['The Lost Colony', 'Eoin Colfer', 390],
    ['The Time Paradox', 'Eoin Colfer', 390],
    ['The Atlantis Complex', 'Eoin Colfer', 360],
    ['The Last Guardian', 'Eoin Colfer', 330],
  ],
];

// Editions, notes and cross-references for individual books, by slug.
const details: Record<string, Pick<Book, 'isbn' | 'notes' | 'links'>> = {
  'when-breath-becomes-air': {
    isbn: '9780812988406',
    links: [{ label: 'Systems Neuroscience', href: '/#course-cogs-107b' }],
  },
  'the-craft-of-research-fifth-edition': { isbn: '9780226826677' },
  'slow-productivity': { isbn: '9780593544853' },
  'quantum-physics-for-beginners-into-the-light': { isbn: '9798847387422' },
  'steve-jobs': { isbn: '9781451648539' },
  'the-story-of-my-experiments-with-truth': { isbn: '9780807059098' },
  'bill-clinton': { isbn: '9781627796767' },
  'why-we-sleep': { isbn: '9781501144318' },
  'the-da-vinci-code': { isbn: '9780307474278' },
  inferno: { isbn: '9780385537858' },
  origin: { isbn: '9780385514231' },
  'harry-potter-and-the-sorcerers-stone': { isbn: '9780590353427' },
  'harry-potter-and-the-chamber-of-secrets': { isbn: '9780439064873' },
  'harry-potter-and-the-prisoner-of-azkaban': { isbn: '9780439136365' },
  'harry-potter-and-the-goblet-of-fire': { isbn: '9780439139601' },
  'harry-potter-and-the-order-of-the-phoenix': { isbn: '9780439358071' },
  'harry-potter-and-the-half-blood-prince': { isbn: '9780439785969' },
  'harry-potter-and-the-deathly-hallows': { isbn: '9780545010221' },
  'the-fellowship-of-the-ring': { isbn: '9780547928210' },
  'the-two-towers': { isbn: '9780547928203' },
  'the-return-of-the-king': { isbn: '9780547928197' },
  'artemis-fowl': { isbn: '9780786808014' },
  'the-arctic-incident': { isbn: '9780786808557' },
  'the-eternity-code': { isbn: '9780786819140' },
  'the-opal-deception': { isbn: '9780786852895' },
  'the-lost-colony': { isbn: '9780786849567' },
  'the-time-paradox': { isbn: '9781423108368' },
  'the-atlantis-complex': { isbn: '9781423128199' },
  'the-last-guardian': { isbn: '9781423161615' },
};

const slugOf = (title: string) =>
  title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f’'*]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const index = new Map<string, Book>();
function add([title, author, pages, spine = title]: Entry, event: BookEvent) {
  const slug = slugOf(title);
  let book = index.get(slug);
  if (!book) index.set(slug, (book = { slug, title, author, pages, spine, events: [], ...details[slug] }));
  book.events.push(event);
  book.events.sort((a, b) => a.month.localeCompare(b.month));
  return book;
}

export const reading = nightstand.map(({ since, book }) => add(book, { status: 'Reading', month: since }));
// The newest year first. A set is a series that keeps to one shelf if it can.
export interface Section { label: string; sets: Book[][] }
export const shelves: Section[] = Object.entries(finished)
  .reverse()
  .map(([year, list]) => ({
    label: year,
    sets: list.map((entry) => [add(entry, { status: 'Finished', month: year })]),
  }));
shelves.push({
  label: 'Older',
  sets: older.map((list) => list.map((entry) => add(entry, { status: 'Finished', month: '' }))),
});
export const books = [...index.values()];
export const bookPath = (book: Book) => '/library/' + book.slug + '/';
export const latest = (book: Book) => book.events.at(-1)!;

// The same collection as plain groups, for the list without the room.
export const groups = [
  { label: 'Reading', books: reading },
  ...shelves.map(({ label, sets }) => ({ label, books: sets.flat() })),
].filter(({ books }) => books.length);
