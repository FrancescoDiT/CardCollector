# The app

Next.js, React and PostgreSQL. This folder makes the Docker image: the pages, the server and the daily jobs.

## Commands

You need Node.js 24 or later, Docker, and pnpm: `corepack enable` brings the right version, or the page of pnpm says how to install it.

`pnpm install` first, then `pnpm dev:sample` to see the app at work: with Docker running it starts a database of its own, fills it with 163,000 invented cards the first time (a minute or two), and opens the app on port 3100. `mario`, the administrator, and `anna` sign in with `sample password`.

The app reads `DATABASE_URL` and `DATA_DIR` (the folder of prices, photos and images) from the environment, and stops with a clear message when one is missing.

| Command | What it does |
| --- | --- |
| `pnpm dev:sample` | The app while you write it, with the sample data. `pnpm db:sample --new` makes them again, with prices until today |
| `pnpm dev` | The same with your own `DATABASE_URL` and `DATA_DIR`. The port is 3100, or the one in `PORT` |
| `pnpm db:up` | Only the database for the development, with its migrations. Again after a new one |
| `pnpm build`, `pnpm start` | The same files as in the image: the server and `jobs.js` |
| `pnpm typecheck`, `pnpm lint` | Types and rules of the code |
| `pnpm test` | The tests, or only some: `pnpm test places`. They need `pnpm db:up`, see below |
| `pnpm test:browser` | The tests in a real browser, or only some: `pnpm test:browser login`. They need `pnpm db:up` too, and once `pnpm exec playwright install chromium` |
| `pnpm contracts` | Every contract has a valid example, and the list of the operations is up to date. The list is in `docs`, which is not on GitHub: without that folder the last part fails, and `node --test test/contracts/contracts.test.ts` does the rest |
| `pnpm run list` | Writes that list again, in `docs/backend/03-operations.md`. `OPERATIONS_FILE` gives it another place |
| `pnpm db:types` | Writes `src/server/db-types.ts` from the database of `pnpm db:up`, after a new migration. With `--verify` it only says whether they agree |

## Folders

| Folder | What it has |
| --- | --- |
| `src/app` | Pages, actions and routes. They only call the server and put the blocks together |
| `src/contracts` | What goes in and out of every operation, for the server and for the browser |
| `src/server` | The operations, and the only code that sees the database and the environment |
| `src/jobs` | The programs of every day: `node jobs.js <command>` |
| `src/features/<name>` | The blocks of one part of the app |
| `src/components` | `ui` from shadcn/ui, `bits` from React Bits, `app` and `cards` ours |
| `src/i18n` | The texts, one file for each part and language |
| `src/lib` | What works in the browser too |

## The daily jobs

`node jobs.js schedule` is the service `jobs` of `compose.yaml`: every five minutes it does what is due, one part after the other. The parts are in `src/jobs/parts.ts`, their order and the rule of when each one is due in `src/jobs/due.ts`. On the server the other commands are given with `docker compose exec jobs node jobs.js <command>`.

| Command | What it does |
| --- | --- |
| `now` | What is due, at once, also what failed a moment ago |
| `run <part>` | That part, due or not: `run sets scryfall`, `run cleanup` |
| `import <source>` | What only a person starts, once |
| `match <list or save>` | Links a set of Yu-Gi-Oh! to its prices, see below |
| `status` | When each part worked the last time, the free space, and what does not work |

They end with 0 when all is right, 1 when something failed, 2 for a wrong command and 3 when another program is working. What a part did is one line in the log and one row in `ingest.sync_run`.

The first import of each catalogue is started by hand, and turns its daily part on when it has ended well. One at a time, because only one program works:

