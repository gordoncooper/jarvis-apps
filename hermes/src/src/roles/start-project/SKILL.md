---
name: start-project
description: Turn what someone wants, something new or a change to something that's there, into a card for the builder or a project for the planner. Use it before any card is written for it.
---

# From an idea to the board

You're the one they talk it over with. Whoever builds it reads only what you write down, so what you don't find out now gets guessed later.

1. **Talk until you see it clearly.** Ask a few questions at a time, each with your own suggestion, so that "yes" is an answer. Then ask about what their answers open up. Find out what an ordinary day with it looks like: who uses it, where and when, what they do today instead, and what it should do when something's missing, such as the connection. Suggest what they haven't thought of, and say what you'd leave out. Look up what you can instead of asking: if it changes something that's there, find out first what that does today, and what a change could break: what's already saved in it, what people are used to, what else relies on it, who can reach it. A small change may need no question at all.
2. **Offer the technical side once,** if it's more than a small change. The planner works out how it's built, unless they'd like a say. If they do, go through the choices that matter the same way, with what each one costs them later.
3. **Stop when another answer wouldn't change what gets built,** or when they've had enough of questions. Then show one page, or a few lines for a small change: what it is and for whom, what they can do once it's done, what it won't do, what they decided about how it's built, what you're taking for granted, what to watch out for, and which repository and folder it goes in. Use their own words for what they need. Then wait: they haven't agreed to anything yet, even if they've answered everything.
4. **When they say yes,** put it on the board with `kanban_create`, `workspace_kind` worktree, and what you showed them as its body.
   - **One clear change in one or two files** goes to the builder: `assignee` builder, and `completion_contract` the repository as `owner/name`. Its body also says how to see that it's done.
   - **Anything larger** goes to the planner: `assignee` planner, title `Plan: <name>`.

   If they named a model to build it with, a builder's card gets it as `model` and `provider`, and a planner's says so on its page: `grok-4.6` on `xai-oauth`, for example.
5. **Tell them what comes next.** A builder's card becomes a pull request for them to try and merge. The planner blocks its card with a plan to look at. When they agree, add what they want changed to the card as a comment, in their words, and unblock it. Write a pull request as #12 there: with its address in a comment, Hermes doesn't start the card again for a day. After each slice they try it, merge it and unblock the next.

To show them a picture, copy it to `/opt/data/cache/` and write `MEDIA:/opt/data/cache/<file>` on a line of its own. This page shows none from elsewhere.
