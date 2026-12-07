# Lesson file format

A lesson is one JSON file in `lessons/`. The site renders everything from it, so a new lesson needs no code change.

## Run the site

The page loads lessons with `fetch`, so it needs a web server. Opened from disk, the page shows an error. Run this in the project folder, then open `http://localhost:5190/`.

```powershell
python -m http.server 5190
```

Open `http://localhost:5190/`.

## Add a lesson

1. Convert the transcript with the rules below.
2. Save it as `lessons/<id>.json`. The id uses lowercase letters, digits, and hyphens.
3. Add `{ "id": "<id>", "module": "<module>" }` to the array in `lessons/index.json`. The module is `speaking`, `reading`, `writing`, or `listening`. The homepage groups lessons by it, so no code change is needed. The first entry is the default lesson.
4. Open `http://localhost:5190/?lesson=<id>` to check it. The page lists every schema error it finds.

## Schema

All text fields are plain strings. The site renders them with `textContent`, so HTML and Markdown show as typed.

```json
{
  "title": "string, required",
  "part": "string, required. Free text such as \"Part 1\"",
  "worksheet": "string or list of strings, optional. File name of the lesson's worksheet PDF, such as \"worksheet-1.pdf\". A list names several worksheets",
  "chapters": [
    {
      "title": "string, required",
      "summary": "string, optional. One or two sentences that say something the key points do not. Leave it out when it would only repeat them",
      "source": "string, optional. The worksheet section this chapter's worksheet content came from",
      "worksheet": "string, optional. Which worksheet that section is in. Needed only when the lesson has several",
      "keyPoints": ["string, at least one"],
      "sampleAnswers": [
        { "question": "string, optional", "answer": "string, required" }
      ],
      "criteria": [
        { "name": "string", "weight": 25, "summary": "string" }
      ]
    }
  ],
  "drills": [
    {
      "group": "string, optional. Label shown above the question",
      "question": "string, required",
      "source": "string, optional. The worksheet section this drill came from",
      "worksheet": "string, optional. Which worksheet that section is in. Needed only when the lesson has several",
      "sampleAnswer": "string or null, required. Use null when the transcript gives no sample",
      "whatToSay": "string, required. The guidance the teacher gives",
      "seconds": 15,
      "parts": { "answer": "string", "reason": "string" }
    }
  ]
}
```

### Drill types

A drill takes an optional `type`. Without it, or with `"countdown"`, the drill is the timed speaking drill above. The six types below check the answer on screen and need no `sampleAnswer`, `whatToSay`, `seconds`, or `parts`. Practice mode skips them.

| `type` | Fields | Student does |
| --- | --- | --- |
| `true-false` | `question` (the statement), `answer` (`true` or `false`), `explanation` | Presses True or False (keys `T`, `F`) |
| `choice` | `question`, `options` (2 to 4 strings), `answer` (index of the correct option, from 0), `explanation` | Picks one option (keys `A` to `D`) |
| `matching` | `question` (the statement), `options` (2 to 8 strings, such as the names in the box), `answer` (index of the correct option, from 0), `explanation` | Picks the option that matches the statement (keys `A` to `H`). `choice` holds at most 4 options, so use `matching` for a longer list |
| `gap-fill` | `question` (must contain `____`), `answers` (accepted words, the first is shown), `explanation` | Types the missing word and presses Enter. Case and extra spaces are ignored |

| `underline` | `question` (the question and its choices as one string), `keywords` (single words from the question), `explanation` | Clicks the words worth listening for, then presses Enter. It is correct only when the chosen words are exactly the `keywords` |
| `notes` | `question` (the heading of the notes), `lines` (strings that each hold one `____`), `answers` (one list of accepted answers per line, the first is shown), optional `limit` (the word limit, such as `One word and/or a number`), `explanation` | Fills every gap, then presses Enter. It is correct only when every gap is right. Case and extra spaces are ignored |

