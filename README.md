# IELTS lessons

A small static site of IELTS class lessons for a teacher to run on a screen. Each lesson has chapters, drills and, for speaking, timed practice. It has no build step and no outside scripts.

Live site: https://scuba3198.github.io/ielts-lessons/

## Folder layout

```
index.html        Homepage: the four modules and their lessons
lesson.html       Lesson page, opened as lesson.html?lesson=<id>
app.js            Lesson page logic and the lesson file checks
home.js           Homepage logic
modules.js        The four modules: speaking, reading, writing, listening
style.css         Shared styles
home.css          Homepage styles
fonts/            Self-hosted fonts
lessons/          One JSON file per lesson, plus index.json and FORMAT.md
transcripts/      Source transcripts (local only, not published)
worksheets/       Worksheet PDFs, by module (local only, not published)
```

Every path in the site is relative, so it works from a subpath such as `/ielts-lessons/`.

## Run it locally

The pages load lessons with `fetch`, so open them through a web server, not from disk.

```powershell
python -m http.server 5190
```

Then open http://localhost:5190/.

## Add a lesson

1. Write `lessons/<id>.json` as `lessons/FORMAT.md` describes. The id uses lowercase letters, digits and hyphens.
2. Add `{ "id": "<id>", "module": "<module>" }` to `lessons/index.json`. The module is one of `speaking`, `reading`, `writing`, `listening`.
3. Reload the page. A problem in the file is listed on the lesson page.
4. Commit and push. GitHub Pages republishes from `main`.

`lessons/FORMAT.md` also covers the optional `worksheet` and `credit` fields. Worksheet PDFs show in the lesson page only on a local server. The published site shows the credit line and a note that the worksheet is not included.