```bash
docker compose exec jobs node jobs.js run sets ygoprodeck
docker compose exec jobs node jobs.js import ygojson          # the Italian codes and the editions of Yu-Gi-Oh!, once and after the line above
docker compose exec jobs node jobs.js run sets scryfall
docker compose exec jobs node jobs.js run sets mtgjson        # the Italian names of the sets of Magic
docker compose exec jobs node jobs.js now                     # the prices of Magic, which would wait for the last line
docker compose exec -d jobs node jobs.js run sets tcgdex      # five hours, so it does not need the terminal. `status` says when it has ended
```

From then on the same part looks for new sets every day, and reads the cards only when they are due:

- **Yu-Gi-Oh!**: everything when the version of YGOPRODeck has changed, and once more after two days, because their answers can be old. Otherwise one request.
- **Pokémon**: the sets that are new, have another number of cards or have got an Italian name, those of the last six weeks, and a thirtieth of the others.
- **Magic**: the list of the sets and the merged cards every day, the file with every card once a week and when a set is out.

## The prices of Yu-Gi-Oh!

The prices of Magic and Pokémon arrive by themselves, the day after the first import at the latest. A Yu-Gi-Oh! card has none until a person has linked its set, because Cardmarket says neither the code nor the rarity of its products. `<set>` is its English name between quotes, `"The Grand Creators"`, or the number in the address of its page, and `<expansion>` a number of Cardmarket.

1. `docker compose exec jobs node jobs.js match list <set>` prints the expansions that have the most cards of the set.
2. `docker compose exec -T jobs node jobs.js match list <set> <expansion> > match.csv` writes the products that it cannot link alone, with a row for each printing that they can be. In a spreadsheet, put an `x` under `choice` in the row of the right one. Two pictures with the same code and rarity need two different words under `art_key`.
3. `docker compose exec -T jobs node jobs.js match save <set> <expansion> < match.csv` links those, and the cards with one printing. A wrong row is named, and then nothing is saved. The same steps correct a link.

## A forgotten password

Two commands of the same program work on an open account. They run in the container of the app, because the role of the jobs cannot read the passwords, and they ask what they need on the terminal: `docker compose exec app node jobs.js <command>`.

- `password` gives a new password, takes the wait away and signs out every browser of that person.
- `unblock` only takes the wait away, for who remembers the password.

## The catalogue of Pokémon

`node jobs.js run sets tcgdex` reads it from TCGdex, which gives one card at a time: 36,500 requests, two in a second, so the first import takes about five hours. The pace is `PER_SECOND` in `src/jobs/catalogue/pokemon/tcgdex.ts`. With 4 it takes two and a half hours, with 1 ten.

- It can be stopped. The same command goes on from the sets that are missing, and `sets_read` in the rows `cards` of `ingest.sync_run` says which ones are done.
- With ten sets or fewer that cannot be read the first import is over: its row is `partial` and names them, and the daily part asks for them again every day. With more it is `failed`, and the command has to be given again.
- `node jobs.js run sets tcgdex base1 me06` reads only those sets, by their id at TCGdex, also on a day when they are not due. During the first import its row ends as `failed` with "only these sets were asked for", and the command without names reads the others.
- After the first import a day has about 1,500 requests, a quarter of an hour. Which sets are read is in `src/jobs/catalogue/pokemon/due.ts`.

## The pictures of the cards

The app copies each picture from its source once, checks it, makes its sizes and keeps them in `DATA_DIR/images`. Nothing is lost when that folder is emptied: the pictures come back by themselves. The code is in `src/server/images`.

- The pictures of the owned cards are copied in the background, one in a second, by `fillPictures()` of `fill.ts`. An operation that adds copies calls it after its commit, without waiting. The others are copied when somebody looks at them.
- The background stands still when the disk has less than 10% free, and the log says `noSpace`.
- A screen shows a card with `CardArt`, and an expansion with `SetMark` or `SetLogo`, from `src/components/cards`. Never with an `img` of its own: these ask for three pictures at a time, so the rest of the page is not kept waiting.

## The photos of the copies

