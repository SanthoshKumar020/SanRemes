# The deterministic contract

A HyperFrames render is a pure function of its project: the same project
renders the same frames every time. The contract is what makes a render
repeatable and debuggable.

## The project

A project is a self-contained folder:

- `index.html` — the composition: markup, styles, and the animation timeline.
  Text, timing and easing live in the markup, so a word can change without
  re-rendering everything else.
- One scene per line of copy. One idea per scene.
- No network fetches at render time: fonts, images and media are local files
  in the project folder. A render that depends on a live URL is not
  deterministic.
- Fixed size and frame rate, declared up front: vertical reels 1080x1920 at
  30 fps; landscape explainers 1920x1080 at 30 fps (the local provider
  defaults to 1280x720; either is fine when the brief says so). Other sizes
  need a reason.

## The render

- The CLI renders the project to MP4. The render takes the project as its
  only input: no prompt, no model call, no randomness.
- When a render looks wrong, change the project, not the prompt, and
  re-render. The prompt is not an input to the render.
- Verify after every render: watch the frames. Every line of copy readable,
  nothing clipped at the edges, the picture moving through the whole clip.
  A render that was never watched is not a finished render.

## What a render is not

- It is not AI-generated footage. It is animation from authored HTML: text
  that moves, numbers that count, charts that draw themselves.
- It is not a voiceover. There is no AI voice here; spoken lines arrive as
  timed captions, or as audio the person supplies.
- It is not a publish step. A finished MP4 is returned as a file path with
  what kind of video it is; sending, publishing or scheduling it needs the
  person's explicit approval.
