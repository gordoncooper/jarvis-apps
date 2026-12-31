# Agents

The rules for writing an app here, and for reviewing one. [CONTRIBUTING.md](CONTRIBUTING.md) has the steps and what never goes in, and [README.md](README.md) how an app is put together.

## An app stands alone

- **Its code knows no other app:** not its name, its engines, its voices or its files. It knows a need by its kind, such as "a speech server", and uses what any of that kind offers. Only an example entry in a README names the app that might answer.
- **What differs from home to home is a choice,** never fixed in the code: a voice, a model, a limit. A chart app has it in its values, any other on its own page, and it works before anyone has chosen.

For example, an app wants to read a story aloud:

- **Wrong:** its code asks for the voice `bm_anna`, which only one speech server has.
- **Right:** its code asks the speech server and names no voice. Its page offers the voices that server lists.

## Less

- **Comments are optional.** One says why, where the code can't, in three lines at most. It doesn't repeat the code, tell its history or explain another app.
- **Each fact stands in one place.**
- **Build for what exists.** A new setting, need or file names who uses it now.
- **What your change makes unneeded goes with it.** Tidying the rest of the app is a change of its own.

## Reviewing

Read the whole change, and answer each with a file and a line:

1. Does an app name another where it doesn't belong?
2. Is something fixed in the code that a home would want to choose?
3. Could a comment, a line of docs, a setting or a file go?
4. Does each new test fail without the change?
