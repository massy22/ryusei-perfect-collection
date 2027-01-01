(function () {
  "use strict";

  var script = document.currentScript;
  if (!script) return;
  var mode = script.getAttribute("data-mode") || "filter";
  var pageKey = script.getAttribute("data-page-key") || window.location.pathname;
  var storageKey = "chipcom:checklist:" + pageKey;
  var isChecklist = mode === "checklist";

  function normalizeText(str) {
    if (!str) return "";
    // NFKC + lowercase + katakana -> hiragana for forgiving Japanese search
    return str
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\u30a1-\u30f6]/g, function (ch) {
        return String.fromCharCode(ch.charCodeAt(0) - 0x60);
      })
      .replace(/\s+/g, " ")
      .trim();
  }

  function normalizeAttr(str) {
    var s = (str || "").normalize("NFKC").trim();
    if (!s) return "";
    if (s === "火" || s === "炎" || s.indexOf("火") === 0 || s.indexOf("炎") === 0) return "炎";
    if (s === "水" || s.indexOf("水") === 0) return "水";
    if (s === "電" || s === "電気" || s.indexOf("電") === 0) return "電気";
    if (s === "木" || s.indexOf("木") === 0) return "木";
    if (s === "無" || s.indexOf("無") === 0) return "無";
    return "";
  }

  function loadCheckedSet() {
    try {
      var raw = window.localStorage.getItem(storageKey);
      if (!raw) return new Set();
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? new Set(arr) : new Set();
    } catch (_) {
      return new Set();
    }
  }

  function saveCheckedSet(set) {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(Array.from(set)));
    } catch (_) {
      // Ignore storage quota or private-mode errors
    }
  }

  function isSkippedTable(table, headers) {
    if (table.hasAttribute("data-no-tools")) return true;
    var tbody = table.tBodies && table.tBodies[0];
    if (!tbody || tbody.rows.length === 0) return true;
    if (headers.length === 0) return true;

    // Matrix or layout-only tables
    var joined = headers.join(" ");
    if (joined.indexOf("数字\\絵柄") !== -1 || joined.indexOf("形態") !== -1 || headers[0] === "対象作") return true;
    if (headers.length >= 10 && headers.filter(function (h) { return h === "ランク"; }).length >= 2) {
      return true;
    }

    // Multi-shop side-by-side layout tables (e.g. 品名|価格|品名|価格...)
    var firstRowText = Array.from(tbody.rows[0].cells).map(function (c) {
      return c.textContent.trim();
    });
    var hinmeiCount = firstRowText.filter(function (t) { return t === "品名"; }).length;
    if (hinmeiCount >= 2) return true;

    return false;
  }

  function detectColumns(headers) {
    var namePriority = [
      "カード名",
      "ウイルス名",
      "武器名",
      "アビリティ名",
      "名前",
      "人名",
      "アイテム名",
      "あんごう",
      "GA",
      "名称",
      "フォルダ名",
      "場所",
      "詳細",
      "品名"
    ];
    var nameCol = -1;
    for (var p = 0; p < namePriority.length; p++) {
      for (var i = 0; i < headers.length; i++) {
        if (headers[i].indexOf(namePriority[p]) !== -1) {
          nameCol = i;
          break;
        }
      }
      if (nameCol !== -1) break;
    }
    if (nameCol === -1) {
      nameCol = headers[0] === "番号" && headers.length > 1 ? 1 : 0;
    }

    var attrCol = -1;
    var subKeyCol = -1;
    for (var j = 0; j < headers.length; j++) {
      if (headers[j] === "属性") attrCol = j;
      if (headers[j] === "消費P" || headers[j] === "容量" || headers[j] === "レベル") {
        subKeyCol = j;
      }
    }
    return { nameCol: nameCol, attrCol: attrCol, subKeyCol: subKeyCol };
  }

  function init() {
    var article = document.querySelector("article.book-article");
    if (!article) return;

    var rawTables = Array.from(article.querySelectorAll("table"));
    var targetTables = [];
    for (var i = 0; i < rawTables.length; i++) {
      var tbl = rawTables[i];
      var ths = tbl.tHead && tbl.tHead.rows[0] ? Array.from(tbl.tHead.rows[0].cells) : [];
      var headers = ths.map(function (th) { return th.textContent.trim(); });
      if (!isSkippedTable(tbl, headers)) {
        targetTables.push({ table: tbl, headers: headers });
      }
    }
    if (targetTables.length === 0) return;

    var checkedSet = isChecklist ? loadCheckedSet() : new Set();
    var allItems = [];
    var attrCounts = { 炎: 0, 水: 0, 電気: 0, 木: 0, 無: 0 };

    targetTables.forEach(function (entry, tIdx) {
      var tbl = entry.table;
      var headers = entry.headers;
      var cols = detectColumns(headers);
      var tbody = tbl.tBodies[0];
      var rows = Array.from(tbody.rows);
      var isAbilitySubKey = headers.indexOf("消費P") !== -1;

      if (isChecklist) {
        tbl.classList.add("sf-checklist-table");
        var headTh = document.createElement("th");
        headTh.className = "sf-check-col";
        headTh.setAttribute("aria-label", "入手済み");
        headTh.textContent = "済";
        tbl.tHead.rows[0].insertBefore(headTh, tbl.tHead.rows[0].firstChild);
      }

      var groups = [];
      var currentGroup = null;
      var lastPrimaryName = "";
      var seenKeyCounts = Object.create(null);

      rows.forEach(function (tr) {
        var cells = Array.from(tr.cells);
        var nameCellText = cells[cols.nameCol] ? cells[cols.nameCol].textContent.trim() : "";
        var subText = cols.subKeyCol !== -1 && cells[cols.subKeyCol] ? cells[cols.subKeyCol].textContent.trim() : "";

        var startsNew = false;
        if (nameCellText !== "") {
          startsNew = true;
          lastPrimaryName = nameCellText;
        } else if (isAbilitySubKey && subText !== "" && lastPrimaryName !== "") {
          startsNew = true;
        } else if (!currentGroup) {
          startsNew = true;
        }

        if (startsNew) {
          var baseLabel = nameCellText || (lastPrimaryName + (subText ? " (" + subText + ")" : ""));
          var rawKey = tIdx + ":" + normalizeText(baseLabel) + (subText && nameCellText ? ":" + normalizeText(subText) : "");
          seenKeyCounts[rawKey] = (seenKeyCounts[rawKey] || 0) + 1;
          var itemKey = seenKeyCounts[rawKey] > 1 ? rawKey + "#" + seenKeyCounts[rawKey] : rawKey;

          var attrVal = cols.attrCol !== -1 && cells[cols.attrCol]
            ? normalizeAttr(cells[cols.attrCol].textContent)
            : "";
          if (attrVal && attrCounts[attrVal] !== undefined) {
            attrCounts[attrVal]++;
          }

          currentGroup = {
            key: itemKey,
            label: baseLabel,
            attr: attrVal,
            rows: [tr],
            table: tbl,
            searchText: "",
            checkbox: null
          };
          groups.push(currentGroup);
        } else {
          currentGroup.rows.push(tr);
        }
      });

      groups.forEach(function (g) {
        var combined = g.rows.map(function (r) { return r.textContent; }).join(" ");
        g.searchText = normalizeText(combined + " " + g.label);

        if (isChecklist) {
          var checked = checkedSet.has(g.key);
          g.rows.forEach(function (r, rIdx) {
            var td = document.createElement("td");
            td.className = "sf-check-col";
            if (rIdx === 0) {
              var cb = document.createElement("input");
              cb.type = "checkbox";
              cb.className = "sf-check-input";
              cb.checked = checked;
              cb.setAttribute("aria-label", g.label + " を入手済みにする");
              cb.addEventListener("change", function () {
                if (cb.checked) {
                  checkedSet.add(g.key);
                } else {
                  checkedSet.delete(g.key);
                }
                g.rows.forEach(function (rowEl) {
                  rowEl.classList.toggle("sf-row-checked", cb.checked);
                });
                saveCheckedSet(checkedSet);
                updateProgress();
                if (state.uncollectedOnly) applyFilter();
              });
              td.appendChild(cb);
              g.checkbox = cb;
            }
            if (checked) r.classList.add("sf-row-checked");
            r.insertBefore(td, r.firstChild);
          });
        }

        allItems.push(g);
      });

      entry.groups = groups;
    });

    if (allItems.length === 0) return;

    // Detect if attribute filter is meaningful (at least 2 distinct attributes)
    var activeAttrs = ["炎", "水", "電気", "木", "無"].filter(function (a) {
      return attrCounts[a] > 0;
    });
    var showAttrFilter = activeAttrs.length >= 2;

    var state = {
      query: "",
      attr: "",
      uncollectedOnly: false
    };

    // Build toolbar DOM
    var panel = document.createElement("section");
    panel.className = "sf-table-tools";
    panel.setAttribute("aria-label", "一覧の絞り込みツール");

    var topRow = document.createElement("div");
    topRow.className = "sf-table-tools__row";

    var searchWrap = document.createElement("div");
    searchWrap.className = "sf-table-tools__search";
    var searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.className = "sf-table-tools__input";
    searchInput.placeholder = "キーワードで絞り込み（名前・エリア・入手先など）";
    searchInput.setAttribute("aria-label", "一覧をキーワードで絞り込み");
    var clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "sf-table-tools__clear";
    clearBtn.textContent = "×";
    clearBtn.title = "検索をクリア";
    clearBtn.setAttribute("aria-label", "検索をクリア");
    clearBtn.hidden = true;
    searchWrap.appendChild(searchInput);
    searchWrap.appendChild(clearBtn);
    topRow.appendChild(searchWrap);

    var uncollectedBtn = null;
    if (isChecklist) {
      uncollectedBtn = document.createElement("button");
      uncollectedBtn.type = "button";
      uncollectedBtn.className = "sf-table-tools__toggle";
      uncollectedBtn.setAttribute("aria-pressed", "false");
      uncollectedBtn.textContent = "未入手のみ";
      uncollectedBtn.addEventListener("click", function () {
        state.uncollectedOnly = !state.uncollectedOnly;
        uncollectedBtn.setAttribute("aria-pressed", String(state.uncollectedOnly));
        uncollectedBtn.classList.toggle("is-active", state.uncollectedOnly);
        applyFilter();
      });
      topRow.appendChild(uncollectedBtn);
    }

    var countSpan = document.createElement("span");
    countSpan.className = "sf-table-tools__count";
    countSpan.setAttribute("aria-live", "polite");
    topRow.appendChild(countSpan);
    panel.appendChild(topRow);

    var attrButtons = [];
    if (showAttrFilter) {
      var attrRow = document.createElement("div");
      attrRow.className = "sf-table-tools__attrs";
      attrRow.setAttribute("role", "group");
      attrRow.setAttribute("aria-label", "属性で絞り込み");

      var attrList = [""].concat(activeAttrs);
      attrList.forEach(function (attrKey) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "sf-attr-chip" + (attrKey === "" ? " is-active" : "");
        if (attrKey) btn.setAttribute("data-attr", attrKey);
        btn.textContent = attrKey === "" ? "全属性" : attrKey;
        btn.addEventListener("click", function () {
          state.attr = attrKey;
          attrButtons.forEach(function (b) {
            b.classList.toggle("is-active", b === btn);
          });
          applyFilter();
        });
        attrButtons.push(btn);
        attrRow.appendChild(btn);
      });
      panel.appendChild(attrRow);
    }

    var progressText = null;
    var progressFill = null;
    if (isChecklist) {
      var progRow = document.createElement("div");
      progRow.className = "sf-table-tools__progress";

      var progHeader = document.createElement("div");
      progHeader.className = "sf-table-tools__progress-meta";

      progressText = document.createElement("span");
      progressText.className = "sf-table-tools__progress-text";
      progHeader.appendChild(progressText);

      var resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "sf-table-tools__reset";
      resetBtn.textContent = "チェックをリセット";
      resetBtn.addEventListener("click", function () {
        if (checkedSet.size === 0) return;
        if (!window.confirm("このページの入手済みチェックをすべてリセットしますか？")) return;
        checkedSet.clear();
        saveCheckedSet(checkedSet);
        allItems.forEach(function (g) {
          if (g.checkbox) g.checkbox.checked = false;
          g.rows.forEach(function (r) { r.classList.remove("sf-row-checked"); });
        });
        updateProgress();
        applyFilter();
      });
      progHeader.appendChild(resetBtn);
      progRow.appendChild(progHeader);

      var track = document.createElement("div");
      track.className = "sf-progress-track";
      progressFill = document.createElement("div");
      progressFill.className = "sf-progress-fill";
      track.appendChild(progressFill);
      progRow.appendChild(track);

      panel.appendChild(progRow);
    }

    var emptyMsg = document.createElement("div");
    emptyMsg.className = "sf-table-tools__empty";
    emptyMsg.hidden = true;
    var emptyText = document.createElement("span");
    emptyText.textContent = "条件に一致する項目がありません。";
    var emptyReset = document.createElement("button");
    emptyReset.type = "button";
    emptyReset.className = "sf-table-tools__empty-btn";
    emptyReset.textContent = "絞り込みをクリア";
    emptyReset.addEventListener("click", function () {
      searchInput.value = "";
      state.query = "";
      state.attr = "";
      state.uncollectedOnly = false;
      clearBtn.hidden = true;
      if (uncollectedBtn) {
        uncollectedBtn.classList.remove("is-active");
        uncollectedBtn.setAttribute("aria-pressed", "false");
      }
      attrButtons.forEach(function (b, idx) {
        b.classList.toggle("is-active", idx === 0);
      });
      applyFilter();
    });
    emptyMsg.appendChild(emptyText);
    emptyMsg.appendChild(emptyReset);
    panel.appendChild(emptyMsg);

    // Insert toolbar before first target table's section (nearest preceding H2 or the table itself)
    var anchorNode = targetTables[0].table;
    var cur = targetTables[0].table.previousElementSibling;
    while (cur) {
      if (cur.tagName === "H2") {
        anchorNode = cur;
        break;
      }
      if (cur.tagName === "TABLE") break;
      cur = cur.previousElementSibling;
    }
    if (anchorNode && anchorNode.parentNode) {
      anchorNode.parentNode.insertBefore(panel, anchorNode);
    }

    function updateProgress() {
      if (!isChecklist || !progressText || !progressFill) return;
      var total = allItems.length;
      var done = 0;
      for (var k = 0; k < total; k++) {
        if (checkedSet.has(allItems[k].key)) done++;
      }
      var pct = total > 0 ? Math.round((done / total) * 100) : 0;
      progressText.textContent = "進捗: " + done + " / " + total + " (" + pct + "%) ※このブラウザに自動保存";
      progressFill.style.width = pct + "%";
    }

    function isHeadingForTableOnly(el) {
      return el && (el.tagName === "H3" || el.tagName === "H4");
    }

    function applyFilter() {
      var tokens = normalizeText(state.query).split(" ").filter(Boolean);
      var filtering = tokens.length > 0 || state.attr !== "" || state.uncollectedOnly;
      var visibleCount = 0;

      targetTables.forEach(function (entry) {
        var tableVisible = 0;
        entry.groups.forEach(function (g) {
          var match = true;
          if (state.attr && g.attr !== state.attr) match = false;
          if (match && state.uncollectedOnly && checkedSet.has(g.key)) match = false;
          if (match && tokens.length > 0) {
            for (var t = 0; t < tokens.length; t++) {
              if (g.searchText.indexOf(tokens[t]) === -1) {
                match = false;
                break;
              }
            }
          }
          g.rows.forEach(function (r) {
            r.hidden = !match;
          });
          if (match) {
            tableVisible++;
            visibleCount++;
          }
        });

        var hideTable = filtering && tableVisible === 0;
        entry.table.hidden = hideTable;
        var prev = entry.table.previousElementSibling;
        if (isHeadingForTableOnly(prev)) {
          prev.hidden = hideTable;
        }
      });

      countSpan.textContent = filtering
        ? visibleCount + " / " + allItems.length + " 件表示"
        : "全 " + allItems.length + " 件";
      emptyMsg.hidden = !(filtering && visibleCount === 0);
    }

    searchInput.addEventListener("input", function () {
      state.query = searchInput.value;
      clearBtn.hidden = state.query.length === 0;
      applyFilter();
    });

    clearBtn.addEventListener("click", function () {
      searchInput.value = "";
      state.query = "";
      clearBtn.hidden = true;
      searchInput.focus();
      applyFilter();
    });

    updateProgress();
    applyFilter();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
