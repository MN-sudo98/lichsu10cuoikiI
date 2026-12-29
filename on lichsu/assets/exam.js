/* ==========================================================================
   Lịch Sử 10 (KNTT) – Shared Exam Engine
   Works offline (file://) and over HTTP with shared localStorage progress
   ========================================================================== */
(function () {
  "use strict";

  const STORAGE_KEY = "ls10_kntt_hk1_exams_v2";
  const DEFAULT_DURATION_SEC = 1800; // 30 phút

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
  const appMeta = readJsonScript("app-meta") || {
    durationSeconds: DEFAULT_DURATION_SEC,
    exams: [
      { id: "de-1", number: 1, title: "Đề kiểm tra số 1", file: "de-1.html" },
      { id: "de-2", number: 2, title: "Đề kiểm tra số 2", file: "de-2.html" },
      { id: "de-3", number: 3, title: "Đề kiểm tra số 3", file: "de-3.html" }
    ],
    matrix: []
  };

  if (!exam) return;

  const DURATION_SEC = Number(appMeta.durationSeconds) || DEFAULT_DURATION_SEC;

  /* ==========================================================================
     Safe HTML Escaping & Inline Markdown Emphasis (**bold**, *italic*)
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
    return escapeHtml(str)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>");
  }

  /* ==========================================================================
     State Persistence (shared across index.html and de-1/de-2/de-3.html)
     ========================================================================== */
  function createInitialExamState() {
    return {
      mcqAnswers: {},
      tfAnswers: {},
      submitted: false,
      remainingSec: DURATION_SEC,
      elapsedSec: 0,
      paused: false,
      filter: "all",
      lastScore: null,
      answeredCount: 0,
      totalCount: exam.mcq.length + exam.tf.length * 4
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

  function loadExamState() {
    const all = loadAllStates();
    const saved = all[exam.id];
    const base = createInitialExamState();
    if (!saved || typeof saved !== "object") return base;
    return {
      mcqAnswers: saved.mcqAnswers && typeof saved.mcqAnswers === "object" ? saved.mcqAnswers : {},
      tfAnswers: saved.tfAnswers && typeof saved.tfAnswers === "object" ? saved.tfAnswers : {},
      submitted: Boolean(saved.submitted),
      remainingSec: typeof saved.remainingSec === "number" ? Math.max(0, Math.min(DURATION_SEC, saved.remainingSec)) : DURATION_SEC,
      elapsedSec: typeof saved.elapsedSec === "number" ? Math.max(0, saved.elapsedSec) : 0,
      paused: Boolean(saved.paused),
      filter: typeof saved.filter === "string" ? saved.filter : "all",
      lastScore: typeof saved.lastScore === "number" ? saved.lastScore : null,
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
      st.lastScore = st.submitted ? ev.totalScore : null;
      const all = loadAllStates();
      all[exam.id] = st;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    } catch (_e) {
      // Ignore storage errors (private mode / quota)
    }
  }

  /* ==========================================================================
     Scoring & Formatting (Exact Matrix: 0.25/MCQ, 0.25/TF statement = 7.00 max)
     ========================================================================== */
  function evaluateExam() {
    let part1Correct = 0;
    let part1Answered = 0;
    let part2Correct = 0;
    let part2Answered = 0;

    const byLevel = {
      "Biết": { correct: 0, total: 0 },
      "Hiểu": { correct: 0, total: 0 },
      "Vận dụng": { correct: 0, total: 0 }
    };

    const byLesson = {
      "Bài 3": { correct: 0, total: 0 },
      "Bài 4": { correct: 0, total: 0 },
      "Bài 5": { correct: 0, total: 0 }
    };

    exam.mcq.forEach((q) => {
      const chosen = st.mcqAnswers[q.id];
      const isRight = chosen === q.answer;
      if (chosen !== undefined && chosen !== null) part1Answered++;
      if (isRight) part1Correct++;

      if (byLevel[q.level]) {
        byLevel[q.level].total++;
        if (isRight) byLevel[q.level].correct++;
      }
      if (byLesson[q.lesson]) {
        byLesson[q.lesson].total++;
        if (isRight) byLesson[q.lesson].correct++;
      }
    });

    exam.tf.forEach((q) => {
      const ansMap = st.tfAnswers[q.id] || {};
      q.statements.forEach((s) => {
        const chosen = ansMap[s.key];
        const isAnswered = chosen === true || chosen === false;
        const isRight = isAnswered && chosen === s.answer;
        if (isAnswered) part2Answered++;
        if (isRight) part2Correct++;

        if (byLevel[s.level]) {
          byLevel[s.level].total++;
          if (isRight) byLevel[s.level].correct++;
        }
        if (byLesson[q.lesson]) {
          byLesson[q.lesson].total++;
          if (isRight) byLesson[q.lesson].correct++;
        }
      });
    });

    const part1Score = part1Correct * 0.25;
    const part2Score = part2Correct * 0.25;
    const totalScore = part1Score + part2Score;
    const totalItems = exam.mcq.length + exam.tf.length * 4;
    const answeredItems = part1Answered + part2Answered;
    const correctItems = part1Correct + part2Correct;
    const maxScore = totalItems * 0.25; // 7.00
    const percent = Math.round((totalScore / maxScore) * 100);
    const scaled10 = (totalScore / maxScore) * 10;

    return {
      part1Correct,
      part1Total: exam.mcq.length,
      part1Score,
      part2Correct,
      part2Total: exam.tf.length * 4,
      part2Score,
      totalScore,
      maxScore,
      totalItems,
      answeredItems,
      correctItems,
      percent,
      scaled10,
      byLevel,
      byLesson
    };
  }

  function formatScore(num) {
    return num.toFixed(2).replace(".", ",");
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
    if (idx === -1 || list.length === 0) return "index.html";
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
        if (st.remainingSec === 0) {
          submitCurrentExam(true);
        }
      }
    }, 1000);
  }

  /* ==========================================================================
     Rendering Functions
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

    panel.hidden = false;
    panel.innerHTML = `
      <div class="result-top">
        <div>
          <div style="font-size: 0.8125rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted);">
            Kết quả ${escapeHtml(exam.title)}
          </div>
          <div class="result-score-box">
            <span class="result-score-main">${formatScore(ev.totalScore)}</span>
            <span class="result-score-max">/ 7,00 điểm</span>
            <span class="result-grade-badge ${grade.cls}">${grade.label} (${ev.percent}%)</span>
          </div>
        </div>
        <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-retry-result">Làm lại đề này</button>
          <a href="${escapeHtml(nextUrl)}" class="btn btn-primary btn-sm">Làm đề tiếp theo →</a>
        </div>
      </div>

      <div class="result-stats-grid">
        <div class="stat-tile">
          <div class="stat-label">Phần I · Nhiều lựa chọn</div>
          <div class="stat-value">${formatScore(ev.part1Score)} / 3,00đ</div>
          <div class="stat-sub">Đúng ${ev.part1Correct} / ${ev.part1Total} câu</div>
        </div>
        <div class="stat-tile">
          <div class="stat-label">Phần II · Đúng – Sai</div>
          <div class="stat-value">${formatScore(ev.part2Score)} / 4,00đ</div>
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

      <div class="analysis-grid">
        <div class="analysis-box">
          <h3 class="analysis-title">Phân tích theo mức độ nhận thức</h3>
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
        </div>
        <div class="analysis-box">
          <h3 class="analysis-title">Phân tích theo đơn vị kiến thức</h3>
          ${["Bài 3", "Bài 4", "Bài 5"].map((les) => {
            const desc = les === "Bài 3" ? "Vai trò của Sử học" : (les === "Bài 4" ? "Văn minh phương Đông" : "Văn minh phương Tây");
            const bucket = ev.byLesson[les];
            return `
              <div class="analysis-row">
                <span><strong>${les}:</strong> ${desc}</span>
                <span><strong>${bucket.correct} / ${bucket.total}</strong> đúng</span>
              </div>
            `;
          }).join("")}
        </div>
      </div>

      <div class="filter-bar">
        <div class="filter-group" role="group" aria-label="Lọc câu hỏi sau khi chấm">
          <button type="button" class="filter-btn" data-filter="all" aria-pressed="${st.filter === "all"}">Tất cả (16 câu)</button>
          <button type="button" class="filter-btn" data-filter="wrong" aria-pressed="${st.filter === "wrong"}">Chỉ câu sai / chưa trọn điểm</button>
          <button type="button" class="filter-btn" data-filter="part1" aria-pressed="${st.filter === "part1"}">Chỉ Phần I</button>
          <button type="button" class="filter-btn" data-filter="part2" aria-pressed="${st.filter === "part2"}">Chỉ Phần II</button>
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

    const retryBtn = document.getElementById("btn-retry-result");
    if (retryBtn) retryBtn.addEventListener("click", retryCurrentExam);
    const printBtn = document.getElementById("btn-print-result");
    if (printBtn) printBtn.addEventListener("click", () => window.print());
  }

  function renderQuestions() {
    const root = document.getElementById("questions-root");
    if (!root) return;
    const letters = ["A", "B", "C", "D"];

    const modeTag = document.getElementById("exam-mode-tag");
    if (modeTag) {
      modeTag.textContent = st.submitted ? "Đã nộp bài · Xem đáp án & giải thích" : "Chế độ Thi thử";
    }

    let html = `
      <div class="section-heading" id="section-part-1">
        <h2>Phần I. Câu trắc nghiệm nhiều phương án lựa chọn (3,0 điểm)</h2>
        <span class="section-note">Chọn 01 phương án đúng nhất cho mỗi câu (0,25 điểm/câu)</span>
      </div>
    `;

    exam.mcq.forEach((q, idx) => {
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
          <p class="question-text">${formatRichText(q.question)}</p>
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
        <h2>Phần II. Câu trắc nghiệm đúng – sai (4,0 điểm)</h2>
        <span class="section-note">Trong mỗi ý a), b), c), d) ở mỗi câu, chọn Đúng hoặc Sai (0,25 điểm/ý · Tư liệu ngoài SGK)</span>
      </div>
    `;

    exam.tf.forEach((q, idx) => {
      const ansMap = st.tfAnswers[q.id] || {};
      let rightCount = 0;
      if (st.submitted) {
        q.statements.forEach((s) => {
          if (ansMap[s.key] === s.answer) rightCount++;
        });
      }
      const cardStateClass = st.submitted
        ? (rightCount === 4 ? "state-correct" : (rightCount === 0 ? "state-wrong" : "state-partial"))
        : "";
      const hasError = st.submitted && rightCount < 4;

      html += `
        <article class="question-card ${cardStateClass}" id="card-${q.id}" data-part="part2" data-has-error="${hasError ? "1" : "0"}">
          <div class="question-header">
            <span class="question-num">Câu ${idx + 1} (Phần II)</span>
            <div class="question-badges">
              ${st.submitted ? `<span class="badge badge-topic">${escapeHtml(q.lesson)}</span>` : ""}
              ${st.submitted ? `<span class="badge ${rightCount === 4 ? "badge-correct" : (rightCount === 0 ? "badge-wrong" : "badge-warn")}">Đạt ${formatScore(rightCount * 0.25)} / 1,00đ (${rightCount}/4 ý)</span>` : ""}
            </div>
          </div>
          <p class="question-text" style="margin-bottom: 0.5rem;">Đọc đoạn tư liệu sau đây và chọn Đúng hoặc Sai cho mỗi ý a), b), c), d):</p>
          <blockquote class="quote-box">
            ${formatRichText(q.quote)}
            <cite class="quote-source">${formatRichText(q.source)}</cite>
          </blockquote>
          <div class="tf-list">
            ${q.statements.map((s) => {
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
                      <span class="tf-key">${s.key})</span> ${formatRichText(s.text)}
                    </div>
                    <div class="tf-controls" role="group" aria-label="Câu ${idx + 1} ý ${s.key}">
                      <button type="button" class="${trueBtnClass}" data-tf-id="${q.id}" data-tf-key="${s.key}" data-tf-val="true" aria-pressed="${chosen === true}" ${st.submitted ? "disabled" : ""}>Đúng</button>
                      <button type="button" class="${falseBtnClass}" data-tf-id="${q.id}" data-tf-key="${s.key}" data-tf-val="false" aria-pressed="${chosen === false}" ${st.submitted ? "disabled" : ""}>Sai</button>
                    </div>
                  </div>
                  ${st.submitted ? `
                    <div class="tf-explanation">
                      <div class="tf-meta-row">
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

    applyQuestionFilter();
  }

  function applyQuestionFilter() {
    const cards = document.querySelectorAll("#questions-root .question-card");
    const sec1 = document.getElementById("section-part-1");
    const sec2 = document.getElementById("section-part-2");
    const emptyEl = document.getElementById("empty-filter");

    if (!st.submitted || st.filter === "all") {
      cards.forEach((c) => c.classList.remove("is-hidden"));
      if (sec1) sec1.hidden = false;
      if (sec2) sec2.hidden = false;
      if (emptyEl) emptyEl.hidden = true;
      return;
    }

    let visiblePart1 = 0;
    let visiblePart2 = 0;
    cards.forEach((c) => {
      const part = c.getAttribute("data-part");
      const hasErr = c.getAttribute("data-has-error") === "1";
      let show = true;
      if (st.filter === "wrong") show = hasErr;
      else if (st.filter === "part1") show = part === "part1";
      else if (st.filter === "part2") show = part === "part2";

      c.classList.toggle("is-hidden", !show);
      if (show) {
        if (part === "part1") visiblePart1++;
        else visiblePart2++;
      }
    });

    if (sec1) sec1.hidden = visiblePart1 === 0;
    if (sec2) sec2.hidden = visiblePart2 === 0;
    if (emptyEl) emptyEl.hidden = (visiblePart1 + visiblePart2) > 0;
  }

  function renderSidebarAndProgress() {
    const ev = evaluateExam();

    const topProgress = document.getElementById("topbar-progress");
    if (topProgress) {
      topProgress.textContent = st.submitted
        ? formatScore(ev.totalScore) + "/7đ"
        : ev.answeredItems + "/" + ev.totalItems;
      topProgress.title = st.submitted
        ? "Điểm đạt được"
        : "Số lệnh hỏi đã trả lời";
    }

    const sideText = document.getElementById("sidebar-progress-text");
    if (sideText) {
      sideText.textContent = st.submitted
        ? `Kết quả: ${ev.correctItems} / ${ev.totalItems} lệnh đúng (${formatScore(ev.totalScore)}/7,00đ)`
        : `Đã trả lời: ${ev.answeredItems} / ${ev.totalItems} lệnh hỏi`;
    }

    const fill = document.getElementById("progress-fill");
    if (fill) {
      const pct = st.submitted
        ? Math.round((ev.correctItems / ev.totalItems) * 100)
        : Math.round((ev.answeredItems / ev.totalItems) * 100);
      fill.style.width = pct + "%";
    }

    const navMcq = document.getElementById("nav-mcq");
    if (navMcq) {
      navMcq.innerHTML = exam.mcq.map((q, idx) => {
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
      navTf.innerHTML = exam.tf.map((q, idx) => {
        const ansMap = st.tfAnswers[q.id] || {};
        return `
          <div class="nav-tf-row">
            <button type="button" class="nav-tf-label" data-jump="card-${q.id}">Câu ${idx + 1}</button>
            <div class="nav-tf-dots">
              ${q.statements.map((s) => {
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

    const legend = document.getElementById("sidebar-legend");
    if (legend) {
      legend.innerHTML = st.submitted
        ? `
          <span class="legend-item"><span class="legend-swatch" style="background: var(--correct-bg); border-color: var(--correct-text);"></span>Đúng</span>
          <span class="legend-item"><span class="legend-swatch" style="background: var(--wrong-bg); border-color: var(--wrong-text);"></span>Sai / Chưa chọn</span>
        `
        : `
          <span class="legend-item"><span class="legend-swatch" style="background: var(--bg-surface);"></span>Chưa làm</span>
          <span class="legend-item"><span class="legend-swatch" style="background: var(--accent-soft); border-color: var(--accent-primary);"></span>Đã chọn</span>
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

    document.querySelectorAll("[data-jump]").forEach((btn) => {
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

  function requestSubmit() {
    if (st.submitted) return;
    const ev = evaluateExam();
    const missing = ev.totalItems - ev.answeredItems;
    const body = document.getElementById("confirm-modal-body");
    if (!body) return;

    if (missing > 0) {
      body.innerHTML = `
        <p style="margin-top: 0;">Bạn mới trả lời <strong>${ev.answeredItems} / ${ev.totalItems}</strong> lệnh hỏi (còn <strong>${missing}</strong> lệnh chưa chọn).</p>
        <p style="margin-bottom: 0; color: var(--text-secondary);">Sau khi nộp bài, hệ thống sẽ chấm điểm ngay theo thang 7,00 điểm và hiển thị toàn bộ đáp án kèm giải thích chi tiết. Bạn vẫn muốn nộp bài chứ?</p>
      `;
    } else {
      body.innerHTML = `
        <p style="margin-top: 0;">Bạn đã hoàn thành đầy đủ <strong>${ev.totalItems} / ${ev.totalItems}</strong> lệnh hỏi của <strong>${escapeHtml(exam.title)}</strong>.</p>
        <p style="margin-bottom: 0; color: var(--text-secondary);">Bấm xác nhận để hệ thống chấm điểm theo thang 7,00 điểm và mở phần giải thích chi tiết từng câu.</p>
      `;
    }
    openModal("confirm-modal");
  }

  function submitCurrentExam(autoTimeout) {
    if (st.submitted) return;
    st.submitted = true;
    st.paused = true;
    st.filter = "all";
    saveState();
    closeModal("confirm-modal");
    renderAll();
    const ev = evaluateExam();
    announce(
      (autoTimeout ? "Hết thời gian làm bài. " : "") +
      `Đã nộp ${exam.title}. Điểm của bạn là ${formatScore(ev.totalScore)} trên 7,00 điểm.`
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

  window.addEventListener("scroll", handleScrollShadow, { passive: true });
  window.addEventListener("resize", syncFixedBarHeight, { passive: true });
  window.addEventListener("pagehide", saveState);
  window.addEventListener("beforeunload", saveState);

  if (typeof ResizeObserver === "function") {
    const bar = document.getElementById("fixed-topbar");
    if (bar) {
      new ResizeObserver(syncFixedBarHeight).observe(bar);
    }
  }

  // Boot
  renderAll();
  handleScrollShadow();
  startTimer();
})();
