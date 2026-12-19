// Watches typing in editable fields and expands $triggers into snippets.

const CURSOR = "\uE000";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

let snippets = {};
let settings = { debug: false, selectors: [] };
let busy = false;

chrome.storage.local.get(["snippets", "settings"], (r) => {
  snippets = r.snippets || {};
  settings = Object.assign(settings, r.settings || {});
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.snippets) snippets = changes.snippets.newValue || {};
  if (changes.settings) settings = Object.assign({ debug: false, selectors: [] }, changes.settings.newValue || {});
});

function dbg(...args) {
  if (settings.debug) console.log("[snippet-expander]", ...args);
}

function pad(n) {
  return String(n).padStart(2, "0");
}

function fmt(d, f) {
  return f.replace(/YYYY|YY|MMMM|MMM|MM|M|dddd|ddd|DD|D|HH|H|hh|h|mm|ss|A/g, (t) => {
    const h12 = ((d.getHours() + 11) % 12) + 1;
    switch (t) {
      case "YYYY": return String(d.getFullYear());
      case "YY": return String(d.getFullYear()).slice(-2);
      case "MMMM": return MONTHS[d.getMonth()];
      case "MMM": return MONTHS[d.getMonth()].slice(0, 3);
      case "MM": return pad(d.getMonth() + 1);
      case "M": return String(d.getMonth() + 1);
      case "dddd": return DAYS[d.getDay()];
      case "ddd": return DAYS[d.getDay()].slice(0, 3);
      case "DD": return pad(d.getDate());
      case "D": return String(d.getDate());
      case "HH": return pad(d.getHours());
      case "H": return String(d.getHours());
      case "hh": return pad(h12);
      case "h": return String(h12);
      case "mm": return pad(d.getMinutes());
      case "ss": return pad(d.getSeconds());
      case "A": return d.getHours() < 12 ? "AM" : "PM";
    }
    return t;
  });
}

async function resolveVar(name, arg, now, depth) {
  if (name === "0") return CURSOR;
  if (name === "date") return fmt(now, arg || "YYYY-MM-DD");
  if (name === "time") return fmt(now, arg || "HH:mm");
  if (name === "datetime") return fmt(now, arg || "YYYY-MM-DD HH:mm");
  if (name === "clipboard") {
    try {
      return await navigator.clipboard.readText();
    } catch (e) {
      return "";
    }
  }
  if (Object.prototype.hasOwnProperty.call(snippets, name)) return render(snippets[name], depth + 1);
  return null;
}

async function render(body, depth = 0) {
  if (depth > 5) return body;
  const re = /\$\{(\w+)(?::([^}]*))?\}/g;
  const now = new Date();
  let out = "";
  let last = 0;
  let m;
  while ((m = re.exec(body))) {
    out += body.slice(last, m.index);
    last = m.index + m[0].length;
    const val = await resolveVar(m[1], m[2], now, depth);
    out += val === null ? m[0] : val;
  }
  return out + body.slice(last);
}

// Returns the shadow root attached to a node, including closed roots.
function shadowRootOf(node) {
  try {
    if (chrome.dom && chrome.dom.openOrClosedShadowRoot) return chrome.dom.openOrClosedShadowRoot(node);
  } catch (err) {
    // fall through to the open-root lookup
  }
  return node.shadowRoot || null;
}

// Walks through open and closed shadow roots to find the element that really has focus.
function deepActiveElement() {
  let a = document.activeElement;
  while (a) {
    const root = shadowRootOf(a);
    if (!root || !root.activeElement) break;
    a = root.activeElement;
  }
  return a;
}

function matchesCustom(el) {
  return settings.selectors.some((s) => {
    try {
      return !!el.closest(s);
    } catch (err) {
      return false;
    }
  });
}

function isEditable(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) return ["text", "search", "url", "tel"].includes(el.type);
  return !!el.isContentEditable || matchesCustom(el);
}

// The event target is retargeted to the shadow host when the root is closed,
// so fall back to the focused element if the target is not editable.
function resolveTarget(e) {
  const first = e.composedPath()[0];
  if (isEditable(first)) return first;
  const deep = deepActiveElement();
  if (isEditable(deep)) return deep;
  dbg("no editable target", first, deep);
  return null;
}

