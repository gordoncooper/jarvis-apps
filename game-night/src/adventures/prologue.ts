// A company's first evening starts here: who they are, in their own words. Five questions, one per
// phone at a time, and the answers are used for as long as the company lasts.
import type { Say, Writing } from '../game/types'

export interface Question { as: 'goat' | 'review' | 'play' | 'trunk' | 'company'; ask: string; hint: string; writing: Writing; fallback: string[]; reveal: string }

export const prologue: { title: string; text: Say; first: Question; then: Question[]; after: Say } = {
  title: 'Beginners, please',
  text: [
    'Good evening. You are a travelling theatre company, in a country called Hither. You have one wagon. You have one trunk that nobody opens. You have a goat.',
    'Until Tuesday you also had a script. The goat ate it.',
    'So from now on you make it up. Nobody here knows how to do this. Nor do the people you will be playing.',
  ],
  first: {
    as: 'goat',
    ask: 'The goat needs a name.',
    hint: 'Gerald',
    writing: 'name',
    fallback: ['Gerald', 'Your Majesty', 'Mister Buttons'],
    reveal: 'The goat has been offered several names. It has eaten all but one. The goat is called {goat}.',
  },
  then: [
    { as: 'review', ask: 'Your worst review said, in full:', hint: 'I have seen better acting from a gate', writing: 'saying', fallback: ['I have seen better acting from a gate', 'The interval was very good', 'My wife cried, and not at the sad part'], reveal: 'Your worst review is pinned up inside the wagon. It says: “{review}”.' },
    { as: 'play', ask: 'You are famous for one play. What is it called?', hint: 'The Baker’s Other Leg', writing: 'name', fallback: ['The Baker’s Other Leg', 'Two Weddings and a Ladder', 'The Sorrows of Uncle Pip'], reveal: 'The one play anybody remembers is called “{play}”.' },
    { as: 'trunk', ask: 'Nobody opens the trunk. What do people say is in it?', hint: 'somebody’s uncle', writing: 'thing', fallback: ['somebody’s uncle', 'eleven left shoes', 'the rent'], reveal: 'Nobody opens the trunk. People say it holds {trunk}.' },
    { as: 'company', ask: 'And the name painted on the wagon?', hint: 'The Threadbare Players', writing: 'name', fallback: ['The Threadbare Players', 'The Nearly Company', 'The Unlikely Players'], reveal: 'And on the side of the wagon, in letters that get smaller towards the end, it says: {company}.' },
  ],
  after: ['That is everything there is to know about you. It will have to do.'],
}
