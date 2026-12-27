# How Little Neap is written

What the voices, mishaps, secrets and paper were written from. Read it before adding to `cast.ts`, `voices/`, `incidents.ts`, `reveals.ts` or `pressroom.ts`. The shape of each is in `words.ts`, and its comments are rules too.

## The place

A small working harbour under a hill: a quay, a square with a clocked town hall, a bakery, a shop, a forge, a boatyard, an inn called the Slack Rope, a mill on the hill, a farm and orchard above, a lighthouse on the point. No real country, no cars, hardly any electricity: oil lamps, stoves, bicycles, a wind-up gramophone. Somewhere around 1920 to 1950 in feeling, never said. People have ordinary troubles.

**Never:** anything from or like a known game, show, film or book; a real person or brand; children (the youngest of the sixteen is nineteen); magic; guns; real places, religions or politics. Not medieval, not fantasy, no fantasy names.

## The voice

- Plain English, British spelling. Warm, dry, specific, a little funny. People are difficult and it shows. Nothing cute, nothing wise. No exclamation marks unless the person is that person.
- **Everything must hold on any day,** months in. Never state a fact that changes: who is courting whom, whether a thing has been found, how the feud stands, what season it is unless the slot says so. Never give away one of the secrets in `PAST`, or hint at one so plainly that a neighbour would guess.
- **What's said to have happened did happen.** The simulation makes true only what the fields say. A line may complain about knees or bread crusts. It may not report an event ("Femke fell in the harbour this morning"): events come through `{news}`.
- **A mishap says where it happens.** If its sentence names or implies a place, `at` gives it, and it happens only there.
- Lines are shuffled and reused for months. No two alike in shape, no catchphrases, none so striking that hearing it again grates.
- Cover the name and it must still be plain who's talking.
- A line in a bubble has 110 characters at most.

`bun test ./test/words.test.ts` checks what can be checked: that lists are full, slots are spelt right and lines fit.

## Where the trouble is

Most of it runs back to one drum. Ewart sold the light watered oil; the lamp died; the coaster struck; Idwal lost his stones and had no money for the roof; the wheat got wet; the bread turned. Koldo's lie at the enquiry is why Idwal was never paid. Nobody in town can see the whole chain. Ratna thinks it was her fault, and only Ewart knows it may not have been.

The five likeliest to go off first:

1. **The millstone.** Koldo helped raise it and believes Idwal has it back, so he has no reason not to mention it. One friendly remark at the Slack Rope finds Femke out, with Idwal grinding on worn stones and Gunvor still waiting for her 45 coins.
2. **The page in the library book.** Zdenka shakes out every book that comes back, in case there's a second love letter, and the shelves are the obvious next step. Ratna borrows them one at a time to find her page. They are searching the same books for different things.
3. **The bread.** Fourteen people know it's bad and Bastjan doesn't. He knows he's being lied to, and has a temper. Whoever tells him also starts the next question, which is whose flour it was, and Thirza has been waiting for somebody to ask that.
4. **Koldo's letter.** Wilmot lost it, Thirza has it, Koldo asks after it, and Nekane doesn't know it was ever sent. Thirza has to choose between two people's peace and her only visitor.
5. **"Thursday".** Every Thursday that passes, Gunvor is surer it meant no. Ousmane never heard the question, and thinks she wanted to know when a coat would be ready. It needs one sentence from either of them, and she hates asking twice.

Slower, and worse: the Board means to close the light, and Joaquim and Selim both know. When Ratna hears, she'll take it as her punishment, and the one man who could tell her otherwise is Ewart.
