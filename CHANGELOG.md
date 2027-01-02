# Changelog

All notable changes to this project are documented in this file.

## Unreleased

### Recipes and cooked dishes in photo questions

- The AI question about a photo offers recipes another person opened to you and cooked dishes from your fridge and the ones you share, next to your own recipes: when recognizing a photo, recognizing again and correcting in words
- **What goes to AI changed.** Names of recipes and cooked dishes open to a person may go to that person's AI provider with their food photo; no names of people, ingredients or amounts. Hidden recipes and dishes their author cooked by them stay out, and so does everything after the access is closed. The consent and the sheets that open recipes or a fridge say so
- Each option says whose it is: «My recipe», «Author: Anna» or «From cooked · yesterday» with the fridge. Another person's recipe is logged without a link, so the author does not see it was eaten; a dish from cooked is subtracted from the leftovers for everyone
- «From cooked» can be switched off for a portion whose recipe you do not see: its numbers stay

### Splitting food

- «Remove» in the list of shares of a meal: a row that was accepted, declined or taken back can go, on all your devices. If the part you gave is not back yet, the app asks whether to take it back first
- «Split» on food you shared before asks first when the part you gave was not accepted and is not back: take it back and split the whole, or split only what is left
- «Restore the whole» is now «Take back what I gave»: it returns only the part you gave
- A shared meal recognized again from its photo is the whole meal, so taking back is no longer offered for it, even after it is split again: the part you gave was counted twice
- A meal you accepted from another person says who it came from: at the top of the meal and as «From: …» in the day list. Meals accepted before this version have it where the link to the offer was kept
- «Split» of a meal you accepted is in its «⋯» menu, and the person who shared it with you is not in the list of who to split it with

### Editing a saved meal

- A saved meal with nothing to save has «Done» at the bottom, which only closes it. «Save» and «Cancel» come with the first edit and go when everything is as it was. After «Split» it is «Done» too: the share is stored already
- Text typed in «What should I fix?» and not sent is no longer lost silently: closing a saved meal, going to another screen or to the camera asks whether to send it first

### Day totals

- Protein, fat and carbs on «Today» and in the diary can be tapped: a sheet shows which dishes and drinks they came from, in grams and as a share of the day
- After a dish or a drink opened from that list, or from «Top sources» of a micronutrient, you are back in the same list
- «Top sources» of a micronutrient says which dish a part belongs to

### Drinks

- A photo of drinks alone stays with them: it is in «Water» and in the «Drinks» group instead of the illustration, and opens full screen from the entry, offline too. Several drinks of one photo share it, and it goes with the last of them. «Keep photos» covers these photos as well
- The assistant (MCP) sees the protein, fat and carbs of each drink of the day, not only its kcal

### Fixed

- A photo no longer closes a screen with unsaved changes: in a recipe, the profile or a meal the app asks before the camera, the gallery, a dropped or pasted photo, a reminder or an app link. «Save and leave» saves and goes on to the photo, «Stay» sends nothing
- «Save and leave» in a recipe says why it cannot save: no connection, or a photo that is still uploading
- Your recipe picked while checking a photo is taken from the dish you cooked, when there is one: what is left goes down. «From cooked» under the dish shows how much is used and left, and turns it off; in saved entries it can be turned on
- Half servings of cooked dishes are shown as «5.5», not rounded to «6»
- Food search puts the usual food first: «eggs» starts with a chicken egg, not a duck one, «potato» with raw potatoes, «flour», «rice», «bread» and «corn» with the plain product
- «Model comparison»: a model that passed nothing is no longer marked «best»
- Android: Back in a window opened over a sheet closes only that window, so unsaved changes in the sheet stay
- An open app shows by itself what another person changed: recipes and a fridge opened or closed, a part of a dish sent to you. Before, it had to be hidden and opened again
- «The shared fridge is closed» goes by itself when the same person opens the fridge again. With copied food in it, it stays until «Got it»

## 0.9.1 — 2026-12-30

Dishes with parts, splitting food with people on the same server, a shared fridge and recipes, recipe checks against dietary restrictions, a body fat goal and a steadier calorie target.

### Dishes with parts

- Food on one plate is one dish with parts: a photo gives one row with its name, weight and calories, and a tap opens the parts. Change the weight of the whole dish or of one part, rename it, delete it or split it into separate dishes; it works offline too. Questions, «May contain» and «as last time» work for the whole dish, and Today, reports and meal ideas name the dish instead of its parts. Meals already saved stay as they are
- «Refine» and «Recognize again» understand a dish with parts: «it is one dish, 470 g in total» puts rows together, «the egg is separate» takes one out
- «Split» works for a whole dish with parts or for one part: the other person gets the dish with its parts, and «Restore the whole» brings it back
- Export and import keep a dish with parts: `partOf` in JSON and a new last column `part_of` in CSV. A CSV import leaves the parts as separate rows, a JSON import puts the dish back together
- API, webhooks and the assistant (MCP): a meal item has `partOf` with the id and the name of its dish, and the assistant can log a dish with parts, put one together or take it apart

### People and splitting

