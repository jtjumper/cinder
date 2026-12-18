# Cinder

An orange cat eats cement for health and tunnels a basement. Rebar cannot be chewed. Hecklers, sunlight, potatoes, and spiders get in the way. Eat the cement quota, then take the hatch.

## Browser

```sh
npm install
npm run dev
```

WASD or arrows. Hold into pale cement to chew. On a phone, use the pad.

## Pygame

The same game as a desktop window, on a small frame loop (events, fixed update, draw) in [cinder_pygame](cinder_pygame).

```sh
pip install -r cinder_pygame/requirements.txt
python -m cinder_pygame
```

WASD or arrows. Hold into pale cement to chew. Enter starts, Esc pauses, M mutes. Best score is kept in `~/.cinder-best.json`.

## AppImage

```sh
./build-appimage.sh
```

That writes `Cinder-x86_64.AppImage`. Needs `file` on the machine that builds it (usual on a desktop). Run it with:

```sh
chmod +x Cinder-x86_64.AppImage
./Cinder-x86_64.AppImage
```
