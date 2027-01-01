/* =============================================================
   واجهة التطبيق: الأزرار، الفهرس، البحث، التنقل، الحفظ
   ============================================================= */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const B = window.BookEngine;
  const AR = "٠١٢٣٤٥٦٧٨٩";
  const arNum = (n) => String(n).replace(/\d/g, (d) => AR[+d]);

  const ui = {
    btnPrev: $("btn-prev"),
    btnNext: $("btn-next"),
    btnToc: $("btn-toc"),
    btnSearch: $("btn-search"),
    btnFontInc: $("btn-font-inc"),
    btnFontDec: $("btn-font-dec"),
    progress: $("progress"),
    bbInfo: $("bbInfo"),
    drawer: $("drawer"),
    overlay: $("overlay"),
    drawerClose: $("drawer-close"),
    tocList: $("tocList"),
    tabToc: $("tab-toc"),
    tabSearch: $("tab-search"),
    searchInput: $("searchInput"),
    searchResults: $("searchResults"),
    toast: $("toast"),
  };

  const STORE_KEY = "ajurrumiyya-state-v1";

  /* ------------------------- حفظ الحالة ------------------------- */
  function saveState() {
    try {
      localStorage.setItem(
        STORE_KEY,
        JSON.stringify({
          page: B.currentPageNo() || 1,
          scale: B.scale,
        })
      );
    } catch (e) {}
  }

  function loadState() {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
    } catch (e) {
      return {};
    }
  }

  /* ------------------------- تحديث الواجهة ------------------------- */
  function updateUI() {
    const total = B.pageCount();
    const cur = B.currentPageNo();

    ui.btnPrev.disabled = B.spread <= 0;
    ui.btnNext.disabled = B.spread >= B.spreads - 1;

    ui.progress.max = String(Math.max(1, total));
    ui.progress.value = String(cur || 1);

    if (cur) {
      ui.bbInfo.textContent = "صفحة " + arNum(cur) + " من " + arNum(total);
    } else if (B.atCover()) {
      ui.bbInfo.textContent = "الغلاف";
    } else {
      ui.bbInfo.textContent = "الغلاف الخلفي";
    }
  }

  /* ------------------------- الفهرس ------------------------- */
  function buildTOC() {
    const pages = B.partPages();
    ui.tocList.innerHTML = "";
    window.BOOK.parts.forEach((part) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.innerHTML =
        '<span class="n"></span>' +
        '<span class="t">' + part.title + "</span>" +
        '<span class="pg">ص ' + arNum(pages[part.id] || 1) + "</span>";
      btn.addEventListener("click", () => {
        B.goToPage(pages[part.id] || 1);
        closeDrawer();
        saveState();
      });
      li.appendChild(btn);
      ui.tocList.appendChild(li);
    });
  }

  /* ------------------------- البحث ------------------------- */
  const DIACRITICS = /[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/g;
  function normalize(s) {
    return String(s)
      .replace(DIACRITICS, "")
      .replace(/[\u0623\u0625\u0622\u0671]/g, "\u0627")
      .replace(/\u0629/g, "\u0647")
      .replace(/\u0649/g, "\u064A")
      .replace(/[\u0640]/g, "");
  }

  let searchIndex = null;
  function buildIndex() {
    if (searchIndex) return searchIndex;
    searchIndex = [];
    window.BOOK.parts.forEach((part) => {
      part.blocks.forEach((b) => {
        const text = b.text || (b.items ? b.items.join(" • ") : "");
        if (!text) return;
        searchIndex.push({
          partId: part.id,
          partTitle: part.title,
          raw: text,
          norm: normalize(text),
        });
      });
    });
    return searchIndex;
  }

  function doSearch(q) {
    const query = normalize(q).trim();
    ui.searchResults.innerHTML = "";
    if (query.length < 2) return;

    const hits = buildIndex().filter((it) => it.norm.includes(query)).slice(0, 40);
    if (!hits.length) {
      ui.searchResults.innerHTML = '<div class="sr-empty">لا توجد نتائج مطابقة</div>';
      return;
    }

    const pages = B.partPages();
    hits.forEach((hit) => {
      const idx = hit.norm.indexOf(query);
      const start = Math.max(0, idx - 40);
      const end = Math.min(hit.raw.length, idx + query.length + 60);
      let snippet = hit.raw.slice(start, end);

      // إبراز الكلمة في النص الأصلي
      const plain = normalize(snippet);
      const pIdx = plain.indexOf(query);
      let htmlSnippet;
      if (pIdx >= 0) {
        const before = snippet.slice(0, pIdx);
        const match = snippet.slice(pIdx, pIdx + query.length);
        const after = snippet.slice(pIdx + query.length);
        htmlSnippet = escapeHTML(before) + "<mark>" + escapeHTML(match) + "</mark>" + escapeHTML(after);
      } else {
        htmlSnippet = escapeHTML(snippet);
      }

      const btn = document.createElement("button");
      btn.className = "sr-item";
      btn.innerHTML =
        '<span class="sr-part">' + hit.partTitle + " — ص " + arNum(pages[hit.partId] || 1) + "</span>" +
        (start > 0 ? "…" : "") + htmlSnippet + (end < hit.raw.length ? "…" : "");
      btn.addEventListener("click", () => {
        B.goToPage(pages[hit.partId] || 1);
        closeDrawer();
        saveState();
      });
      ui.searchResults.appendChild(btn);
    });
  }

  function escapeHTML(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  /* ------------------------- اللوحة الجانبية ------------------------- */
  function openDrawer(tab) {
    ui.drawer.classList.add("open");
    ui.drawer.setAttribute("aria-hidden", "false");
    ui.overlay.hidden = false;
    switchTab(tab || "toc");
  }
  function closeDrawer() {
    ui.drawer.classList.remove("open");
    ui.drawer.setAttribute("aria-hidden", "true");
    ui.overlay.hidden = true;
  }
  function switchTab(tab) {
    const isToc = tab === "toc";
    ui.tabToc.hidden = !isToc;
    ui.tabSearch.hidden = isToc;
    document.querySelectorAll(".dtab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tab);
    });
    if (!isToc) setTimeout(() => ui.searchInput.focus(), 60);
  }

  /* ------------------------- تنبيه صغير ------------------------- */
  let toastTimer = null;
  function toast(msg) {
    ui.toast.textContent = msg;
    ui.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui.toast.classList.remove("show"), 1600);
  }

  /* ------------------------- الأحداث ------------------------- */
  function bind() {
    ui.btnNext.addEventListener("click", () => {
      B.next();
      saveState();
    });
    ui.btnPrev.addEventListener("click", () => {
      B.prev();
      saveState();
    });

    ui.btnToc.addEventListener("click", () => openDrawer("toc"));
    ui.btnSearch.addEventListener("click", () => openDrawer("search"));
    ui.drawerClose.addEventListener("click", closeDrawer);
    ui.overlay.addEventListener("click", closeDrawer);

    document.querySelectorAll(".dtab").forEach((b) => {
      b.addEventListener("click", () => switchTab(b.dataset.tab));
    });

    ui.progress.addEventListener("input", () => {
      B.goToPage(parseInt(ui.progress.value, 10) || 1);
      saveState();
    });

    ui.btnFontInc.addEventListener("click", () => {
      B.setScale(B.scale + 0.08);
      saveState();
      toast("تكبير الخط");
    });
    ui.btnFontDec.addEventListener("click", () => {
      B.setScale(B.scale - 0.08);
      saveState();
      toast("تصغير الخط");
    });

    ui.searchInput.addEventListener("input", (e) => doSearch(e.target.value));

    // لوحة المفاتيح
    document.addEventListener("keydown", (e) => {
      if (e.target && /input|textarea/i.test(e.target.tagName)) {
        if (e.key === "Escape") closeDrawer();
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "PageDown" || e.key === " ") {
        e.preventDefault();
        B.next();
        saveState();
      } else if (e.key === "ArrowRight" || e.key === "PageUp") {
        e.preventDefault();
        B.prev();
        saveState();
      } else if (e.key === "Home") {
        B.goToPage(1);
        saveState();
      } else if (e.key === "Escape") {
        closeDrawer();
      }
    });

    // اللمس (السحب)
    let touchX = null, touchY = null;
    const stage = $("stage");
    stage.addEventListener(
      "touchstart",
      (e) => {
        touchX = e.touches[0].clientX;
        touchY = e.touches[0].clientY;
      },
      { passive: true }
    );
    stage.addEventListener(
      "touchend",
      (e) => {
        if (touchX === null) return;
        const dx = e.changedTouches[0].clientX - touchX;
        const dy = e.changedTouches[0].clientY - touchY;
        touchX = null;
        if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy)) return;
        // في العربية: السحب لليسار = الصفحة التالية
        if (dx < 0) B.next();
        else B.prev();
        saveState();
      },
      { passive: true }
    );

    // النقر على الغلاف لفتح الكتاب، والنقر على أطراف الصفحة للتقليب
    elsOnClick();

    // تغيير حجم النافذة
    let rt = null;
    window.addEventListener("resize", () => {
      clearTimeout(rt);
      rt = setTimeout(() => {
        const cur = B.currentPageNo();
        B.rebuild();
        if (cur) B.goToPage(cur);
        updateUI();
      }, 180);
    });
  }

  function elsOnClick() {
    const book = $("book");
    book.addEventListener("click", (e) => {
      const rect = book.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const w = rect.width;
      if (B.atCover()) {
        B.next();
        saveState();
        return;
      }
      if (x < w * 0.3) {
        B.next();
      } else if (x > w * 0.7) {
        B.prev();
      } else {
        return;
      }
      saveState();
    });
  }

  /* ------------------------- الإقلاع ------------------------- */
  function boot() {
    const saved = loadState();
    B.scale = typeof saved.scale === "number" ? saved.scale : 1;
    B.onUpdate = updateUI;

    B.rebuild();
    buildTOC();
    bind();
    updateUI();

    if (saved.page && saved.page > 1) {
      B.goToPage(saved.page);
    }

    // إعادة بناء الفهرس بعد كل تعديل للخط
    const origSetScale = B.setScale;
    B.setScale = function (s) {
      origSetScale(s);
      buildTOC();
      updateUI();
    };

    if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
      window.addEventListener("load", () => {
        try {
          navigator.serviceWorker.register("sw.js").catch(() => {});
        } catch (e) {}
      });
    }
  }

  // انتظار تحميل الخطوط قبل التنسيق
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => setTimeout(boot, 30));
  } else {
    window.addEventListener("load", boot);
  }
})();
