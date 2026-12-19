// Seeds default snippets on install and opens the editor when the toolbar icon is clicked.

const DEFAULTS = {
  date: "${date}",
  time: "${time}",
  dt: "${date} ${time}",
  sig: "Regards,\nErich",
  mem1: "Replace this with something you want saved"
};

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason !== "install") return;
  const r = await chrome.storage.local.get("snippets");
  if (!r.snippets) await chrome.storage.local.set({ snippets: DEFAULTS });
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
