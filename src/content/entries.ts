export interface Entry {
  slug: string;
  title: string;
  label: string;
  context?: string;
  description: string;
  paragraphs?: string[];
  subject?: 'attention' | 'speech' | 'music';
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
    slug: 'independent-study', title: 'Independent study', label: 'COGS 199', subject: 'speech',
    context: 'Speech',
    description: 'I built a parametric speech generator and designed an ERP study that would keep the audio identical while changing only what listeners are told produced it.',
    related: [{ slug: 'cogs-189', label: 'Brain-Computer Interfaces', code: 'COGS 189' }],
  },
  {
    slug: 'cogs-189', title: 'Brain-Computer Interfaces', label: 'COGS 189',
    context: 'Winter 2026',
    description: 'Tested whether frontal theta rises for AI-generated video, and held out 20% of trials before tuning a decoder.',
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
];
