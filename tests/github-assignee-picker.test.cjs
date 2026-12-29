const assert = require("node:assert/strict");
const fs = require("node:fs");
const { before, test } = require("node:test");
const { rollup } = require("rollup");
const { JSDOM } = require("jsdom");

const SOURCE = "https://github.com/taptap/org";
const fetchPatchCode = fs.readFileSync("src/js/github-assignee-fetch-patch.js", "utf8");
let handlerBundle;

before(async () => {
  const bundle = await rollup({ input: "src/js/github-handler.js" });
  try {
    const { output } = await bundle.generate({ format: "cjs" });
    handlerBundle = output[0].code;
  } finally {
    await bundle.close();
  }
});

function directoryHtml(rows = [
  ["wangbax", "王涛"],
  ["Xzhhhh414", "张勇杰"],
  ["YingjieZhang31", "张颖杰"],
  ["YBoomer", "赵阳"],
]) {
  const bodyRows = rows
    .map(([login, name]) => `<tr><td><a href="/${login}">${login}</a></td><td>${name}</td></tr>`)
    .join("");
  return `<article class="markdown-body"><table><tr><th>GitHub</th><th>Name</th></tr>${bodyRows}</table></article>`;
}

function directoryResponse(rows) {
  const html = directoryHtml(rows);
  return { ok: true, status: 200, text: async () => html };
}

function nativeOptionHtml(login, description = login, selected = false) {
  return `<li role="option" aria-selected="${selected ? "true" : "false"}" data-component="ActionList.Item">
    <span data-component="ActionList.Item.Label">${login}</span>
    <span data-component="ActionList.Description">${description}</span>
  </li>`;
}

function pickerHtml({
  filterKind = "assignee",
  initialItems = [nativeOptionHtml("wangbax", "wangbax", true)],
} = {}) {
  const isAuthor = filterKind === "author";
  const buttonLabel = isAuthor ? "Filter by author" : "Filter by assignee";
  const buttonText = isAuthor ? "Author" : "Assignees";
  const inputLabel = isAuthor ? "Filter authors" : "Filter assignees";
  const multiselectable = isAuthor ? "false" : "true";
  return `
    <button type="button" aria-label="${buttonLabel}">${buttonText}</button>
    <div data-testid="filtered-action-list">
      <input type="text" aria-label="${inputLabel}" placeholder="${inputLabel}" value="" />
      <div class="FilteredActionList-Container">
        <ul data-testid="item-picker-root" data-component="ActionList" role="listbox" aria-multiselectable="${multiselectable}">
          ${initialItems.join("")}
        </ul>
      </div>
    </div>
  `;
}

async function settle() {
  for (let i = 0; i < 40; i++) await Promise.resolve();
}

function attachReactValueTracker(window, input, onReactChange) {
  const descriptor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value");
  let trackedValue = descriptor.get.call(input);

  Object.defineProperty(input, "value", {
    configurable: true,
    get() {
      return descriptor.get.call(this);
    },
    set(next) {
      trackedValue = String(next);
      descriptor.set.call(this, next);
    },
  });

  input._valueTracker = {
    getValue() {
      return trackedValue;
    },
    setValue(next) {
      trackedValue = String(next);
    },
  };

  input.addEventListener("input", () => {
    const currentValue = descriptor.get.call(input);
    if (trackedValue !== currentValue) {
      trackedValue = currentValue;
      onReactChange(currentValue);
    }
  });
}

