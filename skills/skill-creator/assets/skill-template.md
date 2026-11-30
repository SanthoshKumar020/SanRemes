---
name: my-skill
description: "What the skill does, in the third person. Use when the person asks for …"
---

# My Skill

What the skill does, in one paragraph: the job, the input, the output.

## When to use this skill

- The person asks for … .
- The person gives … and wants … as … .

Do not use it for … (`neighbour-skill` skill), or for … (`other-skill` skill). A short answer
in chat needs no skill at all.

## Entry points

The model tool is `my_tool`. It takes … and returns … . The path must stay inside the bot's
working folder or the person's Downloads; when no path is given … .

The same operation is available to code through `server/my-module/index.ts`:

- `myOperation(input)` returns … .
- `validateInput(input)` checks … , or throws … .

## Input shape

```json
{
  "title": "Example"
}
```

## Limits

- … .
- … .

## When the input is invalid

- … : report the words as they are, fix the input rather than guessing.

Never send a half-built result, and never retry the same invalid input unchanged.