- People in Settings: connect with someone on the same server by a one-time link or code, choose whether to share dishes with them, and remove the connection
- «Split» a saved meal or one dish and keep only your share, or send the other part to someone you are connected with: they get a card on Today to accept or decline it, and you can take the offer back or restore the whole. Imported meals can be split too
- Change your name in Settings

### Shared fridge

- «Fridge» in People: run one fridge with someone you are connected with. Before it is shared, the app says what they can do and that leftovers hint at how much you ate. When sharing ends, both see beforehand what each keeps: the owner the whole fridge, the other person a copy of what they added
- Cooked dishes of a shared fridge are shared too: they show on Today, in Kitchen and when adding a dish, with who cooked them, and a serving logged by anyone reduces what is left for everyone. «Keep leftovers» puts the dish into the chosen fridge and says who will see it; for a hidden recipe it stays off until you decide
- «Move mine here» in a fridge shared with you moves all your items and recent cooked dishes there at once, with «Undo»; when two people share their fridges with each other, a hint suggests keeping one
- «Move mine here» in someone else’s fridge says who else uses yours and will no longer see what you move
- An item or leftovers changed by someone else while you edit them: choose the new value or yours, or go back to editing
- «Use up ingredients» checks the fridge again before it uses anything up: a removed item is skipped, one in another unit waits for its amount, and the result names each item that came out otherwise. It warns when the same recipe was used up in the last 3 hours, and «Cooking, last 7 days» lists what was used up
- Meal ideas «From fridge» use the fridge chosen in Kitchen, a shared one too: «What to eat?» says whose it is and lets you switch there. Switching sends nothing by itself, «Update ideas» does
- Recipe editor: «+ Ingredient» offers what is in the fridge chosen in Kitchen, a shared one too, and says whose it is when there is more than one

### Shared recipes and recipe checks

- Recipes others opened to you are in Kitchen, with the author's name and a filter by person; open one and log a serving, offline too. Only the author can change a recipe, and it leaves your device when the access is closed
- Recipes others opened to you: cook by them step by step, use up ingredients and keep leftovers, with the cooked weight counted for that cooking only; «Save to my recipes» makes your own copy that you can edit. «Hide from others» in the menu of your recipe keeps it out of what you share, and a cooked dish opens the recipe it was made by, when it is open to you
- «Check against my restrictions» on a recipe: AI names the ingredients that may conflict with them and the ones it cannot judge. Only ingredient names and your restrictions are sent. A recipe of another person can be checked only if its author allows it

### Goals and weight

- Body fat goal: a target percentage next to the target weight in the profile and the goal chat, a check that the two agree with your lean mass, and progress on the Body fat tab
- The goal chat asks before it sends body fat and lean mass to an AI provider: in the first consent, or once on its own when the provider is already allowed; «Continue without it» keeps the chat working
- The goal chat opens again after a temporary AI failure or a used-up AI limit; only a wrong key or a missing model closes it
- The goal chat no longer asks again for a target weight or a date you answered «I don't know» to
- Profile: with «Set my own goal» on, the goal card names the field that is wrong — protein, fat or carbs, not always kcal
- Actual expenditure and the pace of your weight use up to 42 days and a method that one jump of water weight hardly moves. When a lower target is not certain yet, the app keeps the current one and says why
- No new target is offered while «Goal reached» waits for your answer
- Low, normal and high scales for weight, BMI and body fat
- The weight change in the weekly check-in and the report always matches the start and end of the trend shown next to it

### Activity, weekly check-in and reports

- Period report: active calories in «Details», among the reasons your weight moved and in what to improve, with one step when there was less movement; «Activity» in «Data in the report» turns it off, and sharing without personal details leaves it out
- Active calories go to the AI provider only if you allow it: «Include activity?» asks once before a report, and the answer can be changed in Settings → Reports and Settings → AI. Every existing consent starts as «not asked»
- Weekly check-in: average active calories for the week, how they compare with your usual level, and one step when there was less movement; works offline and without AI
- Burned calories: the mobile app also sends the days you did not open it, up to 30, and the server knows which days are complete; the export has it as `final`
- Period report: calories and macros of drinks count in the average, the day marks and everything built on them, as on the Week screen, and «By meal» has a row for drinks. A saved report with such drinks in its period is marked «Diary changed»; create it again to get the new numbers. Days without meals say «no food entries» instead of «no data»
- Weekly check-in: the AI explanation gets the calories of your drinks as one number, so the week's average and the meals add up for it. What you drank and when is not sent
- The AI consent for reports no longer says that meal times are not sent: they always were, the advice relies on them
- Period report: on a phone, a link about calories no longer hides the «Calories» heading under the top bar in older versions of Chrome
- Period report: today does not count as a finished day in the warnings about low intake, gaps in the diary and the comparison with the weight
- Period report: a cause of the weight change is worded as a guess in the main takeaway too, and the draft follows the «Body composition» switch
- Weekly check-in: the AI explanation appears on a new device without opening another screen first

### Recognition, drinks and vitamins

