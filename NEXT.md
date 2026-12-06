# Resume note

Where the project stands and what to do next.

## State

- Repo: https://github.com/scuba3198/ielts-lessons
- Live site: https://scuba3198.github.io/ielts-lessons/
- Speaking: 6 lessons done. Reading: lessons 01 to 04 are done, one per transcript in `transcripts/Reading/` (introduction, gap fill, true/false/not given, paragraph headings). Writing and listening: none yet.
- The worksheet panel and the `credit` field work. See `lessons/FORMAT.md`.

Check before you start: the brief said three reading lessons were done and the fourth transcript was next. The files show `reading-04-paragraph-headings` already built from `04-Reading-04.txt`. Do not redo it. If you meant a different count, fix this note.

## Next, in order

1. Reading: build lessons from the next reading transcript onward (05 and later). `transcripts/Reading/` has no 05 yet. Worksheets 5 to 9 are in `worksheets/Reading/`.
2. First writing lesson, alone. Take a screenshot to check the page, then unslop its new drill labels.
3. First listening lesson, the same way: alone, screenshot check, unslop the drill labels.
4. After each session, push the new lessons to GitHub.

## Each session

```powershell
python -m http.server 5190
```

After adding a lesson file, add it to `lessons/index.json`, then:

```powershell
git add lessons
git commit -m "feat(lessons): add <lesson name>"
git push
```

`transcripts/` and `shots/` are git-ignored. Keep them local. Commit new worksheet PDFs with their lessons.
