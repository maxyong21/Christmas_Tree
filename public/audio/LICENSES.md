# AURORA audio: sources and licences

All files here were rendered locally for AURORA by `scripts/audio/render_score.py`. No commercial recording,
streaming source or third-party finished track was used.

## Composition

- The score is an original orchestration built on the four-note ostinato of **"Shchedryk"** by Mykola Leontovych
  (1916; the composer died in 1921). The composition is in the public domain in the United States and in countries
  with copyright terms of life + 70 or life + 100 years.
- Peter Wilhousky's English lyrics and arrangement ("Carol of the Bells", 1936) are separate works and are **not** used.
- Harmony, counter-melodies and orchestration were written for this project.

## Recorded samples

| Library | Used for | Licence | Version checked |
|---|---|---|---|
| [VSCO 2: Community Edition](https://github.com/sgossner/VSCO-2-CE), Versilian Studios | Strings, harp, horn, trombone, trumpet, tuba, flute, timpani, glockenspiel | CC0 1.0 Universal (LICENSE file) | commit `4403009` |
| [Versilian Community Sample Library](https://github.com/sgossner/VCSL), Versilian Studios | Tubular bells, cymbals, bell tree, bass drum | CC0 1.0 Universal (LICENSE file and README) | commit `c1ea7bc` |

Checked on 2026-12-15: both LICENSE files, both READMEs, every text note inside the folders used, and the commit history
of those folders (samples added by the library owner; one other contributor only renamed files). No exception to CC0 was
found. Folders described as "as-is" or with less clear origin (`OldTrombone`, `Miscellania Raw`, `VSCO 1 Percussion`)
were not used.

CC0 requires no attribution. VSCO 2's README asks for credit as a courtesy, so:
**Orchestra samples by Versilian Studios / Sam Gossner and Ivy Audio / Simon Dalzell.**

## Files

| File | Made from |
|---|---|
| `music/build.mp3`, `music/main.mp3` | The score and samples above |
| `sfx/sparkle.mp3`, `sfx/chime.mp3` | Bell tree, tubular bells and glockenspiel samples above |
| `sfx/launch.mp3`, `sfx/explosion-1..3.mp3` | Fully synthesized in the script; no recordings |

The reverb is synthesized in the script as well.
