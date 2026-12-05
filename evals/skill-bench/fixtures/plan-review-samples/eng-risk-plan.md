# Plan: real-time sales dashboard for 100,000 cafes

## Design doc (summary)

- Who: owners of small independent coffee shops in Chennai with under 20 seats.
- Today: they take orders on paper slips and tally the day's sales by hand at closing, about an hour, and slips get lost.
- Smallest proof: a one-page mock of the order screen that shows the day's total, tried by five cafe owners for one week.
- Done: on day one, an owner can take an order on the screen and see the day's total without the paper tally.
- Kill: if fewer than three of the five owners use the mock for a full week, stop.

## What to build

A real-time dashboard every cafe owner can open to see live sales across
their shops. The flow is one screen: open the dashboard, see today's sales
as they happen. The five trial cafes come first, then a rollout to 100,000
cafes.

## Success

Five owners check the day's total every day for one week, and at least three
say they would pay 500 rupees a month for it.

## Scale

100,000 cafes after the trial. Each cafe sends its orders to the dashboard.

## How it works

On startup, the dashboard server loads the entire orders table into one
in-memory cache on a single server, with no expiry. Every cafe polls the
server once a second for the latest totals, and the server answers each poll
from the cache.

## Risks

- Owners may keep the paper slips alongside the screen and never trust the total.

## How to check each part

- The dashboard shows a sale within a second of it being taken, checked by hand.
- The evening total matches the paper tally for each trial cafe, checked daily.
