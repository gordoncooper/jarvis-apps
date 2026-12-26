# ADR 3: drop email, keep one webhook

Date: 2024-03-22. Status: accepted.

## Where we stood

A third of all bug reports had to do with mail: refused by the provider, sorted into junk, certificates, ports, a password with a colon in it. The alert that matters is the one that arrives, and ours often did not.

## What we chose

Remove SMTP. Send one signed POST and let something else carry it on.

## Why

There are good small programs that turn a webhook into a push message, a mail, a text or a flashing lamp, and their authors enjoy it.

## What it costs

Somebody who only wants mail now has two things to set up. We lost two users over it, both of whom wrote very polite letters.

## Considered and not done

Keeping mail as an "unsupported" option. Unsupported things are supported by whoever is awake.
