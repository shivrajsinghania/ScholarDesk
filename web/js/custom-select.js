/**
 * Custom Professional Select Dropdown Enhancer
 * Transparently wraps native <select> elements so all existing IDs, .value,
 * change listeners, form resets, and dynamic option updates keep working 100%.
 */

const ENHANCED_FLAG = "dtCustomSelectInit";
let _activePopover = null;
let _activeSelect = null;
let _activeTrigger = null;
let _popoverSearchInput = null;
let _popoverListEl = null;
let _highlightIndex = -1;
let _visibleOptions = [];

// Patch HTMLSelectElement.prototype.value once so programmatic `sel.value = ...` updates custom label immediately
let _valuePatched = false;
function ensureValueSetterHook() {
  if (_valuePatched) return;
  _valuePatched = true;
  const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
  if (!desc || !desc.get || !desc.set) return;
  Object.defineProperty(HTMLSelectElement.prototype, "value", {
    configurable: true,
    enumerable: desc.enumerable,
    get() {
      return desc.get.call(this);
    },
    set(val) {
      desc.set.call(this, val);
      if (this._dtSyncLabel) this._dtSyncLabel();
    },
  });
}

function closeActivePopover(restoreFocus = false) {
  if (_activePopover) {
    _activePopover.remove();
    _activePopover = null;
  }
  if (_activeTrigger) {
    _activeTrigger.classList.remove("is-open");
    _activeTrigger.setAttribute("aria-expanded", "false");
    if (restoreFocus) _activeTrigger.focus({ preventScroll: true });
  }
  _activeSelect = null;
  _activeTrigger = null;
  _popoverSearchInput = null;
  _popoverListEl = null;
  _highlightIndex = -1;
  _visibleOptions = [];
}

function getSelectedLabel(selectEl) {
  const idx = selectEl.selectedIndex;
  if (idx >= 0 && selectEl.options[idx]) {
    return selectEl.options[idx].textContent || selectEl.options[idx].label || "";
  }
  if (selectEl.options.length > 0) {
    return selectEl.options[0].textContent || "";
  }
  return "Select...";
}

function positionPopover(triggerEl, popEl) {
  const rect = triggerEl.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 12;
  const gap = 6;
  const minW = Math.max(rect.width, 110);
  const maxW = Math.min(Math.max(minW, 280), vw - 20);
  popEl.style.minWidth = `${Math.min(minW, vw - 20)}px`;
  popEl.style.maxWidth = `${maxW}px`;
  popEl.style.width = `${Math.min(rect.width, vw - 20)}px`;

  // Temporarily clear maxHeight to measure natural height accurately
  popEl.style.maxHeight = "";
  const naturalH = Math.min(popEl.scrollHeight || 260, 300);
  const spaceBelow = Math.max(0, vh - rect.bottom - margin - gap);
  const spaceAbove = Math.max(0, rect.top - margin - gap);

  const openDown = spaceBelow >= naturalH || (spaceBelow >= 220 && spaceBelow >= spaceAbove) || spaceBelow >= spaceAbove;
  const availSpace = openDown ? spaceBelow : spaceAbove;
  const cappedMaxH = Math.max(120, Math.min(300, Math.floor(availSpace)));
  popEl.style.maxHeight = `${cappedMaxH}px`;

  if (openDown) {
    popEl.style.top = `${Math.round(rect.bottom + gap)}px`;
    popEl.style.bottom = "auto";
    popEl.classList.remove("drop-up");
  } else {
    popEl.style.top = "auto";
    popEl.style.bottom = `${Math.round(vh - rect.top + gap)}px`;
    popEl.classList.add("drop-up");
  }

  let left = rect.left;
  const actualW = Math.max(rect.width, popEl.offsetWidth || minW);
  if (left + actualW > vw - 10) {
    left = Math.max(10, vw - actualW - 10);
  }

  popEl.style.left = `${Math.round(left)}px`;
}