A photo belongs to a kind of copy, and only its owner sees it. The large files are in `DATA_DIR/photos`, the small ones in `small`, and the deleted ones wait in `deleted/<day>` until nobody can take the deletion back any more. The code is in `src/server/photos`.

- **A file can be without a row for a while, a row is never without its file.** So a new photo takes its name as the last thing before the commit, and a deleted one moves after it. What a stop leaves behind goes away with the daily job (`src/jobs/cleanup.ts`).
- The app never makes `photos` and `photos/small`, and does not start without them. Without its volume a photo would be inside the container, and the next update would lose it.
- What is saved is always a new JPEG, so the position and the telephone are not in it. sharp does not open the HEIC photos of an iPhone: `heic-decode` does, in a thread of its own. A file of two kilobytes can ask for hundreds of megabytes, so that thread has a limit for its memory, and photos of any kind are opened one at a time. The version of the decoder is written in `public/licences/notice.txt` too, see below.

## The files that come in and go out

A list from a file waits in a draft, two tables of its own, and enters the binder only with the yes, as one import. The code is in `src/server/imports`: `text.ts` and `columns.ts` read the table, `values.ts` the cells, `match.ts` finds the cards, `confirm.ts` brings the copies in and takes them back.

- A title of a column that the app does not know goes in `columns.ts`, another word for a language, a condition or a finish in `words.ts`. The words of the app are there already, in both languages.
- The rows of a file ask the catalogue together, with seven queries at most. Nothing may ask it once for each row.
- `src/server/exports` writes the two files while it reads them, so a long one is never in memory. Each download keeps a connection, so there is one at a time for each person and three in all.
- A new table of `portfolio` goes in `SECTIONS` of `everything-file.ts`, or in `LEFT_OUT` with the reason. A test finds the one that is in neither.
- The titles of the file for a spreadsheet are in `i18n/<language>/export-file.ts`, and the import has to know them: a test reads the file back in both languages.

## The deleted users

The administrator opens a deleted account, gives it back or erases it. It is the only place where a person reads the rows of another one. The code is in `src/server/deleted-users`.

- `deletedAccount`, in `src/server/subject.ts`, is the only way to a subject who is not signed in, and answers null when who asks is not the administrator or the account is open. The lint keeps it inside this folder.
- A new reading about one account is made with `about`, never with `defineReading`: there the subject is the administrator, and a forgotten check would show their binder.
- The panel asks the other domains for cards, collections, custom sets and movements, so a name or a price is the same as on the normal pages.
- Each page is one block, and its placeholder does not name the panel, because for everybody else the address does not exist. Nothing is drawn again after a reactivation or an erasure: `useLeave`, in `src/features/deleted-users`, goes to the list.
- An erasure deletes the row of the user, and the database the rest. The files of the photos go after the commit: one that the disk keeps is only a line in the log, and the daily job looks for it again (`src/jobs/cleanup.ts`).

## The list of the cards

`/cards` is in `src/features/cards`. What the person chooses lives in `useCardList`, which starts from the address, and the address follows it a moment later.

- A block reads the choices with `useScreen()` and changes them with `change` and `filter`. `filter` gets the filters of that moment, so two quick presses are both counted.
- An address that the list did not write itself is another list: another game, Back, a link. The choices start again from it.
- `useLastList()`, in `src/lib/last-list.ts`, is the address of the list as the person left it, with the game chosen now. Every link that goes back to the cards uses it.
- A new filter goes in the contract (`src/contracts/cards.ts`), in `labels.tsx`, which gives its words and its mark, and in `useSections` of `filter-options.tsx`, which makes its choices.

## The binder

`Binder`, in `src/components/binder/binder.tsx`, draws the pages of nine pockets, turns them and moves the cards. The list of the cards and the collections use the same one.

