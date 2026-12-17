/**
 * Application state management for Start, Exam, and Results screens.
 */

export const state = {
  screen: "start", // "start" | "exam" | "results"
  topics: [],
  activeTopic: null,
  questions: [],
  currentIndex: 0,
  answers: {}, // { [questionId]: number | Record<string, string> | string }
  flags: new Set(),
  totalSeconds: 0,
  remainingSeconds: 0,
  reviewFilter: "mistakes", // "mistakes" | "all"
  lastResult: null,
};

export function setTopics(topics) {
  state.topics = topics;
}

export function startExam(topic, questions) {
  const durationSec = (topic.durationMinutes || 20) * 60;
  state.screen = "exam";
  state.activeTopic = topic;
  state.questions = questions;
  state.currentIndex = 0;
  state.answers = {};
  state.flags = new Set();
  state.totalSeconds = durationSec;
  state.remainingSeconds = durationSec;
  state.reviewFilter = "mistakes";
  state.lastResult = null;
}

export function returnToStart() {
  state.screen = "start";
  state.activeTopic = null;
  state.questions = [];
  state.currentIndex = 0;
  state.answers = {};
  state.flags = new Set();
  state.totalSeconds = 0;
  state.remainingSeconds = 0;
  state.lastResult = null;
}

export function isQuestionAnswered(question, answerVal) {
  if (!question) return false;
  const taskType = question.taskType || "single";
  if (taskType === "matching") {
    return (
      answerVal !== null &&
      typeof answerVal === "object" &&
      Object.keys(answerVal).length > 0
    );
  }
  if (taskType === "numeric") {
    return typeof answerVal === "string" && answerVal.trim().length > 0;
  }
  return typeof answerVal === "number";
}

export function normalizeNumericAnswer(value) {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, "")
    .replace(/,/g, ".");
}

export function isNumericMatch(userVal, correctVal) {
  const normUser = normalizeNumericAnswer(userVal);
  const normCorrect = normalizeNumericAnswer(correctVal);
  if (!normUser || !normCorrect) return false;
  const numUser = Number(normUser);
  const numCorrect = Number(normCorrect);
  if (Number.isFinite(numUser) && Number.isFinite(numCorrect)) {
    return numUser === numCorrect;
  }
  return normUser === normCorrect;
}

export function getTaskMaxScore(question) {
  const taskType = question?.taskType || "single";
  if (taskType === "matching") {
    return question.correctMatches ? Object.keys(question.correctMatches).length : 4;
  }
  if (taskType === "numeric") {
    return 2;
  }
  return 1;
}

export function scoreQuestion(question, answerVal) {
  const taskType = question?.taskType || "single";
  const max = getTaskMaxScore(question);
  if (taskType === "matching") {
    const correct = question.correctMatches || {};
    let earned = 0;
    if (answerVal && typeof answerVal === "object") {
      for (const [k, expectedLetter] of Object.entries(correct)) {
        if (answerVal[k] === expectedLetter) {
          earned += 1;
        }
      }
    }
    return { earned, max, isFull: earned === max };
  }
  if (taskType === "numeric") {
    const ok = typeof answerVal === "string" && isNumericMatch(answerVal, question.correctAnswer);
    const earned = ok ? max : 0;
    return { earned, max, isFull: ok };
  }
  const ok = answerVal === question.correctIndex;
  const earned = ok ? 1 : 0;
  return { earned, max, isFull: ok };
}

export function selectAnswer(optionIndex) {
  const question = state.questions[state.currentIndex];
  if (!question) return;
  state.answers[question.id] = optionIndex;
}

export function selectMatchingPair(rowKey, letter) {
  const question = state.questions[state.currentIndex];
  if (!question) return;
  const current =
    state.answers[question.id] && typeof state.answers[question.id] === "object"
      ? { ...state.answers[question.id] }
      : {};
  if (current[rowKey] === letter) {
    delete current[rowKey];
  } else {
    current[rowKey] = letter;
  }
  if (Object.keys(current).length === 0) {
    delete state.answers[question.id];
  } else {
    state.answers[question.id] = current;
  }
}

export function setNumericAnswer(rawValue) {
  const question = state.questions[state.currentIndex];
  if (!question) return;
  if (typeof rawValue !== "string" || rawValue.trim() === "") {
    delete state.answers[question.id];
  } else {
    state.answers[question.id] = rawValue;
  }
}

export function toggleFlagCurrent() {
  const question = state.questions[state.currentIndex];
  if (!question) return;
  if (state.flags.has(question.id)) {
    state.flags.delete(question.id);
  } else {
    state.flags.add(question.id);
  }
}

export function goToQuestion(index) {
  if (index < 0 || index >= state.questions.length) return;
  state.currentIndex = index;
}

export function getAnsweredCount() {
  return state.questions.reduce(
    (count, q) => count + (isQuestionAnswered(q, state.answers[q.id]) ? 1 : 0),
    0
  );
}

export function setReviewFilter(filter) {
  state.reviewFilter = filter;
}

export function computeExamResult() {
  const topic = state.activeTopic;
  const totalQuestions = state.questions.length;
  let rawScore = 0;
  let maxRawScore = 0;

  for (const q of state.questions) {
    const { earned, max } = scoreQuestion(q, state.answers[q.id]);
    rawScore += earned;
    maxRawScore += max;
  }

  const effectiveMax = maxRawScore > 0 ? maxRawScore : (topic.maxRawScore || totalQuestions);
  const percentage = effectiveMax > 0 ? Math.round((rawScore / effectiveMax) * 100) : 0;
  const timeSpentSeconds = Math.max(0, state.totalSeconds - state.remainingSeconds);

  const isNmt = topic.type === "nmt";
  let nmtScore = null;
  let passed = null;

  if (isNmt && topic.scaleTable) {
    nmtScore = topic.scaleTable[String(rawScore)] ?? 0;
    passed =
      typeof topic.passThreshold === "number"
        ? rawScore >= topic.passThreshold
        : nmtScore >= 100;
  }

  const result = {
    id: Date.now(),
    dateIso: new Date().toISOString(),
    topicId: topic.id,
    title: topic.title,
    type: topic.type,
    rawScore,
    maxRawScore: effectiveMax,
    totalQuestions,
    percentage,
    nmtScore,
    passed,
    timeSpentSeconds,
  };

  state.screen = "results";
  state.lastResult = result;
  return result;
}
