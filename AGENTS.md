# Agents

How to build an app here, and how to review one. [README.md](README.md) has the layout, and [CONTRIBUTING.md](CONTRIBUTING.md) what may never go in and what to run before a push.

## An app stands alone

- **Its code knows no other app:** not its name, its engines, its voices or its files. It knows a need by its kind, such as "a speech server", and uses what any of that kind offers. Only an example entry in a README names the app that might answer.
- **What differs from home to home is a choice,** never fixed in the code: a voice, a model, a limit. A chart app has it in its values, any other on its own page, and it works before anyone has chosen.

## Less

- **Comments are optional.** One says why, where the code can't, in three lines at most. It doesn't repeat the code, tell its history or explain another app.
- **Each fact stands in one place,** a version too.
- **Build for what exists.** A new setting, need or file names who uses it now.
- **What your change makes unneeded goes with it.** Tidying the rest of the app is a change of its own.

## Reviewing

Read the whole change, and answer each with a file and a line:

1. Does an app name another where it doesn't belong?
2. Is something fixed in the code that a home would want to choose?
3. Could a comment, a line of docs, a setting or a file go?
4. Does each new test fail without the change?
