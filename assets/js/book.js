/* =============================================================
   محرّك الكتاب: تنسيق الصفحات، التقليب، والعرض
   ============================================================= */
(function () {
  "use strict";

  const AR = "٠١٢٣٤٥٦٧٨٩";
  const arNum = (n) => String(n).replace(/\d/g, (d) => AR[+d]);

  const esc = (s) =>
    String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const rich = (s) =>
    esc(s).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

  /* ------------------------- عناصر DOM ------------------------- */
  const $ = (id) => document.getElementById(id);

  const els = {
    book: $("book"),
    slotLeft: $("slotLeft"),
    slotRight: $("slotRight"),
    leaf: $("leaf"),
    leafFront: $("leafFront"),
    leafBack: $("leafBack"),
    measurePage: $("measurePage"),
    measureBody: $("measureBody"),
    stage: $("stage"),
    progress: $("progress"),
    bbInfo: $("bbInfo"),
  };

  const FLIP_MS = 780;

  /* ------------------------- حالة الكتاب ------------------------- */
  const Book = {
    pages: [],
    spreads: 0,
    spread: 0,
    mode: "spread",
    scale: 1,
    pageW: 430,
    pageH: 632,
    busy: false,
    queue: null,
    partPages: {},
    onUpdate: null,
    ready: false,
  };

  /* ------------------------- القياس والأبعاد ------------------------- */
  function computeGeometry() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const topH = 52, bottomH = 46;
    const stageH = vh - topH - bottomH;
    const ratio = 0.68; // نسبة عرض الصفحة إلى ارتفاعها

    let mode = vw >= 900 ? "spread" : "single";
    let pageW, pageH;

    if (mode === "spread") {
      const availW = Math.min(vw, 1500) - 150;
      const availH = stageH - 40;
      pageW = Math.min(availW / 2, availH * ratio);
      if (pageW < 330) mode = "single";
    }
    if (mode === "single") {
      const availW = Math.min(vw, 900) - 26;
      const availH = stageH - 26;
      pageW = Math.min(availW, availH * ratio);
      pageW = Math.max(240, Math.min(pageW, 520));
    }

    pageW = Math.round(pageW);
    pageH = Math.round(pageW / ratio);

    Book.mode = mode;
    Book.pageW = pageW;
    Book.pageH = pageH;

    const root = document.documentElement.style;
    root.setProperty("--page-w", pageW + "px");
    root.setProperty("--page-h", pageH + "px");
    root.setProperty("--frame", Math.round(pageW * 0.052) + "px");
    root.setProperty("--fs", (pageW * 0.0445 * Book.scale).toFixed(2) + "px");
    els.book.classList.toggle("single", mode === "single");
    els.book.style.setProperty("--cw", pageW + "px");

    // مقاس صفحة القياس
    els.measurePage.style.width = pageW + "px";
    els.measurePage.style.height = pageH + "px";
  }

  /* ------------------------- بناء كتل الصفحة ------------------------- */
  function splitSentences(text) {
    const out = [];
    let buf = "";
    const stops = ".؟!؛:";
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      buf += ch;
      if (stops.includes(ch) && (i + 1 >= text.length || /\s/.test(text[i + 1]))) {
        out.push(buf.trim());
        buf = "";
      }
    }
    if (buf.trim()) out.push(buf.trim());
    return out.filter(Boolean);
  }

  function unitsOf(block) {
    if (block.t === "p" || block.t === "matn" || block.t === "note") {
      const text = block.text || "";
      let units = splitSentences(text);
      // إذا كانت الفقرة جملة واحدة طويلة: نقسمها إلى كلمات لتُملأ الصفحة
      if (units.length <= 1 && text.length > 80) {
        units = text.split(/\s+/).filter(Boolean);
      }
      return units;
    }
    if (block.t === "list" || block.t === "ex" || block.t === "irab") {
      return (block.items || []).slice();
    }
    return null;
  }

  function blockHTML(block, units, isCont) {
    const t = block.t;

    if (t === "p") {
      const text = units ? units.join(" ") : block.text;
      return '<p class="blk p">' + rich(text) + "</p>";
    }
    if (t === "matn") {
      const text = units ? units.join(" ") : block.text;
      const label = isCont ? "المتن ـ تابع" : "المتن";
      return (
        '<div class="blk matn"><span class="matn-label">' + label +
        '</span><div class="matn-text">' + rich(text) + "</div></div>"
      );
    }
    if (t === "note") {
      const text = units ? units.join(" ") : block.text;
      return (
        '<div class="blk note">' +
        (block.title ? '<span class="blk-title">' + esc(block.title) + "</span>" : "") +
        "<div>" + rich(text) + "</div></div>"
      );
    }
    if (t === "h") {
      return '<div class="blk h">' + rich(block.text) + "</div>";
    }
    if (t === "basmala") {
      return '<div class="blk basmala">' + esc(block.text) + "</div>";
    }
    if (t === "list" || t === "ex" || t === "irab") {
      const items = units || block.items || [];
      return (
        '<div class="blk ' + t + '">' +
        (block.title ? '<div class="blk-title">' + esc(block.title) + "</div>" : "") +
        "<ul>" + items.map((it) => "<li>" + rich(it) + "</li>").join("") + "</ul></div>"
      );
    }
    return "";
  }

  function openerHTML(part) {
    return (
      '<div class="blk opener">' +
      '<div class="opener-orn">❁ ❁ ❁</div>' +
      '<h2 class="opener-title">' + esc(part.title) + "</h2>" +
      (part.subtitle ? '<div class="opener-sub">' + esc(part.subtitle) + "</div>" : "") +
      "</div>"
    );
  }

  /* ------------------------- ترقيم الصفحات ------------------------- */
  function paginate() {
    const body = els.measureBody;
    const pages = [];
    let cur = null;

    const overflow = () => body.scrollHeight > body.clientHeight + 1;
    const isEmpty = () => body.children.length === 0;

    function newPage(part) {
      cur = {
        type: "content",
        partId: part ? part.id : "",
        partTitle: part ? part.title : "",
        blocks: [],
      };
      pages.push(cur);
      body.innerHTML = "";
      return cur;
    }

    function place(html, desc) {
      const wrap = document.createElement("div");
      wrap.innerHTML = html;
      const el = wrap.firstElementChild;
      body.appendChild(el);
      return el;
    }

    function flowBlock(block, part) {
      const units = unitsOf(block);

      // كتلة غير قابلة للتقسيم
      if (!units || units.length <= 1) {
        let html = blockHTML(block, null, false);
        let el = place(html);
        if (overflow() && body.children.length > 1) {
          el.remove();
          newPage(part);
          el = place(html);
        }
        cur.blocks.push({ block, units: null, cont: false });
        return;
      }

      let i = 0;
      let cont = false;
      let guard = 0;

      while (i < units.length && guard++ < 600) {
        // محاولة وضع ما بقي كله
        let el = place(blockHTML(block, units.slice(i), cont));
        if (!overflow()) {
          cur.blocks.push({ block, units: units.slice(i), cont });
          i = units.length;
          break;
        }
        el.remove();

        // البحث الثنائي عن أكبر عدد من الوحدات يناسب الصفحة
        let lo = 1;
        let hi = units.length - i - 1;
        let best = 0;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const trial = place(blockHTML(block, units.slice(i, i + mid), cont));
          const fits = !overflow();
          trial.remove();
          if (fits) {
            best = mid;
            lo = mid + 1;
          } else {
            hi = mid - 1;
          }
        }

        if (best > 0) {
          place(blockHTML(block, units.slice(i, i + best), cont));
          cur.blocks.push({ block, units: units.slice(i, i + best), cont });
          i += best;
          if (i < units.length) {
            newPage(part);
            cont = true;
          }
        } else if (isEmpty()) {
          // وحدة واحدة لا تناسب صفحة فارغة: نضعها قسرًا لتفادي الدوران اللانهائي
          place(blockHTML(block, units.slice(i, i + 1), cont));
          cur.blocks.push({ block, units: units.slice(i, i + 1), cont });
          i += 1;
          if (i < units.length) {
            newPage(part);
            cont = true;
          }
        } else {
          newPage(part);
          cont = true;
        }
      }
    }

    // الغلاف
    pages.push({ type: "cover" });

    for (const part of window.BOOK.parts) {
      newPage(part);
      // عنوان الباب في أول صفحة
      const openerEl = place(openerHTML(part));
      cur.blocks.push({ block: { t: "opener", part }, units: null, cont: false });

      for (const b of part.blocks) flowBlock(b, part);

      // إن لم يتسع شيء من أول باب… (لا يحدث عادة)
      if (openerEl && overflow() && body.children.length === 1) {
        // اتركه كما هو
      }
    }

    // ترقيم صفحات المحتوى
    let n = 0;
    for (const p of pages) {
      if (p.type === "content") {
        n += 1;
        p.pageNo = n;
        if (p.partId && !Book.partPages[p.partId]) {
          Book.partPages[p.partId] = n;
        }
      }
    }

    // جعل عدد الصفحات زوجيًا ثم إضافة الغلاف الخلفي
    while (pages.length % 2 === 0) pages.push({ type: "blank" });
    pages.push({ type: "backcover" });

    Book.pages = pages;
    Book.spreads = Math.ceil(pages.length / 2);
    body.innerHTML = "";
  }

  /* ------------------------- إخراج الصفحة ------------------------- */
  function coverHTML() {
    return (
      '<div class="cover">' +
      '<img class="cover-bg" src="assets/img/cover-front.jpg" alt="غلاف كتاب شرح متن الآجرومية">' +
      '<div class="cover-layer">' +
      '<div class="cv-badge">شَرْحُ مَتْنِ</div>' +
      '<div class="cv-title">الآجرومية</div>' +
      '<div class="cv-ribbon">شَرْحٌ وَتَعْلِيقٌ مُيَسَّرٌ</div>' +
      '<div class="cv-author"><span class="lbl">تأليف</span>' +
      '<span class="nm">الإمام محمد بن محمد بن داود الصنهاجي</span>' +
      '<span class="nm">المعروف بابن آجروم</span></div>' +
      '<div class="cv-editor">إعداد: <b>الأستاذ هادي بن علي الحبيشي</b></div>' +
      "</div></div>"
    );
  }

  function backCoverHTML() {
    return (
      '<div class="cover">' +
      '<img class="cover-bg" src="assets/img/cover-back.jpg" alt="الغلاف الخلفي">' +
      '<div class="backcover-layer">' +
      '<div class="bc-title">شرح متن الآجرومية</div>' +
      '<div class="bc-rule"></div>' +
      '<div class="bc-text">' +
      "<p>كتابٌ في النحو العربي، يقدّم متنَ الآجرومية مشكولَ الحروف، مضبوطَ الكلمات، مع شرحٍ ميسّرٍ واضحٍ لعباراته، وأمثلةٍ معربةٍ، وتنبيهاتٍ تعين الطالب على فهم قواعد الإعراب.</p>" +
      "<p>يناسب المبتدئين، ويعين المحفظين، ويصلح للتدريس في الحلقات والدورات.</p>" +
      "</div>" +
      '<div class="bc-quote"><span class="q">قال النبي ﷺ</span>«مَنْ سَلَكَ طَرِيقًا يَطْلُبُ فِيهِ عِلْمًا سَهَّلَ اللهُ لَهُ بِهِ طَرِيقًا إِلَى الجَنَّةِ»</div>' +
      '<div class="bc-foot">' +
      '<div>تأليف المتن: الإمام ابن آجروم الصنهاجي</div>' +
      '<div>الشرح والإعداد: الأستاذ هادي بن علي الحبيشي</div>' +
      '<div class="ed">شرح الآجرومية — نسخة إلكترونية</div>' +
      "</div></div></div>"
    );
  }

  function pageHTML(page) {
    if (!page) return "";
    if (page.type === "cover") return coverHTML();
    if (page.type === "backcover") return backCoverHTML();
    if (page.type === "blank") {
      return '<div class="page-inner"></div>';
    }
    let body = "";
    for (const d of page.blocks) {
      if (d.block.t === "opener") body += openerHTML(d.block.part);
      else body += blockHTML(d.block, d.units, d.cont);
    }
    return (
      '<div class="page-inner">' +
      '<div class="page-head">' + esc(page.partTitle) + "</div>" +
      '<div class="page-body">' + body + "</div>" +
      '<div class="page-foot"><span class="num">' + arNum(page.pageNo) + "</span></div>" +
      "</div>"
    );
  }

  function renderInto(el, page) {
    if (!page) {
      el.innerHTML = "";
      return;
    }
    const plain = page.type === "cover" || page.type === "backcover";
    el.innerHTML = '<div class="page' + (plain ? " page--plain" : "") + '">' + pageHTML(page) + "</div>";
  }

  /* ------------------------- عرض الانتشار الحالي ------------------------- */
  function applyShift() {
    let shift = 0;
    if (Book.mode === "spread" && Book.spread === 0) shift = -Book.pageW / 2;
    document.documentElement.style.setProperty("--shift", shift + "px");
  }

  function renderSpread() {
    const k = Book.spread;
    if (Book.mode === "spread") {
      const rightIdx = 2 * k;
      const leftIdx = 2 * k - 1;
      renderInto(els.slotRight, Book.pages[rightIdx]);
      renderInto(els.slotLeft, Book.pages[leftIdx] || null);
    } else {
      renderInto(els.slotRight, Book.pages[k]);
      els.slotLeft.innerHTML = "";
    }
    applyShift();
    notify();
  }

  function notify() {
    if (typeof Book.onUpdate === "function") Book.onUpdate();
  }

  /* ------------------------- التقليب ------------------------- */
  function flip(dir) {
    if (Book.busy) {
      Book.queue = dir;
      return;
    }
    const k = Book.spread;
    const nk = k + dir;
    if (nk < 0 || nk >= Book.spreads) return;

    Book.busy = true;
    els.book.classList.add("turning");

    if (Book.mode === "spread") {
      if (dir > 0) {
        renderInto(els.leafFront, Book.pages[2 * k]);
        renderInto(els.leafBack, Book.pages[2 * k + 1]);
        // الصفحة اليمنى الجديدة تظهر تحت الورقة
        renderInto(els.slotRight, Book.pages[2 * nk]);
        runLeaf(0, -180, () => {
          renderInto(els.slotLeft, Book.pages[2 * nk + 1]);
          finish(nk);
        });
      } else {
        renderInto(els.leafFront, Book.pages[2 * nk]);
        renderInto(els.leafBack, Book.pages[2 * nk + 1]);
        // الصفحة اليسرى الجديدة تحت الورقة
        renderInto(els.slotLeft, Book.pages[2 * nk - 1]);
        runLeaf(-180, 0, () => {
          renderInto(els.slotRight, Book.pages[2 * nk]);
          finish(nk);
        });
      }
    } else {
      // عرض صفحة واحدة
      if (dir > 0) {
        renderInto(els.leafFront, Book.pages[k]);
        els.leafBack.innerHTML = "";
        renderInto(els.slotRight, Book.pages[nk]);
        runLeaf(0, 180, () => finish(nk));
      } else {
        renderInto(els.leafFront, Book.pages[nk]);
        els.leafBack.innerHTML = "";
        renderInto(els.slotRight, Book.pages[nk]);
        runLeaf(180, 0, () => finish(nk));
      }
    }
  }

  function runLeaf(from, to, done) {
    const leaf = els.leaf;
    leaf.style.transition = "none";
    leaf.style.transform = "rotateY(" + from + "deg)";
    leaf.classList.add("on");

    // إجبار المتصفح على حساب الحالة الابتدائية
    void leaf.offsetWidth;

    const dur = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : FLIP_MS;
    leaf.style.transition = "transform " + dur + "ms cubic-bezier(.45,.05,.35,1)";
    leaf.style.transform = "rotateY(" + to + "deg)";

    let finished = false;
    const end = () => {
      if (finished) return;
      finished = true;
      leaf.removeEventListener("transitionend", end);
      leaf.style.transition = "none";
      leaf.classList.remove("on");
      done();
    };
    leaf.addEventListener("transitionend", end);
    setTimeout(end, dur + 160);
  }

  function finish(nk) {
    Book.spread = nk;
    Book.busy = false;
    els.book.classList.remove("turning");
    renderSpread();

    if (Book.queue) {
      const q = Book.queue;
      Book.queue = null;
      flip(q);
    }
  }

  /* ------------------------- التنقل المطلق ------------------------- */
  function goToSpread(k, animate) {
    k = Math.max(0, Math.min(Book.spreads - 1, k));
    if (k === Book.spread) return;
    if (animate === false) {
      Book.spread = k;
      renderSpread();
      return;
    }
    const dir = k > Book.spread ? 1 : -1;
    flip(dir);
  }

  function goToPage(pageNo) {
    const idx = Book.pages.findIndex((p) => p.type === "content" && p.pageNo === pageNo);
    if (idx < 0) return;
    const k = Book.mode === "spread" ? Math.ceil(idx / 2) : idx;
    Book.spread = k;
    renderSpread();
  }

  /* ------------------------- التهيئة ------------------------- */
  function build() {
    computeGeometry();
    paginate();
    Book.spread = Math.min(Book.spread, Book.spreads - 1);
    renderSpread();
    Book.ready = true;
  }

  /* ------------------------- واجهة برمجية ------------------------- */
  Book.next = () => flip(1);
  Book.prev = () => flip(-1);
  Book.goToPage = goToPage;
  Book.goToSpread = goToSpread;
  Book.rebuild = build;
  Book.setScale = (s) => {
    Book.scale = Math.max(0.8, Math.min(1.45, s));
    const current = currentPageNo();
    build();
    if (current) goToPage(current);
  };
  Book.currentPage = () => {
    const k = Book.spread;
    const p = Book.mode === "spread" ? Book.pages[2 * k] : Book.pages[k];
    return p;
  };
  Book.currentPageNo = () => {
    const p = Book.currentPage();
    return p && p.type === "content" ? p.pageNo : null;
  };
  function currentPageNo() {
    return Book.currentPageNo();
  }
  Book.pageCount = () => {
    let n = 0;
    for (const p of Book.pages) if (p.type === "content") n++;
    return n;
  };
  Book.partPages = () => Book.partPages;
  Book.atCover = () => Book.spread === 0;
  Book.atEnd = () => Book.spread >= Book.spreads - 1;

  window.BookEngine = Book;
})();
