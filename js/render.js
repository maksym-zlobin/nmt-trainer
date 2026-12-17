/**
 * DOM rendering for Start, Exam, Results, and History views + KaTeX auto-render.
 */

import {
  getAnsweredCount,
  isQuestionAnswered,
  scoreQuestion,
  isNumericMatch,
} from "./state.js";
import { getNmtStats } from "./history.js";

const OPTION_LETTERS = ["А", "Б", "В", "Г"];
const MATCHING_LEFT_KEYS = ["1", "2", "3", "4"];
const MATCHING_RIGHT_LETTERS = ["А", "Б", "В", "Г", "Д"];

function renderMath(container) {
  if (!container || typeof window.renderMathInElement !== "function") return;
  window.renderMathInElement(container, {
    delimiters: [
      { left: "$$", right: "$$", display: true },
      { left: "$", right: "$", display: false },
    ],
    throwOnError: false,
  });
}

export function formatDuration(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  const startBtn = document.getElementById("start-theme-btn");
  const examBtn = document.getElementById("exam-theme-btn");
  const isDark = theme === "dark";
  if (startBtn) {
    startBtn.textContent = isDark ? "☀️ Світла тема" : "🌙 Темна тема";
  }
  if (examBtn) {
    examBtn.textContent = isDark ? "☀️" : "🌙";
  }
}

export function renderScreen(screen) {
  document.getElementById("start-screen").hidden = screen !== "start";
  document.getElementById("exam-screen").hidden = screen !== "exam";
  document.getElementById("results-screen").hidden = screen !== "results";
}

export function showTopicsError(message) {
  const banner = document.getElementById("topics-status");
  banner.textContent = message;
  banner.hidden = false;
}

export function clearTopicsError() {
  const banner = document.getElementById("topics-status");
  banner.textContent = "";
  banner.hidden = true;
}

function createTopicCard(topic, onStartTopic) {
  const card = document.createElement("article");
  card.className = "topic-card";

  const top = document.createElement("div");
  top.className = "topic-card-top";

  const badges = document.createElement("div");
  badges.className = "topic-badges";

  const srcBadge = document.createElement("span");
  srcBadge.className = "topic-source-badge";
  srcBadge.textContent = "zno.osvita.ua";
  badges.appendChild(srcBadge);

  if (topic.type === "nmt") {
    const scaleBadge = document.createElement("span");
    scaleBadge.className = "topic-scale-badge";
    scaleBadge.textContent = "Шкала 100–200";
    badges.appendChild(scaleBadge);
  }

  const title = document.createElement("h3");
  title.className = "topic-title";
  title.textContent = topic.title;

  const meta = document.createElement("div");
  meta.className = "topic-meta";

  const countEl = document.createElement("span");
  countEl.className = "topic-meta-item";
  countEl.textContent = `${topic.questionCount} завдань`;

  meta.append(countEl);
  if (typeof topic.maxRawScore === "number") {
    const scoreEl = document.createElement("span");
    scoreEl.className = "topic-meta-item";
    scoreEl.textContent = `${topic.maxRawScore} балів`;
    meta.append(scoreEl);
  }

  const durEl = document.createElement("span");
  durEl.className = "topic-meta-item";
  durEl.textContent = `${topic.durationMinutes} хв`;

  meta.append(durEl);
  top.append(badges, title, meta);

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn btn-primary topic-start-btn";
  btn.textContent = "Розпочати тест";
  btn.addEventListener("click", () => onStartTopic(topic, btn));

  card.append(top, btn);
  return card;
}

export function renderTopics(topics, onStartTopic) {
  const nmtGrid = document.getElementById("nmt-grid");
  const topicsGrid = document.getElementById("topics-grid");
  nmtGrid.innerHTML = "";
  topicsGrid.innerHTML = "";

  for (const topic of topics) {
    const card = createTopicCard(topic, onStartTopic);
    if (topic.type === "nmt") {
      nmtGrid.appendChild(card);
    } else {
      topicsGrid.appendChild(card);
    }
  }
}

