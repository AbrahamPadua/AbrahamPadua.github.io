import { entryById } from './entries';
import { entryPath } from './profile';

export const trails = [
  { id: 'attention', title: 'Visual attention', steps: ['visual-attention', 'gazeagent'] },
  { id: 'speech', title: 'Speech', steps: ['cogs-189', 'independent-study'] },
  { id: 'networks', title: 'Perception', steps: ['cogs-181', 'umwelt-lab'] },
  { id: 'echolocation', title: 'Echolocation', steps: ['cogs-101a', 'sona', 'honors-thesis'] },
].map(({id, title, steps}) => ({
  id, title, steps: steps.map(slug => {
    const entry = entryById(slug);
    const label = slug === 'visual-attention' ? 'Project Aria' : entry.title;
    return { slug, label, href: entryPath(slug) + '?via=' + id };
  }),
}));
