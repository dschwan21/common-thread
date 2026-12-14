# Common Thread, the Claude version

A smaller take on Common Thread, built on the `claude-version` branch. The v1 app in `apps/web` and everything else in the repo is untouched.

## The idea in one breath

Your **hub** is your home page: who you are, in your own words, and a set of doors.
Each door is a **rabbit hole**: one question you went down, with the sources that answer it. A rabbit hole can hold more rabbit holes inside it, as deep as you like (Econ policies → Tariffs → Steel tariffs of 2002), each with its own sources and notes.
Inside a rabbit hole is a **path**: the sources in the order you'd want someone to read them, with your notes sitting between them. A stranger can read it top to bottom and then walk back to the hub to pick another door.

## What it does

- A hub page with your name, a short intro, a "Start here" rabbit hole and a door for every other one.
- A reading path for each rabbit hole: numbered source sheets with the exact quote, who said it, where and when, a link to the original, and optional surrounding text. Your notes appear in your color between them.
- Rabbit holes inside rabbit holes: a parent shows doors to the ones inside it above its own path, every page has breadcrumbs back up the chain, and the back button goes up one level.
- A progress bar while reading, and "Where to next" doors at the end.
- Plain keyword search across one hub, at every depth, that marks the words it matched.
- Edit mode (`?edit=1`, or the Edit button): add, edit, reorder and remove rabbit holes, sources and notes. Inside a rabbit hole, "Add a rabbit hole inside this one" starts a deeper one. A rabbit hole that still has others inside it can't be deleted until they're removed. Add a source or a note at any point in the path.

## What it deliberately leaves out

No graph or map view, audio, transcription, timelines, word diffing, replies, billing or accounts. The app never writes text for you: every quote is pasted by the author, and a source needs a quote plus at least one of title, who, where or link. Search only matches words that are really there.

## Run it

```bash
npm install
npm run dev:hub          # http://localhost:3100
```

Data lives in `apps/hub/.data/store.json` (set `HUB_DATA_FILE` to move it). Stores saved before nesting existed load as they are. On first run it is seeded with an example hub at `/claude`, built from real, linked primary sources (JFK and the Moon, Eisenhower's farewell, Darwin and Wallace). The notes in that example are Claude's own.

## Checks

```bash
npm test -w @common-thread/hub        # unit tests for the data rules and search
npm run build -w @common-thread/hub
npm run start -w @common-thread/hub &  # then:
npm run smoke:hub                      # builds a fresh hub through the API and reads the pages back
```