- `pocketsOf(answer, shown)` turns an answer of `cards.binder` or `collections.binder` into its pockets: null is an empty one, undefined one of a page that nobody has read yet, which shows a placeholder.
- `page` starts from 1. When `onPage` gives another one the screen asks for eight pages from `startFor(page)`, and the pages that a turn brings are already there.
- Without `onMove`, `onAdd`, `onFill` and `onTakeOut` the pages can only be turned. When the cards can be moved the pockets are the ones of `useMoves`, and `onHold` calls its `hold`.
- `BinderBones`, in `cover.tsx`, is the binder before the first answer.

## The overview and the analytics

`/` is in `src/features/home`, and `/analytics` in `src/features/analytics`. In both `layout.tsx` has the order of the page once, for the blocks and for their placeholders.

- The first answer decides what the page is: `overview.binder` between the overview and the first steps, `analytics.headline` between the panels and the reasons why there is nothing to show. The others are asked for at the same moment and never wait for it.
- A new first step has its line in `OTHERS` of `first-steps.tsx`. A panel that links to a page of its own uses `ViewAll`.
- The charts are in `src/components/charts`: `ChartPanel` gives each one its table, and a chart without its table does not enter. `ValueChart` leaves a gap where a day has no value, and `null` is never written as zero.
- `PriceNotice` of `src/features/notices` is the line of a price that was reached. Opening it marks it as read.

## The sets and the notices

`/sets` and `/sets/<id>` are in `src/features/sets`, the bell of the header is in `src/features/notices`.

- A set has places, one for a number, a card or a version, and `Counted` says which. The words around the numbers follow the answer and not the button (`useAsAnswered`), so for a moment they cannot disagree.
- `CompletionStats` and `Checklist` do not know that they are in the page of a set: they get their contract and their question, so other lists of owned and missing cards can use them.
- `useRelease(day)`, in `src/components/cards/use-release.ts`, says if a set is out, if it is new and how many days are left, for the list and for the bell.
- A line of the bell is a `NoticeLine`, and who opens one calls `useReadLines`: the bell asks its number again, on any page. It also asks when the window comes back in front, so two devices agree.
- The problems of the server are asked for only by an administrator. Each one has its sentence, and the command to run, in `problems.tsx`.
- `/api/calendar/<code>` answers without a session, because a calendar program has none. The code is the secret: replacing it, removing it or deleting the account closes the old address.

## The custom sets

`src/features/custom-sets` is the window that makes a set or changes one. The panel in `/sets` and the page `/sets/custom/<id>` are in `src/features/sets`, beside those of an expansion.

- `CustomSetWindow` is opened with `from`: nothing, the cards of a collection, or a set to change. It reads `customSets.draft` once and works on its own list, so what happens behind it changes nothing. Its two actions are `setDoors`, in `src/app/(app)/sets/custom/doors.ts`.
- `useCardList` has the chosen cards and the lists before them, for the undo of the window. The undo of what is saved is another one: `sayOfSet` keeps one message for each set, because only the last change of a set can be taken back.
- `useReorder` moves a card with the mouse, a finger or the keyboard, and `useGlide` moves the others. Both look for the cells by their `data-card`.
- The places of a custom set say the whole code, because its cards come from many expansions: `counted` is `chosen` in the list, and `mixed` in the pockets of the binder.

## The search of everything

`src/features/search` is the button of the header and its panel, which Command K, Control K and the slash open too. Cards, sets, custom sets and collections come from `catalogue.everything`, already in order. Saved filters, pages and actions are found in the browser.

- A page is there as soon as it has its line in `components/app/pages.ts`. With `administrator` only that person finds it. The words of `search.alsoFound` find it beside its name, and nobody reads them.
- An action that can be done from anywhere is a row in `actions.tsx`. Pages and actions are found with the words of both languages.
- Enter opens only a result of the words in the field, so it can wait for their answer. It also counts as a press for the page behind, which then writes its address before another one opens (`useAddress`).
- The last things opened are in the browser, for each person, only as a kind and a number. `catalogue.opened` says what they are now.

## Tests

