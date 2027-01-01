# VinylPlayer
Rust + Tauri 2, room path-traced in Blender (16:9), with the cover and record label drawn live (WebGL 2). Follows the Spotify desktop app and shows synced lyrics on the wall (GlassLyrics core).

Controls: move the mouse to show the buttons (settings, full screen, minimize, close). F11 or double-click toggles full screen, Esc leaves it, Ctrl+, opens settings, S changes the lyric style, W (or the circular-arrows button) tries the next lyric version when the lyrics are wrong. Drag the picture to move the window.
The tonearm follows the song, from the outer groove to the label.
Disco Mode: lights and dancers follow the beat of the PC's sound output (WASAPI loopback, analysed in memory only;
`crates/beat`). Render with `python render/room.py out --theme disco`.
Each room keeps its own settings, posters and stickers. Changes are saved to the chosen preset automatically.
Rooms (Settings > Room theme): the Warm Room, and the Rainy Midnight Listening Room with animated rain on the window (`python render/room.py out --theme rainy`, files go to ui/scene/rainy).
Settings: lighting, room colour (hue, saturation, contrast), lyrics, vinyl, sleeve, window and presets. The font is GlassLyrics' stack: SF Pro Display if installed on the PC (Apple does not allow bundling it), otherwise Inter.
My decorations (in settings): posters or stickers you can drag, resize and rotate. They are lit by the room and saved on the PC.
Not built: moving or swapping furniture and lamp (needs new renders), a Minimalist preset, start with Windows.

Preview with sample lines and a spinning record (needs Python):  `python -m http.server -d ui`, then open http://localhost:8000/?demo
Run the app (needs Rust, Node, VS Build Tools):  `npm install`, then `npm run tauri dev`
Installer without local tools: open the Actions tab, pick the latest run, download the VinylPlayer-windows-installer artifact.

Re-render the room after editing it (needs `pip install bpy numpy pillow`, Python 3.13):
`python render/room.py out --width 1920 --samples 160`, then `python render/post.py out/plate.png ui/scene/plate.jpg` and run post.py on noglass.png too (to ui/scene/noglass.jpg), and copy light.png, mask.png, wall.png, arm.webp, layout.js to ui/scene.

Inter is OFL (ui/fonts).
