export interface Entry {
  slug: string;
  title: string;
  label: string;
  context?: string;
  description: string;
  paragraphs?: string[];
  subject?: 'attention' | 'audiosweep' | 'music';
  work?: 'headphones' | 'maze' | 'pulse';
  credit?: string;
  date?: string;
  related: { slug: string; label: string; code?: string }[];
}

// Research text is Abraham’s. Cross-references are hand-picked and directional.
export const entries: Entry[] = [
  {
    slug: 'visual-attention', title: 'Visual attention', label: 'Project Aria', subject: 'attention',
    description: 'The two-channel EEG and the glasses share no clock, so I aligned each recording by correlating the head motion both devices picked up.',
    related: [{ slug: 'gazeagent', label: 'GazeAgent' }],
  },
  {
    slug: 'independent-study', title: 'Independent study', label: 'COGS 199',
    context: 'Speech',
    description: 'I built a parametric speech generator and designed an ERP study that would keep the audio identical while changing only what listeners are told produced it.',
    related: [{ slug: 'cogs-189', label: 'Brain-Computer Interfaces', code: 'COGS 189' }],
  },
  {
    slug: 'cogs-189', title: 'Brain-Computer Interfaces', label: 'COGS 189',
    context: 'Winter 2026',
    description: 'In COGS 189 I led an EEG study from my own question about AI-generated versus real videos.',
    paragraphs: [
      'Tested whether frontal theta rises for AI-generated video, and held out 20% of trials before tuning a decoder.',
      'The project grew into a COGS 199 independent study with Professor Ayşe Saygin that asked a top-down version of my question, whether belief about a voice’s source changes the brain’s response.',
    ],
    related: [{ slug: 'independent-study', label: 'Independent study', code: 'COGS 199' }],
  },
  {
    slug: 'gazeagent', title: 'GazeAgent', label: 'Under review', context: 'CHI 2027',
    description: 'VLM-guided implicit gaze calibration from egocentric multimodal behavior for AI glasses.',
    paragraphs: [
      'Zhang, Y., Nguyen, K. A., Tian, X., Chang, K., Padua, A., Xu, Y., Wu, Y.-C., Cauwenberghs, G., & Jung, T.-P.',
      'ACM CHI Conference on Human Factors in Computing Systems (CHI 2027).',
    ],
    related: [{ slug: 'visual-attention', label: 'Visual attention', code: 'Project Aria' }],
  },
  {
    slug: 'brain-dj', title: 'Brain DJ Interface', label: 'Decoded Brain', subject: 'music',
    work: 'headphones', context: 'Music', date: 'Winter – Summer 2026',
    credit: 'E. Aranda, E. Chou, A. Holguin, A. Padua',
    description: 'Team project testing whether 16-channel dry-electrode EEG can predict whether a listener likes a song.',
    paragraphs: [
      'Set up the hardware, data pipeline and protocol, and presented a poster.',
      'Brain DJ Interface: Decoding music pleasure from EEG signals.',
      'Poster presented at the 4th California Neurotechnology Conference (CNTC 2026), UC Berkeley, Berkeley, CA.',
    ],
    related: [{ slug: 'cogs-189', label: 'Brain-Computer Interfaces', code: 'COGS 189' }],
  },
  {
    slug: 'umwelt-lab', title: 'Umwelt Lab', label: 'Independent simulation project',
    work: 'maze', date: 'November 2026',
    description: 'Do Different Senses Learn the Same Representation?',
    paragraphs: [
      'Testing whether neural networks that sense the same simulated maze through two different codes (pulse timing or intensity) learn similar internal representations, and whether that similarity follows the task they share or the sense they share.',
      'Trained 48 small networks and compared their hidden layers by representational similarity analysis against untrained and raw-input baselines.',
    ],
    related: [{ slug: 'cogs-181', label: 'Neural Networks and Deep Learning', code: 'COGS 181' }],
  },
  {
    slug: 'cogs-181', title: 'Neural Networks and Deep Learning', label: 'COGS 181',
    context: 'Winter 2026',
    description: 'Individual project comparing EEGNet and ShallowConvNet for motor-imagery decoding on a public dataset.',
    paragraphs: ['UC San Diego · Completed'],
    related: [{ slug: 'umwelt-lab', label: 'Umwelt Lab' }],
  },
  {
    slug: 'cogs-101a', title: 'Sensation and Perception', label: 'COGS 101A',
    context: 'Spring 2026',
    description: 'It started in my sensation and perception course in spring 2026, when the lecture showed a video of Daniel Kish, who is blind, getting around by clicking his tongue and listening to the echoes.',
    related: [{ slug: 'sona', label: 'SONA' }],
  },
  {
    slug: 'sona', title: 'SONA', label: 'Auditory Sensory-Substitution Software',
    work: 'pulse', date: 'Spring 2026', context: 'Independent project',
    description: 'Designed a sonification in which a virtual wave sweeps outward from the listener and each object sounds when the wave reaches it, so nearer objects sound sooner.',
    paragraphs: [
      'The full version adds direction and head tracking, so the sound changes as the listener moves.',
      'Built a Python audio renderer, then ported it to a Meta Quest app (Unity, C#) with automated checks that compare the two versions and audit each test sound’s onset, direct-to-reverberant ratio and level.',
    ],
    related: [
      { slug: 'honors-thesis', label: 'Audiosweep', code: 'Honors thesis' },
      { slug: 'cogs-101a', label: 'Sensation and Perception', code: 'COGS 101A' },
    ],
  },
  {
    slug: 'honors-thesis', title: 'Audiosweep', label: 'Honors thesis', subject: 'audiosweep',
    context: 'de Sa Lab · COGS 190A',
    description: 'A click starts a sweep outward from the listener, and each object sounds when the sweep reaches it, so nearer things sound sooner and listeners have to learn that delay as a distance cue.',
    paragraphs: [
      'My honors thesis asks a narrower question, whether training changes how the learned delay works with the direct-to-reverberant ratio (DRR), a distance cue hearing already uses.',
      'Wrote four observer models (both cues kept, one weighted estimate, one cue at a time, whichever cue is clearer on each trial), to be fit by maximum likelihood with lapse rates and compared on held-out conflict trials.',
    ],
    related: [{ slug: 'sona', label: 'SONA' }],
  },
];

export function entryById(id: string): Entry {
  const entry = entries.find(item => item.slug === id);
  if (!entry) throw new Error('Missing archive entry ' + id);
  return entry;
}