Each file of `test/server` and `test/jobs` has its own copy of a database, which goes away at the end, so a test can write what it wants and more people can run them together. The database server is the one of `pnpm db:up`, or the one in `DATABASE_URL`, with its owner.

- The copy has a small invented catalogue (`test/database/small.ts`) and three people with something in every table (`test/database/people.ts`): mario, the administrator, anna, and gone, whose account is deleted. A file called `<name>.large.test.ts` has 163,000 cards instead (`test/seed.sql`).
- The large files measure how long the app takes, so they run after all the others, one at a time. `quick`, `quickAndBack` and `once` of `test/server/times.ts` do the measure and compare it with its limit, which is for a fast computer: `SLOWER=4 pnpm test` multiplies all the limits by 4, and `TIMES=1` writes a table of the measures at the end. The checks before a release use both.
- `test/server/cards.ts` finds a card by its code, `version("LOB-005", "first")`, and adds the ones that only one test needs. `help.ts` has the people and what the browser sends, `tables.ts` everything that the database has about a person, to compare it before and after.
- A new operation needs its data in `test/server/every/<domain>.ts`. Then `every-operation.test.ts` tries what is true for all of them: the answer is as in the contract, the undo brings everything back, and nobody reaches the things of somebody else.

`test/browser` has the tests in a real browser, `<screen>.spec.ts`. They open the production build, made again only when a file of the app has changed, in a folder outside this one. Every test has its own server on its own copy of the same small catalogue and people, so it can change everything.

- The app is open on plain `http://` with a number, as at home, and not on `localhost`: there a browser takes away what works only with HTTPS.
- `app.line` stands between the browser and the server, and loses the answers of the changes when a test says so. `signedIn` signs in without the login, `app.sql` reads and changes the database, `byHand` sends what no button sends, and `accessible` runs axe.
- `links.spec.ts` opens every page and follows every link, so a link to a page that is not there any more is found. A page that no link reaches needs its address in `VIEWS`.
- `pages.spec.ts` opens every page in light and dark, on a computer and on a phone, with the values hidden, and with a database that answers late: there nothing may move, and no "0" may be said before it is known. A new page needs its address in `PAGES`.
- After every test no password can be in the log of the server, in an address or in what the browser keeps.
- The server cannot reach the sources, so the cards show the front that the app draws.
- A test that fails leaves a picture and a trace in `test-results`, in a folder for each run, and the report says how to open them. `SLOWER` gives more time to these tests too.

## The licences of others

Everybody can download the image, so `public/licences` goes in it with the licences of what is inside. `notice.txt` says what each file is.

- `packages.txt` has the ones of all the packages. `pnpm build` writes it (`scripts/licences.ts`), and it is not in Git.
- What is copied by hand, as a component, a font or a program that is not a package, needs its licence in a file here and some lines in `notice.txt`.

## Rules that the lint checks

They are in `eslint.rules.mjs`, with an example of each one in `test/lint.test.ts`.

- A feature sees another one only through its public files: `index.ts` for what works in the browser too, `server.ts` for the blocks that the server draws. In one file, a component of the browser would load both.
- An action is made by `action` or `guestAction`, and a route by `serve` or `readRoute`: they check who is asking.
- Only `src/server/deleted-users` makes a subject for another person.
- The app is opened on a plain `http://` address too, where the browser has no clipboard, camera or `crypto.randomUUID`: `src/lib` has functions that work there.

## How to build a page

`src/app/(app)/settings` with `src/features/settings` is an example of everything below. The frame, the navigation, the background and the windows for an ended session and an updated app are already around it (`src/app/(app)/layout.tsx`).