export function renderHistory(history) {
  const section = document.getElementById("history-section");
  const statsBar = document.getElementById("nmt-stats-bar");
  const tbody = document.getElementById("history-tbody");

  if (!history || history.length === 0) {
    section.hidden = true;
    return;
  }

  section.hidden = false;
  const stats = getNmtStats(history);

  statsBar.innerHTML = "";
  const bestStr = stats.best !== null ? String(stats.best) : "—";
  const avgStr = stats.average !== null ? String(stats.average) : "—";
  statsBar.innerHTML = `
    <span>Пробних НМТ: <strong>${stats.count}</strong></span>
    <span>Найкращий бал НМТ: <strong>${bestStr}</strong></span>
    <span>Середній бал НМТ: <strong>${avgStr}</strong></span>
  `;

  tbody.innerHTML = "";
  for (const item of history) {
    const tr = document.createElement("tr");
    const dateStr = new Date(item.dateIso).toLocaleString("uk-UA", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    const isNmt = item.type === "nmt";
    const typeLabel = isNmt ? "Пробний НМТ" : "Тема";
    let nmtCol = "—";
    if (isNmt) {
      nmtCol = item.passed ? String(item.nmtScore) : "Не склав";
    }

    const cells = [
      dateStr,
      item.title,
      typeLabel,
      `${item.rawScore} / ${item.maxRawScore ?? item.totalQuestions}`,
      `${item.percentage}%`,
      nmtCol,
      formatDuration(item.timeSpentSeconds),
    ];

    for (const val of cells) {
      const td = document.createElement("td");
      td.textContent = val;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
}

export function renderTimer(remainingSeconds) {
  const el = document.getElementById("timer-display");
  if (!el) return;
  el.textContent = formatDuration(remainingSeconds);
  el.classList.toggle("is-warning", remainingSeconds <= 120);
}

export function updateExamProgress(state) {
  const { questions, currentIndex, answers } = state;
  const question = questions[currentIndex];
  const progressEl = document.getElementById("progress-counter");
  if (progressEl) {
    progressEl.textContent = `Відповіли: ${getAnsweredCount()} із ${questions.length}`;
  }
  const navBtns = document.querySelectorAll("#question-nav-grid .nav-btn");
  const currentBtn = navBtns[currentIndex];
  if (currentBtn && question) {
    currentBtn.classList.toggle("is-answered", isQuestionAnswered(question, answers[question.id]));
  }
}

function renderSingleQuestion(optionsList, question, selectedIdx, handlers) {
  optionsList.setAttribute("role", "radiogroup");
  optionsList.setAttribute("aria-label", "Варіанти відповіді");

  question.options.forEach((optText, idx) => {
    const letter = OPTION_LETTERS[idx] || String(idx + 1);
    const optBtn = document.createElement("button");
    optBtn.type = "button";
    optBtn.className = "option-card";
    optBtn.setAttribute("role", "radio");
    optBtn.setAttribute("aria-checked", String(selectedIdx === idx));

    if (selectedIdx === idx) {
      optBtn.classList.add("is-selected");
    }

    const letterSpan = document.createElement("span");
    letterSpan.className = "option-letter";
    letterSpan.textContent = letter;

    const contentSpan = document.createElement("span");
    contentSpan.className = "option-content";

    const optImgPath = Array.isArray(question.optionImages) ? question.optionImages[idx] : null;
    if (optImgPath) {
      const img = document.createElement("img");
      img.className = "option-image";
      img.src = optImgPath;
      img.alt = `Варіант ${letter}`;
      contentSpan.appendChild(img);

      if (optText && optText.trim() !== letter) {
        const txt = document.createElement("span");
        txt.className = "option-text";
        txt.textContent = optText;
        contentSpan.appendChild(txt);
      }
    } else {
      const txt = document.createElement("span");
      txt.className = "option-text";
      txt.textContent = optText;
      contentSpan.appendChild(txt);
    }

    optBtn.append(letterSpan, contentSpan);
    optBtn.addEventListener("click", () => handlers.onSelectOption(idx));
    optionsList.appendChild(optBtn);
  });
}

function renderMatchingQuestion(optionsList, question, userMatches, handlers) {
  optionsList.setAttribute("role", "group");
  optionsList.setAttribute("aria-label", "Завдання на відповідність");

  const wrap = document.createElement("div");
  wrap.className = "matching-wrap";

  const listsGrid = document.createElement("div");
  listsGrid.className = "matching-lists";

  const leftCol = document.createElement("div");
  leftCol.className = "matching-col";
  const leftTitle = document.createElement("div");
  leftTitle.className = "matching-col-title";
  leftTitle.textContent = "Умови (1–4)";
  leftCol.appendChild(leftTitle);

  (question.leftItems || []).forEach((text, i) => {
    const row = document.createElement("div");
    row.className = "matching-item";
    const badge = document.createElement("span");
    badge.className = "matching-badge";
    badge.textContent = MATCHING_LEFT_KEYS[i] || String(i + 1);
    const body = document.createElement("span");
    body.className = "matching-item-text";
    body.textContent = text;
    row.append(badge, body);
    leftCol.appendChild(row);
  });

  const rightCol = document.createElement("div");
  rightCol.className = "matching-col";
  const rightTitle = document.createElement("div");
  rightTitle.className = "matching-col-title";
  rightTitle.textContent = "Варіанти (А–Д)";
  rightCol.appendChild(rightTitle);

  (question.rightItems || []).forEach((text, i) => {
    const row = document.createElement("div");
    row.className = "matching-item";
    const badge = document.createElement("span");
    badge.className = "matching-badge is-letter";
    badge.textContent = MATCHING_RIGHT_LETTERS[i] || "";
    const body = document.createElement("span");
    body.className = "matching-item-text";
    body.textContent = text;
    row.append(badge, body);
    rightCol.appendChild(row);
  });

  listsGrid.append(leftCol, rightCol);
  wrap.appendChild(listsGrid);

  const matrixWrap = document.createElement("div");
  matrixWrap.className = "matching-matrix-wrap";

  const matrixHint = document.createElement("div");
  matrixHint.className = "matching-matrix-hint";
  matrixHint.textContent = "Позначте відповідність (1 бал за кожну правильну пару, макс. 4 бали):";
  matrixWrap.appendChild(matrixHint);

  const table = document.createElement("table");
  table.className = "matching-matrix";

  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  const cornerTh = document.createElement("th");
  cornerTh.textContent = "";
  headRow.appendChild(cornerTh);
  for (const letter of MATCHING_RIGHT_LETTERS) {
    const th = document.createElement("th");
    th.textContent = letter;
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  const selectedMap = userMatches && typeof userMatches === "object" ? userMatches : {};

  for (const rowKey of MATCHING_LEFT_KEYS) {
    const tr = document.createElement("tr");
    const rowTh = document.createElement("th");
    rowTh.scope = "row";
    rowTh.textContent = rowKey;
    tr.appendChild(rowTh);

    for (const letter of MATCHING_RIGHT_LETTERS) {
      const td = document.createElement("td");
      const isChecked = selectedMap[rowKey] === letter;
      const cellBtn = document.createElement("button");
      cellBtn.type = "button";
      cellBtn.className = `matching-cell-btn${isChecked ? " is-selected" : ""}`;
      cellBtn.setAttribute("aria-label", `${rowKey} — ${letter}`);
      cellBtn.setAttribute("aria-pressed", String(isChecked));
      cellBtn.textContent = isChecked ? "✕" : "";
      cellBtn.addEventListener("click", () => handlers.onSelectMatch(rowKey, letter));
      td.appendChild(cellBtn);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  matrixWrap.appendChild(table);
  wrap.appendChild(matrixWrap);
  optionsList.appendChild(wrap);
}

function renderNumericQuestion(optionsList, question, currentValue, handlers) {
  optionsList.setAttribute("role", "group");
  optionsList.setAttribute("aria-label", "Введення числової відповіді");

  const box = document.createElement("div");
  box.className = "numeric-answer-box";

  const label = document.createElement("label");
  label.className = "numeric-answer-label";
  label.htmlFor = "numeric-answer-input";
  label.textContent = "Введіть числову відповідь (2 бали за точний збіг):";

  const input = document.createElement("input");
  input.id = "numeric-answer-input";
  input.type = "text";
  input.inputMode = "decimal";
  input.autocomplete = "off";
  input.className = "numeric-answer-input";
  input.placeholder = "Наприклад: 12 або 0,25";
  input.value = typeof currentValue === "string" ? currentValue : "";
  input.addEventListener("input", (e) => {
    handlers.onNumericInput(e.target.value);
  });

  const hint = document.createElement("div");
  hint.className = "numeric-answer-hint";
  hint.textContent = "Можна використовувати як крапку (.), так і кому (,) для десяткових дробів.";

  box.append(label, input, hint);
  optionsList.appendChild(box);
}

export function renderExam(state, handlers) {
  const { activeTopic, questions, currentIndex, answers, flags } = state;
  const question = questions[currentIndex];
  if (!activeTopic || !question) return;

  document.getElementById("exam-topic-title").textContent = activeTopic.title;
  document.getElementById("progress-counter").textContent =
    `Відповіли: ${getAnsweredCount()} із ${questions.length}`;
  renderTimer(state.remainingSeconds);

  const flagBtn = document.getElementById("flag-question-btn");
  const isCurrentFlagged = flags.has(question.id);
  flagBtn.classList.toggle("is-flagged", isCurrentFlagged);
  flagBtn.textContent = isCurrentFlagged ? "⚑ Позначено" : "⚑ Позначити";

  // Navigation grid
  const navGrid = document.getElementById("question-nav-grid");
  navGrid.innerHTML = "";
  questions.forEach((q, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "nav-btn";
    btn.textContent = String(idx + 1);
    btn.setAttribute("aria-label", `Завдання ${idx + 1}`);

    const isCurrent = idx === currentIndex;
    const isAnswered = isQuestionAnswered(q, answers[q.id]);

    if (isAnswered) btn.classList.add("is-answered");
    if (flags.has(q.id)) btn.classList.add("is-flagged");
    if (isCurrent) {
      btn.classList.add("is-current");
      btn.setAttribute("aria-current", "step");
    }

    btn.addEventListener("click", () => handlers.onNavigate(idx));
    navGrid.appendChild(btn);
  });

  // Main question card
  document.getElementById("question-number-badge").textContent =
    `Завдання ${currentIndex + 1} з ${questions.length}`;
  document.getElementById("question-source-badge").textContent = question.source || "zno.osvita.ua";

  const qTextEl = document.getElementById("question-text");
  qTextEl.textContent = question.question;

  const qImgWrap = document.getElementById("question-image-wrap");
  const qImgEl = document.getElementById("question-image");
  if (question.image) {
    qImgEl.src = question.image;
    qImgWrap.hidden = false;
  } else {
    qImgEl.removeAttribute("src");
    qImgWrap.hidden = true;
  }

  const optionsList = document.getElementById("options-list");
  optionsList.innerHTML = "";
  const taskType = question.taskType || "single";
  const answerVal = answers[question.id];

  if (taskType === "matching") {
    renderMatchingQuestion(optionsList, question, answerVal, handlers);
  } else if (taskType === "numeric") {
    renderNumericQuestion(optionsList, question, answerVal, handlers);
  } else {
    renderSingleQuestion(optionsList, question, answerVal, handlers);
  }

  document.getElementById("prev-btn").disabled = currentIndex === 0;
  document.getElementById("next-btn").disabled = currentIndex === questions.length - 1;

  renderMath(document.getElementById("question-card"));
}

function createStatCard(label, valueContent, highlight = false) {
  const card = document.createElement("div");
  card.className = highlight ? "stat-card is-highlight" : "stat-card";

  const lbl = document.createElement("div");
  lbl.className = "stat-label";
  lbl.textContent = label;

  const val = document.createElement("div");
  val.className = "stat-value";
  if (typeof valueContent === "string") {
    val.textContent = valueContent;
  } else {
    val.appendChild(valueContent);
  }

  card.append(lbl, val);
  return card;
}

export function renderResults(state) {
  const result = state.lastResult;
  if (!result) return;

  const isNmt = result.type === "nmt";
  document.getElementById("results-type-badge").textContent =
    isNmt ? "Пробний НМТ • Шкала 100–200" : "Тематичне тренування";
  document.getElementById("results-title").textContent = result.title;

  const summaryGrid = document.getElementById("results-summary-grid");
  summaryGrid.innerHTML = "";

  if (isNmt) {
    summaryGrid.appendChild(
      createStatCard(
        "Бал НМТ (100–200)",
        result.passed ? String(result.nmtScore) : "Не склав",
        true
      )
    );

    const statusPill = document.createElement("span");
    statusPill.className = `status-pill ${result.passed ? "is-pass" : "is-fail"}`;
    statusPill.textContent = result.passed ? "Склав" : "Не склав";
    summaryGrid.appendChild(createStatCard("Статус", statusPill));
  }

  summaryGrid.appendChild(
    createStatCard("Тестовий бал", `${result.rawScore} з ${result.maxRawScore ?? result.totalQuestions}`)
  );
  summaryGrid.appendChild(createStatCard("Відсоток", `${result.percentage}%`));
  summaryGrid.appendChild(
    createStatCard("Витрачений час", formatDuration(result.timeSpentSeconds))
  );

  // Filter buttons state
  const mistakesBtn = document.getElementById("filter-mistakes-btn");
  const allBtn = document.getElementById("filter-all-btn");
  mistakesBtn.className =
    state.reviewFilter === "mistakes" ? "btn btn-sm btn-primary" : "btn btn-sm btn-secondary";
  allBtn.className =
    state.reviewFilter === "all" ? "btn btn-sm btn-primary" : "btn btn-sm btn-secondary";

  const reviewList = document.getElementById("review-list");
  reviewList.innerHTML = "";

  const entries = state.questions.map((q, idx) => {
    const answerVal = Object.prototype.hasOwnProperty.call(state.answers, q.id)
      ? state.answers[q.id]
      : null;
    const answered = isQuestionAnswered(q, answerVal);
    const score = scoreQuestion(q, answerVal);
    return { q, idx, answerVal, answered, score };
  });

  const visibleEntries =
    state.reviewFilter === "mistakes"
      ? entries.filter((e) => !e.score.isFull)
      : entries;

  if (visibleEntries.length === 0) {
    const empty = document.createElement("div");
    empty.className = "review-empty";
    empty.textContent = "Усі завдання виконано правильно — помилок немає!";
    reviewList.appendChild(empty);
    return;
  }

  for (const { q, idx, answerVal, answered, score } of visibleEntries) {
    const taskType = q.taskType || "single";
    const isPartial = !score.isFull && score.earned > 0;
    const card = document.createElement("article");
    card.className = `review-card ${score.isFull ? "is-correct" : isPartial ? "is-partial" : "is-wrong"}`;

    const head = document.createElement("div");
    head.className = "review-card-head";

    const headLeft = document.createElement("div");
    headLeft.className = "review-card-head-left";

    const badge = document.createElement("span");
    badge.className = "question-number-badge";
    badge.textContent = `Завдання ${idx + 1}`;

    const pointsBadge = document.createElement("span");
    pointsBadge.className = "review-points-badge";
    pointsBadge.textContent = `${score.earned} / ${score.max} б.`;

    headLeft.append(badge, pointsBadge);

    const status = document.createElement("span");
    if (score.isFull) {
      status.className = "status-pill is-pass";
      status.textContent = "Правильно";
    } else if (isPartial) {
      status.className = "status-pill is-partial";
      status.textContent = `Частково (${score.earned}/${score.max})`;
    } else if (!answered) {
      status.className = "status-pill is-fail";
      status.textContent = "Немає відповіді";
    } else {
      status.className = "status-pill is-fail";
      status.textContent = "Помилка";
    }

    head.append(headLeft, status);
    card.appendChild(head);

    const qText = document.createElement("div");
    qText.className = "question-text";
    qText.textContent = q.question;
    card.appendChild(qText);

    if (q.image) {
      const imgWrap = document.createElement("div");
      imgWrap.className = "question-image-wrap";
      const img = document.createElement("img");
      img.className = "question-image";
      img.src = q.image;
      img.alt = "Рисунок до завдання";
      img.loading = "lazy";
      imgWrap.appendChild(img);
      card.appendChild(imgWrap);
    }

    const optsWrap = document.createElement("div");
    optsWrap.className = "review-answers";

    if (taskType === "matching") {
      const userMap = answerVal && typeof answerVal === "object" ? answerVal : {};
      const correctMap = q.correctMatches || {};
      const rightMap = {};
      (q.rightItems || []).forEach((txt, i) => {
        rightMap[MATCHING_RIGHT_LETTERS[i]] = txt;
      });

      (q.leftItems || []).forEach((leftText, i) => {
        const key = MATCHING_LEFT_KEYS[i] || String(i + 1);
        const userLetter = userMap[key] || null;
        const correctLetter = correctMap[key];
        const rowOk = userLetter === correctLetter;

        const rowEl = document.createElement("div");
        rowEl.className = `review-matching-row ${rowOk ? "is-correct-answer" : "is-user-wrong"}`;

        const promptEl = document.createElement("div");
        promptEl.className = "review-matching-prompt";
        promptEl.textContent = `${key}. ${leftText}`;

        const pairEl = document.createElement("div");
        pairEl.className = "review-matching-pair";
        const userDesc = userLetter ? `${userLetter} (${rightMap[userLetter] || ""})` : "—";
        const correctDesc = `${correctLetter} (${rightMap[correctLetter] || ""})`;

        if (rowOk) {
          pairEl.textContent = `Ваша відповідь: ${userDesc} ✓`;
        } else {
          pairEl.textContent = `Ваша відповідь: ${userDesc} • Правильно: ${correctDesc}`;
        }

        rowEl.append(promptEl, pairEl);
        optsWrap.appendChild(rowEl);
      });
    } else if (taskType === "numeric") {
      const userStr = typeof answerVal === "string" && answerVal.trim() ? answerVal.trim() : null;
      const isOk = userStr !== null && isNumericMatch(userStr, q.correctAnswer);

      const userRow = document.createElement("div");
      userRow.className = `review-numeric-row ${isOk ? "is-correct-answer" : "is-user-wrong"}`;
      userRow.textContent = userStr
        ? `Ваша відповідь: ${userStr}`
        : "Ваша відповідь: немає відповіді";
      optsWrap.appendChild(userRow);

      if (!isOk) {
        const correctRow = document.createElement("div");
        correctRow.className = "review-numeric-row is-correct-answer";
        correctRow.textContent = `Правильна відповідь: ${q.correctAnswer}`;
        optsWrap.appendChild(correctRow);
      }
    } else {
      const userIdx = typeof answerVal === "number" ? answerVal : null;
      q.options.forEach((optText, optIdx) => {
        const letter = OPTION_LETTERS[optIdx] || String(optIdx + 1);
        const optRow = document.createElement("div");
        optRow.className = "review-option";

        if (optIdx === q.correctIndex) {
          optRow.classList.add("is-correct-answer");
        } else if (optIdx === userIdx) {
          optRow.classList.add("is-user-wrong");
        }

        const letterSpan = document.createElement("span");
        letterSpan.className = "option-letter";
        letterSpan.textContent = letter;

        const contentSpan = document.createElement("span");
        contentSpan.className = "option-content";

        const optImgPath = Array.isArray(q.optionImages) ? q.optionImages[optIdx] : null;
        if (optImgPath) {
          const img = document.createElement("img");
          img.className = "option-image";
          img.src = optImgPath;
          img.alt = `Варіант ${letter}`;
          contentSpan.appendChild(img);

          if (optText && optText.trim() !== letter) {
            const txt = document.createElement("span");
            txt.className = "option-text";
            txt.textContent = optText;
            contentSpan.appendChild(txt);
          }
        } else {
          const txt = document.createElement("span");
          txt.className = "option-text";
          txt.textContent = optText;
          contentSpan.appendChild(txt);
        }

        optRow.append(letterSpan, contentSpan);
        optsWrap.appendChild(optRow);
      });
    }
    card.appendChild(optsWrap);

    if (q.explanation) {
      const exp = document.createElement("div");
      exp.className = "review-explanation";
      exp.textContent = q.explanation;
      card.appendChild(exp);
    }

    if (q.explanationImage) {
      const expImgWrap = document.createElement("div");
      expImgWrap.className = "question-image-wrap";
      const img = document.createElement("img");
      img.className = "question-image";
      img.src = q.explanationImage;
      img.alt = "Пояснення до завдання";
      expImgWrap.appendChild(img);
      card.appendChild(expImgWrap);
    }

    reviewList.appendChild(card);
  }

  renderMath(reviewList);
}