function createPickerFixture(t, {
  url = "https://github.com/taptap/android/pulls",
  html = pickerHtml(),
  withFetchPatch = false,
  rows,
} = {}) {
  const dom = new JSDOM(`<!doctype html><head></head><body>${html}</body>`, {
    url,
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  const requests = [];
  const timers = new Map();
  let now = 1700000000000;
  let timerId = 0;
  const storage = {};
  const config = {
    github: { enabled: true, organizations: [{ directoryUrl: SOURCE, enabled: true }] },
    lark: { enabled: false },
  };

  window.process = { env: { isDev: "0" } };
  window.module = { exports: {} };
  window.exports = window.module.exports;
  window.console.debug = () => {};
  window.console.warn = () => {};
  window.Date.now = () => now;
  window.setTimeout = (callback, delay = 0, ...args) => {
    const id = ++timerId;
    timers.set(id, { at: now + delay, callback: () => callback(...args) });
    return id;
  };
  window.clearTimeout = id => timers.delete(id);
  window.fetch = async (requestInput, options) => {
    const requestUrl = typeof requestInput === "string"
      ? requestInput
      : requestInput?.url || String(requestInput);
    requests.push({ url: requestUrl, options });
    if (requestUrl === SOURCE) {
      return directoryResponse(rows);
    }
    return {
      ok: true,
      status: 200,
      headers: { get: () => "application/json" },
      json: async () => ({ data: {} }),
      text: async () => "{}",
    };
  };
  window.chrome = {
    storage: {
      local: {
        get: async key => ({ [key]: structuredClone(storage[key]) }),
        set: async changes => Object.assign(storage, structuredClone(changes)),
      },
      sync: { get: async key => ({ [key]: JSON.stringify(config) }) },
    },
  };

  if (withFetchPatch) {
    window.eval(fetchPatchCode);
  }
  window.eval(handlerBundle);
  const handler = window.module.exports.createGitHubHandler({
    getLarkConfigSync: () => config,
    nodeMap: new WeakSet(),
    tidTypeMap: new Map(),
  });
  handler.init();
  t.after(() => {
    timers.clear();
    window.close();
  });

  async function advance(milliseconds) {
    await settle();
    const until = now + milliseconds;
    let ticks = 0;
    while (true) {
      const next = Array.from(timers)
        .filter(([, timer]) => timer.at <= until)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      assert.ok(++ticks < 150, "Timers must settle without an infinite loop");
      const [id, timer] = next;
      now = timer.at;
      timers.delete(id);
      timer.callback();
      await settle();
    }
    now = until;
    await settle();
  }

  function userType(input, text) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    const prev = input.value;
    setter.call(input, text);
    input._valueTracker?.setValue?.(prev);
    input.dispatchEvent(new window.InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
  }

  function mountNativeResults(logins, { empty = false } = {}) {
    const picker = window.document.querySelector('[data-testid="filtered-action-list"]');
    const container = picker.querySelector(".FilteredActionList-Container");
    picker.querySelector('[data-testid="item-picker-root"]')?.remove();
    Array.from(container.children).forEach(child => {
      if (!child.classList.contains("github-assignee-alias-list")) {
        child.remove();
      }
    });

    if (empty || logins.length === 0) {
      const emptyNode = window.document.createElement("div");
      emptyNode.textContent = "No assignees were found";
      container.appendChild(emptyNode);
      return [];
    }

    const ul = window.document.createElement("ul");
    ul.setAttribute("data-testid", "item-picker-root");
    ul.setAttribute("data-component", "ActionList");
    ul.setAttribute("role", "listbox");
    ul.innerHTML = logins.map(login => nativeOptionHtml(login, login, false)).join("");
    container.appendChild(ul);

    const items = Array.from(ul.querySelectorAll('[data-component="ActionList.Item"][role="option"]'));
    items.forEach(item => {
      item.addEventListener("click", () => {
        const next = item.getAttribute("aria-selected") === "true" ? "false" : "true";
        item.setAttribute("aria-selected", next);
      });
    });
    return items;
  }

  return { window, document: window.document, requests, advance, userType, mountNativeResults };
}

test("multi-match alias query selects a non-self assignee by driving native React filter input", async t => {
  const f = createPickerFixture(t, { withFetchPatch: true });
  const input = f.document.querySelector('input[aria-label="Filter assignees"]');
  const reactQueries = [];

  attachReactValueTracker(f.window, input, nextQuery => {
    reactQueries.push(nextQuery);
    if (nextQuery === "zy") {
      f.mountNativeResults([], { empty: true });
    } else if (nextQuery === "Xzhhhh414") {
      f.window.setTimeout(() => {
        f.mountNativeResults(["Xzhhhh414"]);
      }, 3500);
    }
  });

  await f.advance(100);
  f.userType(input, "zy");
  await f.advance(100);

  const aliasItems = Array.from(f.document.querySelectorAll(".github-assignee-alias-result"));
  assert.deepEqual(
    aliasItems.map(item => item.getAttribute("data-lark-assignee-login")),
    ["YBoomer", "Xzhhhh414", "YingjieZhang31"],
    "Exact initials match (赵阳 -> zy) ranks ahead of prefix/substring matches"
  );
  assert.equal(
    f.document.querySelector('[data-testid="item-picker-root"]'),
    null,
    "Alias list stays in its own sibling container even when native list unmounts"
  );

  const targetAliasItem = aliasItems.find(item => item.getAttribute("data-lark-assignee-login") === "Xzhhhh414");
  targetAliasItem.dispatchEvent(new f.window.MouseEvent("click", { bubbles: true, cancelable: true }));
  await settle();

  assert.equal(input.value, "Xzhhhh414");
  assert.ok(reactQueries.includes("Xzhhhh414"), "React _valueTracker must observe the programmatic input change");
  assert.equal(targetAliasItem.getAttribute("aria-busy"), "true");

  // Advance past the old 1200ms limit to 3600ms so slow repository responses complete.
  await f.advance(3600);

  const nativeSelected = f.document.querySelector('[data-testid="item-picker-root"] [role="option"]');
  assert.ok(nativeSelected, "Native option should be mounted");
  assert.equal(nativeSelected.getAttribute("aria-selected"), "true");
  assert.match(nativeSelected.textContent, /张勇杰/);
  assert.equal(f.document.querySelectorAll(".github-assignee-alias-result").length, 0);
  assert.equal(targetAliasItem.getAttribute("data-lark-assignee-error"), null);
});

test("single-character Chinese surname query shows alias matches and supports selection", async t => {
  const f = createPickerFixture(t, { withFetchPatch: true });
  const input = f.document.querySelector('input[aria-label="Filter assignees"]');

  attachReactValueTracker(f.window, input, nextQuery => {
    if (nextQuery === "张") {
      f.mountNativeResults([], { empty: true });
    } else if (nextQuery === "YingjieZhang31") {
      f.window.setTimeout(() => {
        f.mountNativeResults(["YingjieZhang31"]);
      }, 400);
    }
  });

  await f.advance(100);
  f.userType(input, "张");
  await f.advance(100);

  const logins = Array.from(f.document.querySelectorAll(".github-assignee-alias-result"))
    .map(item => item.getAttribute("data-lark-assignee-login"));
  assert.deepEqual(logins, ["Xzhhhh414", "YingjieZhang31"]);

  const secondItem = f.document.querySelector('.github-assignee-alias-result[data-lark-assignee-login="YingjieZhang31"]');
  secondItem.dispatchEvent(new f.window.MouseEvent("click", { bubbles: true, cancelable: true }));
  await f.advance(500);

  const nativeItem = f.document.querySelector('[data-testid="item-picker-root"] [role="option"]');
  assert.equal(nativeItem.getAttribute("aria-selected"), "true");
});

test("unique Chinese query rewritten by fetch-patch waits for slow 6.5s response without aborting it", async t => {
  const f = createPickerFixture(t, {
    url: "https://github.com/taptap/android/issues/3309",
    withFetchPatch: true,
  });
  const input = f.document.querySelector('input[aria-label="Filter assignees"]');
  const reactQueries = [];

  await f.advance(100);

  attachReactValueTracker(f.window, input, nextQuery => {
    reactQueries.push(nextQuery);
    const picker = f.document.querySelector('[data-testid="filtered-action-list"]');
    let loading = picker.querySelector(".loading-indicator");
    if (!loading) {
      loading = f.document.createElement("div");
      loading.className = "loading-indicator";
      loading.textContent = "Loading";
      picker.appendChild(loading);
    }
    f.window.fetch(`https://github.com/_ghui/item-pickers/assignees?owner=taptap&repo=android&query=${encodeURIComponent(nextQuery)}&number=3309`);
    f.window.setTimeout(() => {
      loading.remove();
      f.mountNativeResults(["Xzhhhh414"]);
    }, 6500);
  });

  f.userType(input, "张勇杰");
  await f.advance(100);

  const pickerRequests = f.requests.filter(req => req.url.includes("/_ghui/item-pickers/assignees"));
  assert.equal(pickerRequests.length, 1);
  assert.ok(pickerRequests[0].url.includes("query=Xzhhhh414"), "fetch-patch should rewrite unique Chinese name");

  const aliasItem = f.document.querySelector('.github-assignee-alias-result[data-lark-assignee-login="Xzhhhh414"]');
  assert.ok(aliasItem);
  aliasItem.dispatchEvent(new f.window.MouseEvent("click", { bubbles: true, cancelable: true }));
  await settle();

  assert.deepEqual(reactQueries, ["张勇杰"], "Should not restart an already-rewritten in-flight request");
  await f.advance(6600);

  const nativeItem = f.document.querySelector('[data-testid="item-picker-root"] [role="option"]');
  assert.equal(nativeItem.getAttribute("aria-selected"), "true");
});

test("reuses alias DOM nodes across background mutations and cancels pending click if user types a new query", async t => {
  const f = createPickerFixture(t, { withFetchPatch: true });
  const input = f.document.querySelector('input[aria-label="Filter assignees"]');

  attachReactValueTracker(f.window, input, nextQuery => {
    if (nextQuery === "Xzhhhh414") {
      f.window.setTimeout(() => {
        f.mountNativeResults(["Xzhhhh414"]);
      }, 2000);
    }
  });

  await f.advance(100);
  f.userType(input, "张");
  await f.advance(100);

  const firstNode = f.document.querySelector('.github-assignee-alias-result[data-lark-assignee-login="Xzhhhh414"]');
  assert.ok(firstNode);

  // Trigger a background mutation inside the picker container while user is hovering/clicking.
  f.mountNativeResults([], { empty: true });
  await f.advance(100);

  const afterMutationNode = f.document.querySelector('.github-assignee-alias-result[data-lark-assignee-login="Xzhhhh414"]');
  assert.equal(afterMutationNode, firstNode, "Alias result DOM node must be reused so in-flight clicks are not dropped");

  // Start clicking Xzhhhh414, then user types a different query before Xzhhhh414 arrives.
  firstNode.dispatchEvent(new f.window.MouseEvent("click", { bubbles: true, cancelable: true }));
  await settle();
  f.userType(input, "王涛");
  await f.advance(2500);

  const lateNativeItem = f.document.querySelector('[data-testid="item-picker-root"] [role="option"]');
  if (lateNativeItem) {
    assert.equal(lateNativeItem.getAttribute("aria-selected"), "false", "Cancelled pending activation must not select late item");
  }
});

test("warms alias map on assignee filter button interaction and enhances in-place React text updates", async t => {
  const f = createPickerFixture(t, {
    url: "https://github.com/taptap/android/pulls",
    html: `<button type="button" aria-label="Filter by assignee">Filter by assignee</button>`,
    withFetchPatch: true,
  });

  await f.advance(500);
  assert.equal(f.requests.length, 0, "Remains lazy on pulls list page until user interacts");

  f.document.querySelector('button[aria-label="Filter by assignee"]').dispatchEvent(
    new f.window.MouseEvent("mousedown", { bubbles: true })
  );
  await f.advance(100);
  assert.equal(f.requests.length, 1);

  const wrapper = f.document.createElement("div");
  wrapper.innerHTML = pickerHtml({ initialItems: [nativeOptionHtml("wangbax", "wangbax", false)] });
  f.document.body.appendChild(wrapper);
  await f.advance(100);

  const nativeOption = f.document.querySelector('[data-testid="item-picker-root"] [role="option"]');
  assert.match(nativeOption.textContent, /王涛/);

  // Simulate React reusing the same <li> and updating its text node in-place.
  const label = nativeOption.querySelector('[data-component="ActionList.Item.Label"]');
  const desc = nativeOption.querySelector('[data-component="ActionList.Description"]');
  label.firstChild.data = "YBoomer";
  desc.firstChild.data = "Mathic";
  await f.advance(100);

  assert.match(nativeOption.textContent, /赵阳/);
});

test("pressing Enter selects top alias result when no visible native result exists and ignores IME composition", async t => {
  const f = createPickerFixture(t, { withFetchPatch: true });
  const input = f.document.querySelector('input[aria-label="Filter assignees"]');

  attachReactValueTracker(f.window, input, nextQuery => {
    if (nextQuery === "zy") {
      f.mountNativeResults([], { empty: true });
    } else if (nextQuery === "YBoomer") {
      f.window.setTimeout(() => {
        f.mountNativeResults(["YBoomer"]);
      }, 200);
    }
  });

  await f.advance(100);
  f.userType(input, "zy");
  await f.advance(100);

  const composingEnter = new f.window.KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true,
    cancelable: true,
    isComposing: true,
  });
  input.dispatchEvent(composingEnter);
  await settle();
  assert.equal(input.value, "zy", "IME composition Enter must not select");

  const confirmEnter = new f.window.KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true,
    cancelable: true,
    isComposing: false,
  });
  input.dispatchEvent(confirmEnter);
  await f.advance(300);

  const nativeItem = f.document.querySelector('[data-testid="item-picker-root"] [role="option"]');
  assert.equal(nativeItem.getAttribute("aria-selected"), "true");
});

