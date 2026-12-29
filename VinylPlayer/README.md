# VinylPlayer
Rust + Tauri 2, room path-traced in Blender, with the cover and record label drawn live (WebGL 2). Status: Phases 1-3 and the Phase 4 compositing. Spotify and lyrics are not connected yet.

Preview with sample lines and a spinning record (needs Python):  `python -m http.server -d ui`, then open http://localhost:8000/?demo
Run the app (needs Rust, Node, VS Build Tools):  `npm install`, then `npm run tauri dev`
Installer without local tools: push to a GitHub repo and take the artifact from the Actions tab.

Re-render the room after editing it (needs `pip install bpy numpy pillow`, Python 3.13):
`python render/room.py out --width 1800 --samples 160`, then `python render/post.py out/plate.png ui/scene/plate.jpg` and copy light.png, mask.png, layout.js to ui/scene.

Inter is OFL (ui/fonts).
