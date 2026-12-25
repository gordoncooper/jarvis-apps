# ADR 2: agents push, the server does not poll

Date: 2024-02-03. Status: accepted. Takes effect in version 3. Replaces the practice of versions 1 and 2, which was never written down.

## Where we stood

The server called each agent every 30 seconds. If it couldn't get through, that reading was gone. Half of the questions on the forum were about port forwarding.

## What we chose

The agent calls the server and hands over what it has. It keeps everything until the server confirms it.

## Why

Agents live behind mobile routers, on boats and in fields. They can nearly always get out, and hardly ever be reached. An agent which holds on to its readings also turns a network failure from a loss into a delay.

## What it costs

- The server can't tell a dead agent from a quiet one, so silence needs a rule of its own (`offline_after_s`)
- Agents need a disk, and a policy for when it is full
- Everybody has to reinstall their agents