test("PR author filter renders single-select checkmark visuals, isolates author URL state, and cleans up reused nodes", async t => {
  const f = createPickerFixture(t, {
    url: "https://github.com/taptap/server/pulls?q=is%3Apr+state%3Aopen+author%3AXzhhhh414+assignee%3AYBoomer",
    html: `<button type="button" aria-label="Filter by author">Author</button>`,
    withFetchPatch: true,
  });

  await f.advance(300);
  assert.equal(f.requests.length, 0, "Remains lazy until Author filter button interaction");

  f.document.querySelector('button[aria-label="Filter by author"]').dispatchEvent(
    new f.window.MouseEvent("mousedown", { bubbles: true })
  );
  await f.advance(100);
  assert.equal(f.requests.length, 1);

  const wrapper = f.document.createElement("div");
  wrapper.innerHTML = pickerHtml({
    filterKind: "author",
    initialItems: [nativeOptionHtml("wangbax", "wangbax", false)],
  });
  f.document.body.appendChild(wrapper);
  await f.advance(100);

  const nativeOption = f.document.querySelector('[data-testid="item-picker-root"] [role="option"]');
  assert.match(nativeOption.textContent, /王涛/);

  // Simulate React reusing the same <li> in-place for an unmapped user: stale alias must be removed.
  const label = nativeOption.querySelector('[data-component="ActionList.Item.Label"]');
  const desc = nativeOption.querySelector('[data-component="ActionList.Description"]');
  label.firstChild.data = "dependabot[bot]";
  desc.firstChild.data = "dependabot";
  await f.advance(100);
  assert.doesNotMatch(nativeOption.textContent, /王涛/);

  const input = f.document.querySelector('input[aria-label="Filter authors"]');
  attachReactValueTracker(f.window, input, nextQuery => {
    if (nextQuery === "zy") {
      f.mountNativeResults([], { empty: true });
    } else if (nextQuery === "YingjieZhang31") {
      f.window.setTimeout(() => {
        f.mountNativeResults(["YingjieZhang31"]);
      }, 300);
    }
  });

  f.userType(input, "zy");
  await f.advance(100);

  const aliasList = f.document.querySelector(".github-assignee-alias-list");
  assert.equal(aliasList.getAttribute("aria-multiselectable"), "false");
  assert.equal(
    aliasList.querySelectorAll(".prc-ActionList-MultiSelectCheckbox-2OqxZ").length,
    0,
    "Single-select Author picker must not render multi-select checkboxes"
  );

  const xzItem = aliasList.querySelector('[data-lark-assignee-login="Xzhhhh414"]');
  const ybItem = aliasList.querySelector('[data-lark-assignee-login="YBoomer"]');
  assert.equal(xzItem.getAttribute("aria-selected"), "true", "Current URL author:Xzhhhh414 is marked selected");
  assert.ok(xzItem.querySelector(".prc-ActionList-SingleSelectCheckmark-zMd8d"), "Selected author displays checkmark SVG");
  assert.equal(ybItem.getAttribute("aria-selected"), "false", "URL assignee:YBoomer must not leak into Author selection");
  assert.equal(ybItem.querySelector(".prc-ActionList-SingleSelectCheckmark-zMd8d"), null);

  const yjItem = aliasList.querySelector('[data-lark-assignee-login="YingjieZhang31"]');
  yjItem.dispatchEvent(new f.window.MouseEvent("click", { bubbles: true, cancelable: true }));
  await f.advance(400);

  const selectedNative = f.document.querySelector('[data-testid="item-picker-root"] [role="option"]');
  assert.equal(selectedNative.getAttribute("aria-selected"), "true");
});

