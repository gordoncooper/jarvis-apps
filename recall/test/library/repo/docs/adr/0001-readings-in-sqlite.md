# ADR 1: keep readings in SQLite

Date: 2022-05-14. Status: accepted.

## Where we stood

Version 1 appended to text files. It could not answer "what was the highest in March" without reading all of March. We looked at two databases made for time series, at Postgres, and at SQLite.

## What we chose

One SQLite file, in write-ahead mode.

## Why

The people who run this have a Raspberry Pi and a free evening. Each of the special databases wanted more memory when idle than the whole of the rest of tidepool when busy, and each would have been a second service to update, back up and understand. We write perhaps ten rows a second on a bad day. SQLite manages several thousand on the slowest card we own.

A backup is one file. That was worth more in the vote than any benchmark.

## What it costs

- One writer at a time, so everything goes through a queue
- No sharing the file over a network
- We have to do the thinning of old data ourselves

## When to look at this again

If somebody needs two servers for one set of readings.
