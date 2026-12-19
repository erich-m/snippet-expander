const list = document.getElementById("list");
const status = document.getElementById("status");
const debugBox = document.getElementById("debug");
const selectorsBox = document.getElementById("selectors");

function row(trigger = "", body = "") {
  const div = document.createElement("div");
  div.className = "row";
  const t = document.createElement("input");
  t.className = "trigger";
  t.placeholder = "name (typed as $name)";
  t.value = trigger;
  const b = document.createElement("textarea");
  b.className = "body";
  b.rows = 3;
  b.placeholder = "snippet body";
  b.value = body;
  const d = document.createElement("button");
  d.textContent = "Delete";
  d.onclick = () => div.remove();
  div.append(t, b, d);
  list.append(div);
}

function show(snippets) {
  list.textContent = "";
  Object.keys(snippets).sort().forEach((k) => row(k, snippets[k]));
}

function collect() {
  const out = {};
  const errors = [];
  for (const div of list.children) {
    const k = div.querySelector(".trigger").value.trim().replace(/^\$/, "");
    const v = div.querySelector(".body").value;
    if (!k && !v) continue;
    if (!/^\w+$/.test(k)) {
      errors.push('Invalid name: "' + k + '"');
      continue;
    }
    if (k in out) {
      errors.push("Duplicate name: " + k);
      continue;
    }
    out[k] = v;
  }
  return { out, errors };
}

function say(msg) {
  status.textContent = msg;
  setTimeout(() => { status.textContent = ""; }, 3000);
}

document.getElementById("add").onclick = () => row();

document.getElementById("save").onclick = async () => {
  const { out, errors } = collect();
  if (errors.length) return say(errors.join("; "));
  await chrome.storage.local.set({
    snippets: out,
    settings: {
      debug: debugBox.checked,
      selectors: selectorsBox.value.split("\n").map((s) => s.trim()).filter(Boolean)
    }
  });
  say("Saved");
};

document.getElementById("export").onclick = () => {
  const { out } = collect();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
  a.download = "snippets.json";
  a.click();
};

document.getElementById("import").onclick = () => document.getElementById("file").click();
document.getElementById("file").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    show(Object.assign(collect().out, data));
    say("Imported, press Save to apply");
  } catch (err) {
    say("Invalid JSON file");
  }
  e.target.value = "";
};

chrome.storage.local.get(["snippets", "settings"], (r) => {
  show(r.snippets || {});
  const st = r.settings || {};
  debugBox.checked = !!st.debug;
  selectorsBox.value = (st.selectors || []).join("\n");
});
