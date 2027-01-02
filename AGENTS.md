# Agents

The rules for writing an app here, and for reviewing one. [CONTRIBUTING.md](CONTRIBUTING.md) has the steps and what never goes in, and [README.md](README.md) how an app is put together.

## What goes where

An app stands alone. Its code, its tests and its comments know no other app. They know a need by its kind, such as "a speech server", and use what any of that kind offers.

| What it is | Where it belongs |
| --- | --- |
| What the app does, the same in every home | Its code, `src/src/` |
| What it is and asks for: needs, ports, volumes, web addresses, size | `app.yaml` |
| How it runs: image, probes, mounts | `deploy/`, or the chart's values in `app.yaml` |
| What differs from home to home: a voice, a model, a limit, how a date is written | A chart app's values, or any other app's own page. It works before anyone has chosen |
| Which app answers a need | The env |
| The name of another app, or of its engines and voices | The README alone: its table of needs and its example entry |
| A made-up home | `src/test/`, or `src/src/` for a sample that ships. Its apps, machines, people and voices are invented |

Which folder a file goes in stands in the README, under [Layout](README.md#layout), and `ci/pack --check` names what's in the wrong one.

Three kinds of name may stand anywhere:

- **What every cluster with these apps has,** such as `kube-system` or `platform-backups`.
- **A server's own way of answering,** where the code has to know it, such as `llama-server`'s `/health`.
- **What a server calls its models,** where the code has to tell them apart, such as `embeddings` from one that chats.

For example, an app wants to read a story aloud:

- **Wrong:** its code asks for the voice `bm_anna`, which only one speech server has.
- **Right:** its code asks the speech server and names no voice. Its page offers the voices that server lists.

`ci/check-names` finds the names of this repository's apps. The rest is for whoever reads the change.

## Less

- **Comments are optional.** One says why, where the code can't, in three lines at most. It doesn't repeat the code, tell its history or explain another app.
- **Each fact stands in one place.**
- **Build for what exists.** A new setting, need or file names who uses it now.
- **What your change makes unneeded goes with it.** Tidying the rest of the app is a change of its own.

## Reviewing

Read the whole change, and answer each with a file and a line:

1. Does anything in it come from a real home or cluster: a name, an address, a machine, a habit? ([What never goes in](CONTRIBUTING.md#what-never-goes-in))
2. Does everything stand [where it belongs](#what-goes-where), in tests, samples and comments too?
3. Is something fixed in the code that a home would want to choose?
4. Could a comment, a line of docs, a setting or a file go?
5. Does each new test fail without the change?
