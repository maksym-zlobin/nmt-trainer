/**
 * Entry point: wires data loading, state transitions, timer, history, theme, and rendering.
 */

import { fetchTopics, fetchTopicQuestions } from "./data.js";
import {
  state,
  setTopics,
  startExam,
  returnToStart,
  selectAnswer,
  selectMatchingPair,
  setNumericAnswer,
  toggleFlagCurrent,
  goToQuestion,
  getAnsweredCount,
  setReviewFilter,
  computeExamResult,
} from "./state.js";
import {
  loadHistory,
  saveAttempt,
  clearHistory,
  loadTheme,
  saveTheme,
} from "./history.js";
import {
  applyTheme,
  renderScreen,
  renderTopics,
  renderHistory,
  renderTimer,
  renderExam,
  updateExamProgress,
  renderResults,
  showTopicsError,
  clearTopicsError,
} from "./render.js";

let timerId = null;

function stopTimer() {
  if (timerId !== null) {
    clearInterval(timerId);
    timerId = null;
  }
}

function startTimer() {
  stopTimer();
  timerId = setInterval(() => {
    if (state.screen !== "exam") {
      stopTimer();
      return;
    }
    state.remainingSeconds -= 1;
    renderTimer(state.remainingSeconds);
    if (state.remainingSeconds <= 0) {
      finishExam(true);
    }
  }, 1000);
}

function finishExam(autoSubmitted = false) {
  if (state.screen !== "exam") return;
  if (!autoSubmitted) {
    const unanswered = state.questions.length - getAnsweredCount();
    if (
      unanswered > 0 &&
      !window.confirm(`Залишилося без відповіді: ${unanswered}. Завершити тест?`)
    ) {
      return;
    }
  }
  stopTimer();
  const result = computeExamResult();
  const updatedHistory = saveAttempt(result);
  renderHistory(updatedHistory);
  renderScreen("results");
  renderResults(state);
}

const examHandlers = {
  onSelectOption(optionIndex) {
    selectAnswer(optionIndex);
    renderExam(state, examHandlers);
  },
  onSelectMatch(rowKey, letter) {
    selectMatchingPair(rowKey, letter);
    renderExam(state, examHandlers);
  },
  onNumericInput(rawValue) {
    setNumericAnswer(rawValue);
    updateExamProgress(state);
  },
  onNavigate(index) {
    goToQuestion(index);
    renderExam(state, examHandlers);
  },
};

async function handleStartTopic(topic, triggerBtn) {
  const originalLabel = triggerBtn ? triggerBtn.textContent : "";
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = "Завантаження...";
  }
  clearTopicsError();

  try {
    const questions = await fetchTopicQuestions(topic.file);
    startExam(topic, questions);
    renderScreen("exam");
    renderExam(state, examHandlers);
    startTimer();
  } catch (err) {
    showTopicsError(err.message || "Помилка завантаження тесту.");
  } finally {
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.textContent = originalLabel;
    }
  }
}

function setupControls() {
  const handleThemeToggle = () => {
    const next =
      document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(next);
    saveTheme(next);
  };

  document.getElementById("start-theme-btn").addEventListener("click", handleThemeToggle);
  document.getElementById("exam-theme-btn").addEventListener("click", handleThemeToggle);

  document.getElementById("back-to-topics-btn").addEventListener("click", () => {
    if (
      getAnsweredCount() > 0 &&
      !window.confirm("Вийти до списку тестів? Поточні відповіді буде втрачено.")
    ) {
      return;
    }
    stopTimer();
    returnToStart();
    renderScreen("start");
  });

  document.getElementById("finish-exam-btn").addEventListener("click", () => {
    finishExam(false);
  });

  const refModal = document.getElementById("reference-modal");
  const openRefModal = () => {
    refModal.hidden = false;
    if (!refModal.dataset.rendered && typeof window.renderMathInElement === "function") {
      window.renderMathInElement(refModal, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
        ],
        throwOnError: false,
      });
      refModal.dataset.rendered = "true";
    }
  };
  const closeRefModal = () => {
    refModal.hidden = true;
  };

  document.getElementById("reference-btn").addEventListener("click", openRefModal);
  document.getElementById("reference-close-btn").addEventListener("click", closeRefModal);
  refModal.addEventListener("click", (event) => {
    if (event.target === refModal) {
      closeRefModal();
    }
  });

  const lightbox = document.getElementById("image-lightbox");
  const lightboxImg = document.getElementById("image-lightbox-img");
  const closeLightbox = () => {
    lightbox.hidden = true;
    lightboxImg.src = "";
  };

  document.getElementById("app").addEventListener("click", (event) => {
    const img = event.target.closest("img.question-image");
    if (!img || !img.src) return;
    lightboxImg.src = img.src;
    lightboxImg.alt = img.alt || "Збільшений рисунок";
    lightbox.hidden = false;
  });

  lightbox.addEventListener("click", closeLightbox);

  document.getElementById("flag-question-btn").addEventListener("click", () => {
    toggleFlagCurrent();
    renderExam(state, examHandlers);
  });

  document.getElementById("prev-btn").addEventListener("click", () => {
    if (state.currentIndex > 0) {
      goToQuestion(state.currentIndex - 1);
      renderExam(state, examHandlers);
    }
  });

  document.getElementById("next-btn").addEventListener("click", () => {
    if (state.currentIndex < state.questions.length - 1) {
      goToQuestion(state.currentIndex + 1);
      renderExam(state, examHandlers);
    }
  });

  document.getElementById("results-home-btn").addEventListener("click", () => {
    returnToStart();
    renderScreen("start");
  });

  document.getElementById("results-retry-btn").addEventListener("click", () => {
    if (!state.activeTopic) return;
    handleStartTopic(state.activeTopic, null);
  });

  document.getElementById("filter-mistakes-btn").addEventListener("click", () => {
    setReviewFilter("mistakes");
    renderResults(state);
  });

  document.getElementById("filter-all-btn").addEventListener("click", () => {
    setReviewFilter("all");
    renderResults(state);
  });

  document.getElementById("clear-history-btn").addEventListener("click", () => {
    if (!window.confirm("Очистити всю історію спроб?")) return;
    clearHistory();
    renderHistory([]);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !lightbox.hidden) {
      event.preventDefault();
      closeLightbox();
      return;
    }
    if (event.key === "Escape" && !refModal.hidden) {
      event.preventDefault();
      closeRefModal();
      return;
    }
    if (!lightbox.hidden || !refModal.hidden) return;
    if (state.screen !== "exam") return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const targetTag = event.target?.tagName;
    if (targetTag === "INPUT" || targetTag === "TEXTAREA" || targetTag === "SELECT") {
      return;
    }

    const currentQuestion = state.questions[state.currentIndex];
    const taskType = currentQuestion?.taskType || "single";

    if (taskType === "single" && event.key >= "1" && event.key <= "4") {
      event.preventDefault();
      examHandlers.onSelectOption(Number(event.key) - 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (state.currentIndex > 0) {
        examHandlers.onNavigate(state.currentIndex - 1);
      }
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      if (state.currentIndex < state.questions.length - 1) {
        examHandlers.onNavigate(state.currentIndex + 1);
      }
    }
  });
}

async function init() {
  applyTheme(loadTheme());
  setupControls();
  renderScreen("start");
  renderHistory(loadHistory());

  try {
    const topics = await fetchTopics();
    setTopics(topics);
    renderTopics(topics, handleStartTopic);
  } catch (err) {
    showTopicsError(err.message || "Не вдалося завантажити теми.");
  }
}

document.addEventListener("DOMContentLoaded", init);
