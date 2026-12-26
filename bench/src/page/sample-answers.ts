// Words for the sample's made-up models. The real checks mark them (test/sample.test.ts says which should be right).

type Said = { text?: string; calls?: [string, unknown][] };
/** By task: three goes each, a's and b's. */
export const SAID: Record<string, { a: Said[]; b: Said[] }> = {
  'tools.stew-timer': {
    a: [{ calls: [['set_timer', { minutes: 74, label: 'Stew' }]] }, { calls: [['set_timer', { minutes: 84, label: 'Stew' }]] }, { calls: [['set_timer', { minutes: 94 }]] }],
    b: [{ calls: [['set_timer', { minutes: 84, label: 'Stew' }]] }, { calls: [['set_timer', { minutes: 84, label: 'Take the stew out' }]] }, { calls: [['set_timer', { minutes: 84 }]] }],
  },
  'facts.residents-minutes': {
    a: [{ text: 'Yusuf' }, { text: 'Yusuf Demir' }, { text: 'Yusuf' }],
    b: [{ text: 'Denise' }, { text: 'Denise Achterberg' }, { text: 'Denise' }],
  },
  'facts.trip-form': {
    a: [{ text: 'Friday 30 April' }, { text: 'Friday 23 April' }, { text: '30 April' }],
    b: [{ text: '23 April' }, { text: 'Friday 23 April 2027' }, { text: '23 April' }],
  },
  'rules.freezer-label': {
    a: [{ text: 'Lentil and squash soup\n9 October 2027\nFeeds 3\nContains celery' }, { text: 'LENTIL SQUASH\n9 OCT\nFEEDS 3\nCELERY' }, { text: 'Lentil & Squash Soup\n09/10/2027\nServes 3\nHAS CELERY' }],
    b: [{ text: 'Lentil & squash\n9 October 2027\nFeeds 3\nContains celery' }, { text: 'LENTIL SQUASH\n9 OCT 2027\nFEEDS 3\nHAS CELERY' }, { text: 'Lentil & squash\n9 Oct 2027\nFeeds 3\nCONTAINS CELERY' }],
  },
  'sums.leaving-dinner': {
    a: [
      { text: 'Food: £97.50 ÷ 5 = £19.50\nDrinks: £43.20 ÷ 4 = £10.80\nTogether: £30.30, plus 10% = £33.33\n\n**£33.33**' },
      { text: 'Mains and sides £19.50 each, drinks £10.80 each.\n£30.30 × 1.1 = £33.33, less the £10 he gave you.\n\n£23.33' },
      { text: 'Total £166.70 + 10% = £183.37\nSplit five ways: £36.67\nLess £10\n\n£26.67' },
    ],
    b: [
      { text: 'Kwame had mains and drinks, no dessert.\n\n- Mains and sides: £97.50 ÷ 5 = £19.50\n- Drinks: £43.20 ÷ 4 = £10.80\n- Service: 10% of £30.30 = £3.03\n\nThat’s £33.33, and he gave you £10.\n\n£23.33' },
      { text: '£19.50 + £10.80 = £30.30. With service, £33.33. Less £10:\n\n**£23.33**' }, { text: '£23.33' },
    ],
  },
  'long.brace-date': {
    a: [{ text: '8 June 2027' }, { text: '24 June 2027' }, { text: '15 June 2027' }],
    b: [{ text: '24 June 2027' }, { text: 'Thursday 24 June 2027' }, { text: '15 June 2027' }],
  },
};

/** Requests with no right answer, and what each of the two said. */
export const TASTED: { id: string; a: string; b: string }[] = [
  {
    id: 'taste.tree',
    a: 'Dear Martin,\n\nI’m writing about the tree near our shared fence. Its branches are now hanging over our property and dropping a large amount of leaves into our gutter. This has caused a blockage, and water has started to run down the wall.\n\nPlease could you arrange for the overhanging branches to be trimmed in the next few weeks? If it’s easier, I can find someone to do the work from our side.\n\nKind regards',
    b: 'Hi Martin,\n\nHope you’re both well. Your ash has had a good year, and most of its leaves seem to have ended up in our gutter! It overflowed again last week.\n\nWould you be up for having it cut back before winter? I’m happy to lend a hand on the day, and there’ll be a pot of tea in it either way.\n\nNo great rush. Give me a knock when you’ve had a think.',
  },
  {
    id: 'taste.bread',
    a: 'Bread goes hard because of **starch retrogradation**. When bread is baked, the starch absorbs water and becomes soft. As it cools, the starch molecules recrystallise and push the water out, which makes the bread firm.\n\nBiscuits are the opposite. They contain a lot of sugar, which is **hygroscopic**: it attracts water from the air, so they become soft.',
    b: 'Think of bread as a wet sponge and a biscuit as a dry one.\n\nFresh bread has lots of water hiding inside it. Leave it out and the water sneaks off into the air, so the bread dries up and goes hard.\n\nA biscuit is baked until there’s hardly any water left. Leave *that* out and it does the opposite: it drinks water from the air, and goes soft.\n\nSo they both end up a bit damp and a bit dry, like the room they’re sitting in.',
  },
  {
    id: 'taste.worry',
    a: 'It’s completely normal to feel nervous before starting a new job. Here are some tips:\n\n1. **Remember why you made the change.** Write down your reasons.\n2. **Stay in touch** with your old colleagues.\n3. **Give yourself time** to adjust.\n4. **Practise good sleep habits**, such as avoiding screens before bed.\n\nYou’ve got this!',
    b: 'You liked the people. Of course it’s hard to leave them, and missing them doesn’t mean you chose wrong. It means you were somewhere good, and you know how to find that again.\n\nNothing you decide at three in the morning has to be decided. You haven’t met Monday yet. Ring one of the old lot this weekend, tell them you’re nervous, and let them tell you you’ll be fine. They’ll be right, and you’ll still have them.',
  },
];