- A saved drink on a photo: its option says «My drink» with the volume it will log, a volume you corrected stays with any option, and «it’s a magic» in «What should I fix?» takes the calories and usual volume of your saved drink, or the volume you name
- With a gluten restriction, pizza, pasta, bread, pastry and noodles always get «May contain: gluten», even when the AI misses it, unless the name says the dish is gluten-free. A restriction in your own words, such as «no gluten» or «celiac disease», works like «Gluten-free». Meals already saved stay as they are: recognize them again to get the mark
- Adding an ingredient: when the product database has no exact match, the search says so and offers to enter it manually above the similar products. The AI draft of a recipe explains how bones for broth are counted
- Recipes with AI: bones for broth, a bay leaf and other food that is taken out keep their weight but count only what passes into the dish. Saved recipes stay as they are
- The assistant (MCP) marks the fiber of older AI dishes as an estimate, as the app does with «≈»
- Vitamins and minerals are estimated for dishes from a photo, and a card can estimate the missing ones for a day; estimates are marked with «≈» and can be edited. Health gets them with the meal
- Fiber is estimated for every recognized dish, and the AI asks «What is it?» about dishes that look alike
- Two drinks of your own can no longer have the same name, and «Water today» shows which drinks from a photo are already saved
- A recipe added while editing a meal keeps its fiber and micronutrients
- Homemade beef and chicken stock in the food database
- Meal ideas name the dish first and fit the serving to what is left for the day

### AI and privacy

- When the AI provider's limit is used up, recipe from text, «Make it lighter», products from a photo, the label and barcode cameras, the package table and the goal chat say so, and whether it is your own key's limit
- The week's explanation and the report say when the AI provider's limit is reached, and such an attempt no longer uses up the app's own limit; a report that kept its text after a failed «Create again» shows the reason
- «Your key doesn’t work» appears only when the provider rejects your key; when the provider is down or too slow, the photo, «Refine» and the goal chat say that AI is unavailable. A wrong Gemini key is now named as a wrong key in Settings → AI too
- «AI provider» opens again in the Docker image: a file of the model test was missing from it since 0.8.1, and the screen no longer depends on these files
- The model test on reports stops at once when the AI provider's limit is used up, and sends each request only once
- The consent sheet names everything each AI action sends: the photo, your dietary restrictions, the names of your own recipes and drinks

### Mobile app

- Mobile app: an entry in Apple Health or Health Connect is updated right after a change, and a reminder is taken off or opens the camera, on the meal screens and in cooking mode too
- iPhone and iPad app: blocks on Today and other screens no longer stay stretched in height after the screen width changes
- Invitation links and the report text open the system share menu
- Android: «Back» closes the open sheet or dialog first

### Fixed

- «What to eat?»: when the first request brings no ideas, a changed wish or option can be sent with «Update ideas» or Return
- «First sign-in needs a connection» goes on by itself when the server is slow to answer, with no tap on «Try again»; signing in on a slow server no longer leaves you on the form
- Signing out no longer hangs when the server does not answer: after an offline sign-out the next start opens sign-in within seconds, and the old session is ended on a later start
- Full-screen photo: the loading indicator no longer spins forever over a photo that has loaded. A photo that does not arrive within 15 seconds ends as an error, and «Try again» really requests it again, in the mobile app too
- Adding a dish: a tap on a search result, «Fill in yourself» or, for an ingredient, «Enter manually» is no longer lost when new results arrive during the tap
- Fridge: «Undo» after deleting an item brings it back with the amount it had
- Fridge: with a keyboard or a screen reader you keep your place after deleting an item, «Undo» and a successful «Try again»
- With a keyboard, the focused item no longer hides under the top bar, the tab bar or a block pinned to the bottom of the screen
- With a keyboard, date and time fields show the focus ring in Safari too, and on their calendar button in Chrome
- Today: in the «Burned» line the source «Health» no longer hangs on the right under the steps. It stays at the end of the line or goes under «Burned», and the space above and below the text is equal
- Today and the diary, a narrow phone with large text: the long word in «Fiber and micronutrients» wraps instead of running under the arrow
- Large text: an empty fridge no longer runs past the edge of the screen, and «Throw out» under a swiped row is shown whole
- Large text at 320 px: many more screens, sheets, lists and buttons stay inside the screen and keep words and numbers whole

### Upgrade from 0.9.0

Back up first, then change the image tag to `0.9.1`. 21 database migrations (0077–0097) run on start; going back to 0.9.0 needs the backup. No new environment variables. The mobile app needs its 0.9.1 build for the changes in the app. API clients: creating or renaming a drink to a name you already have answers `409 drink_name_taken`.

## 0.9.0 — 2026-12-21

Apple Health and Health Connect both ways for weigh-ins and water, steps on Today, a «What's new» screen, and screens that fit 320 px with large text.

### Apple Health and Health Connect (mobile app)

- Weigh-ins go both ways with Apple Health or Health Connect, with a «Weigh-ins» switch; a weighing typed in the app wins over the one from Health
- Weigh-ins from Health are marked, with a «Source» column on desktop; rows of another year in the weight table show the year
- Water goes both ways with Health; only this device's own entries are replaced or deleted
- Steps from Health on Today
- Weight and height from Health go into the profile by themselves
- A sync line with «Refresh», a pass every 15 minutes and pull to refresh; iOS wakes the app on a new weighing in Health
- Server: weighings and drink entries keep the id of their Health sample