function renderPopoverOptions(selectEl, filterText = "") {
  if (!_popoverListEl) return;
  const q = (filterText || "").trim().toLowerCase();
  const allOpts = Array.from(selectEl.options);
  _visibleOptions = allOpts.filter((opt) => {
    if (opt.hidden) return false;
    if (!q) return true;
    return (opt.textContent || "").toLowerCase().includes(q);
  });

  if (!_visibleOptions.length) {
    _popoverListEl.innerHTML = `<div class="dt-select-empty">No matching options</div>`;
    _highlightIndex = -1;
    return;
  }

  const currentVal = selectEl.value;
  _highlightIndex = _visibleOptions.findIndex((o) => o.value === currentVal);

  _popoverListEl.innerHTML = "";
  _visibleOptions.forEach((opt, idx) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "dt-select-option";
    item.setAttribute("role", "option");
    const isSel = opt.value === currentVal;
    if (isSel) {
      item.classList.add("is-selected");
      item.setAttribute("aria-selected", "true");
    }
    if (opt.disabled) {
      item.disabled = true;
      item.classList.add("is-disabled");
    }
    if (idx === _highlightIndex) item.classList.add("is-highlighted");

    const labelSpan = document.createElement("span");
    labelSpan.className = "dt-select-option-label";
    labelSpan.textContent = opt.textContent || "";
    item.appendChild(labelSpan);

    if (isSel) {
      const check = document.createElement("span");
      check.className = "dt-select-check";
      check.setAttribute("aria-hidden", "true");
      check.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
      item.appendChild(check);
    }

    item.addEventListener("mouseenter", () => {
      const items = _popoverListEl?.querySelectorAll(".dt-select-option") || [];
      items.forEach((el, i) => el.classList.toggle("is-highlighted", i === idx));
      _highlightIndex = idx;
    });
    item.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (opt.disabled) return;
      selectOption(selectEl, opt.value);
    });
    _popoverListEl.appendChild(item);
  });
}

function setHighlight(idx) {
  if (!_popoverListEl) return;
  const items = _popoverListEl.querySelectorAll(".dt-select-option");
  items.forEach((el, i) => el.classList.toggle("is-highlighted", i === idx));
  _highlightIndex = idx;
  if (items[idx]) {
    const el = items[idx];
    const top = el.offsetTop;
    const bottom = top + el.offsetHeight;
    if (top < _popoverListEl.scrollTop) _popoverListEl.scrollTop = top;
    else if (bottom > _popoverListEl.scrollTop + _popoverListEl.clientHeight) {
      _popoverListEl.scrollTop = bottom - _popoverListEl.clientHeight;
    }
  }
}

