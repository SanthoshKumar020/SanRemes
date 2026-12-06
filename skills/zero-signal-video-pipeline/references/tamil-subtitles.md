# Tamil subtitles

When burning SRT subtitles with ffmpeg's `subtitles` filter on
1080×1920 video, libass renders fonts about 4× larger than the
`FontSize` value in `force_style` (measured: FontSize=34 renders at
about 135px).

- For normal readable Tamil subtitles on vertical reels use
  `FontSize=11` with `MarginV=120`.
- Keep each SRT line under about 18 characters — Tamil glyphs are wide
  and long lines overflow even at the right size.
