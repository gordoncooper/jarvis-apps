# Dashboard

## The main graph

Drag to look closer, double click to go back. Hold shift and drag to measure: the box shows the difference in time and in value. The keys `1`, `2`, `7` and `0` show one day, two days, a week, everything.

The faint band around the line is the lowest and highest in each step. When you look at a year the line is an average, and the band is where the storms are.

## Marks

Click on the bottom axis to leave a note at a time: "cleaned sensor", "gale", "somebody's anchor". Notes are kept with the readings and come along in backups.

## A screen on the wall

Add `?kiosk=1` to the address. The menu goes away, the text gets larger, and it moves on through the pages you have starred, every twenty seconds or `&every=60`. Make a reader token and add it as `&token=`, so that nobody has to sign in with a keyboard that isn't there.

To stop the screen from going black after ten minutes: that is the operating system and not us.

## Colours

Each channel gets one of eight that can be told apart by most people with colour-blindness. You can change them on the channel's page. Red is kept for alerts, please leave it so.

## Embedding

`/embed/{channel}?hours=48` is the graph by itself, for an iframe. It works without signing in only if `auth.public_dashboard` is on.

## Printing

The print style is black on white with a table of high and low waters under the graph. A fortnight fits on one sheet of A4.