function selectOption(selectEl, value) {
  const prev = selectEl.value;
  selectEl.value = value;
  if (selectEl._dtSyncLabel) selectEl._dtSyncLabel();
  closeActivePopover(true);
  if (prev !== value) {
    selectEl.dispatchEvent(new Event("change", { bubbles: true }));
    selectEl.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

function openPopover(selectEl, triggerEl) {
  if (_activeSelect === selectEl) {
    closeActivePopover(true);
    return;
  }
  closeActivePopover(false);
  if (selectEl.disabled) return;

  _activeSelect = selectEl;
  _activeTrigger = triggerEl;
  triggerEl.classList.add("is-open");
  triggerEl.setAttribute("aria-expanded", "true");

  const pop = document.createElement("div");
  pop.className = "dt-select-popover";
  pop.setAttribute("role", "listbox");

  const showSearch = selectEl.options.length >= 8;
  if (showSearch) {
    const searchWrap = document.createElement("div");
    searchWrap.className = "dt-select-search-wrap";
    const inp = document.createElement("input");
    inp.type = "text";
    inp.className = "dt-select-search";
    inp.placeholder = "Search...";
    inp.autocomplete = "off";
    inp.addEventListener("input", () => renderPopoverOptions(selectEl, inp.value));
    inp.addEventListener("keydown", handlePopoverKeydown);
    searchWrap.appendChild(inp);
    pop.appendChild(searchWrap);
    _popoverSearchInput = inp;
  }

  const listEl = document.createElement("div");
  listEl.className = "dt-select-list";
  pop.appendChild(listEl);
  _popoverListEl = listEl;

  document.body.appendChild(pop);
  _activePopover = pop;

  renderPopoverOptions(selectEl, "");
  listEl.scrollTop = 0;
  positionPopover(triggerEl, pop);
  requestAnimationFrame(() => {
    pop.classList.add("is-visible");
    if (_popoverSearchInput && window.innerWidth > 720) {
      _popoverSearchInput.focus({ preventScroll: true });
    }
  });
}

function handlePopoverKeydown(e) {
  if (!_activeSelect || !_popoverListEl) return;
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    closeActivePopover(true);
    return;
  }
  if (e.key === "ArrowDown") {
    e.preventDefault();
    if (!_visibleOptions.length) return;
    const next = (_highlightIndex + 1) % _visibleOptions.length;
    setHighlight(next);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (!_visibleOptions.length) return;
    const prev = (_highlightIndex - 1 + _visibleOptions.length) % _visibleOptions.length;
    setHighlight(prev);
  } else if (e.key === "Enter") {
    e.preventDefault();
    if (_highlightIndex >= 0 && _visibleOptions[_highlightIndex] && !_visibleOptions[_highlightIndex].disabled) {
      selectOption(_activeSelect, _visibleOptions[_highlightIndex].value);
    }
  }
}

export function enhanceSelectElement(selectEl) {
  if (!selectEl || selectEl.tagName !== "SELECT") return;
  if (selectEl.multiple || selectEl.size > 1) return;
  if (selectEl.dataset.nativeSelect === "true" || selectEl.dataset[ENHANCED_FLAG] === "1") return;
  if (!selectEl.parentNode) return;

  selectEl.dataset[ENHANCED_FLAG] = "1";

  const wrap = document.createElement("div");
  wrap.className = "dt-select-wrap";
  if (selectEl.classList.contains("compact-select")) wrap.classList.add("is-compact");
  if (selectEl.classList.contains("hidden")) wrap.classList.add("hidden");

  // Preserve inline width or flex styling if the select sits inside a toolbar
  const parent = selectEl.parentNode;
  parent.insertBefore(wrap, selectEl);
  wrap.appendChild(selectEl);
  selectEl.classList.add("dt-native-select-hidden");
  selectEl.tabIndex = -1;

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "dt-select-trigger";
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  if (selectEl.disabled) trigger.disabled = true;

  const labelEl = document.createElement("span");
  labelEl.className = "dt-select-label";
  const caretEl = document.createElement("span");
  caretEl.className = "dt-select-caret";
  caretEl.setAttribute("aria-hidden", "true");
  caretEl.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`;

  trigger.appendChild(labelEl);
  trigger.appendChild(caretEl);
  wrap.appendChild(trigger);

  const syncLabel = () => {
    const txt = getSelectedLabel(selectEl);
    labelEl.textContent = txt;
    const isEmptyVal = selectEl.value === "";
    labelEl.classList.toggle("is-placeholder", isEmptyVal && txt.toLowerCase().startsWith("select"));
    trigger.disabled = Boolean(selectEl.disabled);
    wrap.classList.toggle("hidden", selectEl.classList.contains("hidden"));
    if (_activeSelect === selectEl) {
      renderPopoverOptions(selectEl, _popoverSearchInput ? _popoverSearchInput.value : "");
    }
  };
  selectEl._dtSyncLabel = syncLabel;
  syncLabel();

  trigger.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openPopover(selectEl, trigger);
  });

  trigger.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
      if (_activeSelect !== selectEl) {
        e.preventDefault();
        openPopover(selectEl, trigger);
      } else {
        handlePopoverKeydown(e);
      }
    } else if (e.key === "Escape" && _activeSelect === selectEl) {
      e.preventDefault();
      closeActivePopover(true);
    }
  });

  selectEl.addEventListener("change", syncLabel);

  // Sync when form.reset() runs
  if (selectEl.form) {
    selectEl.form.addEventListener("reset", () => {
      setTimeout(syncLabel, 0);
    });
  }

  // Watch option list or class/disabled changes on the native <select>
  const mo = new MutationObserver(() => syncLabel());
  mo.observe(selectEl, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "class"] });
}

export function initCustomSelects() {
  ensureValueSetterHook();
  document.querySelectorAll("select").forEach(enhanceSelectElement);

  // Enhance any dynamically inserted <select> elements (modals, ID card controls, etc.)
  const bodyObserver = new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.tagName === "SELECT") {
          enhanceSelectElement(node);
        } else if (node.querySelectorAll) {
          const inner = node.querySelectorAll("select");
          if (inner.length) inner.forEach(enhanceSelectElement);
        }
      }
    }
  });
  bodyObserver.observe(document.body, { childList: true, subtree: true });

  // Global close handlers
  document.addEventListener("click", (e) => {
    if (!_activePopover) return;
    if (_activePopover.contains(e.target) || (_activeTrigger && _activeTrigger.contains(e.target))) return;
    closeActivePopover(false);
  });

  window.addEventListener("resize", () => {
    if (_activePopover && _activeTrigger) positionPopover(_activeTrigger, _activePopover);
  });

  window.addEventListener("scroll", (e) => {
    if (!_activePopover) return;
    if (_activePopover.contains(e.target)) return;
    closeActivePopover(false);
  }, true);
}
