/* ==========================================================================
   Cổng ôn tập lớp 10 (KNTT) – Shared Exam Engine v2
   - Lịch sử 10 (2 phần, 7,0đ) — tương thích ngược 100% với de-1..de-3.html
   - Tin học 10 (3 phần, 10,0đ) — Phần III Tự luận + Rubric tự chấm
   Works offline (file://) and over HTTP with localStorage progress
   ========================================================================== */
(function () {
  "use strict";

  const LEGACY_STORAGE_KEY = "ls10_kntt_hk1_exams_v2";
  const SUBJECT_DEFAULTS = {
    "lich-su-10": {
      storageKey: LEGACY_STORAGE_KEY,
      durationSeconds: 1800,
      name: "Lịch sử 10",
      exams: [
        { id: "de-1", number: 1, title: "Đề kiểm tra số 1", file: "de-1.html" },
        { id: "de-2", number: 2, title: "Đề kiểm tra số 2", file: "de-2.html" },
        { id: "de-3", number: 3, title: "Đề kiểm tra số 3", file: "de-3.html" },
        { id: "de-4", number: 4, title: "Đề kiểm tra số 4", file: "de-4.html" },
        { id: "de-5", number: 5, title: "Đề kiểm tra số 5", file: "de-5.html" }
      ]
    },
    "tin-hoc-10": {
      storageKey: "tin10_kntt_ck1_exams_v1",
      durationSeconds: 2700,
      name: "Tin học 10",
      exams: [
        { id: "tin-de-1", number: 1, title: "Đề kiểm tra số 1", file: "tin-de-1.html" },
        { id: "tin-de-2", number: 2, title: "Đề kiểm tra số 2", file: "tin-de-2.html" },
        { id: "tin-de-3", number: 3, title: "Đề kiểm tra số 3", file: "tin-de-3.html" },
        { id: "tin-de-4", number: 4, title: "Đề kiểm tra số 4", file: "tin-de-4.html" },
        { id: "tin-de-5", number: 5, title: "Đề kiểm tra số 5", file: "tin-de-5.html" }
      ]
    }
  };
  const LEGACY_LESSON_SHORT = {
    "Bài 3": "Vai trò của Sử học",
    "Bài 4": "Văn minh phương Đông",
    "Bài 5": "Văn minh phương Tây"
  };

  function readJsonScript(id) {
    const el = document.getElementById(id);
    if (!el) return null;
    try {
      return JSON.parse(el.textContent);
    } catch (err) {
      console.error("Failed to parse JSON block #" + id, err);
      return null;
    }
  }

  const exam = readJsonScript("exam-data");
  if (!exam) return;

  const rawMeta = readJsonScript("app-meta") || {};
  const SUBJECT_ID = exam.subjectId || exam.subject || rawMeta.subjectId ||
    (document.body && document.body.getAttribute("data-subject")) ||
    (Array.isArray(exam.essay) && exam.essay.length ? "tin-hoc-10" : "lich-su-10");
  const subjectDefaults = SUBJECT_DEFAULTS[SUBJECT_ID] || SUBJECT_DEFAULTS["lich-su-10"];
  const IS_LEGACY_PAGE = !rawMeta.subjectId;

  // Legacy pages (de-1..3) only list 3 exams in app-meta → merge with the full 5-exam list
  let metaExams = Array.isArray(rawMeta.exams) && rawMeta.exams.length ? rawMeta.exams.slice() : subjectDefaults.exams.slice();
  if (IS_LEGACY_PAGE) {
    subjectDefaults.exams.forEach((d) => {
      if (!metaExams.some((e) => e.id === d.id)) metaExams.push(d);
    });
    metaExams.sort((a, b) => (a.number || 0) - (b.number || 0));
  }

  const appMeta = {
    subjectId: SUBJECT_ID,
    subjectName: rawMeta.subjectName || subjectDefaults.name,
    storageKey: rawMeta.storageKey || subjectDefaults.storageKey,
    durationSeconds: Number(rawMeta.durationSeconds) || subjectDefaults.durationSeconds,
    exams: metaExams,
    matrix: Array.isArray(rawMeta.matrix) ? rawMeta.matrix : []
  };

  const STORAGE_KEY = appMeta.storageKey;
  const DURATION_SEC = appMeta.durationSeconds;
  const HOME_URL = "index.html#" + SUBJECT_ID;

  /* ==========================================================================
     Exam structure & point model
     ========================================================================== */
  const MCQ_POINTS = 0.25;
  const TF_POINTS = 0.25;
  const mcqList = Array.isArray(exam.mcq) ? exam.mcq : [];
  const tfList = Array.isArray(exam.tf) ? exam.tf : [];
  const essayList = (Array.isArray(exam.essay) ? exam.essay : []).map(normalizeEssay);
  const HAS_ESSAY = essayList.length > 0;

  function normalizeEssay(q, idx) {
    const rubric = (Array.isArray(q.rubric) ? q.rubric : []).map((r, rIdx) => ({
      key: String(r.key || ("r" + (rIdx + 1))),
      text: String(r.text || r.criterion || ""),
      points: Number(r.points) || 0
    }));
    const rubricSum = rubric.reduce((s, r) => s + r.points, 0);
    const maxPoints = Number(q.maxPoints) || Number(q.points) || rubricSum || 1.0;
    let sample = q.sampleAnswer !== undefined ? q.sampleAnswer : q.modelAnswer;
    if (Array.isArray(sample)) sample = sample.join("\n");
    return {
      id: String(q.id || ("essay-" + (idx + 1))),
      lesson: q.lesson || "",
      level: q.level || "",
      maxPoints,
      prompt: String(q.prompt || q.question || ""),
      code: q.code ? String(q.code) : "",
      sampleAnswer: String(sample || ""),
      rubric
    };
  }

  const TF_STATEMENT_TOTAL = tfList.reduce((s, q) => s + (Array.isArray(q.statements) ? q.statements.length : 0), 0);
  const PART1_MAX = mcqList.length * MCQ_POINTS;
  const PART2_MAX = TF_STATEMENT_TOTAL * TF_POINTS;
  const OBJECTIVE_MAX = PART1_MAX + PART2_MAX;
  const ESSAY_MAX = essayList.reduce((s, q) => s + q.maxPoints, 0);
  const TOTAL_MAX = OBJECTIVE_MAX + ESSAY_MAX;
  const TOTAL_ITEMS = mcqList.length + TF_STATEMENT_TOTAL + essayList.length;
  const RUBRIC_TOTAL = essayList.reduce((s, q) => s + q.rubric.length, 0);

  // Lesson order + titles derived from app-meta matrix (fallback: order of appearance)
  const lessonOrder = [];
  const lessonTitles = {};
  appMeta.matrix.forEach((row) => {
    if (!row || !row.lesson) return;
    if (lessonOrder.indexOf(row.lesson) === -1) lessonOrder.push(row.lesson);
    lessonTitles[row.lesson] = row.short || (SUBJECT_ID === "lich-su-10" && LEGACY_LESSON_SHORT[row.lesson]) || row.title || "";
  });
  mcqList.forEach((q) => {
    if (q.lesson && lessonOrder.indexOf(q.lesson) === -1) lessonOrder.push(q.lesson);
  });
  tfList.forEach((q) => {
    (q.statements || []).forEach((s) => {
      const les = s.lesson || q.lesson;
      if (les && lessonOrder.indexOf(les) === -1) lessonOrder.push(les);
    });
  });

  /* ==========================================================================
     Safe HTML Escaping & Inline Emphasis
     ========================================================================== */
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatRichText(str) {
    const escaped = escapeHtml(str);
    if (SUBJECT_ID === "tin-hoc-10") return escaped;
    return escaped
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>");
  }

  function renderCodeBlock(code) {
    if (!code) return "";
    return `<pre class="code-block"><code>${escapeHtml(code)}</code></pre>`;
  }

  function formatMultiline(str) {
    return formatRichText(str).replace(/\r?\n/g, "<br />");
  }

  function formatParagraphs(str) {
    if (SUBJECT_ID === "tin-hoc-10") {
      return `<div class="model-answer-pre">${escapeHtml(str)}</div>`;
    }
    return String(str)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => `<p>${formatRichText(line)}</p>`)
      .join("");
  }

  function countWords(text) {
    const t = String(text || "").trim();
    if (!t) return 0;
    return t.split(/\s+/).filter(Boolean).length;
  }

  /* ==========================================================================
     State Persistence (shared with index.html through storageKey)
     ========================================================================== */
  function createInitialExamState() {
    return {
      mcqAnswers: {},
      tfAnswers: {},
      essayAnswers: {},
      essayRubric: {},
      essayGraded: false,
      submitted: false,
      remainingSec: DURATION_SEC,
      elapsedSec: 0,
      paused: false,
      filter: "all",
      lastScore: null,
      objectiveScore: null,
      essayScore: null,
      maxScore: TOTAL_MAX,
      answeredCount: 0,
      totalCount: TOTAL_ITEMS
    };
  }

  function loadAllStates() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch (_e) {
      // Ignore storage access restrictions
    }
    return {};
  }

  function isPlainObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function loadExamState() {
    const all = loadAllStates();
    const saved = all[exam.id];
    const base = createInitialExamState();
    if (!isPlainObject(saved)) return base;
    return {
      mcqAnswers: isPlainObject(saved.mcqAnswers) ? saved.mcqAnswers : {},
      tfAnswers: isPlainObject(saved.tfAnswers) ? saved.tfAnswers : {},
      essayAnswers: isPlainObject(saved.essayAnswers) ? saved.essayAnswers : {},
      essayRubric: isPlainObject(saved.essayRubric) ? saved.essayRubric : {},
      essayGraded: Boolean(saved.essayGraded),
      submitted: Boolean(saved.submitted),
      remainingSec: typeof saved.remainingSec === "number" ? Math.max(0, Math.min(DURATION_SEC, saved.remainingSec)) : DURATION_SEC,
      elapsedSec: typeof saved.elapsedSec === "number" ? Math.max(0, saved.elapsedSec) : 0,
      paused: Boolean(saved.paused),
      filter: typeof saved.filter === "string" ? saved.filter : "all",
      lastScore: typeof saved.lastScore === "number" ? saved.lastScore : null,
      objectiveScore: typeof saved.objectiveScore === "number" ? saved.objectiveScore : null,
      essayScore: typeof saved.essayScore === "number" ? saved.essayScore : null,
      maxScore: TOTAL_MAX,
      answeredCount: typeof saved.answeredCount === "number" ? saved.answeredCount : 0,
      totalCount: base.totalCount
    };
  }

  let st = loadExamState();
  let timerInterval = null;
  let lastFocusedBeforeModal = null;

  function saveState() {
    try {
      const ev = evaluateExam();
      st.answeredCount = ev.answeredItems;
      st.totalCount = ev.totalItems;
      st.maxScore = ev.maxScore;
      st.lastScore = st.submitted ? ev.totalScore : null;
      st.objectiveScore = st.submitted ? ev.objectiveScore : null;
      st.essayScore = st.submitted && HAS_ESSAY ? ev.essayScore : null;
      const all = loadAllStates();
      all[exam.id] = st;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    } catch (_e) {
      // Ignore storage errors (private mode / quota)
    }
  }

  /* ==========================================================================
     Scoring
     ========================================================================== */
  function essayScoreOf(q) {
    const marks = st.essayRubric[q.id] || {};
    let score = 0;
    let checked = 0;
    q.rubric.forEach((r) => {
      if (marks[r.key] === true) {
        score += r.points;
        checked++;
      }
    });
    return { score: Math.min(score, q.maxPoints), checked };
  }

  function evaluateExam() {
    let part1Correct = 0;
    let part1Answered = 0;
    let part2Correct = 0;
    let part2Answered = 0;
    let part3Answered = 0;
    let part3Score = 0;
    let rubricChecked = 0;

    const byLevel = {
      "Biết": { correct: 0, total: 0 },
      "Hiểu": { correct: 0, total: 0 },
      "Vận dụng": { correct: 0, total: 0 }
    };

    const byLesson = {};
    lessonOrder.forEach((les) => {
      byLesson[les] = { correct: 0, total: 0 };
    });

    function bumpLesson(les, isRight) {
      if (!les) return;
      if (!byLesson[les]) byLesson[les] = { correct: 0, total: 0 };
      byLesson[les].total++;
      if (isRight) byLesson[les].correct++;
    }

    mcqList.forEach((q) => {
      const chosen = st.mcqAnswers[q.id];
      const isRight = chosen === q.answer;
      if (chosen !== undefined && chosen !== null) part1Answered++;
      if (isRight) part1Correct++;
      if (byLevel[q.level]) {
        byLevel[q.level].total++;
        if (isRight) byLevel[q.level].correct++;
      }
      bumpLesson(q.lesson, isRight);
    });

    tfList.forEach((q) => {
      const ansMap = st.tfAnswers[q.id] || {};
      (q.statements || []).forEach((s) => {
        const chosen = ansMap[s.key];
        const isAnswered = chosen === true || chosen === false;
        const isRight = isAnswered && chosen === s.answer;
        if (isAnswered) part2Answered++;
        if (isRight) part2Correct++;
        if (byLevel[s.level]) {
          byLevel[s.level].total++;
          if (isRight) byLevel[s.level].correct++;
        }
        bumpLesson(s.lesson || q.lesson, isRight);
      });
    });

    const essayDetails = essayList.map((q) => {
      const text = st.essayAnswers[q.id] || "";
      const words = countWords(text);
      if (words > 0) part3Answered++;
      const res = essayScoreOf(q);
      part3Score += res.score;
      rubricChecked += res.checked;
      return { id: q.id, words, score: res.score, checked: res.checked, max: q.maxPoints };
    });

    const part1Score = part1Correct * MCQ_POINTS;
    const part2Score = part2Correct * TF_POINTS;
    const objectiveScore = part1Score + part2Score;
    const essayScore = part3Score;
    const totalScore = objectiveScore + essayScore;
    const answeredItems = part1Answered + part2Answered + part3Answered;
    const correctItems = part1Correct + part2Correct;
    const objectiveItems = mcqList.length + TF_STATEMENT_TOTAL;
    const percent = TOTAL_MAX ? Math.round((totalScore / TOTAL_MAX) * 100) : 0;
    const scaled10 = TOTAL_MAX ? (totalScore / TOTAL_MAX) * 10 : 0;

    return {
      part1Correct,
      part1Total: mcqList.length,
      part1Score,
      part2Correct,
      part2Total: TF_STATEMENT_TOTAL,
      part2Score,
      part3Answered,
      part3Total: essayList.length,
      part3Score,
      rubricChecked,
      essayDetails,
      objectiveScore,
      essayScore,
      totalScore,
      maxScore: TOTAL_MAX,
      totalItems: TOTAL_ITEMS,
      objectiveItems,
      answeredItems,
      correctItems,
      percent,
      scaled10,
      byLevel,
      byLesson
    };
  }

  function formatScore(num) {
    return Number(num).toFixed(2).replace(".", ",");
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0");
  }

  function getGradeInfo(percent) {
    if (percent >= 90) return { label: "Xuất sắc", cls: "badge-correct" };
    if (percent >= 80) return { label: "Giỏi", cls: "badge-correct" };
    if (percent >= 65) return { label: "Khá", cls: "badge-level-hieu" };
    if (percent >= 50) return { label: "Đạt", cls: "badge-warn" };
    return { label: "Cần ôn tập thêm", cls: "badge-wrong" };
  }

  function levelBadgeClass(level) {
    if (level === "Biết") return "badge-level-biet";
    if (level === "Hiểu") return "badge-level-hieu";
    return "badge-level-vd";
  }

  function getNextExamUrl() {
    const list = appMeta.exams || [];
    const idx = list.findIndex((item) => item.id === exam.id);
    if (idx === -1 || list.length === 0) return HOME_URL;
    return list[(idx + 1) % list.length].file;
  }

  function announce(msg) {
    const el = document.getElementById("live-status");
    if (!el) return;
    el.textContent = "";
    setTimeout(() => {
      el.textContent = msg;
    }, 30);
  }

  const ICON_CHECK = '<svg class="inline-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
  const ICON_PEN = '<svg class="inline-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  const ICON_BOOK = '<svg class="inline-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z"/></svg>';

  /* ==========================================================================
     Legacy page enhancements (de-1..3 are kept byte-identical)
     ========================================================================== */
  function enhanceNavigation() {
    document.querySelectorAll("a.home-link").forEach((a) => {
      const href = a.getAttribute("href") || "";
      if (href === "index.html") a.setAttribute("href", HOME_URL);
    });
    if (!IS_LEGACY_PAGE) return;
    const containers = [];
    const quick = document.querySelector(".exam-quick-nav");
    if (quick) containers.push(quick);
    const stripLink = document.querySelector(".mobile-exam-strip .exam-pill-link");
    if (stripLink && stripLink.parentElement) containers.push(stripLink.parentElement);
    containers.forEach((box) => {
      appMeta.exams.forEach((item) => {
        if (box.querySelector(`a[href="${item.file}"]`)) return;
        const a = document.createElement("a");
        a.href = item.file;
        a.className = "exam-pill-link";
        a.textContent = "Đề " + item.number;
        box.appendChild(a);
      });
    });
    const quickNav = document.querySelector(".exam-quick-nav");
    if (quickNav) quickNav.setAttribute("aria-label", "Chuyển nhanh giữa " + appMeta.exams.length + " đề");
  }

  /* ==========================================================================
     Fixed Bar Height Sync & Scroll Shadow
     ========================================================================== */
  function syncFixedBarHeight() {
    const bar = document.getElementById("fixed-topbar");
    if (!bar) return;
    const height = Math.ceil(bar.getBoundingClientRect().height);
    if (height > 0) {
      document.documentElement.style.setProperty("--fixed-bar-height", height + "px");
    }
  }

  function handleScrollShadow() {
    const bar = document.getElementById("fixed-topbar");
    if (!bar) return;
    bar.classList.toggle("is-scrolled", window.scrollY > 8);
  }

  /* ==========================================================================
     Timer Logic
     ========================================================================== */
  function updateTimerUI() {
    const box = document.getElementById("timer-box");
    const disp = document.getElementById("timer-display");
    const toggleBtn = document.getElementById("timer-toggle-btn");
    if (!box || !disp || !toggleBtn) return;

    if (st.submitted) {
      disp.textContent = "Đã nộp · " + formatTime(st.elapsedSec);
      box.className = "timer-pill";
      toggleBtn.hidden = true;
      return;
    }

    disp.textContent = formatTime(st.remainingSec);
    toggleBtn.hidden = false;
    toggleBtn.textContent = st.paused ? "Tiếp tục" : "Tạm dừng";
    toggleBtn.setAttribute("aria-label", st.paused ? "Tiếp tục đếm giờ" : "Tạm dừng đồng hồ");

    box.className = "timer-pill";
    if (st.paused) {
      box.classList.add("is-paused");
    } else if (st.remainingSec <= 60) {
      box.classList.add("is-danger");
    } else if (st.remainingSec <= 300) {
      box.classList.add("is-warning");
    }
  }

  function startTimer() {
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      if (st.submitted || st.paused) return;
      if (st.remainingSec > 0) {
        st.remainingSec--;
        st.elapsedSec++;
        updateTimerUI();
        if (st.remainingSec % 5 === 0) saveState();
        if (st.remainingSec === 300) announce("Còn 5 phút làm bài.");
        if (st.remainingSec === 60) announce("Còn 1 phút làm bài.");
        if (st.remainingSec === 0) {
          submitCurrentExam(true);
        }
      }
    }, 1000);
  }

  /* ==========================================================================
     Result Panel
     ========================================================================== */
  function renderResultPanel() {
    const panel = document.getElementById("result-panel");
    if (!panel) return;

    if (!st.submitted) {
      panel.hidden = true;
      panel.innerHTML = "";
      return;
    }

    const ev = evaluateExam();
    const grade = getGradeInfo(ev.percent);
    const nextUrl = getNextExamUrl();
    const questionCount = mcqList.length + tfList.length + essayList.length;

    let statsHtml;
    if (HAS_ESSAY) {
      statsHtml = `
        <div class="result-stats-grid result-stats-grid--6">
          <div class="stat-tile">
            <div class="stat-label">Phần I · Nhiều lựa chọn</div>
            <div class="stat-value">${formatScore(ev.part1Score)} / ${formatScore(PART1_MAX)}đ</div>
            <div class="stat-sub">Đúng ${ev.part1Correct} / ${ev.part1Total} câu</div>
          </div>
          <div class="stat-tile">
            <div class="stat-label">Phần II · Đúng – Sai</div>
            <div class="stat-value">${formatScore(ev.part2Score)} / ${formatScore(PART2_MAX)}đ</div>
            <div class="stat-sub">Đúng ${ev.part2Correct} / ${ev.part2Total} ý (0,25đ/ý)</div>
          </div>
          <div class="stat-tile stat-tile-accent">
            <div class="stat-label">Trắc nghiệm (chấm tự động)</div>
            <div class="stat-value" id="stat-objective">${formatScore(ev.objectiveScore)} / ${formatScore(OBJECTIVE_MAX)}đ</div>
            <div class="stat-sub">Phần I + Phần II</div>
          </div>
          <div class="stat-tile stat-tile-accent">
            <div class="stat-label">Phần III · Tự luận (tự chấm)</div>
            <div class="stat-value" id="stat-essay">${formatScore(ev.essayScore)} / ${formatScore(ESSAY_MAX)}đ</div>
            <div class="stat-sub">Đã tick ${ev.rubricChecked} / ${RUBRIC_TOTAL} ý biểu điểm</div>
          </div>
          <div class="stat-tile">
            <div class="stat-label">Bài làm Tự luận</div>
            <div class="stat-value">${ev.part3Answered} / ${ev.part3Total} câu</div>
            <div class="stat-sub">${ev.essayDetails.reduce((s, d) => s + d.words, 0)} từ đã viết</div>
          </div>
          <div class="stat-tile">
            <div class="stat-label">Thời gian làm bài</div>
            <div class="stat-value">${formatTime(st.elapsedSec)}</div>
            <div class="stat-sub">Đã trả lời: ${ev.answeredItems} / ${ev.totalItems} mục</div>
          </div>
        </div>
        <div class="essay-grade-callout ${st.essayGraded ? "is-done" : ""}">
          <div>
            <strong>${st.essayGraded ? "Đã tự chấm Phần III." : "Bước cuối: tự chấm Phần III Tự luận."}</strong>
            Đối chiếu bài làm với <em>Đáp án mẫu</em>, tick các ý trong <em>Biểu điểm</em> (0,25đ/ý) để hệ thống cộng điểm Tự luận vào Tổng điểm /${formatScore(TOTAL_MAX)}.
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-jump="section-part-3">Đến Phần III</button>
        </div>
      `;
    } else {
      statsHtml = `
        <div class="result-stats-grid">
          <div class="stat-tile">
            <div class="stat-label">Phần I · Nhiều lựa chọn</div>
            <div class="stat-value">${formatScore(ev.part1Score)} / ${formatScore(PART1_MAX)}đ</div>
            <div class="stat-sub">Đúng ${ev.part1Correct} / ${ev.part1Total} câu</div>
          </div>
          <div class="stat-tile">
            <div class="stat-label">Phần II · Đúng – Sai</div>
            <div class="stat-value">${formatScore(ev.part2Score)} / ${formatScore(PART2_MAX)}đ</div>
            <div class="stat-sub">Đúng ${ev.part2Correct} / ${ev.part2Total} ý (0,25đ/ý)</div>
          </div>
          <div class="stat-tile">
            <div class="stat-label">Quy đổi tham khảo</div>
            <div class="stat-value">${formatScore(ev.scaled10)} / 10,00</div>
            <div class="stat-sub">Tỉ lệ chính xác: ${ev.percent}%</div>
          </div>
          <div class="stat-tile">
            <div class="stat-label">Thời gian làm bài</div>
            <div class="stat-value">${formatTime(st.elapsedSec)}</div>
            <div class="stat-sub">Đã trả lời: ${ev.answeredItems} / ${ev.totalItems} lệnh</div>
          </div>
        </div>
      `;
    }

    panel.hidden = false;
    panel.innerHTML = `
      <div class="result-top">
        <div>
          <div style="font-size: 0.8125rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted);">
            Kết quả ${escapeHtml(exam.title)}${HAS_ESSAY ? " · " + escapeHtml(appMeta.subjectName) : ""}
          </div>
          <div class="result-score-box">
            <span class="result-score-main" id="result-score-main">${formatScore(ev.totalScore)}</span>
            <span class="result-score-max">/ ${formatScore(TOTAL_MAX)} điểm</span>
            <span class="result-grade-badge ${grade.cls}">${grade.label} (${ev.percent}%)</span>
          </div>
          ${HAS_ESSAY ? `<div class="result-score-breakdown">Trắc nghiệm <strong>${formatScore(ev.objectiveScore)}/${formatScore(OBJECTIVE_MAX)}</strong> + Tự luận <strong>${formatScore(ev.essayScore)}/${formatScore(ESSAY_MAX)}</strong></div>` : ""}
        </div>
        <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-retry-result">Làm lại đề này</button>
          <a href="${escapeHtml(nextUrl)}" class="btn btn-primary btn-sm">Làm đề tiếp theo →</a>
        </div>
      </div>

      ${statsHtml}

      <div class="analysis-grid">
        <div class="analysis-box">
          <h3 class="analysis-title">Phân tích theo mức độ nhận thức${HAS_ESSAY ? " (Trắc nghiệm)" : ""}</h3>
          ${["Biết", "Hiểu", "Vận dụng"].map((lvl) => {
            const bucket = ev.byLevel[lvl];
            const pct = bucket.total ? Math.round((bucket.correct / bucket.total) * 100) : 0;
            return `
              <div class="analysis-row">
                <span><span class="badge ${levelBadgeClass(lvl)}">${lvl}</span></span>
                <span><strong>${bucket.correct} / ${bucket.total}</strong> lệnh đúng (${pct}%)</span>
              </div>
            `;
          }).join("")}
          ${HAS_ESSAY ? essayList.map((q, i) => {
            const d = ev.essayDetails[i];
            return `
              <div class="analysis-row">
                <span><span class="badge ${levelBadgeClass(q.level)}">${escapeHtml(q.level || "Tự luận")}</span> Tự luận câu ${i + 1}</span>
                <span><strong>${formatScore(d.score)} / ${formatScore(d.max)}</strong> điểm</span>
              </div>
            `;
          }).join("") : ""}
        </div>
        <div class="analysis-box">
          <h3 class="analysis-title">Phân tích theo đơn vị kiến thức${HAS_ESSAY ? " (Trắc nghiệm)" : ""}</h3>
          ${Object.keys(ev.byLesson).filter((les) => ev.byLesson[les].total > 0).map((les) => {
            const bucket = ev.byLesson[les];
            const desc = lessonTitles[les] || "";
            return `
              <div class="analysis-row">
                <span><strong>${escapeHtml(les)}:</strong> ${escapeHtml(desc)}</span>
                <span style="white-space: nowrap;"><strong>${bucket.correct} / ${bucket.total}</strong> đúng</span>
              </div>
            `;
          }).join("")}
        </div>
      </div>

      <div class="filter-bar">
        <div class="filter-group" role="group" aria-label="Lọc câu hỏi sau khi chấm">
          <button type="button" class="filter-btn" data-filter="all" aria-pressed="${st.filter === "all"}">Tất cả (${questionCount} câu)</button>
          <button type="button" class="filter-btn" data-filter="wrong" aria-pressed="${st.filter === "wrong"}">Chỉ câu sai / chưa trọn điểm</button>
          <button type="button" class="filter-btn" data-filter="part1" aria-pressed="${st.filter === "part1"}">Chỉ Phần I</button>
          <button type="button" class="filter-btn" data-filter="part2" aria-pressed="${st.filter === "part2"}">Chỉ Phần II</button>
          ${HAS_ESSAY ? `<button type="button" class="filter-btn" data-filter="part3" aria-pressed="${st.filter === "part3"}">Chỉ Phần III</button>` : ""}
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-print-result">In / Lưu PDF</button>
      </div>
    `;

    panel.querySelectorAll(".filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        st.filter = btn.getAttribute("data-filter");
        saveState();
        renderResultPanel();
        applyQuestionFilter();
      });
    });

    bindJumpButtons(panel);

    const retryBtn = document.getElementById("btn-retry-result");
    if (retryBtn) retryBtn.addEventListener("click", retryCurrentExam);
    const printBtn = document.getElementById("btn-print-result");
    if (printBtn) printBtn.addEventListener("click", () => window.print());
  }

  /* ==========================================================================
     Questions
     ========================================================================== */
  function essayCardStateClass(q) {
    if (!st.submitted) return "";
    const res = essayScoreOf(q);
    if (res.score >= q.maxPoints - 1e-9) return "state-correct";
    if (res.score <= 0) return "state-wrong";
    return "state-partial";
  }

  function essayScoreBadge(q) {
    const res = essayScoreOf(q);
    const cls = res.score >= q.maxPoints - 1e-9 ? "badge-correct" : (res.score <= 0 ? "badge-wrong" : "badge-warn");
    return `<span class="badge ${cls}" data-essay-badge="${escapeHtml(q.id)}">Tự chấm ${formatScore(res.score)} / ${formatScore(q.maxPoints)}đ</span>`;
  }

  function renderEssaySection() {
    if (!HAS_ESSAY) return "";
    let html = `
      <div class="section-heading" id="section-part-3">
        <h2>Phần III. Tự luận (${formatScore(ESSAY_MAX).replace(/,00$/, ",0")} điểm)</h2>
        <span class="section-note">${st.submitted
          ? "Đối chiếu Đáp án mẫu và tick Biểu điểm để tự chấm (0,25 điểm/ý)"
          : "Trình bày bài làm vào khung bên dưới · Bài làm được tự động lưu nháp trên trình duyệt"}</span>
      </div>
    `;

    essayList.forEach((q, idx) => {
      const text = st.essayAnswers[q.id] || "";
      const words = countWords(text);
      const marks = st.essayRubric[q.id] || {};
      const res = essayScoreOf(q);
      const hasError = st.submitted && res.score < q.maxPoints - 1e-9;

      html += `
        <article class="question-card essay-card ${essayCardStateClass(q)}" id="card-${escapeHtml(q.id)}" data-part="part3" data-has-error="${hasError ? "1" : "0"}">
          <div class="question-header">
            <span class="question-num">Câu ${idx + 1} (Phần III) · ${formatScore(q.maxPoints)} điểm</span>
            <div class="question-badges">
              ${st.submitted ? `<span class="badge badge-topic">${escapeHtml(q.lesson)}</span>` : ""}
              ${st.submitted && q.level ? `<span class="badge ${levelBadgeClass(q.level)}">${escapeHtml(q.level)}</span>` : ""}
              ${st.submitted ? essayScoreBadge(q) : ""}
            </div>
          </div>
          <div class="question-text essay-prompt">${formatMultiline(q.prompt)}</div>
          ${renderCodeBlock(q.code)}
          <div class="essay-answer-wrap">
            <label class="essay-label" for="essay-input-${escapeHtml(q.id)}">${ICON_PEN}<span>${st.submitted ? "Bài làm của bạn (đã khóa sau khi nộp)" : "Bài làm của bạn"}</span></label>
            <textarea id="essay-input-${escapeHtml(q.id)}" class="essay-textarea" data-essay-id="${escapeHtml(q.id)}" rows="7"
              placeholder="Nhập câu trả lời cho Câu ${idx + 1} tại đây… (tự động lưu nháp)" spellcheck="false"
              ${st.submitted ? "readonly" : ""}>${escapeHtml(text)}</textarea>
            <div class="essay-meta" id="essay-meta-${escapeHtml(q.id)}" aria-live="off">${essayMetaHtml(q.id, words)}</div>
          </div>
          ${st.submitted ? `
            <div class="essay-review">
              <div class="model-answer-box">
                <div class="model-answer-title">${ICON_BOOK}<span>Đáp án mẫu</span></div>
                <div class="model-answer-body">${formatParagraphs(q.sampleAnswer)}</div>
              </div>
              <fieldset class="rubric-box">
                <legend class="rubric-title">Biểu điểm tự chấm (0,25đ/ý)</legend>
                <ul class="rubric-list">
                  ${q.rubric.map((r, rIdx) => {
                    const checked = marks[r.key] === true;
                    return `
                      <li>
                        <label class="rubric-item ${checked ? "is-checked" : ""}">
                          <input type="checkbox" data-rubric-essay="${escapeHtml(q.id)}" data-rubric-key="${escapeHtml(r.key)}" ${checked ? "checked" : ""} />
                          <span class="rubric-check" aria-hidden="true">${ICON_CHECK}</span>
                          <span class="rubric-text"><span class="rubric-idx">Ý ${rIdx + 1}.</span> ${formatRichText(r.text)}</span>
                          <span class="rubric-points">${formatScore(r.points)}đ</span>
                        </label>
                      </li>
                    `;
                  }).join("")}
                </ul>
                <div class="rubric-footer">
                  <div class="rubric-actions">
                    <button type="button" class="btn btn-ghost btn-sm" data-rubric-all="${escapeHtml(q.id)}">Chọn tất cả</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-rubric-none="${escapeHtml(q.id)}">Bỏ chọn</button>
                  </div>
                  <div class="rubric-score">Điểm câu ${idx + 1}: <strong data-essay-score="${escapeHtml(q.id)}">${formatScore(res.score)}</strong> / ${formatScore(q.maxPoints)}đ</div>
                </div>
              </fieldset>
            </div>
          ` : ""}
        </article>
      `;
    });
    return html;
  }

  function essayMetaHtml(id, words) {
    if (st.submitted) {
      return words > 0
        ? `<span class="essay-status is-saved">${ICON_CHECK}Đã nộp · ${words} từ</span>`
        : `<span class="essay-status is-empty">Không có bài làm (bỏ trống)</span>`;
    }
    return words > 0
      ? `<span class="essay-status is-saved">${ICON_CHECK}Đã lưu nháp</span><span class="essay-words">${words} từ</span>`
      : `<span class="essay-status is-empty">Chưa trả lời</span><span class="essay-words">0 từ</span>`;
  }

  function renderQuestions() {
    const root = document.getElementById("questions-root");
    if (!root) return;
    const letters = ["A", "B", "C", "D"];

    const modeTag = document.getElementById("exam-mode-tag");
    if (modeTag) {
      modeTag.textContent = st.submitted
        ? (HAS_ESSAY ? "Đã nộp bài · Xem đáp án & tự chấm Tự luận" : "Đã nộp bài · Xem đáp án & giải thích")
        : "Chế độ Thi thử";
    }

    let html = `
      <div class="section-heading" id="section-part-1">
        <h2>Phần I. Câu trắc nghiệm nhiều phương án lựa chọn (${formatScore(PART1_MAX).replace(/,00$/, ",0")} điểm)</h2>
        <span class="section-note">Chọn 01 phương án đúng nhất cho mỗi câu (0,25 điểm/câu)</span>
      </div>
    `;

    mcqList.forEach((q, idx) => {
      const chosen = st.mcqAnswers[q.id];
      const isRight = st.submitted && chosen === q.answer;
      const isWrong = st.submitted && chosen !== q.answer;
      const cardStateClass = st.submitted ? (isRight ? "state-correct" : "state-wrong") : "";

      html += `
        <article class="question-card ${cardStateClass}" id="card-${q.id}" data-part="part1" data-has-error="${isWrong ? "1" : "0"}">
          <div class="question-header">
            <span class="question-num">Câu ${idx + 1}</span>
            <div class="question-badges">
              ${st.submitted ? `<span class="badge badge-topic">${escapeHtml(q.lesson)}</span>` : ""}
              ${st.submitted ? `<span class="badge ${levelBadgeClass(q.level)}">${escapeHtml(q.level)}</span>` : ""}
              ${st.submitted ? (
                isRight
                  ? `<span class="badge badge-correct">✓ Đúng (+0,25đ)</span>`
                  : (chosen === undefined
                      ? `<span class="badge badge-warn">○ Chưa chọn (0đ)</span>`
                      : `<span class="badge badge-wrong">✕ Sai (0đ)</span>`)
              ) : ""}
            </div>
          </div>
          <p class="question-text">${formatMultiline(q.question)}</p>
          ${renderCodeBlock(q.code)}
          <fieldset class="mcq-options" aria-label="Phương án câu ${idx + 1}">
            ${q.options.map((opt, optIdx) => {
              const isSelected = chosen === optIdx;
              let optClass = "mcq-option";
              let statusLabel = "";
              if (st.submitted) {
                optClass += " is-locked";
                if (optIdx === q.answer) {
                  optClass += " is-correct-answer";
                  statusLabel = isSelected ? "✓ Bạn chọn đúng" : "✓ Đáp án đúng";
                } else if (isSelected) {
                  optClass += " is-wrong-choice";
                  statusLabel = "✕ Bạn đã chọn";
                }
              } else if (isSelected) {
                optClass += " is-selected";
              }
              return `
                <label class="${optClass}">
                  <input type="radio" name="${q.id}" value="${optIdx}" ${isSelected ? "checked" : ""} ${st.submitted ? "disabled" : ""} data-mcq-id="${q.id}" />
                  <span class="option-letter" aria-hidden="true">${letters[optIdx]}</span>
                  <span class="option-body">
                    <span>${formatRichText(opt)}</span>
                    ${statusLabel ? `<span class="option-status-label">${statusLabel}</span>` : ""}
                  </span>
                </label>
              `;
            }).join("")}
          </fieldset>
          ${st.submitted ? `
            <div class="explanation-box">
              <strong>Giải thích (Đáp án ${letters[q.answer]}):</strong> ${formatRichText(q.explanation)}
            </div>
          ` : ""}
        </article>
      `;
    });

    html += `
      <div class="section-heading" id="section-part-2">
        <h2>Phần II. Câu trắc nghiệm đúng – sai (${formatScore(PART2_MAX).replace(/,00$/, ",0")} điểm)</h2>
        <span class="section-note">${HAS_ESSAY
          ? "Trong mỗi ý a), b), c), d) ở mỗi câu, chọn Đúng hoặc Sai (0,25 điểm/ý)"
          : "Trong mỗi ý a), b), c), d) ở mỗi câu, chọn Đúng hoặc Sai (0,25 điểm/ý · Tư liệu ngoài SGK)"}</span>
      </div>
    `;

    tfList.forEach((q, idx) => {
      const ansMap = st.tfAnswers[q.id] || {};
      const stmts = q.statements || [];
      let rightCount = 0;
      if (st.submitted) {
        stmts.forEach((s) => {
          if (ansMap[s.key] === s.answer) rightCount++;
        });
      }
      const n = stmts.length;
      const cardStateClass = st.submitted
        ? (rightCount === n ? "state-correct" : (rightCount === 0 ? "state-wrong" : "state-partial"))
        : "";
      const hasError = st.submitted && rightCount < n;
      const intro = q.stem
        ? formatMultiline(q.stem)
        : (HAS_ESSAY
            ? "Đọc thông tin sau đây và chọn Đúng hoặc Sai cho mỗi ý a), b), c), d):"
            : "Đọc đoạn tư liệu sau đây và chọn Đúng hoặc Sai cho mỗi ý a), b), c), d):");

      html += `
        <article class="question-card ${cardStateClass}" id="card-${q.id}" data-part="part2" data-has-error="${hasError ? "1" : "0"}">
          <div class="question-header">
            <span class="question-num">Câu ${idx + 1} (Phần II)</span>
            <div class="question-badges">
              ${st.submitted ? `<span class="badge badge-topic">${escapeHtml(q.lesson)}</span>` : ""}
              ${st.submitted ? `<span class="badge ${rightCount === n ? "badge-correct" : (rightCount === 0 ? "badge-wrong" : "badge-warn")}">Đạt ${formatScore(rightCount * TF_POINTS)} / ${formatScore(n * TF_POINTS)}đ (${rightCount}/${n} ý)</span>` : ""}
            </div>
          </div>
          <p class="question-text" style="margin-bottom: 0.5rem;">${intro}</p>
          ${q.quote ? `
            <blockquote class="quote-box">
              ${formatMultiline(q.quote)}
              ${q.source ? `<cite class="quote-source">${formatRichText(q.source)}</cite>` : ""}
            </blockquote>
          ` : ""}
          ${renderCodeBlock(q.code)}
          <div class="tf-list">
            ${stmts.map((s) => {
              const chosen = ansMap[s.key];
              const isAnswered = chosen === true || chosen === false;
              const isRight = st.submitted && chosen === s.answer;
              const itemClass = st.submitted ? (isRight ? "tf-item is-correct" : "tf-item is-wrong") : "tf-item";

              let trueBtnClass = "tf-btn";
              let falseBtnClass = "tf-btn";
              if (st.submitted) {
                if (s.answer === true) trueBtnClass += " reveal-correct";
                else if (chosen === true) trueBtnClass += " reveal-wrong";
                if (s.answer === false) falseBtnClass += " reveal-correct";
                else if (chosen === false) falseBtnClass += " reveal-wrong";
              }

              return `
                <div class="${itemClass}" id="tf-${q.id}-${s.key}">
                  <div class="tf-row">
                    <div class="tf-statement">
                      <span class="tf-key">${s.key})</span> ${formatMultiline(s.text)}
                      ${renderCodeBlock(s.code)}
                    </div>
                    <div class="tf-controls" role="group" aria-label="Câu ${idx + 1} ý ${s.key}">
                      <button type="button" class="${trueBtnClass}" data-tf-id="${q.id}" data-tf-key="${s.key}" data-tf-val="true" aria-pressed="${chosen === true}" ${st.submitted ? "disabled" : ""}>Đúng</button>
                      <button type="button" class="${falseBtnClass}" data-tf-id="${q.id}" data-tf-key="${s.key}" data-tf-val="false" aria-pressed="${chosen === false}" ${st.submitted ? "disabled" : ""}>Sai</button>
                    </div>
                  </div>
                  ${st.submitted ? `
                    <div class="tf-explanation">
                      <div class="tf-meta-row">
                        ${s.lesson && s.lesson !== q.lesson ? `<span class="badge badge-topic">${escapeHtml(s.lesson)}</span>` : ""}
                        <span class="badge ${levelBadgeClass(s.level)}">${escapeHtml(s.level)}</span>
                        ${isRight
                          ? `<span class="badge badge-correct">✓ Đúng (+0,25đ)</span>`
                          : (isAnswered
                              ? `<span class="badge badge-wrong">✕ Sai · Đáp án: ${s.answer ? "Đúng" : "Sai"}</span>`
                              : `<span class="badge badge-warn">○ Chưa chọn · Đáp án: ${s.answer ? "Đúng" : "Sai"}</span>`)}
                      </div>
                      <div><strong>Giải thích:</strong> ${formatRichText(s.explanation)}</div>
                    </div>
                  ` : ""}
                </div>
              `;
            }).join("")}
          </div>
        </article>
      `;
    });

    html += renderEssaySection();

    root.innerHTML = html;

    // Bind MCQ inputs
    root.querySelectorAll("input[data-mcq-id]").forEach((input) => {
      input.addEventListener("change", () => {
        if (st.submitted) return;
        const qId = input.getAttribute("data-mcq-id");
        st.mcqAnswers[qId] = Number(input.value);
        saveState();
        const card = document.getElementById("card-" + qId);
        if (card) {
          card.querySelectorAll(".mcq-option").forEach((lbl) => lbl.classList.remove("is-selected"));
          const parentLbl = input.closest(".mcq-option");
          if (parentLbl) parentLbl.classList.add("is-selected");
        }
        renderSidebarAndProgress();
      });
    });

    // Bind TF buttons
    root.querySelectorAll("button[data-tf-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (st.submitted) return;
        const qId = btn.getAttribute("data-tf-id");
        const key = btn.getAttribute("data-tf-key");
        const val = btn.getAttribute("data-tf-val") === "true";
        if (!st.tfAnswers[qId]) st.tfAnswers[qId] = {};
        st.tfAnswers[qId][key] = val;
        saveState();
        const row = document.getElementById("tf-" + qId + "-" + key);
        if (row) {
          row.querySelectorAll(".tf-btn").forEach((b) => {
            b.setAttribute("aria-pressed", String(b === btn));
          });
        }
        renderSidebarAndProgress();
      });
    });

    // Bind essay textareas (auto-save drafts, live word count)
    root.querySelectorAll("textarea[data-essay-id]").forEach((ta) => {
      autoGrow(ta);
      if (st.submitted) return;
      let saveTimer = null;
      ta.addEventListener("input", () => {
        if (st.submitted) return;
        const id = ta.getAttribute("data-essay-id");
        st.essayAnswers[id] = ta.value;
        autoGrow(ta);
        const meta = document.getElementById("essay-meta-" + id);
        if (meta) {
          meta.innerHTML = `<span class="essay-status is-typing">Đang lưu nháp…</span><span class="essay-words">${countWords(ta.value)} từ</span>`;
        }
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
          saveState();
          if (meta) meta.innerHTML = essayMetaHtml(id, countWords(st.essayAnswers[id]));
          renderSidebarAndProgress();
        }, 400);
      });
      ta.addEventListener("blur", () => {
        if (st.submitted) return;
        if (saveTimer) {
          clearTimeout(saveTimer);
          saveTimer = null;
        }
        const id = ta.getAttribute("data-essay-id");
        st.essayAnswers[id] = ta.value;
        saveState();
        const meta = document.getElementById("essay-meta-" + id);
        if (meta) meta.innerHTML = essayMetaHtml(id, countWords(ta.value));
        renderSidebarAndProgress();
      });
    });

    // Bind rubric self-grading
    root.querySelectorAll("input[data-rubric-essay]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const id = cb.getAttribute("data-rubric-essay");
        const key = cb.getAttribute("data-rubric-key");
        setRubricMark(id, key, cb.checked);
        const lbl = cb.closest(".rubric-item");
        if (lbl) lbl.classList.toggle("is-checked", cb.checked);
        onRubricChanged(id);
      });
    });
    root.querySelectorAll("[data-rubric-all], [data-rubric-none]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const all = btn.hasAttribute("data-rubric-all");
        const id = btn.getAttribute(all ? "data-rubric-all" : "data-rubric-none");
        const q = essayList.find((e) => e.id === id);
        if (!q) return;
        q.rubric.forEach((r) => setRubricMark(id, r.key, all));
        const card = document.getElementById("card-" + id);
        if (card) {
          card.querySelectorAll("input[data-rubric-essay]").forEach((cb) => {
            cb.checked = all;
            const lbl = cb.closest(".rubric-item");
            if (lbl) lbl.classList.toggle("is-checked", all);
          });
        }
        onRubricChanged(id);
      });
    });

    applyQuestionFilter();
  }

  function autoGrow(ta) {
    if (!ta) return;
    ta.style.height = "auto";
    const min = 150;
    ta.style.height = Math.max(min, ta.scrollHeight + 2) + "px";
  }

  function setRubricMark(id, key, value) {
    if (!st.essayRubric[id] || typeof st.essayRubric[id] !== "object") st.essayRubric[id] = {};
    st.essayRubric[id][key] = Boolean(value);
    st.essayGraded = true;
  }

  function onRubricChanged(id) {
    saveState();
    const q = essayList.find((e) => e.id === id);
    if (q) {
      const res = essayScoreOf(q);
      const scoreEl = document.querySelector(`[data-essay-score="${CSS.escape(id)}"]`);
      if (scoreEl) scoreEl.textContent = formatScore(res.score);
      const badge = document.querySelector(`[data-essay-badge="${CSS.escape(id)}"]`);
      if (badge) badge.outerHTML = essayScoreBadge(q);
      const card = document.getElementById("card-" + id);
      if (card) {
        card.classList.remove("state-correct", "state-wrong", "state-partial");
        const cls = essayCardStateClass(q);
        if (cls) card.classList.add(cls);
        card.setAttribute("data-has-error", res.score < q.maxPoints - 1e-9 ? "1" : "0");
      }
    }
    renderResultPanel();
    renderSidebarAndProgress();
    const ev = evaluateExam();
    announce(`Điểm Tự luận ${formatScore(ev.essayScore)} trên ${formatScore(ESSAY_MAX)}. Tổng điểm ${formatScore(ev.totalScore)} trên ${formatScore(TOTAL_MAX)}.`);
  }

  function applyQuestionFilter() {
    const cards = document.querySelectorAll("#questions-root .question-card");
    const secs = {
      part1: document.getElementById("section-part-1"),
      part2: document.getElementById("section-part-2"),
      part3: document.getElementById("section-part-3")
    };
    const emptyEl = document.getElementById("empty-filter");

    if (!st.submitted || st.filter === "all") {
      cards.forEach((c) => c.classList.remove("is-hidden"));
      Object.keys(secs).forEach((k) => {
        if (secs[k]) secs[k].hidden = false;
      });
      if (emptyEl) emptyEl.hidden = true;
      return;
    }

    const visible = { part1: 0, part2: 0, part3: 0 };
    cards.forEach((c) => {
      const part = c.getAttribute("data-part");
      const hasErr = c.getAttribute("data-has-error") === "1";
      let show = true;
      if (st.filter === "wrong") show = hasErr;
      else if (st.filter === "part1" || st.filter === "part2" || st.filter === "part3") show = part === st.filter;

      c.classList.toggle("is-hidden", !show);
      if (show && visible[part] !== undefined) visible[part]++;
    });

    Object.keys(secs).forEach((k) => {
      if (secs[k]) secs[k].hidden = visible[k] === 0;
    });
    if (emptyEl) emptyEl.hidden = (visible.part1 + visible.part2 + visible.part3) > 0;
  }

  /* ==========================================================================
     Sidebar navigator & progress
     ========================================================================== */
  function bindJumpButtons(scope) {
    (scope || document).querySelectorAll("[data-jump]").forEach((btn) => {
      if (btn.__jumpBound) return;
      btn.__jumpBound = true;
      btn.addEventListener("click", () => {
        const targetId = btn.getAttribute("data-jump");
        if (st.submitted && st.filter !== "all") {
          st.filter = "all";
          saveState();
          renderResultPanel();
          applyQuestionFilter();
        }
        const target = document.getElementById(targetId);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }

  function renderSidebarAndProgress() {
    const ev = evaluateExam();

    const topProgress = document.getElementById("topbar-progress");
    if (topProgress) {
      topProgress.textContent = st.submitted
        ? formatScore(ev.totalScore) + "/" + formatScore(TOTAL_MAX).replace(/,00$/, "") + "đ"
        : ev.answeredItems + "/" + ev.totalItems;
      topProgress.title = st.submitted ? "Điểm đạt được" : "Số mục đã trả lời";
    }

    const sideText = document.getElementById("sidebar-progress-text");
    if (sideText) {
      if (st.submitted) {
        sideText.textContent = HAS_ESSAY
          ? `Tổng: ${formatScore(ev.totalScore)}/${formatScore(TOTAL_MAX)}đ · TN ${formatScore(ev.objectiveScore)}/${formatScore(OBJECTIVE_MAX)} · TL ${formatScore(ev.essayScore)}/${formatScore(ESSAY_MAX)}`
          : `Kết quả: ${ev.correctItems} / ${ev.objectiveItems} lệnh đúng (${formatScore(ev.totalScore)}/${formatScore(TOTAL_MAX)}đ)`;
      } else {
        sideText.textContent = HAS_ESSAY
          ? `Đã trả lời: ${ev.answeredItems} / ${ev.totalItems} mục (gồm ${ev.part3Answered}/${ev.part3Total} câu Tự luận)`
          : `Đã trả lời: ${ev.answeredItems} / ${ev.totalItems} lệnh hỏi`;
      }
    }

    const fill = document.getElementById("progress-fill");
    if (fill) {
      const pct = st.submitted
        ? Math.round((ev.totalScore / (TOTAL_MAX || 1)) * 100)
        : Math.round((ev.answeredItems / (ev.totalItems || 1)) * 100);
      fill.style.width = pct + "%";
    }

    const navMcq = document.getElementById("nav-mcq");
    if (navMcq) {
      navMcq.innerHTML = mcqList.map((q, idx) => {
        const chosen = st.mcqAnswers[q.id];
        let cls = "nav-dot";
        if (st.submitted) {
          cls += chosen === q.answer ? " is-correct" : " is-wrong";
        } else if (chosen !== undefined) {
          cls += " is-answered";
        }
        return `<button type="button" class="${cls}" data-jump="card-${q.id}" aria-label="Đi tới Phần I Câu ${idx + 1}">${idx + 1}</button>`;
      }).join("");
    }

    const navTf = document.getElementById("nav-tf");
    if (navTf) {
      navTf.innerHTML = tfList.map((q, idx) => {
        const ansMap = st.tfAnswers[q.id] || {};
        return `
          <div class="nav-tf-row">
            <button type="button" class="nav-tf-label" data-jump="card-${q.id}">Câu ${idx + 1}</button>
            <div class="nav-tf-dots">
              ${(q.statements || []).map((s) => {
                const chosen = ansMap[s.key];
                const isAnswered = chosen === true || chosen === false;
                let cls = "nav-dot nav-dot-sm";
                if (st.submitted) {
                  cls += chosen === s.answer ? " is-correct" : " is-wrong";
                } else if (isAnswered) {
                  cls += " is-answered";
                }
                return `<button type="button" class="${cls}" data-jump="tf-${q.id}-${s.key}" aria-label="Đi tới Phần II Câu ${idx + 1} ý ${s.key}">${s.key}</button>`;
              }).join("")}
            </div>
          </div>
        `;
      }).join("");
    }

    const navEssay = document.getElementById("nav-essay");
    if (navEssay) {
      navEssay.innerHTML = essayList.map((q, idx) => {
        const d = ev.essayDetails[idx];
        let cls = "nav-dot nav-essay-dot";
        let status;
        if (st.submitted) {
          if (d.score >= q.maxPoints - 1e-9) cls += " is-correct";
          else if (d.score <= 0) cls += " is-wrong";
          else cls += " is-partial";
          status = `<span class="nav-essay-status">${formatScore(d.score)}/${formatScore(q.maxPoints)}đ</span>`;
        } else if (d.words > 0) {
          cls += " is-answered";
          status = `<span class="nav-essay-status is-done">${ICON_CHECK}${d.words} từ</span>`;
        } else {
          status = `<span class="nav-essay-status">Chưa làm</span>`;
        }
        return `
          <div class="nav-essay-row">
            <button type="button" class="${cls}" data-jump="card-${escapeHtml(q.id)}" aria-label="Đi tới Phần III Câu ${idx + 1}">${idx + 1}</button>
            <button type="button" class="nav-tf-label nav-essay-label" data-jump="card-${escapeHtml(q.id)}">Câu ${idx + 1} · ${escapeHtml(q.lesson)}</button>
            ${status}
          </div>
        `;
      }).join("");
    }

    const legend = document.getElementById("sidebar-legend");
    if (legend) {
      legend.innerHTML = st.submitted
        ? `
          <span class="legend-item"><span class="legend-swatch" style="background: var(--correct-bg); border-color: var(--correct-text);"></span>Đúng</span>
          <span class="legend-item"><span class="legend-swatch" style="background: var(--wrong-bg); border-color: var(--wrong-text);"></span>Sai / Chưa chọn</span>
          ${HAS_ESSAY ? `<span class="legend-item"><span class="legend-swatch" style="background: var(--accent-gold-bg); border-color: var(--accent-gold);"></span>Tự luận chưa trọn điểm</span>` : ""}
        `
        : `
          <span class="legend-item"><span class="legend-swatch" style="background: var(--bg-surface);"></span>Chưa làm</span>
          <span class="legend-item"><span class="legend-swatch" style="background: var(--accent-soft); border-color: var(--accent-primary);"></span>${HAS_ESSAY ? "Đã chọn / đã viết" : "Đã chọn"}</span>
        `;
    }

    const submitTop = document.getElementById("btn-submit-top");
    const submitSide = document.getElementById("btn-submit-side");
    const retrySide = document.getElementById("btn-retry-side");
    const nextSide = document.getElementById("btn-next-side");

    if (submitTop) submitTop.hidden = st.submitted;
    if (submitSide) submitSide.hidden = st.submitted;
    if (retrySide) retrySide.hidden = !st.submitted;
    if (nextSide) {
      nextSide.hidden = !st.submitted;
      nextSide.setAttribute("href", getNextExamUrl());
    }

    bindJumpButtons(document);
  }

  function renderAll() {
    updateTimerUI();
    renderResultPanel();
    renderQuestions();
    renderSidebarAndProgress();
    syncFixedBarHeight();
  }

  /* ==========================================================================
     Modals & Exam Actions
     ========================================================================== */
  function openModal(id) {
    lastFocusedBeforeModal = document.activeElement;
    const backdrop = document.getElementById(id);
    if (!backdrop) return;
    backdrop.hidden = false;
    const firstFocusable = backdrop.querySelector("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])");
    if (firstFocusable) firstFocusable.focus();
  }

  function closeModal(id) {
    const backdrop = document.getElementById(id);
    if (!backdrop) return;
    backdrop.hidden = true;
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
      lastFocusedBeforeModal.focus();
    }
  }

  function flushEssayInputs() {
    if (st.submitted) return;
    document.querySelectorAll("textarea[data-essay-id]").forEach((ta) => {
      st.essayAnswers[ta.getAttribute("data-essay-id")] = ta.value;
    });
  }

  function requestSubmit() {
    if (st.submitted) return;
    flushEssayInputs();
    const ev = evaluateExam();
    const missing = ev.totalItems - ev.answeredItems;
    const body = document.getElementById("confirm-modal-body");
    if (!body) return;
    const unit = HAS_ESSAY ? "mục" : "lệnh hỏi";
    const essayMissing = ev.part3Total - ev.part3Answered;
    const scaleNote = HAS_ESSAY
      ? `Sau khi nộp, hệ thống chấm ngay Phần I + II (${formatScore(OBJECTIVE_MAX)} điểm), sau đó mở Đáp án mẫu và Biểu điểm để bạn tự chấm Phần III Tự luận (${formatScore(ESSAY_MAX)} điểm) → Tổng ${formatScore(TOTAL_MAX)} điểm.`
      : `Sau khi nộp bài, hệ thống sẽ chấm điểm ngay theo thang ${formatScore(TOTAL_MAX)} điểm và hiển thị toàn bộ đáp án kèm giải thích chi tiết.`;

    if (missing > 0) {
      body.innerHTML = `
        <p style="margin-top: 0;">Bạn mới trả lời <strong>${ev.answeredItems} / ${ev.totalItems}</strong> ${unit} (còn <strong>${missing}</strong> ${unit} chưa làm${HAS_ESSAY && essayMissing > 0 ? `, trong đó <strong>${essayMissing}</strong> câu Tự luận để trống` : ""}).</p>
        <p style="margin-bottom: 0; color: var(--text-secondary);">${scaleNote} Bạn vẫn muốn nộp bài chứ?</p>
      `;
    } else {
      body.innerHTML = `
        <p style="margin-top: 0;">Bạn đã hoàn thành đầy đủ <strong>${ev.totalItems} / ${ev.totalItems}</strong> ${unit} của <strong>${escapeHtml(exam.title)}</strong>.</p>
        <p style="margin-bottom: 0; color: var(--text-secondary);">${scaleNote}</p>
      `;
    }
    openModal("confirm-modal");
  }

  function submitCurrentExam(autoTimeout) {
    if (st.submitted) return;
    flushEssayInputs();
    st.submitted = true;
    st.paused = true;
    st.filter = "all";
    saveState();
    closeModal("confirm-modal");
    renderAll();
    const ev = evaluateExam();
    announce(
      (autoTimeout ? "Hết thời gian làm bài. " : "") +
      (HAS_ESSAY
        ? `Đã nộp ${exam.title}. Điểm trắc nghiệm ${formatScore(ev.objectiveScore)} trên ${formatScore(OBJECTIVE_MAX)}. Hãy tự chấm Phần III Tự luận theo biểu điểm.`
        : `Đã nộp ${exam.title}. Điểm của bạn là ${formatScore(ev.totalScore)} trên ${formatScore(TOTAL_MAX)} điểm.`)
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function retryCurrentExam() {
    st = createInitialExamState();
    saveState();
    renderAll();
    announce(`Đã đặt lại ${exam.title}. Bắt đầu lượt thi thử mới.`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ==========================================================================
     Event Listeners
     ========================================================================== */
  const toggleBtn = document.getElementById("timer-toggle-btn");
  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      if (st.submitted) return;
      st.paused = !st.paused;
      saveState();
      updateTimerUI();
      announce(st.paused ? "Đã tạm dừng đồng hồ." : "Đã tiếp tục đếm giờ.");
    });
  }

  const submitTopBtn = document.getElementById("btn-submit-top");
  if (submitTopBtn) submitTopBtn.addEventListener("click", requestSubmit);

  const submitSideBtn = document.getElementById("btn-submit-side");
  if (submitSideBtn) submitSideBtn.addEventListener("click", requestSubmit);

  const confirmSubmitBtn = document.getElementById("btn-confirm-submit");
  if (confirmSubmitBtn) confirmSubmitBtn.addEventListener("click", () => submitCurrentExam(false));

  const retrySideBtn = document.getElementById("btn-retry-side");
  if (retrySideBtn) retrySideBtn.addEventListener("click", retryCurrentExam);

  document.querySelectorAll("[data-open-matrix]").forEach((btn) => {
    btn.addEventListener("click", () => openModal("matrix-modal"));
  });

  const resetFilterBtn = document.getElementById("btn-reset-filter");
  if (resetFilterBtn) {
    resetFilterBtn.addEventListener("click", () => {
      st.filter = "all";
      saveState();
      renderResultPanel();
      applyQuestionFilter();
    });
  }

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.getAttribute("data-close-modal")));
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      ["confirm-modal", "matrix-modal"].forEach((id) => {
        const el = document.getElementById(id);
        if (el && !el.hidden) closeModal(id);
      });
    }
  });

  function persistOnLeave() {
    flushEssayInputs();
    saveState();
  }

  window.addEventListener("scroll", handleScrollShadow, { passive: true });
  window.addEventListener("resize", syncFixedBarHeight, { passive: true });
  window.addEventListener("pagehide", persistOnLeave);
  window.addEventListener("beforeunload", persistOnLeave);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") persistOnLeave();
  });

  if (typeof ResizeObserver === "function") {
    const bar = document.getElementById("fixed-topbar");
    if (bar) {
      new ResizeObserver(syncFixedBarHeight).observe(bar);
    }
  }

  // Boot
  enhanceNavigation();
  renderAll();
  handleScrollShadow();
  startTimer();
})();
