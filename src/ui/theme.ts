import type { Tone } from '../view';

export const colors = {
  normal: '#dce5f3', muted: '#9aaac2', rule: '#3b4b64', accent: '#75ddff', highlight: '#c5afff',
  warning: '#ffcf75', error: '#ff8c9c', read: '#63e6bb', command: '#ffab80', other: '#b3a0ff',
  active: '#0c1726', selected: '#eefaff',
} satisfies Record<Tone, string>;

export const surfaces = { background: '#0d1320', selection: '#203951', heading: '#162235' };

export const fade = [
  { read: '#49856f', command: '#996e5e', other: '#777599' },
  { read: '#5fbb97', command: '#d69072', other: '#9493d7' },
  { read: '#6cd5ab', command: '#f3a482', other: '#a7a6f3' },
  colors,
];