### What's new

- A «What's new» screen with the changes of every version, linked from «About»
- An «Updated to X» card on Today once after an update, and a «New» tag on versions released since the last look

### AI

- The AI asks «What is it?» about mixed plates and national dishes, and keeps this question first
- Questions stay on their dishes after a barcode merge

### Fixed

- Sign-up, setup, Today, diary day, weight card, awards, meal summary, recipe editor, «Cooked» and the profile fit a 320 px screen with large text
- Badges, list rows, state notes and the « · » separator wrap without breaking words; tab bar labels stay on one line
- Water card: long drink names wrap and the chevron stays with the unit
- A new screen opens at its top; back keeps the scroll position

### Upgrade from 0.8.1

Change the image tag to `0.9.0`. One database migration runs on start. No new environment variables. Health sync needs the 0.9 build of the mobile app.

## 0.8.1 — 2026-12-18

An AI explanation in words under the weekly check-in.

### Added

- Weekly check-in: an AI explanation in plain words of why the weight moved the way it did this week. It comes once a week when you open the check-in, or on «Explain in words» if you turn the automatic explanation off in the AI settings. Up to 3 explanations per week.
- The AI settings say which data is sent for the explanation: daily totals and dish names; weight change, goal, age, sex and height only with the consent to send the profile. No photos, name or email.

### Fixed

- The check-in explanation and the period report ask for the server AI consent first instead of showing an error with «Try again».
- A number and its unit no longer break across lines in the check-in explanation.

### Upgrade from 0.8.0

Change the image tag to `0.8.1`. One database migration runs on start. No new environment variables.

## 0.8.0 — 2026-12-17

A mobile app for iOS and Android, a weekly check-in, a reworked period report, body fat from smart scales, vitamins and minerals from the package, supplement composition, and an MCP assistant that can also write.

### Mobile app (iOS and Android)

- An app shell in `apps/mobile` (Capacitor): enter your server address, sign in through the browser (PKCE), and the app works with the same account
- Native camera and photo library, a Camera shortcut on the home screen, and capture and connect links
- «Connect a phone» card with a QR code of `PUBLIC_URL`
- The unsent queue is sent in the background; local meal reminders, cancelled on sign-out
- Apple Health and Health Connect: meals are written to health, the profile is read with an offer to update, and «Burned calories» sends active energy to the server
- Text follows the system text size on iOS; reports and the data export go to the system share menu
- Server: Bearer sessions and CORS for the app, `/native-login` with a one-time code exchange, `minClientVersion`; builds for the app stores are allowed by a section 7 permission in `LICENSE`

### Weekly check-in

- A weekly check-in screen: the week's facts, «How it works», and a conclusion about your target, linked from Weight
- A check-in card on Today with «Not now» until next Monday, and check-in settings
- «Goal reached» offers «Switch to maintenance» or «Continue as is», the same from the check-in, the weight card and the profile form

### Burned calories

- Active energy per day from the phone: «Burned N kcal» on the «Left» card, with a sheet on why the remaining kcal stay the same
- A «Burned» share inside the week and month bars, with a chart style per account: Mirror, Two bands or Lines

### Period report

- A reworked report: header, key takeaway, weight block with reasons and verdict, retrospective with steps, and details that jump from the summary
- «Data in the report» settings: weight, data about you and body composition, each can be turned off
- Share the whole report as a long image, text, a story series or an A4 PDF
- A separate «Model for reports» in AI settings, with report cases in the admin model test
- Meal-type averages over all days with meals

### Body fat and smart scales

- «Body fat, %» in the weigh-in sheet, a «Weight | Body fat» switch on the Weight screen with a fat chart and body mass change
- Import weighings from a CSV of a smart scale app: preview, commit and undo, from Import or the Weight screen
- The period report takes body composition into account: «fat went down» and changes from water or muscle

### Vitamins and minerals from the package

- «From the package» in «How it was counted»: eight fields, filled from a photo of the nutrition table or by hand, also offline
- Values are marked «from the label» and remembered by barcode, on top of Open Food Facts
- Drinks in Water get vitamins and minerals too: a Drink sheet, scanned entries, day total and top sources

### Supplements

- A supplement composition: substances per serving from the barcode base and the label, checked after a photo
- Supplements count in the day's micronutrients, with a mark at the EFSA upper level
- One «Take a photo» row: the barcode and the label are read in one request; the barcode is saved with the supplement

### Recipes and ingredients

- Fiber and vitamins for a saved recipe in one tap; AI-read recipe ingredients get fiber and micronutrients
- Recipe micros are summed over known ingredients, marked «≥» when some are unknown
- An ingredient from a photo: one product opens its form, with not-in-base, database-down and offline states; without AI only barcodes on the photo are read
- Water, ice, salt, pepper and spices never count as missing; meal ideas are ranked by ceilings and a protein minimum

### Recognition

- «What is it?» asks about look-alike dishes and drinks and offers your own drinks as options

### MCP assistant

