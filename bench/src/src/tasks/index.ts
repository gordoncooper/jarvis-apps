// Every task, by kind. src/server/plan.ts decides the order they're asked in.
import type { Task } from '../shared/types';
import { tools } from './tools';
import { facts } from './facts';
import { rules } from './rules';
import { long } from './long';
import { sums } from './sums';
import { json } from './json';
import { image } from './image';

export const TASKS: Task[] = [...tools, ...facts, ...rules, ...long, ...sums, ...json, ...image];
