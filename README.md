# VinylPlayer
Rust + Tauri 2, room path-traced in Blender, with the cover and record label drawn live (WebGL 2). Follows the Spotify desktop app and shows synced lyrics on the wall (GlassLyrics core). Press S to change the lyric style.
Status: Phases 1-6 in place, first Windows build untested on real hardware. Settings and presets (Phase 7) are not built yet.

Preview with sample lines and a spinning record (needs Python):  `python -m http.server -d ui`, then open http://localhost:8000/?demo
Run the app (needs Rust, Node, VS Build Tools):  `npm install`, then `npm run tauri dev`
Installer without local tools: open the Actions tab, pick the latest run, download the VinylPlayer-windows-installer artifact.

Re-render the room after editing it (needs `pip install bpy numpy pillow`, Python 3.13):
`python render/room.py out --width 1800 --samples 160`, then `python render/post.py out/plate.png ui/scene/plate.jpg` and copy light.png, mask.png, layout.js to ui/scene.

Inter is OFL (ui/fonts).