- The assistant reads recipes, the fridge and ready dishes, weight, reports, supplements, water, micronutrients, streaks and active kcal, and searches foods; a module that is off stays hidden from it
- «Allow writes»: the assistant logs meals, drinks, weight and supplements, sets the goal, saves recipes and updates the fridge, edits by revision without overwriting newer changes, and deletes only its own untouched entries; such a meal says «Logged by assistant»
- Claude on the web and on a phone connects by address through OAuth with a consent page; «Connected apps» lists and disconnects them (needs `PUBLIC_URL` on https)

### Interface

- The goal assistant asks birth date, height, weight and deadline in an answer dock with a wheel picker on phones
- Sheets have «Back» left of the title and × on the right
- Narrow screens (320 px) and large text: long names, dates, segment labels, cards and lists no longer overflow or break
- The browser no longer darkens the light theme on Android

### Fixed

- After changing the server in the app, data of the old server is no longer sent to the new one
- The background runner and an opening app no longer send the same entry twice
- `log_weight` with the same weight no longer takes over your weighing
- A failed label read still returns the supplement found by barcode
- A single ingredient from a photo keeps its micros; the Today micros line counts supplements like the sheet
- Demo: supplements, doses and body fat are saved
- Energy days survive a data import; the export file name and several report and supplement texts are corrected

### Upgrade from 0.7.1

Set `image: ghcr.io/mastekator/opencalorietracker:0.8.0` in `docker-compose.yml`, then `docker compose pull && docker compose up -d`. Database migrations 0059–0074 run on start; back up the data volume first. No new environment variables. The «Connect a phone» QR code and MCP connections by address use `PUBLIC_URL`; for MCP by address it must be https.

## 0.7.1 — 2026-12-10

### Fixed

- Long dish, supplement and food names no longer widen Today, Diary, Week and Profile past the screen.
- The week line of the «Left» card on Today is centred again when the micronutrients line follows it.
- A package whose nutrition table was read from a photo offers shares of the package.
- Products from Open Food Facts: the drink volume and package size are also read from free text, and a leading code is removed from the name. A product looked up before the upgrade can keep its old data for up to 30 days.
- Period reports: averages per meal type are counted over all days with meals.

### Upgrade from 0.7.0

Change the image tag to `0.7.1`. No migrations and no new environment variables.

## 0.7.0 — 2026-12-08

A fridge, meal ideas for what is left of the day, fiber and micronutrients, supplements, period reports, dietary restrictions and a fallback AI model.

### Fridge

- A Fridge tab in Kitchen: what you have at home, with amounts, an item sheet and an offline view
- Photograph the groceries: a draft list that adds up with what is already at home and refills run-out items
- «From the fridge» in the ingredient picker, «Can cook» chips on recipes and a row of recipes you can cook right now
- «Use up ingredients» when you finish cooking, with editable amounts and a change of match; «Cooking, last 7 days» with undo
- The ingredient picker also searches the food database and scans a barcode

### Meal ideas

- «What to eat?» on Today: ideas that fit the kcal, protein, fat and carbs left for the day
- «From your dishes» works without AI; AI ideas come as cards with «More ideas», and respect your diet
- «From the fridge»: ideas from what you have, per serving, with what is missing
- «Log» opens a meal draft, «To recipes» opens a recipe draft; a wide layout on desktop and compact filters on a phone

### Fiber and micronutrients

- An optional module: a day line and a «Micronutrients today» sheet with coverage against EFSA references and top sources
- Micros come from the food database (USDA), Open Food Facts, recipes and cooked batches; AI estimates fiber from a photo
- Micros and a manual fiber field in the dish sheet; a total is shown only when every ingredient has the value
- Drinks count towards the day's coverage

### Supplements

- An optional module: your list with schedules, a Today card with a one-tap dose and undo, and a «Supplements: N of M» line in the diary
- Add a supplement by hand, by a photo of the label or by barcode; reorder the list by drag
- Supplements and their taken marks are in the data export

### Period reports

- A report for a period: calendar, streaks, calories and macros, days above target, meal times, dishes and a weight block with pace and verdict
- An AI summary with a daily limit, cancel and regenerate; a stale report is marked when the period's data changes
- «My reports» with an offline cache; share a report as an image or text

### Dietary restrictions

- A diet block in the profile; the goal assistant asks about restrictions and keeps them
- Photo recognition takes the diet into account and marks dishes that «May contain» something you avoid, with a disclaimer

### Fallback AI model

- A second model the server switches to when the main one hits a limit or does not answer; set it in Settings or with `AI_FALLBACK_*`
- A person with their own key can fall back to the server's AI, after consent
- A meal remembers which model recognized it; the status card shows both models and each can be tested

### Cooked dishes and leftovers

- «Keep leftovers» when you finish cooking: cooked dishes live in Kitchen and manual entry, and a serving is logged from what is left
- Leftovers on Today and a from-cooked badge on dishes

### Drinks

- Your own drinks with a photo, drink recipes measured in ml, and starred favourites in the drinks row
- Edit a drink entry: amount and time, from Water today, a past day or the Drinks row
- Alcohol no longer counts as water

### Fixed

