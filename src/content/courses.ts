import { entryPath } from './profile';

export type Status = 'Completed' | 'Enrolled' | 'Audited' | 'Independent study' | 'Coursework';
export type Format = 'University' | 'College' | 'Online' | 'Open courseware';
export interface Course {
  id: string;
  title: string;
  code?: string;
  provider: string;
  format: Format;
  status: Status;
  when?: string;
  kind?: string;
  parts?: string[];
  related?: { label: string; href: string };
  featured?: boolean;
}

const connect = (slug: string, label: string) => ({ label, href: entryPath(slug) });
const ucsd = (code: string, title: string, when: string, options: Partial<Course> = {}): Course => ({
  id: code.replace(' ', '-').toLowerCase(), code, title, provider: 'UC San Diego', format: 'University',
  status: 'Completed', when: when || undefined, ...options,
});
const online = (id: string, title: string, provider: string, when: string, options: Partial<Course> = {}): Course => ({
  id, title, provider: provider + ' on Coursera', format: 'Online', status: 'Completed', when, kind: 'Course certificate', ...options,
});
const fall = 'Fall 2026', spring = 'Spring 2026', winter = 'Winter 2026';

// The catalogue is selective. A term of enrollment is not a reported grade.
// Cross-links are curated similarities or connections described by Abraham.
export const courses: Course[] = [
  ucsd('COGS 101A', 'Sensation and Perception', spring, {
    featured: true, related: connect('cogs-101a','Sensation and Perception'),
  }),
  ucsd('COGS 199', 'Special Project (independent research)', spring, {
    featured: true, kind: 'Independent study · Saygin Lab', related: connect('independent-study','Speech'),
  }),
  ucsd('COGS 189', 'Brain-Computer Interfaces', winter, {
    featured: true, related: connect('cogs-189','Course research project'),
  }),
  online('computational-neuroscience', 'Computational Neuroscience', 'University of Washington', 'February 3, 2021', {
    featured: true, related: connect('umwelt-lab','Umwelt Lab'),
  }),
  ucsd('COGS 160', 'Upper-Division Seminar on Special Topics', '', {
    featured: true, status: 'Audited', kind: 'Informal audit · David Kirsh',
  }),
  ucsd('COGS 190A', 'Projects in Cognitive Science', fall, {
    featured: true, status: 'Enrolled', kind: 'Honors thesis', related: connect('honors-thesis','de Sa Lab'),
  }),
  ucsd('COGS 181', 'Neural Networks and Deep Learning', winter, { related: connect('umwelt-lab','Umwelt Lab') }),
  ucsd('COGS 101B', 'Learning, Memory and Attention', 'Summer 2026', {
    related: connect('visual-attention','Visual attention'),
  }),
  ucsd('COGS 107B', 'Systems Neuroscience', spring, {
    related: { label: 'When Breath Becomes Air', href: '/library/when-breath-becomes-air/' },
  }),
  ucsd('COGS 118C', 'Neural Signal Processing', winter, { related: connect('brain-dj','Brain DJ Interface') }),
  ucsd('COGS 118B', 'Introduction to Machine Learning', 'Summer 2026'),
  ucsd('COGS 260', 'Seminar on Special Topics', winter, { kind: 'Graduate seminar · BCI' }),
  ucsd('COGS 100', 'Cyborgs Now and in the Future', 'Summer 2026'),
  ucsd('COGS 108', 'Data Science in Practice', 'Fall 2025'),
  ucsd('COGS 1', 'Introduction to Cognitive Science', 'Fall 2025'),
  ucsd('COGS 14A', 'Introduction to Research Methods', 'Summer 2025'),
  ucsd('COGS 18', 'Introduction to Python', 'Summer 2025'),
  ucsd('BIPN 164', 'Computational Models and Theories in Neuroscience', spring),
  ucsd('BIPN 194', 'Advanced Topics in Modern Biology', fall, { status: 'Enrolled', kind: 'Physiology and Neuroscience' }),
  ucsd('ECE 35', 'Introduction to Analog Design', 'Fall 2025'),
  ucsd('ECE 45', 'Circuits and Systems', winter),
  ucsd('ECE 101', 'Linear Systems Fundamentals', spring),
  ucsd('ECE 161A', 'Introduction to Digital Signal Processing', fall, { status: 'Enrolled' }),
  ucsd('MATH 109', 'Mathematical Reasoning', '', { status: 'Audited', kind: 'Informal audit' }),
  ucsd('MATH 170A', 'Introduction to Numerical Analysis', fall, { status: 'Enrolled', kind: 'Linear Algebra' }),
  ucsd('MATH 180A', 'Introduction to Probability', 'Fall 2025'),
  ucsd('MATH 181A', 'Introduction to Mathematical Statistics I', winter),
  ucsd('MATH 181B', 'Introduction to Mathematical Statistics II', fall, { status: 'Enrolled' }),
  {
    id: 'cs50', code: 'CS50', title: 'CS50', provider: 'Harvard', format: 'Online', status: 'Coursework',
  },
  {
    id: 'linkedin', title: 'LinkedIn Learning', provider: 'LinkedIn Learning', format: 'Online', status: 'Coursework',
  },
  {
    id: 'mit-ocw', title: 'MIT OpenCourseWare', format: 'Open courseware',
    provider: 'MIT OpenCourseWare', status: 'Independent study',
  },
  online('calculus','Introduction to Calculus','The University of Sydney','May 10, 2023'),
  online('automation','Google IT Automation with Python','Google','May 4, 2021', {
    kind: 'Professional Certificate',
    parts: [
      'Crash Course on Python', 'Using Python to Interact with the Operating System',
      'Introduction to Git and GitHub', 'Troubleshooting and Debugging Techniques',
      'Configuration Management and the Cloud', 'Automating Real-World Tasks with Python',
    ],
  }),
  online('python-3','Python 3 Programming','University of Michigan','February 13, 2021', {
    kind: 'Specialization',
    parts: [
      'Python Basics', 'Python Functions, Files, and Dictionaries',
      'Data Collection and Processing with Python', 'Python Classes and Inheritance',
      'Python Project: Software Engineering and Image Manipulation',
    ],
  }),
  online('it-support','Google IT Support','Google','February 12, 2021', {
    kind: 'Professional Certificate',
    parts: [
      'Technical Support Fundamentals', 'The Bits and Bytes of Computer Networking',
      'Operating Systems and You: Becoming a Power User',
      'System Administration and IT Infrastructure Services',
      'IT Security: Defense against the digital dark arts',
    ],
  }),
  online('moralities','Moralities of Everyday Life','Yale University','January 30, 2021'),
  online('psychology','Introduction to Psychology','Yale University','October 3, 2020'),
  ...([
    ['MATH 261','Calculus I','Spring 2023'], ['MATH 262','Calculus II','Summer 2023'],
    ['MATH 263','Calculus III','Summer 2024'], ['MATH 275','Ordinary Differential Equations','Fall 2024'],
    ['PHYSICS 037','Physics for Engineers and Scientists I','Summer 2023'],
    ['PHYSICS 038','Physics for Engineers and Scientists II','Fall 2023'],
    ['PHYSICS 039','Physics for Engineers and Scientists III','Spring 2025'],
    ['PSYCH 001','General Psychology I (Honors)','Fall 2023'],
    ['PSYCH 014','Abnormal Psychology','Fall 2024'],
  ]).map(([code,title,when]) => ucsd(code,title,when, { provider: 'Los Angeles Valley College', format: 'College' })),
];

export const formats = [...new Set(courses.map(c => c.format))];
export const statuses = [...new Set(courses.map(c => c.status))];
