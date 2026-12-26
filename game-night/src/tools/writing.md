# Writing a story

What somebody needs to write a fourth one, or to change the three. Paths start at `game-night/src/`. `src/game/types.ts` has every field with a line about it, `src/adventures/dragon.ts` is the one to read first, and `src/adventures/prologue.ts` is how a company's first evening opens: its last line leads straight into your opening.

## Who they are

A broke travelling theatre company in a storybook country called Hither. Over the river is Yon. They have one wagon that folds out into a stage, a trunk nobody opens, and a goat that ate the only script. So they make everything up, on stage and off, and they've been so convincing as heroes that people keep hiring them for the real thing. They always need the money. Their founder, Ma Drum, went out for a lemon seven years ago, in the interval. Strictly speaking it's still the interval.

That's why it works for people who have never played: nobody has to be good at heroics, because the character isn't either. Props stand in for weapons, and the big scenes are performances. Stories can be played in any order, or alone.

It's all our own. Nothing comes from a published game, book, show or film, and there's no real person in it. If a scene reminds you of one, change the scene.

What a new company typed on its first evening comes back all night as `{goat}`, `{company}`, `{play}` (what they're famous for), `{review}` (their worst) and `{trunk}` (what's said to be in it). They hold whatever somebody typed, so a sentence has to survive any noun.

## How it plays

- The narrator reads `text`, then the question `ask` stands on the TV. **The choices are only on the phone** of whoever has the light, so the question must make sense alone, and the whole sofa should be able to shout an answer.
- "You" is the player in the light in a `spot`, and the company otherwise. `{who}` is the name of the player in the light. Never he, she or they for a player.
- **A choice is an action, short and tempting:** "Bow to the goose". Never "Attempt to". `hint` is what it visibly costs, if anything. There are usually three, one bold, one sharp and one warm, and each leads somewhere different.
- **`yes`, `but` and `wrong`** are one or two sentences each, 15 to 40 words: what happens in the world. Never "you succeed", never dice, never hearts. The code adds those. `but` costs something small. `wrong` costs more and moves the story on. Neither ever blocks it: every path arrives at the next scene.
- **`own` is for a player's own idea.** The storyteller tells how it went, and your lines are read when it can't. They must fit any idea at all, so write around it: "Whatever that was, the goose has never seen one before. It gets out of your way." If one of them raises a flag or gives something, it needs a `still`: the line the story goes on from, said whoever told the rest.
- **Hearts:** three each, and one back between acts. Somebody who has the light four or five times should lose one or two in an evening.
- **The clock** is on the TV for everybody, and moves about once in three scenes. For most tables it's nearly full when the last act's big scene starts. When it fills, `clock.full` is told and the story jumps to the scene it names.
- **Any scene without `key` can go missing** in a very slow evening, and an `optional` one goes first. So nothing may rely on a scene that might not have been played, unless it's inside an `if`. Mark as `key` what the story can't do without: the first scene of each act, the twist, the last vote.
- **`whispers`** are the best thing on the phones: clues, gossip, gentle mischief, for one person only. "You have mustard on your chin. Everybody has seen it but you." One or two in most scenes, and never more than one for the same phone. Nothing whispered ever reaches the TV.
- **`secrets`** are 25 to 50 words, read on one phone at the start. `ask` is the question at the end, when the light is on that player and everybody is listening: "Did you get the coat onto her?" It must be a joy to answer out loud.
- **`ask` scenes** are answered on every phone, and `writing` says what an answer is: a name, a line somebody says, or a thing that goes into the middle of a sentence.
- **`mischief`** is what {goat} does when a goat comes up on the dice. Ten or so, any of them at home anywhere in the story, physical and specific, with one small effect at most.
- **`endings`** are tried in order, and the last has no condition. 90 to 160 words each, with `if` paragraphs that pay off what this table did.

Conditions: `'soup & !told'`, `'a | b'`, `'2 of (fed, trusted, would)'`, `'clock >= 5'`, `'players >= 4'`, `'cast.wardrobe'` for a part somebody is playing, and `'past.founder'` for a flag an earlier story kept.

Effects, and there are no others: `heart -1` (whoever has the light), `all heart -1`, `heart +1`, `encore +1`, `all encore +1`, `clock +1`, `clock -2`, `flag name`, `unflag name`, `next harder`, `next easier` (one die fewer or more on the next roll), `gain <item>`, `lose prop`, `lose <item>`, and `name least <variable>`, which keeps the name of whoever has had the light least, so that a later scene can use `light: '<variable>'`.

## What the storyteller is told

The model that fills in this table's part of it knows only what you write for it, and it does repeat things.

- `gist` is the scene in one or two plain sentences: where, who's here, what's at stake. No secret and no hint of the twist. The next scene's `gist` is shown to it too, for the odd extra choice.
- `guards` lists the words that would give the twist away, until a flag goes up. `tells` lists the flags that are up once a scene's own text has been read, because the text says so. Such a scene isn't mentioned to it beforehand.
- `facts` turns a flag into a sentence in the past tense, complete on its own: "The goose, Bishop, joined the company and has not left." "Previously" reads them out too, so give one to every flag worth remembering.
- `people` are the only ones it may name, and each only once their name has been read out. `also` lists other words that would bring them in early: for Bishop, "goose".

## Scenes

Seven to nine places, and a change of place at least every three scenes. In the story, `draw` says what to cut from paper, back to front, with one strong idea for the light and one thing that moves, and `paint` is a prompt for a picture server: the empty place, no people, no words. The paper itself is cut in `src/web/scenes/<story>.js`; `src/web/kit/scene.js` says how at its top.

## The bar

It has to be worth the evening of four tired adults and a ten-year-old. It's read aloud by one narrator, so: short sentences, concrete nouns, one good joke rather than three. Dry, warm, a little deadpan. Never tell players what they feel or decide, and never explain a joke. British spelling, curly quotes, no em dashes, no lists of three adjectives.

- **A hook** in the first ninety seconds that the adult and the ten-year-old both want to follow.
- **A twist** that changes what they thought they were doing, was fair (two or three clues, some of them whispered), and makes the last act a decision rather than a fight.
- **Peril for a family:** funny, no gore, no cruelty. The darker tones change the narrator's colour and make falling permanent. They don't change the plot.
- **It works for one to six people** in any parts, with something for each of the six to be good at.

About 27 scenes and 7,500 to 10,000 words. Then read the whole of it aloud, twice, and cut every line that's only clever. Does each act open with something happening? Does every choice give something up? Do six things from the first act come back in the third? Would the last vote start a real argument on the sofa?

## Checking it

```sh
bun test/check.ts <story>            # held to its format; run it after every act
bun test/numbers.ts 100 <story>      # how long it is, how the light goes round, how often each ending comes
bun test ./test/                     # once it's in src/adventures/index.ts, whole evenings of it
node test/scenes.mjs /tmp/shots <story>
```

A new story goes in `src/adventures/<story>.ts` and `src/adventures/index.ts`. Its scenes need a line in `src/web/table.html`, and one in `test/scenes.mjs`.