- Save asks before dropping text typed into Refine but not sent
- A package from a photo offers servings, packages and pieces again
- Quick follow-up questions after recognition appear for people with a diet too
- «Same as last time» is hidden when it would change nothing
- The profile names the source of an adjusted target under «Own goal»
- The data export includes fridge items, cooked dishes and module settings

### Upgrade from 0.6.1

Set `image: ghcr.io/mastekator/opencalorietracker:0.7.0` in `docker-compose.yml`, then `docker compose pull && docker compose up -d`. Database migrations run on start; back up the data volume first. New optional variables: `AI_FALLBACK_PROVIDER`, `AI_FALLBACK_MODEL`, `AI_FALLBACK_API_KEY`, `AI_FALLBACK_BASE_URL` (see `.env.example`).

## 0.6.1 — 2026-12-02

### Fixed

- The live demo on the site fits its frame: the screen sits under the demo bar and the frame shows no scrollbars.

### Security

- Updated `cross-spawn` and `terser` to versions without known vulnerabilities.

### Upgrade from 0.6.0

Change the image tag to `0.6.1`. No migrations and no new environment variables.

## 0.6.0 — 2026-12-02

A built-in food database, quick entry with just kcal, copying meals and days, a target that follows your weight, and a public site with a live demo.

### Food database and search

- A built-in food database from USDA with typo-tolerant search
- Search in manual entry: your earlier dishes, the food database and Open Food Facts by name (after consent), or fill it in yourself
- Household portions and the last amount you used for a database food
- «Find in database» in the dish sheet replaces a dish with a database food at the same weight, with undo
- An About screen with data source attribution

### Quick entry

- «Just kcal»: a quick entry sheet and a third capture tile on Today, kcal with optional protein, fat and carbs, saved offline
- The same quick entry inside «Add dish manually» and in an existing meal; quick dishes have their own illustration and are edited from their diary row
- Quick dishes in the data export and import, the public API, MCP and webhooks; an import only accepts rows the meals API takes back

### Copy meals and days

- Copy a meal to another day, and a whole day to another day, from the list header; one «Undo» for the copy, kept until you edit a copied meal
- A copy to today uses the device's time zone; the day being copied is not offered as the target

### Target that follows your weight

- «Actual expenditure» on the weight screen, worked out from your weight trend and the kcal you logged, with «How it works»
- An offer to adjust the daily target on Today, and to recalculate it when your goal changes; not offered to users under 18

### Drinks and recipes

- Drinks from a photo keep their drink mark without refining, and more drinks are recognised (coconut water, jamu and the like)
- A barcode product measured per ml is logged as a drink
- A portion logged from a recipe gets the recipe photo
- A recipe pasted as text no longer comes in with 0 kcal: every parsed ingredient needs its values per 100 g

### Site and demo

- A project site with privacy notes and a live demo that runs fully in the browser, published to GitHub Pages on each release
- README with real screenshots and a one-command install

### Accessibility

- Struck-through old kcal has a screen reader label; distinct link names for licenses; 44px tap area for the site Copy button

### Upgrade from 0.5.1

Set `image: ghcr.io/mastekator/opencalorietracker:0.6.0` in `docker-compose.yml`, then `docker compose pull && docker compose up -d`. Database migrations run on start. No new environment variables.

## 0.5.1 — 2026-11-29

Fixes for a crash in Settings → Integrations after 0.5.0.

- Settings → Integrations no longer shows a white screen on devices that ran older versions: the integrations summary and the AI status kept in the local copy are checked when read, and a copy in an older shape is ignored until the server answers
- A screen that fails now shows an error screen instead of a white page: the header and tab bar stay, with «Try again», «Go to Today» and copyable details for a bug report; your data and offline queue are untouched
- Streak legend swatches have the same size; the «Edit ›» chevron in the weight chart tip has room
- End-to-end tests open every settings screen in Chromium and WebKit

### Upgrade from 0.5.0

Set `image: ghcr.io/mastekator/opencalorietracker:0.5.1` in `docker-compose.yml`, then `docker compose pull && docker compose up -d`. No database migrations; nothing else is required.

## 0.5.0 — 2026-11-29

Your own AI, water and drinks, streaks and awards, and a sturdier offline start.

### AI per user

- Settings → AI: choose the AI source for yourself — the server's AI or your own API key; the admin can turn own keys off (`ALLOW_USER_AI_KEYS`), which deletes the saved keys
- New `chatgpt` provider: the admin can use a ChatGPT subscription instead of an API key (sign in on the AI provider screen)
- AI data consent before the first AI use on every entry point, with revoke in settings; a device switch turns AI off on this device, and photos then open manual entry
- AI error messages say whose AI failed: your key or the server's

### Water and drinks

- Water card on Today with a glass that fills up, and a drinks row: one tap logs a drink, with undo
- Hold or right-click a drink for other amounts; «Water today» sheet with delete and undo
- Own drinks, hidden built-ins and a water goal in the profile (manual or reset to the reference, with a disclaimer)
- Drinks from a photo: recognition marks drinks, a Drink / Food chip, saved as drink entries
- Drink kcal count in Today, diary, week, the public API, MCP and `day.closed`; drinks and water lines in the day diary; drinks in the data export

