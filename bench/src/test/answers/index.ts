import type { Tried } from '../tried';
import { tools } from './tools';
import { facts } from './facts';
import { rules } from './rules';
import { long } from './long';
import { sums } from './sums';
import { json } from './json';
import { image } from './image';

export const TRIED: Tried = { ...tools, ...facts, ...rules, ...long, ...sums, ...json, ...image };
