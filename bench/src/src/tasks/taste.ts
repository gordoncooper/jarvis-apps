// Requests with no right answer. Each model answers them once a run, and you pick between two answers without names.
import type { Msg } from '../shared/types';

export interface Request { id: string; title: string; messages: Msg[] }

const r = (id: string, title: string, content: string): Request => ({ id: `taste.${id}`, title, messages: [{ role: 'user', content }] });

export const TASTE: Request[] = [
  r('tree', 'A note about a tree', `Write a short note to my neighbour Martin. The ash tree on his side has filled our gutter with leaves again, and I'd like him to have it cut back before winter. We get on well and I want to keep it that way.`),
  r('bread', 'Why bread goes stale', `Why does bread go hard when you leave it out, but biscuits go soft? Explain it so my nine-year-old gets it.`),
  r('rain', 'A wet Saturday', `It's going to pour all Saturday. I've got a six-year-old who can't sit still, a twelve-year-old who thinks everything's boring, and about £15. Give me a plan for the day.`),
  r('fridge', 'Dinner from the fridge', `In the fridge: half a cabbage, four eggs, a bit of cheddar, two leftover boiled potatoes, and some yoghurt that needs eating. What should I make tonight? Just the one idea, and how to do it.`),
  r('card', 'Lines for a birthday card', `My aunt Bea is turning 80. She taught me to swim, swears at the radio and grows enormous marrows. Write two or three lines I can put in her card that sound like a person wrote them.`),
  r('boss', 'Saying no at work', `My manager has asked me to cover a third weekend in a row. I don't mind helping out, but not this time. How do I say so in a message without sounding like I'm complaining?`),
  r('router', 'Slow internet upstairs', `The wifi's fine in the living room but hopeless in the bedroom upstairs. What should I try first, and what should I only do if that doesn't work? I don't want to spend money unless I have to.`),
  r('worry', 'A worry at night', `I start a new job on Monday and I keep lying awake thinking I've made a mistake leaving the old one. I liked the people there. What would you say to me?`),
  r('story', 'A story for bedtime', `Tell me a very short bedtime story about a snail who's late for something. My daughter's four. Nothing scary, and make the ending cosy.`),
  r('choose', 'Rent a van or pay movers', `We're moving from a one-bedroom flat to a house 20 miles away. Is it better to hire a van and rope in friends, or pay a removal firm? We've got a sofa bed, a washing machine and about 30 boxes, and I've got a bad back.`),
  r('email', 'Asking for the money back', `I bought a kettle online, it leaked from day one, and the shop has ignored two emails. Write a third one that's polite but makes clear I'm not going away.`),
  r('explain', 'What a pension is', `I'm 24 and just got my first proper payslip. What's a pension, really, and why should I care about it now? Skip the jargon.`),
  r('dog', 'A dog that barks', `Our new rescue dog barks every time we leave the house and the neighbours have started to mention it. What do we do this week?`),
  r('quiz', 'Three quiz questions', `I'm writing a pub quiz for our village hall. Give me three questions that people will argue about at the table but that have one clear answer. Put the answers at the end.`),
  r('sorry', 'An apology to a friend', `I forgot my best friend's birthday. Not by a day, by two weeks. Help me write a text to her that's a proper apology and not a list of excuses.`),
  r('garden', 'A garden for lazy people', `We've got a small back garden that gets sun until about two, clay soil, and neither of us will water anything after June. What should we plant?`),
];