### Streaks and awards

- A streak of logged days with freezes and a week trail, on Week and on its own screen with the rules
- Month challenges and a 12-month activity map
- Awards with medals, an «All awards» screen and a banner for a new award
- Water and streaks can each be turned off in settings

### Offline

- The app starts from the local copy without waiting for the server, so a slow or hanging network no longer leaves it on the loading screen
- An offline photo is queued even where the browser can't store it as a file (Safari private mode)
- Playwright end-to-end tests for offline use, a cold start without network, a bad network and a service worker update run on every PR

### Security

- Own AI addresses are refused when the lookup fails and in 100.64.0.0/10
- Code of conduct, security policy (private vulnerability reporting) and accessibility statement

### Upgrade from 0.4.1

Set `image: ghcr.io/mastekator/opencalorietracker:0.5.0` in `docker-compose.yml`, then `docker compose pull && docker compose up -d`. Database migrations run on start. New optional variable: `ALLOW_USER_AI_KEYS` (see `.env.example`).

## 0.4.1 — 2026-11-27

Fix for Google Gemini after 0.4.0.

- Photo recognition works again with Google Gemini: the AI response schemas no longer carry length limits, which Gemini rejected with a 400 ("too many states"). The limits are still checked on the server after the answer arrives
- A test now catches length limits and optional fields in model schemas without a live key

### Upgrade from 0.4.0

Set `image: ghcr.io/mastekator/opencalorietracker:0.4.1` in `docker-compose.yml`, then `docker compose pull && docker compose up -d`. No database migrations; nothing else is required.

## 0.4.0 — 2026-11-26

Integrations, diary import and export, edible part of products and recipe ingredients by photo.

### Integrations

- Personal API tokens and a read-only public API `/api/v1` (days, meals, totals in your time zone); the admin can turn tokens off (`ALLOW_API_TOKENS`)
- Webhooks for meal changes and the timed events `day.closed` and `day.empty`: signed deliveries, retries, delivery log, test send, secret rotation, auto-disable after repeated failures
- Read-only MCP server on `/mcp` for AI assistants, switched on per user
- Integrations hub that gathers tokens, webhooks, MCP, import and export

### Import and export

- Export the diary as JSON, CSV or a ZIP with photos
- Import from MyFitnessPal, Cronometer or any CSV: column mapping, preview, import history and undo of an import

### Edible part

- The AI reads the gross weight; the edible share (peeled / whole) is picked from a USDA refuse reference, and you can change the percentage in the dish sheet

### Recipes

- Add ingredients by photo (up to 5 photos, up to 50 ingredients), by barcode or by hand with «how much you used»
- Whole pieces on estimated ingredients, for example «3 pcs ≈ 55 g»

### Sync

- Offline edits that conflict with a change made on another device are kept: you choose which version to keep

### Fixes

- Page scroll is locked behind an open sheet; focus returns to the row or button that opened a sheet
- Button rows no longer wrap into each other on desktop and in the recipe screen
- Weight chart axis starts at the first weighing
- CSV export cells are guarded against spreadsheet formulas; `/mcp` batch size is capped; webhook test sends are rate-limited

### Upgrade from 0.3.2

Set `image: ghcr.io/mastekator/opencalorietracker:0.4.0` in `docker-compose.yml`, then `docker compose pull && docker compose up -d`. Database migrations run on start. New optional variable: `ALLOW_API_TOKENS` (see `.env.example`).

## 0.3.2 — 2026-11-22

Fix for Google Gemini after 0.3.1.

- Photo recognition, label reading and the model test work again with Google Gemini: the AI response schema no longer has optional fields, which Gemini rejected with a 400
- When an AI provider rejects a request, the server log now shows the provider's error text (cut, keys masked)

### Upgrade from 0.3.1

Set `image: ghcr.io/mastekator/opencalorietracker:0.3.2` in `docker-compose.yml`, then `docker compose pull && docker compose up -d`. No database migrations; nothing else is required.

## 0.3.1 — 2026-11-21

Fixes after 0.3.0: barcodes, drinks, package portions and photos.

- The recognition screen opens right after taking a photo, before the upload finishes
- Barcodes: the scanned code is checked against the digits the AI reads on the label; when they differ, the other code is offered in the dish sheet
- Pet food in a photo is no longer logged as food
- Drinks are counted in ml (fl oz with US units); a g / ml switch in manual entry and in your own product form
- How much you ate of a package: packages, servings, pieces or grams; the package weight comes from Open Food Facts or is asked once, and the last choice is remembered per barcode
- Meal and recipe photos open full screen at full size, so saving a photo no longer saves the thumbnail
- «Recipe from text» is offered in the empty kitchen and marked as AI

### Upgrade from 0.3.0

Set `image: ghcr.io/mastekator/opencalorietracker:0.3.1` in `docker-compose.yml`, then `docker compose pull && docker compose up -d`. Database migrations run on start; back up the `data` folder first. Nothing else is required.

## 0.3.0 — 2026-11-21

Faster logging: recipes and barcodes.