All six take the optional `group`. After an answer, the screen shows Correct or Incorrect, the right answer, and the `explanation`. Enter or Space moves to the next drill.

```json
{ "type": "true-false", "group": "The test", "question": "The Reading test lasts 1 hour.", "answer": true, "explanation": "The test lasts 1 hour." }
{ "type": "choice", "question": "How many questions do you answer?", "options": ["20", "30", "40"], "answer": 2, "explanation": "You answer 40 questions." }
{ "type": "matching", "question": "Happiness cannot be achieved without action.", "options": ["Aristotle", "Epicurus", "Sonja Lyubomirsky", "Mark Leary", "Andrew Steptow and Michael Marmot"], "answer": 0, "explanation": "Aristotle says happiness requires activity or action." }
{ "type": "gap-fill", "question": "Comprehension means ____.", "answers": ["understanding"], "explanation": "Comprehension means understanding." }
```

### Passages

A reading or listening lesson can show a passage beside a self-checking drill, so the student does not need the original worksheet. Put the text in a top-level `passages` object, then name it in the drill.

```json
{
  "passages": { "tea": "English prefers to speak of tea in terms of being strong rather than powerful." },
  "drills": [
    { "type": "choice", "question": "It is possible but not normal to say powerful tea.", "options": ["True", "False", "Not given"], "answer": 0, "explanation": "...", "passage": "tea" }
  ]
}
```

Each value is a non-empty string. A blank line starts a new paragraph. A drill's `passage` must name a key in `passages`, or the page lists an error. Both fields are optional. On a wide screen the passage shows to the right of the question. On a narrow screen it shows under the question.

### Worksheets

A lesson can draw on a worksheet PDF as well as its transcript. Without a `worksheet`, a lesson works as before and shows no source line.

| Source | Gives |
| --- | --- |
| Transcript | The chapters and key points |
| Worksheet | The sample answers, the exercises, and anything the transcript refers to but does not show |

Rules for anything taken from the worksheet:

- Copy it as written. Never invent it, reword it, or fill a gap from memory. Fix nothing except a plain PDF extraction error, such as a broken line.
- Say where it came from. Set `source` on the chapter or drill to the worksheet section, such as `"Section 2, Exercise 3"` or `"Page 4, Sample answers"`.
- A `source` needs the lesson's `worksheet`. The page lists an error when `source` is set and `worksheet` is not.
- When the lesson has several worksheets, an item with a `source` also sets its own `worksheet` to the file name (or the full value) of the worksheet it came from. The page lists an error when it is missing or names none of the lesson's worksheets.
- If the worksheet does not have the item, leave it out. For a countdown drill, use `sampleAnswer: null`.

The lesson page shows a small italic line under the chapter summary and under the drill question: `From <worksheet file name>, <source>`. With several worksheets it names the one the item's `worksheet` points to. An item with no `source` shows nothing.

#### Several worksheets

Give `worksheet` a list when a lesson teaches more than one worksheet's topics.

```json
"worksheet": ["IELTS-Simon-Worksheets-full/03 Speaking/a.pdf", "IELTS-Simon-Worksheets-full/03 Speaking/b.pdf"],
"credit": [{ "author": "Simon", "source": "IELTS-Simon's video course" }, null]
```

- A string still means one worksheet, so every lesson written before lists existed works unchanged.
- `credit` is then a list of the same length, one entry per worksheet in the same order. Use `null` for a worksheet whose PDF states no credit.
- Each chapter shows only the worksheet its own `worksheet` field names, with that worksheet's credit line. A chapter with no `worksheet` field shows no worksheet panel. The one exception is a lesson with a single worksheet where no chapter sets `worksheet`: it shows the worksheet on every chapter. A PDF loads only when the student opens it.
- Set `worksheet` on every chapter that belongs to a worksheet, even one with no `source`, such as the transcript chapter that teaches the same topic.

### Worksheet panel and credit

