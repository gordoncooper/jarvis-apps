# ADR 4: three grades of history

Date: 2024-04-09. Status: accepted.

## Where we stood

Version 2 deleted everything after `keep_days`. People set it to a hundred years, and then the file was 30 GB and the graph took a minute.

## What we chose

Keep single samples for 90 days, hourly figures for two years, and daily ones for ever. The low, the high, the mean and the count are kept at each step.

## Why

Nobody has ever asked us what the water was doing at 14:37 on a Tuesday two years ago. They ask how high that storm got, and the hourly maximum answers that. With the count we can combine means correctly.

The low and the high matter most. An average of a day of tides is a straight line.

## What it costs

A reading that is wrong gets baked into its hour. Readings marked `suspect` are therefore left out, and there are 90 days in which to mark them.

## Numbers

One sensor, one reading a minute, ten years: 5.3 million rows if everything is kept, about 150,000 this way.
