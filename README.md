# Loldodge

Loldodge’s Cognitive drill splits your attention between tracking moving
targets and reacting to signals.

## Play a session
Choose **30, 45 (default), or 60 seconds** under Session length, then select
**Start session**. Keep the game tab focused.

- **Moving targets:** Aim the pointer at a target and press the letter on it
  (`Q`, `W`, `E`, or `R`). The letters move at different speeds.
- **Signal pads:** Watch the fixed `D` and `F` pads at the bottom left. When
  one lights up red, click it or press its key before the light fades.

The arena shows time remaining, hits, accuracy, and streak. Review your
results when the timer runs out, then start a new session to try again.

## Play on a Mac
1. Double-click the downloaded ZIP in Finder.
2. In the extracted folder, double-click `index.html`. If it opens in an editor,
   Control-click it and choose **Open With → Safari** (or another browser).

The packaged HTML contains the game, styles, and code. You can move it on
its own. You don’t need an internet connection, installer, local server, or
signed application.

## Run from source or make a ZIP
To play from a source checkout, keep `index.html`, `style.css`, and `game.js`
in the same directory and open `index.html` in a browser.

To package it, run this from the repository root with Python 3 (standard
library only):

```sh
python3 scripts/package.py
```

The default output is `dist/loldodge.zip`. To choose another destination:

```sh
python3 scripts/package.py --output "$HOME/Desktop/loldodge.zip"
```

The ZIP contains a standalone `index.html` and a short `READ ME.txt`.
Python is only needed to build the ZIP, not to play.