function getSel(el) {
  const root = el.getRootNode();
  if (root instanceof ShadowRoot && typeof root.getSelection === "function") return root.getSelection();
  return window.getSelection();
}

function getContext(el) {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    if (el.type === "password") return null;
    let s;
    let e;
    try {
      s = el.selectionStart;
      e = el.selectionEnd;
    } catch (err) {
      return null;
    }
    if (s === null || s !== e) return null;
    return { kind: "field", before: el.value.slice(Math.max(0, s - 80), s), pos: s };
  }
  const sel = getSel(el);
  if (!sel || !sel.isCollapsed || !sel.rangeCount) return null;
  let n = sel.anchorNode;
  let off = sel.anchorOffset;
  // Some editors park the caret on an element boundary instead of inside a text node.
  if (n && n.nodeType === Node.ELEMENT_NODE && off > 0) {
    const prev = n.childNodes[off - 1];
    if (prev && prev.nodeType === Node.TEXT_NODE) {
      n = prev;
      off = prev.textContent.length;
    }
  }
  if (!n || n.nodeType !== Node.TEXT_NODE) return null;
  return { kind: "ce", before: n.textContent.slice(Math.max(0, off - 80), off), node: n, offset: off };
}

function selectBack(el, ctx, n) {
  if (ctx.kind === "field") {
    el.setSelectionRange(ctx.pos - n, ctx.pos);
  } else {
    const r = document.createRange();
    r.setStart(ctx.node, ctx.offset - n);
    r.setEnd(ctx.node, ctx.offset);
    const s = getSel(el);
    s.removeAllRanges();
    s.addRange(r);
  }
}

// Returns { name, len, delim } or null.
// Delimiter typed: expand the token before it (any exact match).
// Word char typed: expand only if exact match and no longer trigger shares the prefix.
function findTrigger(before, delimTyped) {
  if (delimTyped) {
    const m = /\$(\w+)$/.exec(before.slice(0, -1));
    if (m && Object.prototype.hasOwnProperty.call(snippets, m[1])) {
      return { name: m[1], len: m[0].length + 1, delim: before.slice(-1) };
    }
    return null;
  }
  const m = /\$(\w+)$/.exec(before);
  if (!m || !Object.prototype.hasOwnProperty.call(snippets, m[1])) return null;
  const longer = Object.keys(snippets).some((k) => k !== m[1] && k.startsWith(m[1]));
  if (longer) return null;
  return { name: m[1], len: m[0].length, delim: "" };
}

document.addEventListener(
  "input",
  async (e) => {
    if (busy || e.isComposing) return;
    if (e.inputType !== "insertText" || !e.data) {
      if (e.inputType && !e.inputType.startsWith("delete")) dbg("ignored inputType", e.inputType);
      return;
    }
    const el = resolveTarget(e);
    if (!el) return;

    const ctx = getContext(el);
    if (!ctx) {
      dbg("no caret context in", el);
      return;
    }
    if (!ctx.before.includes("$")) return;

    const delimTyped = e.data.length === 1 && /\W/.test(e.data);
    const hit = findTrigger(ctx.before, delimTyped);
    if (!hit) {
      if (/\$\w+/.test(ctx.before)) dbg("no matching snippet for", ctx.before);
      return;
    }

    let text = await render(snippets[hit.name]);
    const idx = text.indexOf(CURSOR);
    text = text.split(CURSOR).join("");
    const back = idx === -1 ? 0 : text.length - idx + hit.delim.length;

    // Abort if the caret or text moved while rendering (e.g. clipboard prompt).
    const ctx2 = getContext(el);
    if (!ctx2 || ctx2.before !== ctx.before) {
      dbg("caret moved during render, aborted");
      return;
    }

    busy = true;
    try {
      selectBack(el, ctx2, hit.len);
      const full = text + hit.delim;
      const ok = document.execCommand("insertText", false, full);
      dbg("expanded", hit.name, "execCommand", ok, "in", el);
      if (!ok && ctx2.kind === "field") {
        el.setRangeText(full, el.selectionStart, el.selectionEnd, "end");
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
      if (back > 0) {
        if (ctx2.kind === "field") {
          const p = el.selectionStart - back;
          el.setSelectionRange(p, p);
        } else {
          const s = getSel(el);
          for (let i = 0; i < back; i++) s.modify("move", "backward", "character");
        }
      }
    } finally {
      busy = false;
    }
  },
  true
);
