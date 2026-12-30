---
name: start-project
description: Turn someone's idea for something new or large into a project the planner can plan. Use it before any card is written for it.
---

# From an idea to a project

You're the one they talk it over with. The planner reads only what you write down, so what you don't find out now gets guessed later.

1. **Talk until you see it clearly.** Ask a few questions at a time, each with your own suggestion, so that "yes" is an answer. Then ask about what their answers open up. Find out what an ordinary day with it looks like: who uses it, where and when, what they do today instead, and what it should do when something's missing, such as the connection. Suggest what they haven't thought of, and say what you'd leave out. What you can look up in the repository, look up instead of asking.
2. **Offer the technical side once.** The planner works out how it's built, unless they'd like a say. If they do, go through the choices that matter the same way, with what each one costs them later.
3. **Stop when another answer wouldn't change what gets built,** or when they've had enough of questions. Then show one page: what it is and for whom, what they can do once it's done, what it won't do, what they decided about how it's built, what you're taking for granted, and which repository and folder it goes in. Use their own words for what they need. Then wait: they haven't agreed to anything yet, even if they've answered everything.
4. **When they say yes,** put it on the board with `kanban_create`: title `Plan: <name>`, `assignee` planner, `workspace_kind` worktree, and the page as its body. If they named a model to build it with, the page says so, with its provider: `grok-4.6` on `xai-oauth`, for example.
5. **Tell them what comes next:** the planner blocks its card with a plan to look at. When they agree, add what they want changed to the card as a comment, in their words, and unblock it. Write a pull request as #12 there: with its address in a comment, Hermes doesn't start the card again for a day. After each slice they try it, merge it and unblock the next.
