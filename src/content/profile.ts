export const person = {
  name: 'Abraham Padua',
  role: 'Undergraduate researcher',
  school: 'UC San Diego',
  interests: 'The brain, perception and consciousness.',
  footnote: 'I really love the brain.',
  email: 'abpadua@ucsd.edu',
  github: 'https://github.com/AbrahamPadua',
  linkedin: 'https://www.linkedin.com/in/abraham-padua/',
  cv: '/abraham-padua-cv.pdf',
};
export const subjects = [
  { id: 'speech', name: 'Speech', slug: 'independent-study', label: 'Independent study' },
  { id: 'music', name: 'Music', slug: 'brain-dj', label: 'Brain DJ Interface' },
  { id: 'attention', name: 'Visual attention', slug: 'visual-attention', label: 'Project Aria' },
] as const;
export const entryPath = (slug: string) => '/archive/' + slug + '/';
