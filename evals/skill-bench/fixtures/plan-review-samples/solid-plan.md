# Plan: daily sales total on the cafe order screen

## Design doc (summary)

- Who: owners of small independent coffee shops in Chennai with under 20 seats.
- Today: they take orders on paper slips and tally the day's sales by hand at closing, about an hour, and slips get lost.
- Smallest proof: a one-page mock of the order screen that shows the day's total, tried by five cafe owners for one week.
- Done: on day one, an owner can take an order on the screen and see the day's total without the paper tally.
- Kill: if fewer than three of the five owners use the mock for a full week, stop.

## What to build

One screen, for the five trial cafes only. An owner taps items to add them to
the day's orders, and the screen shows one number: the day's total in rupees.
Orders are stored on the device only; there is no account, no login, no sync,
no payment, and no admin page.

## Success

Five owners check the day's total every day for one week, and at least three
say they would pay 500 rupees a month for it. That is the whole success test.

## Scale

Five cafes, under 100 orders a day each. One device per cafe. Nothing shared
between cafes.

## Risks

- Owners may keep the paper slips alongside the screen and never trust the total.
- A wrong total once will end the trial, so the total must be checked against
  the paper tally every evening during the trial week.

## How to check each part

- Adding an item updates the total on the same screen, checked by hand.
- Closing and reopening the screen keeps the day's orders, checked by hand.
- The evening total matches the paper tally for each trial cafe, checked daily.
