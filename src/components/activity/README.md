# Building another activity

Reuse the parts of a game screen that already have a common convention:

- `ActivityPage` provides the site shell, compact footer and content width.
- `ActivityToolbar` provides the round title and Quit action.
- `ActivityBanner` is a compact score/clock/X alternative with accessible names; pass `center` instead of a clock for untimed games. Use
  `ActivityPage focused` to hide site navigation/footer text while keeping the scene.
  Focused mode also uses the visible mobile viewport and gives the spare height to the scene,
  keeping its ocean on screen as browser controls expand or collapse. The temporary layout
  and measurement hook track NoahWright87/design#41.
- `ActivityStats` accepts `{ label, value }` items; values can include timers or accessible indicators.
- `ActivityFeedback` reserves room for short, politely announced feedback.
- `ActivityResults` focuses the result heading and provides replay/setup actions. Pass the
  game's own score, statistics and extra content as children.

Use design-system controls, `CardGrid` for setup fields, and `Link as={NextLink}` for navigation.
The shared stylesheet provides `activity-stack`, `activity-actions`, `activity-rules`, and
`activity-result-score` for common composition. Keep board geometry and game-specific
animations in the activity's stylesheet.

For fixed-size cards, shared `components/FittedText.tsx` grows or shrinks wrapping text to
fit both dimensions, including after resizing or font loads. Its parent must have fixed
bounds so measuring the text cannot expand the container. This is a small workaround for
NoahWright87/design#39.

For timed activities, `useActivityClock(running, onTick?)` supplies `now` and `sample()`.
Sample again on input so delayed interval callbacks cannot extend deadlines. The callback
can apply the game's pure time transition; omit it when the screen only needs elapsed time.
The hook stops its interval when the round finishes or the component unmounts.

Keep rules and scoring in `src/lib/<activity>/`, tested independently of React. Each game
still owns its setup and state transitions; these components do not impose a game engine.