1. **The page** is `src/app/(app)/<name>/page.tsx`: `Page` and `PageHeader` of `components/app/panel.tsx`, and then the blocks. It waits for nothing. Its line in `components/app/pages.ts` puts it in all the navigations and in the search of everything, and its name is in `common.nav`.
2. **A block of the server** is an async function in `features/<name>`, exported by `server.ts`. It reads with `await pageData((viewer) => list(viewer, { game }))` and gives the answer to a component. In the page it is `<Later block={List({ game })} fallback={<ListBones />} />`: the placeholder, the dimmed old content and the error with its button come from there. The shapes for a placeholder as large as the block are in `components/app/bones.tsx`. There is no `loading.tsx`.
3. **A component of the browser** takes the settings, the day and the person from `useFrame()`. It sends a change with `useSender(action)`, given by the page as a property, and never calls an action by itself. It reads by itself with `useLive`. `useOnce` is around everything that a person can press twice.
4. **The game** is in the address: `gameIn(await searchParams)` in a page, `useGame()` in the browser. A link is always `AppLink`, which carries it, and `withGame` does the same for `router.push`.
5. **Texts** are never in a component, see below. A name of the catalogue is `<Name of={name} />`, which also says its language to a screen reader.
6. **Amounts** are written only in the browser, with `Amount`, `Price` and the others of `components/app/amount.tsx`, or with `useMoney()` in a chart: this is how "hide the values" covers them. A page with amounts has one `PricesNote`. While the values are hidden an amount cannot be written, and `ShowValues` takes the place of its field. Numbers and days are in `useFormat()`, or `await getFormat()` on the server. A moment is `MomentText`.
7. **Windows and forms**: `Window` with a `Form` inside, which has `TextField`, `PasswordField` and `WindowFoot`. The form is sent once, puts the sentence of a refusal under the field that `at` names, and keeps what was written. `Question` asks before something that has no undo.
8. **Messages**: `sayWithUndo(text, changeId)` after a change that can be taken back, `sayRefused(error)` when the control has no place for the sentence. `copyArrived`, in `components/app/copy-arrived.ts`, copies a text that the server has just given, also where the browser wants a second press. The sentences of all the refusals are in `i18n/<language>/errors.ts`, and a new code without one does not compile.
9. **Cards**: `CardSearch`, in `components/cards/card-search.tsx`, is the search that picks a card, wherever a page asks for one. `CodeLine` and `CopyLine` write the code of a card and what a copy is, `CardLink` goes to the page of a card. The fields that a form of copies needs, `FormField`, `PickOne`, `Stepper` and `MoneyInput`, are in `components/app/fields.tsx`.
10. **Choices and long lists**: what is chosen in a page is in its address (`lib/address-choice.ts`). `useAskedChoice` is for a choice that the server needs, `changeAddress` for one that the browser shows by itself. A list draws its first page with its block, and `NextPages` and `MorePages` of `components/app/next-pages.tsx` add the others. With `byItself` the next page comes when the end of the list is near.
11. **Wishes and price alerts** of a card, on any page: `WishHeart`, `AlertButton` and `useWishes` of `features/wishlist`, with the actions of `src/app/(app)/wishlist/doors.ts`.
12. **Places, focus and large files**: `PlacePicker` of `features/places` chooses where something is kept, and makes a new place without leaving. `BackLink` leads to a list as it was left. `useKeptFocus` gives the focus to the block when the row that had it goes away. A field of a `Window` has no `autoFocus`: on closing, the focus would not go back to the button that opened it. `sendLargeFile` of `lib/calls.ts` sends a file with its progress, and the same `uploadId` makes a second try safe.

What goes in the header, as the search and the bell, has its place in `Tools` of `components/app/shell.tsx`. A new section of the settings is a line in `SECTIONS` of `features/settings/sections.tsx`.

## Texts

A text is in `src/i18n/en/<part>.ts` and in `src/i18n/it/<part>.ts`. A key that is missing in one of the two, or a value that is not given, stops `pnpm typecheck`.

- In a page or in another component of the server: `const t = await getT("common")`.
- In a component of the browser: `const t = useT("common")`.
- Everywhere else, when the language is known: `textsIn(language, "common")`.
