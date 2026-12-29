# Couchside Art Style Guide

## Style Anchors
- `art-refs/anchor-character.png` — primary reference for proportions, line weight, and shading
- `art-refs/anchor-scene.png` — primary reference for painterly texture, lighting, and atmosphere

(For now: the approved bookshop cat, and the bookshop at dusk. Brandon can replace either one.)

## Visual Rules
- **Medium & Texture:** [e.g., Cozy hand-painted gouache / storybook acrylic with visible soft brush grain, no 3D plastic sheen]
- **Palette:** [e.g., Warm twilight indigos, soft amber lamp glow, muted sage; avoid neon or pure #000000/#FFFFFF]
- **Cutout Prep (for animated sprites):** Subject centered with generous margin, clean silhouette, solid high-contrast chroma background (or transparent PNG if supported), no cast shadows on the ground plane so code can animate bounce/sway cleanly.
- **Prompt Suffix (append to every generation):** `, in the exact painted style, brush texture, and warm lighting of the reference images, clean silhouette, no text, no watermark`
- **Negative Prompt:** `photorealistic, 3d render, glossy, anime cel-shading, cluttered background, cropped edges`

## Ink lines (ink-and-watercolor themes, like the Bookshop)
- **DO use dark ink outlines** (as on `art-refs/anchor-character.png`): expressive, slightly wobbly dark brown-sepia dip-pen contours around the main silhouette, ears, paws, and facial features, with natural pen-lift breaks.
- **DO NOT use dense interior hatching:** keep fur texture, shading, and tabby stripes driven by loose, translucent watercolor washes (with unpainted warm cream paper highlights), NOT tight dark crosshatching or engraving lines.

## Open points
- Mood is decided per theme, not here. Bookshop: ink lines as above. National park: thin dark outlines, flat faceted colors. Cityscape: its own comic look
- This guide is for new pictures only. Approved pictures stay as they are

## Video inside a scene
- A video placed in a painted scene always gets a filter that blends it into the object and the surroundings it is in (old film on a bedsheet, soft and paler on a billboard, scan lines on an old TV). Never the plain video.
- Brandon sees a mock-up, before and after, and says yes before it is published.