A lesson with a `worksheet` shows a Worksheet panel at the bottom of each chapter. The PDF loads only when the student clicks **Open worksheet**. It then shows in the browser's own PDF viewer, with **Open in new tab** and **Download** links. The page uses no outside scripts or libraries.

The page finds the PDF at `worksheets/<Module>/<worksheet>`, a relative path. `<Module>` is the module's label as the homepage shows it, such as `Reading`, so the folder name must match.

When the PDF sits in another folder, such as a collection folder, set `worksheet` to its path from `worksheets/`, with forward slashes: `"IELTS-Simon-Worksheets-full/04 Reading/Reading, lesson 3 - Practice exercise.pdf"`. A value with a slash is read as that path. A value without one is read as a file name in the module folder. The page shows only the last part, the file name, in the panel and in the `From ...` source line.

`credit` is optional. It names who made the worksheet and where it came from, and shows as a short line under the worksheet: `Credit: <author>, <source>`. With a list of worksheets, `credit` is a list too (see Several worksheets).

```json
"credit": { "author": "Simon", "source": "IELTS-Simon's video course" }
```

- Both `author` and `source` are non-empty strings. The lesson must name its `worksheet`, or the page lists an error.
- Fill `credit` only from what the PDF itself states, or from what its file name shows. Never guess a name. If the PDF names no author or source, leave `credit` out.

#### When the PDF is not available

If the PDF is missing, the panel shows the credit line and the note "The worksheet isn't included in the online version." It shows no viewer and no links.

- On a local server (`localhost`, `127.0.0.1`), the page checks for the PDF when the student clicks **Open worksheet**. It reads the folder listing first, so a missing file adds no error to the console. A server with no folder listing gets a request for the file instead.
- On a published site, the page opens the file without a check. Commit every PDF a lesson names, or the viewer shows the server's not-found page.

### Finding the worksheet

Whenever you add a lesson, find its worksheet by content, not by file name.

1. List every PDF under `worksheets/`, searching all subfolders recursively. That includes module folders such as `worksheets/Reading/` and collection folders such as `worksheets/IELTS-Simon-Worksheets-full/`. Do not limit the search to the lesson's own module folder.
2. From each PDF extract only the headings and the first page text. Read nothing else.
3. Compare that text to the lesson's chapter titles, drill questions, and exercises.
4. Judge each PDF on its own. A lesson may use every PDF whose content clearly covers a topic the lesson teaches. A PDF counts only when it matches on specific content, such as a passage title, a task question, or a heading that the lesson also has. Do not use a PDF for a topic the lesson does not teach.
5. Skip a PDF whose match is unclear, or that overlaps the lesson only in part, such as one shared fact or generic advice. Do not guess. Several matching PDFs are no reason to skip, but each one must pass step 4.
6. Read a PDF in full only after it matched. Never read one that did not.
7. Set `worksheet` to the file name or path of one matching PDF, or to a list when several match (see Several worksheets and Worksheet panel and credit). Add the worksheet material under the Worksheets rules above. If no PDF matches, add the lesson without a `worksheet`.
8. In the report, list each PDF used and the content it matched on. List each PDF skipped as unclear or partly overlapping, with the reason.

### Field rules

| Field | Rule |
| --- | --- |
| `chapters` | At least one. The array order is the order on screen. |
| `chapters[].spoiler` | Optional. Set it to `true` on a chapter that gives away drill answers, such as a walk through the worksheet questions. The chapter shows a notice with **Go to drills** and **Show this chapter** instead of its summary and key points, until the student opens it. It has no effect in a lesson with no drills. |
| `chapters[].sampleAnswers` | Required. Use `[]` when the chapter has none. |
| `chapters[].criteria` | Optional. Add it to the chapter that teaches the scoring system. At least one item when present. `weight` is a percentage. The Scoring button and view appear only when a chapter has criteria. |
| `drills` | Required. Use `[]` for no drills. The site hides Drill mode when the array is empty. |
| `drills[].seconds` | Optional. The countdown length in whole seconds, above 0. The default is 20. |
| `drills[].parts` | Optional. Split `sampleAnswer` into an answer and a reason. Practice mode uses only drills that have `parts`. The site hides it when no drill has them. |

