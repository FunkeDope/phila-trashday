// The designs to pick from, the default first. Each is a function that draws
// the page's answer from a model (schedule/model.js) and the page's actions.

import { apple } from './apple.js';
import { curb } from './curb.js';
import { material } from './material.js';
import { schedule } from './schedule.js';
import { standard } from './standard.js';
import { tearoff } from './tearoff.js';
import { tiles } from './tiles.js';
import { timeline } from './timeline.js';

export const DESIGNS = [
  { id: 'standard', name: 'Default', draw: standard },
  { id: 'curb', name: 'Curb', draw: curb },
  { id: 'timeline', name: 'Timeline', draw: timeline },
  { id: 'tiles', name: 'Tiles', draw: tiles },
  { id: 'tearoff', name: 'Tear-off', draw: tearoff },
  { id: 'schedule', name: 'Schedule', draw: schedule },
  { id: 'material', name: 'Material You', draw: material },
  { id: 'apple', name: 'Apple', draw: apple },
];

// designFor returns the design with an ID, or the default if there's none.
export const designFor = (id) => DESIGNS.find((d) => d.id === id) ?? DESIGNS[0];
