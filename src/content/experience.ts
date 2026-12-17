// Research titles, interests and descriptions from Abraham's own writing.
export const interests = 'Perceptual learning, active sensing, multisensory cue combination, sensory substitution and augmentation, and computational models of perception.';

export const appointments = [
  {
    lab: 'Swartz Center for Computational Neuroscience', role: 'Undergraduate Researcher',
    date: 'Summer 2026', title: 'Visual attention', slug: 'visual-attention',
    words: 'At the Swartz Center for Computational Neuroscience, I work with Dr. Tzyy-Ping Jung and graduate student Yuhong Zhang on visual attention, using Project Aria eye-tracking glasses and a two-channel CGX Patch EEG that don’t share a clock.',
  },
  {
    lab: 'Saygin Lab', role: 'Undergraduate Researcher',
    date: 'Winter 2026', title: 'Speech', slug: 'independent-study',
    words: 'I built a parametric speech generator and designed an ERP study that would keep the audio identical while changing only what listeners are told produced it.',
  },
  {
    lab: 'de Sa Lab', role: 'Honors Thesis Researcher',
    date: 'Fall 2026', title: 'Honors thesis', slug: 'honors-thesis',
    words: 'My honors thesis asks a narrower question, whether training changes how the learned delay works with the direct-to-reverberant ratio (DRR), a distance cue hearing already uses.',
  },
];

export const toolbox = [
  { area: 'Programming', tools: 'Python (NumPy, SciPy, Pandas, MNE-Python, PyTorch), MATLAB (EEGLAB), C# and Unity, C/C++, JavaScript/TypeScript', link: 'SONA', slug: 'sona' },
  { area: 'Research methods', tools: 'Psychophysics, observer models, maximum-likelihood fitting, model comparison on held-out data, parameter recovery, EEG/ERP study design', link: 'Honors thesis', slug: 'honors-thesis' },
  { area: 'Signal processing', tools: 'Spectral and time-frequency analysis, digital filter design, EEG preprocessing (ICA, epoching), IMU-based synchronization, spatial audio, Praat, WORLD vocoder', link: 'Visual attention', slug: 'visual-attention' },
  { area: 'Machine learning', tools: 'Supervised classification, CNNs, cross-validation, Gaussian Process Factor Analysis, dynamic time warping', link: 'Umwelt Lab', slug: 'umwelt-lab' },
  { area: 'Hardware', tools: 'EEG systems (wet and dry electrodes), EMG sensors, eye-tracking systems, VR systems, IMUs, Arduino, Raspberry Pi, oscilloscope, soldering', link: 'Brain DJ Interface', slug: 'brain-dj' },
  { area: 'Tools', tools: 'PsychoPy, Lab Streaming Layer (LSL), Git/GitHub, Linux/bash, Jupyter, LaTeX' },
];
