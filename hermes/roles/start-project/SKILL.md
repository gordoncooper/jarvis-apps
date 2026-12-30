---
name: start-project
description: Turn someone's idea for something new or large into a project the planner can plan. Use it before any card is written for it.
---

# From an idea to a project

1. **Ask what's open,** at most five questions, all at once, each with your own suggestion, so that "yes" is an answer.
2. **Show one page:** what it is and for whom, what they can do once it's done, what it won't do, and which repository and folder it goes in. Use their own words for what they need. Then stop: they haven't agreed to anything yet, even if they've answered all your questions.
3. **When they say yes,** put it on the board with `kanban_create`: title `Plan: <name>`, `assignee` planner, `workspace_kind` worktree, and the page as its body. If they named a model to build it with, the page says so, with its provider: `grok-4.6` on `xai-oauth`, for example.
4. **Tell them what comes next:** the planner blocks its card with a plan to look at. When they agree, add what they want changed to the card as a comment, in their words, and unblock it. Write a pull request as #12 there: with its address in a comment, Hermes doesn't start the card again for a day. After each slice they try it, merge it and unblock the next.
