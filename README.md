# Portfolio

Personal site of Muhammad Sufyan, senior full stack engineer.

**Live:** https://sufyan-97.github.io/

Plain HTML, CSS and JavaScript. No build step, no frameworks, no trackers, and the fonts are served from this repository.

## The dot field

The background is one fixed canvas (`assets/js/field.js`). It holds a grid of faint dots and a few thousand "packets". A packet only ever moves along one axis at a time, like a trace on a circuit board. Packets are recruited from the grid to spell any element marked with `data-field`: the name at the top, the section numerals and the closing line. Moving the pointer over a word opens a square window in it.

The real text stays in the page for screen readers and search engines. With reduced motion switched on, or without JavaScript, the canvas is skipped and the text is shown normally.

## Run it locally

Any static file server works:

```bash
npx serve .
```

## Layout

| Path | What it is |
|------|------------|
| `index.html` | All content |
| `assets/css/style.css` | Styles. Three colours: background, ink and one signal colour |
| `assets/js/field.js` | The dot field |
| `assets/js/main.js` | Reviews, ticker, reveals, counters, architecture diagrams, cursor frame |
| `assets/fonts/` | Bricolage Grotesque and JetBrains Mono (SIL Open Font License) |

## Reviews

The "What clients say" section is drawn from the JSON list in `index.html` (`<script id="reviews-data">`). While the list is empty, the section and its nav link stay hidden.

Add real reviews only, with the person's permission: a LinkedIn recommendation, a platform review or a line from a client email.

```json
[
  {
    "quote": "What they wrote.",
    "name": "Full name",
    "role": "Role, Company",
    "rating": 5,
    "source": "LinkedIn",
    "url": "https://..."
  }
]
```

`rating` (1 to 5), `source` and `url` are optional. The average shown beside the heading is worked out from the entries that carry a rating.
