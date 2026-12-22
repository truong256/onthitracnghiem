/**
 * Quiz Engine: Session State, Navigation, Timer, Evaluation & Scoring
 * Supports Fisher-Yates randomization, balanced single-choice option placement,
 * stable-key option shuffling, persistent session states, and rich question types:
 * - single_choice
 * - multiple_choice
 * - fill_blank
 * - matching
 * - table_completion
 * - true_false_group
 * - drag_drop
 * - drag_drop_columns
 */
import { store } from './store.js';
import { sounds } from './audio.js';

/**
 * Shared HTML escaping utility to prevent XSS across UI engines
 */
export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Normalize free-text input for case-insensitive, Unicode NFC, and whitespace-insensitive comparison.
 * Preserves Vietnamese diacritics so "Dung" does NOT match "Đúng".
 */
export function normalizeTextAnswer(val) {
  return String(val ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Deterministic seeded PRNG (Mulberry32) for reproducible tests and seeded quiz runs.
 * Returns a function generating floats in [0, 1).
 */
export function createSeededRandom(seed = 1) {
  let a = typeof seed === 'string'
    ? Array.from(seed).reduce((acc, ch) => (Math.imul(31, acc) + ch.charCodeAt(0)) | 0, 0)
    : (Number(seed) | 0);
  if (a === 0) a = 0x6d2b79f5;
  return function seededRandom() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pure Fisher-Yates array shuffling algorithm.
 * Does not mutate input array; accepts an optional injectable RNG function.
 */
export function shuffleArray(arr, random = Math.random) {
  if (!Array.isArray(arr)) return [];
  const rng = typeof random === 'function' ? random : Math.random;
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Positional references: "Tất cả các đáp án trên", "Các phương án phía dưới",
// "Không có đáp án nào đúng ở trên", "Tất cả đều đúng", "Cả 3 đáp án trên", "Các ý nêu trên"
const POSITIONAL_REF_REGEX = /(?:(?:tất\s+cả|cả(?:\s+(?:hai|ba|bốn|[234]))?|các|những|mọi|không\s+có)\s+(?:(?:các|những|hai|ba|bốn|[234])\s+)?(?:phương\s+án|đáp\s+án|ý|câu|lựa\s+chọn|nhận\s+định|khẳng\s+định)\s+(?:nào\s+)?(?:đúng\s+|sai\s+)?(?:nêu\s+|ở\s+|phía\s+|bên\s+)?(?:trên|dưới)\b|(?:phương\s+án|đáp\s+án|ý|lựa\s+chọn|nhận\s+định|khẳng\s+định)\s+(?:nào\s+)?(?:đúng\s+|sai\s+)?(?:nêu\s+|ở\s+|phía\s+|bên\s+)(?:trên|dưới)\b|(?:phương\s+án|đáp\s+án|ý|lựa\s+chọn)\s+(?:trên|dưới)\b|(?:tất\s+cả|cả\s+(?:hai|ba|bốn|[234]))\s+(?:(?:các\s+)?(?:phương\s+án|đáp\s+án|ý|lựa\s+chọn)\s+)?đều\s+(?:đúng|sai|chính\s+xác|hợp\s+lý)\b|\bkhông\s+có\s+(?:phương\s+án|đáp\s+án|ý|lựa\s+chọn)\s+nào\s+(?:đúng|sai|phù\s+hợp)\b)/i;

// Direct key references: "Cả A và B", "Ý A và C", "Phương án A, B",
// "A và B đều đúng", "A, B, C đều sai", "Chỉ A và D", "Đáp án A đúng, B sai"
const KEY_REF_REGEX = /(?:(?:cả|chỉ|phương\s+án|đáp\s+án|ý|lựa\s+chọn|câu)\s+[a-d](?:\s*(?:,|và|hoặc|với|&)\s*[a-d])+\b|\b[a-d](?:\s*(?:,|và|hoặc|&)\s*[a-d])+\s+(?:đều\s+)?(?:đúng|sai)\b|(?:phương\s+án|đáp\s+án|ý|lựa\s+chọn)\s+[a-d]\s+(?:đúng|sai)\b)/i;

function hasOrderDependencyText(text) {
  if (!text || typeof text !== 'string') return false;
  return POSITIONAL_REF_REGEX.test(text) || KEY_REF_REGEX.test(text);
}

/**
 * Checks if question or option content depends on the visual order or letter labels of options
 * (e.g. "Tất cả các đáp án trên", "Cả A và B đều đúng", "Ý A và C", "Các đáp án phía dưới")
 */
export function isOptionOrderDependent(question) {
  if (!question || typeof question !== 'object') return false;
  if (hasOrderDependencyText(question.content)) return true;

  if (Array.isArray(question.options)) {
    for (const opt of question.options) {
      if (opt && hasOrderDependencyText(opt.content)) return true;
    }
  }
  return false;
}

/**
 * Normalize options with canonical origKey, visualKey, id, and isCorrect flags.
 */
function normalizeChoiceOptions(question) {
  const options = Array.isArray(question.options) ? question.options : [];
  const rawCorrect = Array.isArray(question.correctAnswers) && question.correctAnswers.length > 0
    ? question.correctAnswers
    : options.filter(o => o && o.isCorrect).map((o, idx) => o.origKey || o.key || String.fromCharCode(65 + idx));
  const correctSet = new Set(rawCorrect.map(k => String(k).toUpperCase()));

  const normalized = options.map((opt, idx) => {
    const fallbackKey = String.fromCharCode(65 + idx);
    const origKey = String(opt.origKey || opt.key || fallbackKey);
    const isCorrect = Boolean(opt.isCorrect || correctSet.has(origKey.toUpperCase()));
    return {
      ...opt,
      key: origKey,
      origKey,
      visualKey: opt.visualKey || opt.key || fallbackKey,
      id: opt.id || origKey || `opt-${idx + 1}`,
      isCorrect
    };
  });

  const canonicalCorrect = normalized.filter(o => o.isCorrect).map(o => o.origKey);
  return {
    options: normalized,
    correctAnswers: canonicalCorrect.length > 0 ? canonicalCorrect : rawCorrect.map(String)
  };
}

/**
 * Shuffles a single question's options/statements/pools on a deep copy without mutating the input.
 * Supports optional position-balance tracker for single_choice questions in a quiz session.
 */
export function shuffleQuestionOptions(question, random = Math.random, balanceTracker = null, shouldShuffle = true) {
  if (!question || typeof question !== 'object') return question;
  const rng = typeof random === 'function' ? random : Math.random;
  const qCopy = JSON.parse(JSON.stringify(question));

  if (qCopy.type === 'single_choice' || qCopy.type === 'multiple_choice') {
    const { options: optsWithOrig, correctAnswers } = normalizeChoiceOptions(qCopy);
    qCopy.correctAnswers = correctAnswers;

    const canShuffle = shouldShuffle && !isOptionOrderDependent(qCopy) && optsWithOrig.length > 1;
    let finalOpts = canShuffle ? shuffleArray(optsWithOrig, rng) : optsWithOrig;

    // Soft-balanced position distribution and streak guard for single_choice
    if (qCopy.type === 'single_choice' && balanceTracker && finalOpts.length > 1) {
      const k = finalOpts.length;
      let correctIdx = finalOpts.findIndex(o => o.isCorrect);

      if (!balanceTracker.countsBySize) {
        balanceTracker.countsBySize = new Map();
      }
      if (!balanceTracker.countsBySize.has(k)) {
        balanceTracker.countsBySize.set(k, new Map());
      }
      const sizeCounts = balanceTracker.countsBySize.get(k);

      if (canShuffle && correctIdx !== -1) {
        const getCount = (i) => sizeCounts.get(i) || 0;
        let minCount = Infinity;
        for (let i = 0; i < k; i++) {
          const c = getCount(i);
          if (c < minCount) minCount = c;
        }

        const maxStreak = balanceTracker.maxStreak || 2;
        const violatesStreak = (i) => i === balanceTracker.lastCorrectIndex && balanceTracker.streakCount >= maxStreak;
        const violatesBalance = (getCount(correctIdx) - minCount) >= 2;

        if (violatesStreak(correctIdx) || violatesBalance) {
          const weightedCandidates = [];
          for (let i = 0; i < k; i++) {
            if (!violatesStreak(i) && getCount(i) <= minCount + 1) {
              const weight = (minCount + 2) - getCount(i); // weight 2 for minCount, 1 for minCount + 1
              for (let w = 0; w < weight; w++) {
                weightedCandidates.push(i);
              }
            }
          }
          if (weightedCandidates.length === 0) {
            for (let i = 0; i < k; i++) {
              if (!violatesStreak(i)) weightedCandidates.push(i);
            }
          }
          if (weightedCandidates.length > 0) {
            const targetIdx = weightedCandidates[Math.floor(rng() * weightedCandidates.length)];
            [finalOpts[correctIdx], finalOpts[targetIdx]] = [finalOpts[targetIdx], finalOpts[correctIdx]];
            correctIdx = targetIdx;
          }
        }

        // Only count shuffleable questions toward balance quota so unshuffleable questions never force compensation
        sizeCounts.set(correctIdx, getCount(correctIdx) + 1);
      }

      if (correctIdx !== -1) {
        if (correctIdx === balanceTracker.lastCorrectIndex) {
          balanceTracker.streakCount++;
        } else {
          balanceTracker.lastCorrectIndex = correctIdx;
          balanceTracker.streakCount = 1;
        }
      }
    }

    qCopy.options = finalOpts.map((opt, oIdx) => ({
      ...opt,
      visualKey: canShuffle ? String.fromCharCode(65 + oIdx) : (opt.key || String.fromCharCode(65 + oIdx))
    }));
    return qCopy;
  }

  if (qCopy.type === 'matching' && Array.isArray(qCopy.pairs)) {
    qCopy.pairs = qCopy.pairs.map((p, pIdx) => ({
      ...p,
      id: p.id || `pair-${pIdx + 1}`
    }));
    const leftItems = qCopy.pairs.map(p => ({ id: p.id, text: p.left }));
    const rightItems = qCopy.pairs.map(p => ({ id: p.id, text: p.right }));
    qCopy.sessionColumnA = shouldShuffle ? shuffleArray(leftItems, rng) : leftItems;
    qCopy.sessionColumnB = shouldShuffle ? shuffleArray(rightItems, rng) : rightItems;
    return qCopy;
  }

  if (qCopy.type === 'drag_drop') {
    const basePool = qCopy.optionsPool || (qCopy.pairs || []).map(p => p.correctAnswer);
    qCopy.optionsPool = shouldShuffle ? shuffleArray(basePool, rng) : [...basePool];
    return qCopy;
  }

  if (qCopy.type === 'drag_drop_columns') {
    const basePool = qCopy.allItems || qCopy.optionsPool || (qCopy.columns || []).flatMap(col => col.correctItems || []);
    qCopy.optionsPool = shouldShuffle ? shuffleArray(basePool, rng) : [...basePool];
    if (qCopy.allItems) {
      qCopy.allItems = [...qCopy.optionsPool];
    }
    return qCopy;
  }

  if (qCopy.type === 'true_false_group' && Array.isArray(qCopy.items)) {
    if (shouldShuffle && qCopy.items.length > 1) {
      qCopy.items = shuffleArray(qCopy.items, rng).map((item, idx) => ({
        ...item,
        order: idx + 1
      }));
    }
    return qCopy;
  }

  return qCopy;
}

export class QuizEngine {
  constructor(options = {}) {
    this.options = options;
    this.random = typeof options.random === 'function'
      ? options.random
      : (options.seed !== undefined ? createSeededRandom(options.seed) : Math.random);
    this.exercise = null;
    this.questions = [];
    this.currentIndex = 0;
    this.userAnswers = {}; // qId -> user answer (using canonical origKey for choices)
    this.flaggedQuestions = new Set();
    this.checkedQuestions = new Set(); // qId -> boolean for instant check
    this.mode = 'all'; // 'all' | 'random' | 'wrong_only' | 'quick' | 'exam' | 'random_50'
    this.instantCheck = true; // default practice mode allows checking
    this.timeLimitSeconds = 15 * 60; // 15 mins default
    this.timeRemaining = this.timeLimitSeconds;
    this.timerInterval = null;
    this.isSubmitted = false;
    this.startTime = null;
    this.endTime = null;
    this.config = {};

    // Callbacks
    this.onStateChanged = options.onStateChanged || (() => {});
    this.onTimerTick = options.onTimerTick || (() => {});
    this.onQuizFinished = options.onQuizFinished || (() => {});
  }

  startQuiz(config = {}) {
    this.clearTimer();
    this.config = config;
    if (typeof config.random === 'function') {
      this.random = config.random;
    } else if (config.seed !== undefined) {
      this.random = createSeededRandom(config.seed);
    }

    this.mode = config.mode || 'all';
    this.instantCheck = config.instantCheck !== undefined ? config.instantCheck : (this.mode !== 'exam');
    this.userAnswers = {};
    this.flaggedQuestions = new Set();
    this.checkedQuestions = new Set();
    this.currentIndex = 0;
    this.isSubmitted = false;
    this.startTime = new Date();
    this.endTime = null;

    // 1. Collect source questions (shallow array of references first to avoid cloning unused questions)
    let baseQuestions = [];
    if (config.questionsList && Array.isArray(config.questionsList)) {
      baseQuestions = [...config.questionsList];
      this.exercise = config.exercise || {
        id: 'custom',
        title: 'BÀI ÔN TẬP TÙY BIẾN',
        description: `Tập hợp ${baseQuestions.length} câu hỏi tùy biến`
      };
    } else if (this.mode === 'wrong_only') {
      baseQuestions = store.getWrongQuestionObjects();
      if (baseQuestions.length === 0) {
        throw new Error('Bạn chưa có câu trả lời sai nào được lưu!');
      }
      this.exercise = {
        id: 'wrong_only',
        title: 'ÔN TẬP CÁC CÂU LÀM SAI',
        description: `Luyện tập lại ${baseQuestions.length} câu đã trả lời sai`
      };
    } else if (config.exerciseId === 'random_50' || this.mode === 'random_50' || config.isRandom50) {
      const allEx = store.getExercises();
      allEx.forEach(ex => {
        if (Array.isArray(ex.questions)) baseQuestions.push(...ex.questions);
      });
      const isExam = !this.instantCheck;
      this.exercise = {
        id: 'random_50',
        title: isExam ? 'ĐỀ THI THỬ 50 CÂU NGẪU NHIÊN' : 'LUYỆN 50 CÂU NGẪU NHIÊN',
        description: 'Bộ đề 50 câu hỏi trích xuất ngẫu nhiên từ toàn bộ ngân hàng câu hỏi 6 bài'
      };
    } else if (config.exerciseId === 'all') {
      const allEx = store.getExercises();
      allEx.forEach(ex => {
        if (Array.isArray(ex.questions)) baseQuestions.push(...ex.questions);
      });
      const isCount50 = config.questionCount == 50;
      this.exercise = {
        id: isCount50 ? 'random_50' : 'all',
        title: isCount50 ? (this.instantCheck ? 'LUYỆN 50 CÂU NGẪU NHIÊN' : 'ĐỀ THI THỬ 50 CÂU NGẪU NHIÊN') : 'TẤT CẢ CÁC BÀI ÔN TẬP',
        description: isCount50 ? 'Bộ đề 50 câu hỏi trích xuất ngẫu nhiên từ toàn bộ ngân hàng câu hỏi 6 bài' : `Bộ đề tổng hợp toàn bộ ${baseQuestions.length} câu hỏi`
      };
    } else {
      const ex = store.getExercise(config.exerciseId || 'bai-1');
      if (!ex) throw new Error('Không tìm thấy bài ôn tập!');
      this.exercise = ex;
      baseQuestions = [...(ex.questions || [])];
    }

    if (baseQuestions.length === 0) {
      throw new Error('Chưa có câu hỏi nào trong bài học hoặc chủ đề này! Bạn có thể thêm câu hỏi mới tại mục Quản trị.');
    }

    // 2. Filter by question type if requested
    if (config.questionFilter && config.questionFilter !== 'all') {
      const qFilter = config.questionFilter;
      baseQuestions = baseQuestions.filter(q => {
        if (qFilter === 'drag_drop') {
          return q.type === 'drag_drop' || q.type === 'drag_drop_columns';
        }
        return q.type === qFilter;
      });
      if (baseQuestions.length === 0) {
        throw new Error('Không có câu hỏi nào thuộc dạng đã chọn trong bài học này!');
      }
    }

    // 3. Determine whether to shuffle question order
    const shouldShuffleQuestions = config.shuffleQuestions !== undefined
      ? Boolean(config.shuffleQuestions)
      : (this.mode === 'random' || this.mode === 'quick' || this.mode === 'exam' || this.mode === 'random_50' || config.exerciseId === 'random_50' || Boolean(config.isRandom50));

    if (shouldShuffleQuestions) {
      baseQuestions = this.shuffleArray(baseQuestions);
    }

    // 4. Slice question count if needed
    const parsedCount = (config.questionCount && config.questionCount !== 'all') ? parseInt(config.questionCount, 10) : null;
    if (this.mode === 'random_50' || config.exerciseId === 'random_50' || config.isRandom50) {
      const targetCount = parsedCount && parsedCount > 0 ? parsedCount : 50;
      baseQuestions = baseQuestions.slice(0, targetCount);
    } else if (parsedCount && parsedCount > 0 && parsedCount < baseQuestions.length) {
      baseQuestions = baseQuestions.slice(0, parsedCount);
    } else if (this.mode === 'quick') {
      baseQuestions = baseQuestions.slice(0, parsedCount || 10);
    }

    // 5. Determine whether to shuffle option positions
    const shouldShuffleOptions = config.shuffleOptions !== undefined
      ? Boolean(config.shuffleOptions)
      : true;

    // Position balance tracker for single_choice questions in this session
    const balanceTracker = {
      counts: new Map(),
      lastCorrectIndex: -1,
      streakCount: 0,
      maxStreak: 2
    };

    // 6. Deep-clone only the selected session questions and shuffle their options
    const activeSubjectId = config.subjectId || (this.exercise && this.exercise.subjectId) || store.currentSubjectId;
    if (this.exercise && !this.exercise.subjectId && activeSubjectId) {
      this.exercise = { ...this.exercise, subjectId: activeSubjectId };
    }

    this.questions = baseQuestions.map((q, idx) => {
      const qCopy = shuffleQuestionOptions(q, this.random, balanceTracker, shouldShuffleOptions);
      qCopy.sessionIndex = idx;
      qCopy.sessionNumber = idx + 1;
      if (!qCopy.subjectId && activeSubjectId) {
        qCopy.subjectId = activeSubjectId;
      }
      return qCopy;
    });

    // 7. Setup Timer
    let durationMinutes = config.timeLimitMinutes;
    if (!durationMinutes) {
      if (config.exerciseId === 'random_50' || this.mode === 'random_50_exam' || ((this.mode === 'exam' || this.instantCheck === false) && (config.isRandom50 || this.questions.length >= 50))) {
        durationMinutes = 45;
      } else if (this.mode === 'exam') {
        durationMinutes = 15;
      } else {
        durationMinutes = Math.max(15, Math.round(this.questions.length * 1.5));
      }
    }
    this.timeLimitSeconds = Math.round(durationMinutes * 60);
    this.timeRemaining = this.timeLimitSeconds;
    this.startTimer();

    this.persistActiveSession();
    this.notifyStateChanged();
    return this.questions;
  }

  // --- Session Persistence ---
  persistActiveSession() {
    if (this.isSubmitted) {
      store.clearActiveSession();
      return;
    }
    store.saveActiveSession({
      exercise: this.exercise,
      questions: this.questions,
      currentIndex: this.currentIndex,
      userAnswers: this.userAnswers,
      flaggedQuestions: Array.from(this.flaggedQuestions),
      checkedQuestions: Array.from(this.checkedQuestions),
      isSubmitted: this.isSubmitted,
      mode: this.mode,
      instantCheck: this.instantCheck,
      timeLimitSeconds: this.timeLimitSeconds,
      timeRemaining: this.timeRemaining,
      startTime: this.startTime ? this.startTime.toISOString() : null,
      config: this.config
    });
  }

  restoreSession(saved) {
    if (!saved || !Array.isArray(saved.questions) || saved.questions.length === 0) {
      return false;
    }
    this.clearTimer();
    this.exercise = saved.exercise;
    this.questions = saved.questions;
    this.currentIndex = saved.currentIndex || 0;
    this.userAnswers = saved.userAnswers || {};
    this.flaggedQuestions = new Set(saved.flaggedQuestions || []);
    this.checkedQuestions = new Set(saved.checkedQuestions || []);
    this.isSubmitted = Boolean(saved.isSubmitted);
    this.mode = saved.mode || 'all';
    this.instantCheck = saved.instantCheck !== undefined ? saved.instantCheck : true;
    this.timeLimitSeconds = saved.timeLimitSeconds || 900;
    this.timeRemaining = saved.timeRemaining !== undefined ? saved.timeRemaining : this.timeLimitSeconds;
    this.startTime = saved.startTime ? new Date(saved.startTime) : new Date();
    this.config = saved.config || {};

    if (!this.isSubmitted && this.timeRemaining > 0) {
      this.startTimer();
    }
    this.notifyStateChanged();
    return true;
  }

  shuffleArray(arr) {
    return shuffleArray(arr, this.random);
  }

  // --- Timer ---
  startTimer() {
    this.clearTimer();
    this.timerInterval = setInterval(() => {
      if (this.timeRemaining > 0) {
        this.timeRemaining--;
        this.onTimerTick(this.getFormattedTime(), this.timeRemaining);
        if (this.timeRemaining === 0) {
          this.clearTimer();
          this.submitQuiz(true); // auto submit on timeout
        }
      }
    }, 1000);
  }

  clearTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  getFormattedTime() {
    const minutes = Math.floor(this.timeRemaining / 60);
    const seconds = this.timeRemaining % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }

  // --- Navigation ---
  getCurrentQuestion() {
    return this.questions[this.currentIndex] || null;
  }

  goToQuestion(index) {
    if (index >= 0 && index < this.questions.length) {
      this.currentIndex = index;
      sounds.playClick();
      this.persistActiveSession();
      this.notifyStateChanged();
    }
  }

  nextQuestion() {
    if (this.currentIndex < this.questions.length - 1) {
      this.goToQuestion(this.currentIndex + 1);
    }
  }

  prevQuestion() {
    if (this.currentIndex > 0) {
      this.goToQuestion(this.currentIndex - 1);
    }
  }

  // --- Answers & Flagging ---
  setAnswer(qId, answerValue, options = {}) {
    if (this.isSubmitted || this.checkedQuestions.has(qId)) return;
    this.userAnswers[qId] = answerValue;
    this.persistActiveSession();
    if (!options.silent) {
      this.notifyStateChanged();
    }
  }

  getAnswer(qId) {
    return this.userAnswers[qId];
  }

  getUserAnswer(qId) {
    return this.getAnswer(qId);
  }

  hasAnswered(qId) {
    const ans = this.userAnswers[qId];
    if (ans === undefined || ans === null) return false;
    if (typeof ans === 'string') return ans.trim() !== '';
    if (Array.isArray(ans)) return ans.length > 0;
    if (typeof ans === 'object') {
      const keys = Object.keys(ans);
      if (keys.length === 0) return false;
      return keys.some(k => {
        const v = ans[k];
        if (v === undefined || v === null) return false;
        if (typeof v === 'string') return v.trim() !== '';
        if (Array.isArray(v)) return v.length > 0;
        return true;
      });
    }
    return Boolean(ans);
  }

  toggleFlag(qId) {
    sounds.playClick();
    if (this.flaggedQuestions.has(qId)) {
      this.flaggedQuestions.delete(qId);
    } else {
      this.flaggedQuestions.add(qId);
    }
    this.persistActiveSession();
    this.notifyStateChanged();
  }

  isFlagged(qId) {
    return this.flaggedQuestions.has(qId);
  }

  // --- Instant Check Mode ---
  checkCurrentQuestion() {
    if (this.isSubmitted || !this.instantCheck) return null;
    const q = this.getCurrentQuestion();
    if (!q || !this.hasAnswered(q.id) || this.checkedQuestions.has(q.id)) return null;

    this.checkedQuestions.add(q.id);
    const evalResult = this.evaluateQuestion(q, this.userAnswers[q.id]);

    if (evalResult.isCorrect) {
      sounds.playCorrect();
      store.recordQuestionResult(q.id, true, q);
    } else {
      sounds.playWrong();
      store.recordQuestionResult(q.id, false, q);
    }

    this.persistActiveSession();
    this.notifyStateChanged();
    return evalResult;
  }

  isChecked(qId) {
    return this.checkedQuestions.has(qId);
  }

  // --- Evaluation Logic ---
  evaluateQuestion(question, userAnswer) {
    if (
      userAnswer === undefined ||
      userAnswer === null ||
      userAnswer === '' ||
      (Array.isArray(userAnswer) && userAnswer.length === 0)
    ) {
      return { isCorrect: false, score: 0, maxScore: 1, unanswered: true, details: null };
    }

    switch (question.type) {
      case 'single_choice': {
        const options = question.options || [];
        const correctKey = (Array.isArray(question.correctAnswers) && question.correctAnswers.length > 0)
          ? question.correctAnswers[0]
          : (options.find(o => o.isCorrect) || {}).origKey || (options.find(o => o.isCorrect) || {}).key;

        const normUser = String(userAnswer).toUpperCase();
        const normCorrect = String(correctKey).toUpperCase();

        const selectedOpt = options.find(o => String(o.origKey || o.key).toUpperCase() === normUser);
        const correctOpt = options.find(o => String(o.origKey || o.key).toUpperCase() === normCorrect || o.isCorrect);

        const isCorrect = normUser === normCorrect;
        return {
          isCorrect,
          score: isCorrect ? 1 : 0,
          maxScore: 1,
          correctAnswers: [correctKey],
          userAnswer,
          correctVisualKey: correctOpt ? (correctOpt.visualKey || correctOpt.key) : correctKey,
          userVisualKey: selectedOpt ? (selectedOpt.visualKey || selectedOpt.key) : userAnswer,
          explanation: question.explanation || ''
        };
      }

      case 'multiple_choice': {
        const options = question.options || [];
        const correctKeys = (Array.isArray(question.correctAnswers) && question.correctAnswers.length > 0)
          ? question.correctAnswers
          : options.filter(o => o.isCorrect).map(o => o.origKey || o.key);
        const correctSet = new Set(correctKeys.map(k => String(k).toUpperCase()));
        const userSet = new Set((Array.isArray(userAnswer) ? userAnswer : [userAnswer]).map(k => String(k).toUpperCase()));

        let matched = 0;
        userSet.forEach(k => {
          if (correctSet.has(k)) matched++;
        });

        const isExact = (userSet.size === correctSet.size) && (matched === correctSet.size);
        const correctVisualKeys = options
          .filter(o => o.isCorrect || correctSet.has(String(o.origKey || o.key).toUpperCase()))
          .map(o => o.visualKey || o.key);
        const userVisualKeys = options
          .filter(o => userSet.has(String(o.origKey || o.key).toUpperCase()))
          .map(o => o.visualKey || o.key);

        return {
          isCorrect: isExact,
          score: isExact ? 1 : 0,
          maxScore: 1,
          correctAnswers: Array.from(correctSet),
          correctVisualKeys: correctVisualKeys.length > 0 ? correctVisualKeys : Array.from(correctSet),
          userAnswer: Array.from(userSet),
          userVisualKeys,
          explanation: question.explanation || ''
        };
      }

      case 'fill_blank': {
        const blanks = question.blanks || [];
        const totalBlanks = blanks.length;
        let correctCount = 0;
        const blankResults = [];

        blanks.forEach((b, bIdx) => {
          const bId = b.id || `blank-${bIdx + 1}`;
          const uVal = (typeof userAnswer === 'object' && userAnswer !== null)
            ? (userAnswer[bId] || '')
            : (typeof userAnswer === 'string' && bIdx === 0 ? userAnswer : '');

          const normUser = normalizeTextAnswer(uVal);
          const accepted = Array.isArray(b.acceptedAnswers)
            ? b.acceptedAnswers
            : [String(b.acceptedAnswer || '')];
          const normAccepted = accepted.map(normalizeTextAnswer);

          const isItemCorrect = normUser !== '' && normAccepted.includes(normUser);
          if (isItemCorrect) correctCount++;

          blankResults.push({
            id: bId,
            order: b.order || bIdx + 1,
            label: b.label || '',
            userAnswer: uVal,
            acceptedAnswers: accepted,
            isCorrect: isItemCorrect
          });
        });

        const isFullyCorrect = totalBlanks > 0 && correctCount === totalBlanks;
        return {
          isCorrect: isFullyCorrect,
          score: totalBlanks > 0 ? (correctCount / totalBlanks) : 0,
          maxScore: 1,
          blankResults,
          correctCount,
          totalBlanks,
          explanation: question.explanation || ''
        };
      }

      case 'matching': {
        const pairs = question.pairs || [];
        const totalPairs = pairs.length;
        let correctCount = 0;
        const pairResults = [];

        pairs.forEach((p, pIdx) => {
          const pairId = p.id || `pair-${pIdx + 1}`;
          const uRightId = (typeof userAnswer === 'object' && userAnswer !== null) ? userAnswer[pairId] : null;

          const isItemCorrect = uRightId === pairId;
          if (isItemCorrect) correctCount++;

          const chosenRight = pairs.find((item, idx) => (item.id || `pair-${idx + 1}`) === uRightId);
          pairResults.push({
            id: pairId,
            left: p.left,
            correctRight: p.right,
            chosenRight: chosenRight ? chosenRight.right : null,
            isCorrect: isItemCorrect
          });
        });

        const isFullyCorrect = totalPairs > 0 && correctCount === totalPairs;
        return {
          isCorrect: isFullyCorrect,
          score: totalPairs > 0 ? (correctCount / totalPairs) : 0,
          maxScore: 1,
          pairResults,
          correctCount,
          totalPairs,
          explanation: question.explanation || ''
        };
      }

      case 'table_completion': {
        const rows = question.rows || [];
        const inputCells = [];
        rows.forEach((r, rIdx) => {
          (r || []).forEach((cell, cIdx) => {
            if (cell && cell.isInput) {
              inputCells.push({
                ...cell,
                id: cell.id || `cell-${rIdx + 1}-${cIdx + 1}`
              });
            }
          });
        });

        const totalCells = inputCells.length;
        let correctCount = 0;
        const cellResults = [];

        inputCells.forEach((c, cIdx) => {
          const cId = c.id || `cell-${cIdx + 1}`;
          const uVal = (typeof userAnswer === 'object' && userAnswer !== null) ? (userAnswer[cId] || '') : '';
          const normUser = normalizeTextAnswer(uVal);

          const accepted = Array.isArray(c.acceptedAnswers)
            ? c.acceptedAnswers
            : [String(c.acceptedAnswer || '')];
          const normAccepted = accepted.map(normalizeTextAnswer);

          const isItemCorrect = normUser !== '' && normAccepted.includes(normUser);
          if (isItemCorrect) correctCount++;

          cellResults.push({
            id: cId,
            placeholder: c.placeholder || cId,
            userAnswer: uVal,
            acceptedAnswers: accepted,
            isCorrect: isItemCorrect
          });
        });

        const isFullyCorrect = totalCells > 0 && correctCount === totalCells;
        return {
          isCorrect: isFullyCorrect,
          score: totalCells > 0 ? (correctCount / totalCells) : 0,
          maxScore: 1,
          cellResults,
          correctCount,
          totalCells,
          explanation: question.explanation || ''
        };
      }

      case 'true_false_group': {
        const items = question.items || [];
        const totalItems = items.length;
        let correctItems = 0;
        const itemResults = [];

        items.forEach(it => {
          const uAns = (userAnswer && typeof userAnswer === 'object') ? userAnswer[it.order] : null;
          const isItemCorrect = uAns && (normalizeTextAnswer(uAns) === normalizeTextAnswer(it.correctAnswer));
          if (isItemCorrect) correctItems++;
          itemResults.push({
            order: it.order,
            statement: it.statement,
            correctAnswer: it.correctAnswer,
            userAnswer: uAns || null,
            isCorrect: Boolean(isItemCorrect)
          });
        });

        const isFullyCorrect = totalItems > 0 && correctItems === totalItems;
        return {
          isCorrect: isFullyCorrect,
          score: totalItems > 0 ? (correctItems / totalItems) : 0,
          maxScore: 1,
          itemResults,
          correctItems,
          totalItems
        };
      }

      case 'drag_drop': {
        const pairs = question.pairs || [];
        const totalPairs = pairs.length;
        let correctPairs = 0;
        const pairResults = [];

        pairs.forEach((p, idx) => {
          const targetId = p.id || `pair-${idx + 1}`;
          const uAns = (userAnswer && typeof userAnswer === 'object') ? userAnswer[targetId] : null;
          const isPairCorrect = uAns && (normalizeTextAnswer(uAns) === normalizeTextAnswer(p.correctAnswer));
          if (isPairCorrect) correctPairs++;
          pairResults.push({
            id: targetId,
            prompt: p.prompt,
            correctAnswer: p.correctAnswer,
            userAnswer: uAns || null,
            isCorrect: Boolean(isPairCorrect)
          });
        });

        const isFullyCorrect = totalPairs > 0 && correctPairs === totalPairs;
        return {
          isCorrect: isFullyCorrect,
          score: totalPairs > 0 ? (correctPairs / totalPairs) : 0,
          maxScore: 1,
          pairResults,
          correctPairs,
          totalPairs
        };
      }

      case 'drag_drop_columns': {
        const columns = question.columns || [];
        const totalCols = columns.length;
        let correctCols = 0;
        const colResults = [];

        columns.forEach(col => {
          const colItems = (userAnswer && typeof userAnswer === 'object' && Array.isArray(userAnswer[col.id])) ? userAnswer[col.id] : [];
          const userItems = new Set(colItems.map(normalizeTextAnswer));
          const correctItems = new Set((col.correctItems || []).map(normalizeTextAnswer));

          let matched = 0;
          userItems.forEach(it => {
            if (correctItems.has(it)) matched++;
          });

          const isColCorrect = (userItems.size === correctItems.size) && (matched === correctItems.size);
          if (isColCorrect) correctCols++;

          colResults.push({
            colId: col.id,
            title: col.title,
            correctItems: col.correctItems || [],
            userItems: colItems,
            isCorrect: isColCorrect
          });
        });

        const isFullyCorrect = totalCols > 0 && correctCols === totalCols;
        return {
          isCorrect: isFullyCorrect,
          score: totalCols > 0 ? (correctCols / totalCols) : 0,
          maxScore: 1,
          colResults,
          correctCols,
          totalCols
        };
      }

      default:
        return { isCorrect: false, score: 0, maxScore: 1 };
    }
  }

  // --- Submit Quiz ---
  submitQuiz(isTimeout = false) {
    if (this.isSubmitted) {
      return this._lastSummary || this.calculateSummary();
    }
    this.clearTimer();
    this.isSubmitted = true;
    this.endTime = new Date();

    const summary = this.calculateSummary();
    summary.isTimeout = isTimeout;
    this._lastSummary = summary;

    // Clear active session once submitted
    store.clearActiveSession();

    // Save each answered wrong/correct question into Store (avoid duplicate record if already checked)
    summary.results.forEach(res => {
      if (res.isAnswered && !this.checkedQuestions.has(res.question.id)) {
        store.recordQuestionResult(res.question.id, res.isCorrect, res.question);
      }
    });

    // Save attempt record
    store.saveAttempt({
      exerciseId: this.exercise ? this.exercise.id : 'unknown',
      exerciseTitle: this.exercise ? this.exercise.title : 'Bài kiểm tra',
      mode: this.mode,
      totalQuestions: summary.totalQuestions,
      answeredCount: summary.answeredCount,
      correctCount: summary.correctCount,
      wrongCount: summary.wrongCount,
      unansweredCount: summary.unansweredCount,
      score: summary.score,
      score10: summary.score10,
      maxScore: summary.maxScore,
      percentage: summary.percentage,
      timeSpentSeconds: summary.timeSpentSeconds
    });

    sounds.playFinish();
    this.notifyStateChanged();
    this.onQuizFinished(summary);
    return summary;
  }

  calculateSummary() {
    let totalScore = 0;
    const maxScore = this.questions.length;
    let correctCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;
    let answeredCount = 0;
    const results = [];

    this.questions.forEach((q, idx) => {
      const isAnswered = this.hasAnswered(q.id);
      const uAns = this.userAnswers[q.id];
      const evalRes = this.evaluateQuestion(q, uAns);
      totalScore += evalRes.score;

      if (!isAnswered) {
        unansweredCount++;
      } else {
        answeredCount++;
        if (evalRes.isCorrect) {
          correctCount++;
        } else {
          wrongCount++;
        }
      }

      results.push({
        questionIndex: idx,
        question: q,
        userAnswer: uAns,
        isAnswered,
        isUnanswered: !isAnswered,
        isCorrect: evalRes.isCorrect,
        score: evalRes.score,
        evaluation: evalRes,
        isFlagged: this.flaggedQuestions.has(q.id)
      });
    });

    const rawScore10 = maxScore > 0 ? (totalScore / maxScore) * 10 : 0;
    const score10 = Number(rawScore10.toFixed(1));
    const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 0;
    const timeSpentSeconds = this.startTime ? Math.max(1, Math.round((new Date() - this.startTime) / 1000)) : (this.timeLimitSeconds - this.timeRemaining);

    return {
      exercise: this.exercise,
      mode: this.mode,
      totalQuestions: this.questions.length,
      answeredCount,
      correctCount,
      wrongCount,
      unansweredCount,
      score: totalScore,
      score10,
      score10Formatted: score10.toFixed(1),
      maxScore,
      percentage,
      timeSpentSeconds,
      results
    };
  }

  notifyStateChanged() {
    this.onStateChanged({
      exercise: this.exercise,
      questions: this.questions,
      currentIndex: this.currentIndex,
      currentQuestion: this.getCurrentQuestion(),
      userAnswers: this.userAnswers,
      flaggedQuestions: Array.from(this.flaggedQuestions),
      checkedQuestions: Array.from(this.checkedQuestions),
      isSubmitted: this.isSubmitted,
      timeRemaining: this.timeRemaining,
      formattedTime: this.getFormattedTime(),
      instantCheck: this.instantCheck
    });
  }
}
