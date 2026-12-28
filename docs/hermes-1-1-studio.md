# Hermes 1.1 Studio

Implemented in `shared/hermes-studio.ts` + `src/components/HermesStudio.tsx`:

- **Agent office floor view** — agents grouped into Desks (working), Approval desk (needs you), Lounge (idle/done), Blocked corner.
- **Video direction** — reference image (face/wardrobe only), camera moves (static, push-in, orbit, dolly-rotate, crane, handheld UGC…), lens, action, exact dialogue, duration.
- **Storyboard** — exactly 6 shots, identity kit + location lock pasted verbatim into every shot prompt, pose continuity from previous end frame. **Render is blocked until all 6 shots are approved.**
- **3D hooks** — model viewer (glb/gltf/fbx/blend/obj), rigging preview plan, Blender scene-edit plan via local MCP (localhost:9876, screenshot first, save copy, never overwrite).
- **Providers** — free/local first (ffmpeg, Blender Eevee, Flow manual export). Paid video APIs are optional, need a user-supplied key **and** founder approval.

Wired into the primary rail (Hermes Studio) in 1.7.0; storyboard approvals persist in localStorage (`sanremes.hermesStudio.board.v1`, validated on load, resettable). No live render executor yet — render stays approval-gated and provider plans are shown, not executed.
