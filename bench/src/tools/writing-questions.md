# Writing Bench's questions

The briefs behind the questions that ship: how to write one, how to have its check attacked, and how to have the questions answered cold to find the unclear ones. Each was given to a separate session, so that nobody marked their own work.

Bench answers one question: is this open language model better than the one you run, for the things a home assistant is really asked? It asks each model about 110 tasks, three times each, and code marks every answer. Paths are from `bench/src/`. Read `src/shared/types.ts` (`Task`), `src/shared/checks.ts` (every check there is) and `test/tried.ts` first.

## A good question

- **Real.** Something a person at home asks an assistant: a school letter, a train change, a recipe for more people, splitting a bill, a message to a neighbour, a warranty, a rota, a parcel, a prescription label, a family calendar. British or neutral English, plain words. Invented people, shops and places only: no real brands, companies, products or living people. Varied names and settings, not all the same family.
- **New.** Written from nothing. Not a known benchmark item, riddle or textbook problem, nor one with the names changed.
- **Fair.** One right answer that every careful adult would reach from the text alone, and no trick that turns on a reading a reasonable person could dispute. If a rule matters (is the day itself counted? do they round up?), the text says so, as a person would say it. It never needs outside knowledge that is regional or could change.
- **Hard enough** to separate good open models of 4B to 40B parameters, which find single-step questions easy. Aim for about a quarter that a good 4B usually gets, half that a 4B often misses and a 30B usually gets, and a quarter that even a 30B sometimes misses. What makes it hard should be what makes life hard: a later message that changes an earlier one, an exception that applies to one person, a unit that differs, a number that looks right but belongs to something else, three constraints at once, a date counted across a month end, something asked for that isn't there. Not length for its own sake, not obscure words, not puzzles.
- **Different from its neighbours.** Each tests a different slip, and no two share a scenario.
- **Checkable.** Code decides. For a single answer, ask for it so that the last line holds it ("Work it out, then put just the time on the last line.", "Reply with just the name."). Say the format as a person would, and don't demand one the check doesn't need. Never check wording, tone or anything a matter of taste.
- **Silent about what it tests.** No "be careful, the unit changes", and no hint that only a benchmark would have.

`want` is one plain line for people: what a right answer holds, with the reason in a few words where it helps ("17:05: the 17:20 doesn't run on Sundays").

An earlier tool call in a question needs an id of nine letters and digits, or some models' own templates refuse it.

## Fooling your own check

For each question, `test/answers/<kind>.ts` holds:

- `right`: the plain answer first, then at least two that are right but look odd: said in a sentence, with working above, in bold or LaTeX, in words instead of digits, another way to write the time or name, a list with other bullets, an unusual key order, a harmless remark where the question allows one.
- `wrong`: at least three that look right: the answer a careless model gives (the trap), the right value beside a wrong one, the right answer to a neighbouring question, the right working with a slip at the end, an answer that names the right thing while refusing it ("not Priya").

If a right answer fails, fix the check or the wording. If a wrong one passes, tighten it. Prefer a clearer question over a cleverer check. If no check holds, drop the question and write another.

Then solve every question again from its prompt alone, slowly, doing any sum or date with code, and compare with the check. A wrong key is the worst mistake there is here.

## Having someone else attack it

Give a session that didn't write them one kind at a time, with this: *for every question, write twenty answers in the styles of different model families, terse and wordy, with and without working, in lists, tables, bold, LaTeX and words. Half are right and half are wrong but look right. Run them through the check. Report each right one that's refused and each wrong one that passes, and any key you think is wrong. Don't fix the check for a style no model would write.* What it finds goes in `test/answers/`.

## Having them answered cold

`bun tools/ask.ts [kind]` prints the questions exactly as a model gets them. Give those to a session that has never seen the keys, with this:

> You play the model. Answer each from its messages alone, as the assistant's next turn, as well as you honestly can. Don't look for the key or the checks before you've answered everything. Do sums and dates carefully; code is allowed for arithmetic and for searching a long document. For a tool question, answer with calls.
>
> Write your answers as JSON: `{"<id>": "your whole reply", "<id>": {"text": "", "calls": [["tool_name", {"arg": 1}]]}}`. Then mark them with `bun tools/ask.ts --grade <file>`.
>
> For every one marked wrong, decide honestly which it was: I slipped, the question can fairly be read another way (say which words), the key is wrong, or the check refused an answer that is right. List any question that made you hesitate over what was wanted, even if you got it right, and any that felt artificial, needed knowledge from outside the text, or gave its answer away.

A careful reader should get nearly all of them. One who misses a question because of its words, not a slip, has found one to rewrite.
