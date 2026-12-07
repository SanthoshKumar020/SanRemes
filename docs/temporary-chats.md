# Temporary chats

A temporary chat is a throwaway conversation: ask the question, close it,
and nothing about it remains. It is never saved to history, never feeds
memory, and never appears in recaps or thread notes. Restarting the app
deletes every temporary chat; closing one deletes it too.

## Starting one

In a bot's menu, **New temporary chat** (next to **New incognito thread**).
While one is open, its tab and sidebar row carry a **Temporary** badge.

## What "never saved" covers

- No transcript row: messages live only in the server's memory for that run.
- No task record: the thread is left out of `bots.json`, so a restart has
  nothing to bring back.
- No turn event log, no native-driver log.
- No memory: recall, thread notes, recaps and the internal-capability
  memory calls all refuse a temporary thread, the same way they refuse an
  incognito one.

## How it differs from incognito

An incognito thread keeps its transcript and stays in the thread list; only
its memory is off. A temporary thread keeps nothing at all. Forking a
temporary thread is the way to keep part of it: the fork is an ordinary
saved thread holding the copied messages up to the fork point.

## What it does not do

Temporary does not mean consequence-free. Prompts still go to the model
provider, and tools can still edit files, run commands, or call external
services; anything a tool creates stays created. A temporary chat runs with
its thread's normal access — it is a promise about saving, not about what
the bot may do while you watch it.