test("PR author filter selects synthetic author:<login> option for org colleague with 0 PRs in repo and Enter ignores synthetic query item", async t => {
  const f = createPickerFixture(t, {
    url: "https://github.com/taptap/server/pulls/wangbax",
    html: pickerHtml({
      filterKind: "author",
      initialItems: [nativeOptionHtml("wangbax", "wangbax", true)],
    }),
    rows: [
      ["wangbax", "王涛"],
      ["Wr1y1", "王天熠"],
    ],
    withFetchPatch: true,
  });

  const input = f.document.querySelector('input[aria-label="Filter authors"]');
  const picker = f.document.querySelector('[data-testid="filtered-action-list"]');
  const clickedSyntheticLabels = [];

  function mountSyntheticAuthorFilterByUser(queryText) {
    const container = picker.querySelector(".FilteredActionList-Container");
    picker.querySelector('[data-testid="item-picker-root"]')?.remove();
    const ul = f.document.createElement("ul");
    ul.setAttribute("data-testid", "item-picker-root");
    ul.setAttribute("data-component", "ActionList");
    ul.setAttribute("role", "listbox");
    ul.setAttribute("aria-multiselectable", "false");
    ul.innerHTML = nativeOptionHtml(`author:${queryText}`, "Filter by user", false);
    container.appendChild(ul);
    const option = ul.querySelector('[role="option"]');
    option.addEventListener("click", () => {
      clickedSyntheticLabels.push(`author:${queryText}`);
      option.setAttribute("aria-selected", "true");
    });
    return option;
  }

  attachReactValueTracker(f.window, input, nextQuery => {
    let loading = picker.querySelector(".loading-indicator");
    if (!loading) {
      loading = f.document.createElement("div");
      loading.className = "loading-indicator";
      loading.textContent = "Loading";
      picker.appendChild(loading);
    }
    f.window.setTimeout(() => {
      loading.remove();
      mountSyntheticAuthorFilterByUser(nextQuery);
    }, 300);
  });

  await f.advance(100);
  f.userType(input, "王天熠");
  await f.advance(400);

  // Even though native list has visible "author:王天熠 Filter by user", pressing Enter must pick alias Wr1y1.
  let bubbleListenerFired = false;
  input.addEventListener("keydown", () => {
    bubbleListenerFired = true;
  });

  const enterEvent = new f.window.KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true,
    cancelable: true,
    isComposing: false,
  });
  input.dispatchEvent(enterEvent);
  await settle();

  assert.equal(enterEvent.defaultPrevented, true, "Capture-phase Enter handler must prevent default");
  assert.equal(bubbleListenerFired, false, "Capture-phase Enter handler must stop propagation before native combobox listener");
  assert.equal(input.value, "Wr1y1");

  await f.advance(400);
  assert.deepEqual(clickedSyntheticLabels, ["author:Wr1y1"]);
});

