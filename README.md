# Snippet Expander

Chrome extension (Manifest V3) that expands typed triggers such as `$date` into snippets. Snippets can use variables, include other snippets, and be chained together.

## Files

- `manifest.json` - extension definition and permissions (`storage` only)
- `content.js` - runs in every page and frame, detects triggers and inserts text
- `background.js` - seeds default snippets on install, opens the editor when the toolbar icon is clicked
- `icons/` - toolbar and extension-page icons (16, 32, 48, 128 px PNG, plus `icon.svg` source)
- `options.html` / `options.js` - snippet editor with import and export

## Install

1. Unzip the folder.
2. Open `chrome://extensions`.
3. Enable Developer mode (top right).
4. Click Load unpacked and select the `snippet-expander` folder (the one containing `manifest.json`).
5. Reload any tabs that were already open. Content scripts are not injected into existing tabs.

To edit snippets, click the extension's toolbar icon (pin it from the puzzle-piece menu if needed). It opens the editor page.

After changing the code, click the reload icon on the extension's card in `chrome://extensions`, then reload the tab you are testing in.

## Default snippets

Seeded on first install only:

| Trigger | Expands to |
|---|---|
| `$date` | current date, `YYYY-MM-DD` |
| `$time` | current time, `HH:mm` |
| `$dt` | date and time |
| `$sig` | sample signature |
| `$mem1` | placeholder text to replace |

## Usage

Type `$name` in any text field. When a snippet named `name` exists, it is replaced in place.

Names may contain letters, digits, and underscore. They are case-sensitive.

### Variables (used inside a snippet body)

| Syntax | Result |
|---|---|
| `${date}` | `YYYY-MM-DD` |
| `${date:MMMM D, YYYY}` | custom format |
| `${time}` | `HH:mm` |
| `${time:hh:mm A}` | custom format |
| `${datetime}` | `YYYY-MM-DD HH:mm` |
| `${clipboard}` | current clipboard text |
| `${sig}` | contents of the snippet named `sig` |
| `${0}` | where the cursor ends up after expansion |

Date format tokens: `YYYY YY MMMM MMM MM M dddd ddd DD D HH H hh h mm ss A`. Tokens are case-sensitive (`MM` is month, `mm` is minutes). Any token letter in your format string is replaced, so avoid stray `D`, `M`, `H`, `A`, and similar letters as literal text.

Unknown variable names are left as typed.

### Combining snippets

- Compose in a body: a snippet `report` with body `Report ${date:MMM D}\n\n${0}\n\n${sig}` pulls in the date and the `sig` snippet. Includes nest up to 5 levels.
- Chain while typing: `$date$sig` expands both in sequence.

### When expansion fires

- If no other snippet name starts with the typed name, it expands the moment the last character is typed.
- If another name shares the prefix (for example `mem1` and `mem10`), it waits. Typing a non-word character (space, punctuation, `$`) expands the shorter one and keeps that character. Typing more word characters continues toward the longer name.

## Editor page

- Add, Delete, and Save manage the list. Changes apply only after Save, and take effect in open tabs without a reload.
- Export downloads `snippets.json` (a flat `{ "name": "body" }` object).
- Import merges a JSON file of that shape into the list. Press Save to apply.

## Settings

On the editor page, below the snippet list:

- Debug logging: prints to the page's DevTools console (filter for `snippet-expander`) why a keystroke was ignored or expanded. Use this to diagnose a field that does not work.
- Extra selectors: CSS selectors (one per line) for elements to treat as text entry, for example `div.ProseMirror`. Normally unnecessary, since textareas, text inputs, and contenteditable elements are detected automatically.

Both apply after Save, without reloading tabs.

## Shadow DOM and iframes

- Fields inside shadow roots, including closed ones, are supported by resolving the focused element through `chrome.dom.openOrClosedShadowRoot`.
- Fields inside `about:blank` and `srcdoc` iframes are covered by the manifest's `match_about_blank` and `match_origin_as_fallback`.
- Rich text editors inside shadow roots rely on Chrome's non-standard `ShadowRoot.getSelection()`. This path is the least tested.

## Limitations

- Triggers fire on typed characters only. Pasting does not expand, and Enter does not act as a delimiter.
- `${clipboard}` uses the browser clipboard API, so Chrome prompts for permission once per site.
- Editors that do not use a plain text node at the caret will not work (Monaco and CodeMirror editors, Google Docs canvas). They need per-site handling.
- Cursor placement via `${0}` in contenteditable fields can be off by a character in editors that insert newlines as separate block elements.
- Content scripts do not run on `chrome://` pages or the Chrome Web Store.
- Password fields are ignored.
- Storage is `chrome.storage.local`, so snippets do not sync between machines. To sync, change `local` to `sync` in `content.js`, `options.js`, and `background.js`. Sync caps at about 8 KB per item and 100 KB total.

## Troubleshooting

| Symptom | Check |
|---|---|
| Nothing expands | Reload the tab. Confirm the snippet exists in the editor and was saved. Confirm the name has no spaces or symbols. |
| Expands only after a space | Another snippet name starts with the same text. Rename one or accept the delimiter. |
| Works in some sites, not others | Turn on Debug logging in Settings, reload the tab, type a trigger, and read the console output. If nothing is logged at all, the editor is not firing normal input events (see Limitations). |
| Clipboard variable is empty | Allow the clipboard prompt for that site, or the page lacks focus. |
| Extension errors | Open `chrome://extensions`, click Errors on the extension's card. For page-side errors, use DevTools console on the page. |

## Possible next features

- Tabstops (`${1:placeholder}`) cycled with Tab
- Autocomplete popup listing snippet names after typing `$`
- Per-site disable list
- Date offsets such as `${date:+7d}`