## Conversion rules

Use only words and ideas from the transcript. When the lesson has a worksheet, see Worksheets above for what comes from it.

### Remove

- Timestamps such as `0:077 seconds`, `1 minute, 4 seconds`, and `10:2510 minutes, 25 seconds`. Every line begins with a doubled clock value. Delete the whole prefix.
- Chapter header debris. A header like `Chapter 2: Mastering Part 1.17:29)` keeps only the title, `Mastering Part 1`. Drop the chapter number, the trailing duration, and the stray bracket.
- Mid-sentence line breaks. Join every line break that falls inside a sentence into one space.
- Spoken fillers such as `um`, `uh`, and false starts. Fix an obvious caption error when the intended word is clear.

### Build

1. Make one chapter per chapter header. A header that carries a description after a colon, such as `What to expect: You will face 10 to 11 questions...`, gives the chapter its `title` before the colon and its `summary` after it.
2. Write a `summary` only when it adds something the `keyPoints` do not. A summary that restates the key points shows the same text twice, so leave it out.
3. Write `keyPoints` as short statements the teacher can read aloud. Keep at most seven per chapter. Keep the speaker's numbers exact.
4. Copy each answer the speaker says aloud into `sampleAnswers`. Keep the words and fix only fillers. Set `question` when the speaker names it.
5. Make one drill for each question the speaker asks the student, in the order asked. Set `group` to the topic the speaker introduces, such as `Sport`.
6. Set `whatToSay` from the speaker's advice for that question type. When the speaker gives no answer, set `sampleAnswer` to `null`. Never invent a sample.
7. When a sample answer has a clear answer part and a clear reason part, fill `parts`. Split the sample at the reason word. The answer, one space, and the reason must equal the sample.
8. Put the scoring system into `criteria` on the chapter that teaches it. Copy the weights the speaker states.

### Reading lessons

Reading transcripts teach facts and technique, so set `sampleAnswers` to `[]` and follow the other chapter rules. Write drills with the self-checking types. Take every correct answer and number from the transcript. A wrong `choice` option may be invented, but never present it as something the speaker said.

- A number or fact the speaker states becomes a `true-false` or `choice` drill. Make a false statement by negating the speaker's own claim.
- A definition or a sentence the speaker finishes becomes a `gap-fill` drill. Blank one key word. List only words the speaker uses in `answers`.
- Write `explanation` in the speaker's words.

### Listening lessons

Listening transcripts teach technique and facts about the test, so set `sampleAnswers` to `[]` and write only self-checking drills. The listening module uses a fixed set of drill types, so every lesson reuses it.

| Need | Type |
| --- | --- |
| A fact or number about the test | `true-false` or `choice` |
| Which section has which speakers, topic or task | `matching` |
| Which words to listen for in a question | `underline` |
| Completing notes or a form (Section 1, Section 4) | `notes`, or `gap-fill` for one gap |
| A map or diagram gap-fill, a matching task, or a multiple-choice task | `gap-fill`, `matching` or `choice`, with a `passage` |

The project has no audio. Build an exercise that needs a recording as a read-along: put the speaker's words in `passages` and set the drill's `passage`, so the student reads the words in place of hearing them. Take the passage word for word from the worksheet when one matches, or from the transcript. Never write one yourself. A diagram that is not in the project becomes a question about the directions the speaker gives.

### Check

- Search the output for timestamp debris such as `0:07` and `seconds`. Only numbers the speaker says as content, such as `4 to 5 minutes`, may remain.
- Search the output for `um `, `uh `, and `Chapter `. None should remain.
- Open `?lesson=<id>`. Press the right arrow through every chapter. Press the down arrow to switch between key points, sample answers, and scoring. Press `2` for drills and `3` for practice. In a self-checking drill, answer right and wrong once each and confirm both show an explanation.