- Kitchen: recipes with ingredients, yield, steps and photo, or just calories per 100 g when the ingredients are unknown; weights in grams or ounces as set in your profile
- Log a portion of a recipe from its card, from «Done!» after cooking, from manual entry or «+ Add dish»; a «Your recipe» hint suggests a saved recipe for a recognized dish, and the AI can offer your recipes as answers to its questions
- Save a meal as a recipe, or start a recipe «From a meal»
- Recipe from text: paste a recipe and the AI fills in the editor
- Make it lighter: the AI suggests a lighter version of a recipe, saved as a new one
- Barcodes: read from a photo or typed in manual entry, looked up in Open Food Facts, merged with what the AI recognized; your own products are remembered and work offline. A label photo fills in the product
- Outside requests (barcode lookup) can be turned off by each user and by the admin; `ALLOW_OUTBOUND_REQUESTS` in `.env` overrides the admin switch
- Fixes: a recipe saved from an older copy no longer overwrites newer edits; saving a lighter copy of a recipe with a photo works; several layout fixes on desktop

### Upgrade from 0.2.x

Set `image: ghcr.io/mastekator/opencalorietracker:0.3.0` in `docker-compose.yml`, then `docker compose pull && docker compose up -d`. Database migrations run on start; back up the `data` folder first. Nothing else is required.

## 0.2.1 — 2026-11-19

Fixes after 0.2.0, a stricter model test, and the first part of recipes.

- Model test checks what was recognized, not only the calorie total: every expected dish must be found, countable items are counted, calories must be close to a reference portion; every reason a photo failed is shown. The set has a version and more photos; older results in [Tested models](docs/MODELS.md) are marked `set 1`
- Model comparison: model names on one line, the dishes a model returned are shown, clearer thumbnails
- AI provider: Save right after Check no longer asks to wait
- Goal assistant: with a filled profile it first confirms what it knows, and the deadline question names the target weight
- iPhone: no empty bar above the large title on the main screens
- Add a photo to a saved meal that has none, with upload progress and retry
- Kitchen (early): recipes with ingredients, yield, steps and photo, and a cooking mode with the screen kept on. Logging a portion from a recipe and more are coming in 0.3

### Upgrade from 0.2.0

Set `image: ghcr.io/mastekator/opencalorietracker:0.2.1` in `docker-compose.yml`, then `docker compose pull && docker compose up -d`. Database migrations run on start; back up the `data` folder first.

## 0.2.0 — 2026-11-19

AI settings in the app, refining what the AI recognized, and a setup wizard.

- Refine a meal: "Recognize again", or tell the AI what to fix in words; the AI asks short questions under unsure dishes, answered with one tap; an admin sets how many refinements a meal gets
- Settings → AI provider for the admin: provider, key and model without editing `.env` or restarting; pick the model from the provider's list, with photo support and price
- Test a model on built-in sample photos and compare the last 20 runs, with a ready row for [Tested models](docs/MODELS.md)
- First-run wizard: create the admin in the browser with a one-time setup code from the log; `ADMIN_EMAIL` and `ADMIN_PASSWORD` are now optional
- Fixes: our own "AI unavailable" no longer shows the "server is down" banner; a saved API key is sent only to its own address

### Upgrade from 0.1.x

Set `image: ghcr.io/mastekator/opencalorietracker:0.2.0` in `docker-compose.yml`, then `docker compose pull && docker compose up -d`. Nothing else is required: the existing admin and the `AI_*` variables keep working. While `AI_PROVIDER` is set in `.env`, it overrides Settings → AI provider; remove the `AI_*` variables to manage AI in the app. The saved key is encrypted with `data/secret.key`, created on the first start: keep it in your backups together with the database.

## 0.1.1 — 2026-11-17

Fixes after the first installs.

- AI provider: clear "model not found" and timeout states; Gemini uses the least thinking, so photos are recognized faster
- The sign-in screen names the exact setup error instead of a generic one
- Phone: the meal edit footer stays at the bottom edge; no blurred patch under the iOS status bar
- Desktop: nested settings screens in one column, no duplicate invite action
- Docker: runs as `PUID:PGID` and keeps data in a `./data` folder next to `docker-compose.yml`, with a Synology guide

### Upgrade from 0.1.0

Set `image: ghcr.io/mastekator/opencalorietracker:0.1.1` in `docker-compose.yml`, then `docker compose pull && docker compose up -d`. The named volume from 0.1.0 keeps working; to move data into a folder, see [Moving from a named volume to a folder](docs/SELF_HOSTING.md#moving-from-a-named-volume-to-a-folder).

## 0.1.0 — 2026-11-17

First release.

- Food from a photo, the photo library, or drag and paste on desktop, recognized by the AI provider you connect; manual entry without AI
- Edit names and portions, add or remove dishes, recalculate
- Today, diary by day, week and month charts
- Daily goal from your body data, with a step-by-step explanation, or your own numbers
- Set your goal in a form or by chatting with the goal assistant (needs AI)
- Weight log with trend
- Metric and US units
- Passkeys and passwords, invites, admin
- Install to home screen, works offline, light and dark
- English and Russian
- One Docker image for amd64 and arm64, SQLite in one volume
