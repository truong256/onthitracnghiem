/**
 * LocalStorage Store & Data Management
 * Handles persistent quiz state, exercises CRUD, and safe versioned data migration.
 */
import { INITIAL_QUIZ_DATA } from './data.js';
import { HISTORY_PARTY_EXERCISES } from './historyPartyData.js';
import { REQUIREMENTS_ANALYSIS_EXERCISES } from './requirementsAnalysisData.js';

export const CURRENT_DATA_VERSION = '4.6.0-lsd-bai5-bai6-20261222';

export const STORAGE_KEYS = {
  EXERCISES: 'onthi_exercises_v4_6',
  DATA_VERSION: 'onthi_data_version_v4_6',
  BACKUP_EXERCISES: 'onthi_exercises_backup_v4_6',
  WRONG_QUESTIONS: 'onthi_wrong_questions_v4_6',
  ATTEMPTS_HISTORY: 'onthi_history_v4_6',
  USER_PROFILE: 'onthi_user_profile_v1',
  SETTINGS: 'onthi_settings_v1',
  ACTIVE_SESSION: 'onthi_active_session_v4_6',
  SUBJECTS_DATA: 'onthi_subjects_data_v4_6',
  CURRENT_SUBJECT: 'onthi_current_subject_v4_6'
};

export const DEFAULT_SUBJECT_ID = 'cnxh-triet-mac-lenin';

export const INITIAL_SUBJECTS_CATALOG = [
  {
    id: 'phan-tich-quan-ly-yeu-cau',
    code: 'PT & QLYC',
    icon: '📋',
    badge: '📘 BỘ ĐỀ ÔN TẬP (28 CÂU)',
    badgeClass: 'ex-badge-bai3',
    title: 'PHÂN TÍCH VÀ QUẢN LÝ YÊU CẦU',
    description: 'Bộ đề ôn luyện môn Phân tích và quản lý yêu cầu (Bài 1 - 28 câu hỏi: trắc nghiệm, điền Đúng/Sai có dấu tiếng Việt và kéo thả vào ô theo mẫu).',
    isPrimary: false,
    exercises: REQUIREMENTS_ANALYSIS_EXERCISES
  },
  {
    id: 'lich-su-dang',
    code: 'LỊCH SỬ ĐẢNG',
    icon: '🚩',
    badge: '📕 BỘ ĐỀ TRẮC NGHIỆM (246 CÂU)',
    badgeClass: 'ex-badge-bai1',
    title: 'LỊCH SỬ ĐẢNG CỘNG SẢN VIỆT NAM',
    description: 'Bộ đề ôn luyện môn Lịch sử Đảng Cộng sản Việt Nam (Bài 1 – Bài 6: 246 câu hỏi trích xuất từ tài liệu gốc, giao diện thi máy tính chuyên biệt).',
    isPrimary: true,
    exercises: HISTORY_PARTY_EXERCISES
  }
];

const memoryStorage = {
  _data: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._data, k) ? this._data[k] : null; },
  setItem(k, v) { this._data[k] = String(v); },
  removeItem(k) { delete this._data[k]; },
  clear() { this._data = {}; }
};

export function getStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof localStorage !== 'undefined') {
      return localStorage;
    }
  } catch (e) {
    // blocked in some iframe/sandbox environments
  }
  return memoryStorage;
}

/**
 * Pure migration logic: merges stored exercises with initial quiz data.
 * - Preserves user-customized questions (marked with isCustomized === true or custom IDs).
 * - Updates unmodified standard questions to latest verified official data.
 * - Adds any newly added official exercises (e.g., bai-6) and newly added questions.
 * - Preserves custom exercises and custom questions created by the user.
 */
export function validateExercisesSchema(exercises) {
  if (!Array.isArray(exercises) || exercises.length === 0) {
    return { valid: false, error: 'Danh sách bài học phải là một mảng không rỗng.' };
  }
  const seenQIds = new Set();
  for (let eIdx = 0; eIdx < exercises.length; eIdx++) {
    const ex = exercises[eIdx];
    if (!ex || typeof ex !== 'object' || !ex.id || !ex.title || !Array.isArray(ex.questions)) {
      return { valid: false, error: `Bài học thứ ${eIdx + 1} thiếu thông tin id, title hoặc danh sách câu hỏi.` };
    }
    for (let qIdx = 0; qIdx < ex.questions.length; qIdx++) {
      const q = ex.questions[qIdx];
      if (!q || typeof q !== 'object' || !q.id || !q.type || !q.content) {
        return { valid: false, error: `Bài ${ex.id} có câu hỏi thứ ${qIdx + 1} thiếu id, type hoặc nội dung.` };
      }
      if (seenQIds.has(q.id)) {
        return { valid: false, error: `Trùng lặp ID câu hỏi: ${q.id} trong bài ${ex.id}` };
      }
      seenQIds.add(q.id);
      if (q.type === 'single_choice') {
        if (!Array.isArray(q.options) || q.options.length < 2 || !Array.isArray(q.correctAnswers) || q.correctAnswers.length !== 1) {
          return { valid: false, error: `Câu ${q.id} (single_choice) thiếu options hoặc đúng 1 đáp án đúng.` };
        }
      } else if (q.type === 'multiple_choice') {
        if (!Array.isArray(q.options) || q.options.length < 2 || !Array.isArray(q.correctAnswers) || q.correctAnswers.length < 2) {
          return { valid: false, error: `Câu ${q.id} (multiple_choice) thiếu options hoặc có ít hơn 2 đáp án đúng.` };
        }
      } else if (q.type === 'true_false_group') {
        if (!Array.isArray(q.items) || q.items.length < 2) {
          return { valid: false, error: `Câu ${q.id} (true_false_group) thiếu các phát biểu.` };
        }
      } else if (q.type === 'drag_drop') {
        if (!Array.isArray(q.pairs) || q.pairs.length < 1) {
          return { valid: false, error: `Câu ${q.id} (drag_drop) thiếu các cặp kéo thả.` };
        }
      } else if (q.type === 'drag_drop_columns') {
        if (!Array.isArray(q.columns) || q.columns.length < 2) {
          return { valid: false, error: `Câu ${q.id} (drag_drop_columns) thiếu các cột phân loại.` };
        }
      } else if (q.type === 'fill_blank') {
        if (!Array.isArray(q.blanks) || q.blanks.length === 0) {
          return { valid: false, error: `Câu ${q.id} (fill_blank) thiếu danh sách ô điền blanks.` };
        }
      } else if (q.type === 'matching') {
        if (!Array.isArray(q.pairs) || q.pairs.length < 2) {
          return { valid: false, error: `Câu ${q.id} (matching) thiếu các cặp nối pairs.` };
        }
      } else if (q.type === 'table_completion') {
        if (!Array.isArray(q.rows) || q.rows.length === 0) {
          return { valid: false, error: `Câu ${q.id} (table_completion) thiếu dữ liệu bảng rows.` };
        }
      }
    }
  }
  return { valid: true };
}

export function migrateExercisesData(storedExercises, officialExercises) {
  if (!Array.isArray(storedExercises) || storedExercises.length === 0) {
    return JSON.parse(JSON.stringify(officialExercises));
  }

  const result = [];
  const storedMap = new Map();
  storedExercises.forEach(ex => {
    if (ex && ex.id) storedMap.set(ex.id, ex);
  });

  // 1. Process all official exercises
  officialExercises.forEach(officialEx => {
    const storedEx = storedMap.get(officialEx.id);
    if (!storedEx) {
      // Exercise does not exist in user storage yet (e.g. bai-6) -> Add fresh
      result.push(JSON.parse(JSON.stringify(officialEx)));
      return;
    }

    // Exercise exists: merge questions
    const storedQuestionsMap = new Map();
    const customUserQuestions = [];

    (storedEx.questions || []).forEach(q => {
      if (!q || !q.id) return;
      storedQuestionsMap.set(q.id, q);
      // Check if this was a custom user-created question (not part of standard template)
      const isOfficialId = officialEx.questions.some(oq => oq.id === q.id);
      if (!isOfficialId || q.isCustomized) {
        if (!isOfficialId) {
          customUserQuestions.push(q);
        }
      }
    });

    const mergedQuestions = [];

    // Map each official question
    officialEx.questions.forEach((officialQ, idx) => {
      const storedQ = storedQuestionsMap.get(officialQ.id);
      if (storedQ && storedQ.isCustomized === true) {
        // User explicitly modified this question in Admin -> preserve user version
        mergedQuestions.push({
          ...storedQ,
          number: idx + 1
        });
      } else {
        // Unmodified standard question -> update to latest verified official question
        mergedQuestions.push({
          ...JSON.parse(JSON.stringify(officialQ)),
          number: idx + 1
        });
      }
    });

    // Append any user-created custom questions at the end
    customUserQuestions.forEach(customQ => {
      mergedQuestions.push({
        ...customQ,
        number: mergedQuestions.length + 1
      });
    });

    result.push({
      id: officialEx.id,
      title: officialEx.title,
      description: officialEx.description,
      questions: mergedQuestions
    });

    // Remove from map to track remaining custom exercises
    storedMap.delete(officialEx.id);
  });

  // 2. Preserve any purely custom exercises added by user
  storedMap.forEach(customEx => {
    result.push(customEx);
  });

  return result;
}

class Store {
  constructor() {
    this.currentSubjectId = DEFAULT_SUBJECT_ID;
    this.init();
  }

  init() {
    const storage = getStorage();

    // Purge all legacy v1/v2/v3 keys from browser localStorage so no old questions remain
    [
      'onthi_exercises_v1',
      'onthi_data_version_v2',
      'onthi_exercises_backup_v1',
      'onthi_wrong_questions_v1',
      'onthi_active_session_v1',
      'onthi_subjects_data_v1',
      'onthi_subjects_data_v2',
      'onthi_exercises_v3_clean',
      'onthi_data_version_v3_clean',
      'onthi_exercises_backup_v3_clean',
      'onthi_wrong_questions_v3_clean',
      'onthi_history_v3_clean',
      'onthi_active_session_v3_clean',
      'onthi_subjects_data_v3_clean',
      'onthi_current_subject_v3_clean',
      'onthi_exercises_v4',
      'onthi_data_version_v4',
      'onthi_subjects_data_v4',
      'onthi_active_session_v4',
      'onthi_exercises_v4_1',
      'onthi_data_version_v4_1',
      'onthi_subjects_data_v4_1',
      'onthi_active_session_v4_1',
      'onthi_exercises_v4_2',
      'onthi_data_version_v4_2',
      'onthi_exercises_backup_v4_2',
      'onthi_wrong_questions_v4_2',
      'onthi_history_v4_2',
      'onthi_active_session_v4_2',
      'onthi_subjects_data_v4_2',
      'onthi_current_subject_v4_2',
      'onthi_exercises_v4_3',
      'onthi_data_version_v4_3',
      'onthi_exercises_backup_v4_3',
      'onthi_wrong_questions_v4_3',
      'onthi_history_v4_3',
      'onthi_active_session_v4_3',
      'onthi_subjects_data_v4_3',
      'onthi_current_subject_v4_3',
      'onthi_exercises_v4_4',
      'onthi_data_version_v4_4',
      'onthi_exercises_backup_v4_4',
      'onthi_wrong_questions_v4_4',
      'onthi_history_v4_4',
      'onthi_active_session_v4_4',
      'onthi_subjects_data_v4_4',
      'onthi_current_subject_v4_4',
      'onthi_exercises_v4_5',
      'onthi_data_version_v4_5',
      'onthi_exercises_backup_v4_5',
      'onthi_wrong_questions_v4_5',
      'onthi_history_v4_5',
      'onthi_active_session_v4_5',
      'onthi_subjects_data_v4_5',
      'onthi_current_subject_v4_5'
    ].forEach(legacyKey => {
      try {
        storage.removeItem(legacyKey);
      } catch (e) {}
    });

    const stored = storage.getItem(STORAGE_KEYS.EXERCISES);
    const storedVersion = storage.getItem(STORAGE_KEYS.DATA_VERSION);

    if (!stored) {
      this.resetToDefault(DEFAULT_SUBJECT_ID);
      storage.setItem(STORAGE_KEYS.DATA_VERSION, CURRENT_DATA_VERSION);
    } else {
      try {
        const parsed = JSON.parse(stored);
        if (!Array.isArray(parsed) || parsed.length === 0) {
          throw new Error('Dữ liệu storedExercises không phải là mảng hợp lệ');
        }
        if (storedVersion !== CURRENT_DATA_VERSION) {
          try {
            storage.setItem(STORAGE_KEYS.BACKUP_EXERCISES, JSON.stringify(parsed));
          } catch (e) {}
          const migrated = migrateExercisesData(parsed, INITIAL_QUIZ_DATA);
          this.saveExercises(migrated, DEFAULT_SUBJECT_ID);
          storage.setItem(STORAGE_KEYS.DATA_VERSION, CURRENT_DATA_VERSION);
        }
      } catch (e) {
        this.resetToDefault(DEFAULT_SUBJECT_ID);
        storage.setItem(STORAGE_KEYS.DATA_VERSION, CURRENT_DATA_VERSION);
      }
    }

    this._initSubjectsMap();

    if (!storage.getItem(STORAGE_KEYS.USER_PROFILE)) {
      this.saveProfile({
        name: 'Nguyễn Duy Trường',
        studentId: 'dtc245200120'
      });
    }

    if (!storage.getItem(STORAGE_KEYS.WRONG_QUESTIONS)) {
      storage.setItem(STORAGE_KEYS.WRONG_QUESTIONS, JSON.stringify([]));
    }
  }

  _initSubjectsMap() {
    const storage = getStorage();
    const raw = storage.getItem(STORAGE_KEYS.SUBJECTS_DATA);
    let storedMap = {};
    if (raw) {
      try {
        storedMap = JSON.parse(raw) || {};
      } catch (e) {
        storedMap = {};
      }
    }

    let changed = false;
    INITIAL_SUBJECTS_CATALOG.forEach(subj => {
      if (subj.id === DEFAULT_SUBJECT_ID) return;
      if (!storedMap[subj.id] || !Array.isArray(storedMap[subj.id].exercises)) {
        storedMap[subj.id] = JSON.parse(JSON.stringify(subj));
        changed = true;
      }
    });

    if (changed || !raw) {
      storage.setItem(STORAGE_KEYS.SUBJECTS_DATA, JSON.stringify(storedMap));
    }
  }

  _getSubjectsMap() {
    const storage = getStorage();
    try {
      const raw = storage.getItem(STORAGE_KEYS.SUBJECTS_DATA);
      return raw ? (JSON.parse(raw) || {}) : {};
    } catch (e) {
      return {};
    }
  }

  _saveSubjectsMap(map) {
    const storage = getStorage();
    storage.setItem(STORAGE_KEYS.SUBJECTS_DATA, JSON.stringify(map));
  }

  // --- Subjects / Topics Management ---
  getSubjects() {
    const storedMap = this._getSubjectsMap();
    const wrongIds = new Set(this.getWrongQuestions().map(w => w.id));
    const result = [];
    const seenIds = new Set();

    // 1. Built-in visible subjects (Phân tích & Quản lý yêu cầu, Lịch sử Đảng Cộng sản Việt Nam)
    INITIAL_SUBJECTS_CATALOG.forEach(catalogSubj => {
      seenIds.add(catalogSubj.id);
      const savedSubj = storedMap[catalogSubj.id] || catalogSubj;
      const exList = Array.isArray(savedSubj.exercises) ? savedSubj.exercises : (catalogSubj.exercises || []);
      let qCount = 0;
      let wCount = 0;
      exList.forEach(ex => {
        (ex.questions || []).forEach(q => {
          qCount++;
          if (wrongIds.has(q.id)) wCount++;
        });
      });
      result.push({
        ...catalogSubj,
        ...savedSubj,
        exercises: exList,
        exerciseCount: exList.length,
        questionCount: qCount,
        wrongCount: wCount
      });
    });

    // 2. User-added custom subjects
    Object.keys(storedMap).forEach(subjId => {
      if (seenIds.has(subjId) || subjId === DEFAULT_SUBJECT_ID) return;
      const customSubj = storedMap[subjId];
      if (!customSubj || typeof customSubj !== 'object') return;
      const exList = Array.isArray(customSubj.exercises) ? customSubj.exercises : [];
      let qCount = 0;
      let wCount = 0;
      exList.forEach(ex => {
        (ex.questions || []).forEach(q => {
          qCount++;
          if (wrongIds.has(q.id)) wCount++;
        });
      });
      result.push({
        ...customSubj,
        exercises: exList,
        exerciseCount: exList.length,
        questionCount: qCount,
        wrongCount: wCount
      });
    });

    return result;
  }

  getSubject(subjectId = this.currentSubjectId) {
    if (subjectId === DEFAULT_SUBJECT_ID) {
      const exList = this.getExercises(DEFAULT_SUBJECT_ID);
      const qCount = exList.reduce((s, e) => s + (e.questions ? e.questions.length : 0), 0);
      return {
        id: DEFAULT_SUBJECT_ID,
        code: 'CNXHKH',
        icon: '🏛️',
        badge: 'CHỦ NGHĨA XÃ HỘI KHOA HỌC',
        badgeClass: 'ex-badge-bai1',
        title: 'CHỦ NGHĨA XÃ HỘI KHOA HỌC',
        description: 'Bộ câu hỏi Chủ nghĩa Xã hội Khoa học',
        exercises: exList,
        exerciseCount: exList.length,
        questionCount: qCount,
        wrongCount: 0
      };
    }
    const subjects = this.getSubjects();
    return subjects.find(s => s.id === subjectId) || subjects[0];
  }

  getCurrentSubject() {
    const subjects = this.getSubjects();
    return subjects.find(s => s.id === this.currentSubjectId) || subjects[0];
  }

  setCurrentSubject(subjectId) {
    if (subjectId === DEFAULT_SUBJECT_ID) {
      this.currentSubjectId = DEFAULT_SUBJECT_ID;
      return this.getSubject(DEFAULT_SUBJECT_ID);
    }
    const subjects = this.getSubjects();
    const target = subjects.find(s => s.id === subjectId) || subjects[0];
    this.currentSubjectId = target.id;
    try {
      getStorage().setItem(STORAGE_KEYS.CURRENT_SUBJECT, target.id);
    } catch (e) {}
    return target;
  }

  addSubject({ title, code, description, icon = '📘' }) {
    if (!title || !title.trim()) return null;
    const cleanTitle = title.trim();
    const id = 'subj-custom-' + Date.now();
    const firstExId = `${id}-bai-1`;
    const newSubj = {
      id,
      code: (code && code.trim()) ? code.trim().toUpperCase() : 'MÔN TÙY CHỌN',
      icon: icon || '📘',
      badge: '✨ CHỦ ĐỀ TÙY CHỌN',
      badgeClass: 'ex-badge-bai2',
      title: cleanTitle.toUpperCase(),
      description: (description && description.trim()) ? description.trim() : `Chủ đề ôn tập môn ${cleanTitle}`,
      isPrimary: false,
      isCustom: true,
      exercises: [
        {
          id: firstExId,
          title: `${cleanTitle.toUpperCase()} - BÀI 1`,
          description: `Bộ câu hỏi ôn tập ${cleanTitle} - Bài 1`,
          questions: []
        }
      ]
    };

    const map = this._getSubjectsMap();
    map[id] = newSubj;
    this._saveSubjectsMap(map);
    return newSubj;
  }

  addExercise(subjectId = this.currentSubjectId, { title, description }) {
    if (!title || !title.trim()) return null;
    const exercises = this.getExercises(subjectId);
    const exNum = exercises.length + 1;
    const exId = `${subjectId}-bai-${exNum}-${Date.now().toString(36)}`;
    const newEx = {
      id: exId,
      title: title.trim(),
      description: (description && description.trim()) ? description.trim() : `Bộ câu hỏi ôn tập ${title.trim()}`,
      questions: []
    };
    exercises.push(newEx);
    this.saveExercises(exercises, subjectId);
    return newEx;
  }

  // --- Exercises & Questions CRUD ---
  getExercises(subjectId = this.currentSubjectId) {
    const targetSubjectId = subjectId || this.currentSubjectId || DEFAULT_SUBJECT_ID;
    if (targetSubjectId === DEFAULT_SUBJECT_ID) {
      try {
        const storage = getStorage();
        const data = storage.getItem(STORAGE_KEYS.EXERCISES);
        if (!data) return INITIAL_QUIZ_DATA;
        const parsed = JSON.parse(data);
        return Array.isArray(parsed) ? parsed : INITIAL_QUIZ_DATA;
      } catch (e) {
        console.error('Failed to load exercises from storage', e);
        return INITIAL_QUIZ_DATA;
      }
    }

    const storedMap = this._getSubjectsMap();
    if (storedMap[targetSubjectId] && Array.isArray(storedMap[targetSubjectId].exercises)) {
      return storedMap[targetSubjectId].exercises;
    }
    const catalogSubj = INITIAL_SUBJECTS_CATALOG.find(s => s.id === targetSubjectId);
    return catalogSubj && Array.isArray(catalogSubj.exercises)
      ? JSON.parse(JSON.stringify(catalogSubj.exercises))
      : [];
  }

  getExercise(id, subjectId = this.currentSubjectId) {
    const targetSubjectId = subjectId || this.currentSubjectId || DEFAULT_SUBJECT_ID;
    if (id === 'all') {
      const allExercises = this.getExercises(targetSubjectId);
      const subj = INITIAL_SUBJECTS_CATALOG.find(s => s.id === targetSubjectId) || this._getSubjectsMap()[targetSubjectId];
      const subjTitle = subj ? subj.title : 'Chủ nghĩa Xã hội Khoa học';
      const allQuestions = [];
      let num = 1;
      allExercises.forEach(ex => {
        (ex.questions || []).forEach(q => {
          allQuestions.push({
            ...q,
            exerciseId: ex.id,
            exerciseTitle: ex.title,
            displayNumber: num++
          });
        });
      });
      return {
        id: 'all',
        title: 'TẤT CẢ CÁC BÀI ÔN TẬP',
        description: `Tổng hợp toàn bộ câu hỏi trắc nghiệm ${subjTitle}`,
        questions: allQuestions
      };
    }
    const list = this.getExercises(targetSubjectId);
    const found = list.find(ex => ex.id === id);
    if (found) return found;

    // Fallback search across all subjects (e.g. lsd-bai-1 or bai-1..bai-6)
    for (const subj of INITIAL_SUBJECTS_CATALOG) {
      const exList = this.getExercises(subj.id);
      const match = exList.find(ex => ex.id === id);
      if (match) return match;
    }
    const defaultList = this.getExercises(DEFAULT_SUBJECT_ID);
    return defaultList.find(ex => ex.id === id) || null;
  }

  saveExercises(exercises, subjectId = this.currentSubjectId) {
    const targetSubjectId = subjectId || this.currentSubjectId || DEFAULT_SUBJECT_ID;
    const storage = getStorage();
    if (targetSubjectId === DEFAULT_SUBJECT_ID) {
      storage.setItem(STORAGE_KEYS.EXERCISES, JSON.stringify(exercises));
      return;
    }
    const map = this._getSubjectsMap();
    const catalogSubj = INITIAL_SUBJECTS_CATALOG.find(s => s.id === targetSubjectId) || {};
    map[targetSubjectId] = {
      ...catalogSubj,
      ...(map[targetSubjectId] || {}),
      id: targetSubjectId,
      exercises
    };
    this._saveSubjectsMap(map);
  }

  clearAllQuestions(subjectId = null) {
    if (subjectId) {
      const exercises = this.getExercises(subjectId).map(ex => ({
        ...ex,
        questions: []
      }));
      this.saveExercises(exercises, subjectId);
    } else {
      // Clear questions across all subjects
      const primaryCleared = INITIAL_QUIZ_DATA.map(ex => ({ ...ex, questions: [] }));
      this.saveExercises(primaryCleared, DEFAULT_SUBJECT_ID);

      const map = this._getSubjectsMap();
      Object.keys(map).forEach(sId => {
        if (map[sId] && Array.isArray(map[sId].exercises)) {
          map[sId].exercises = map[sId].exercises.map(ex => ({ ...ex, questions: [] }));
        }
      });
      this._saveSubjectsMap(map);
    }
    this.clearWrongQuestions();
    this.clearActiveSession();
  }

  resetToDefault(subjectId = this.currentSubjectId) {
    const targetSubjectId = subjectId || this.currentSubjectId || DEFAULT_SUBJECT_ID;
    const storage = getStorage();
    if (targetSubjectId === DEFAULT_SUBJECT_ID) {
      storage.setItem(STORAGE_KEYS.EXERCISES, JSON.stringify(INITIAL_QUIZ_DATA));
      return;
    }
    const catalogSubj = INITIAL_SUBJECTS_CATALOG.find(s => s.id === targetSubjectId);
    if (catalogSubj) {
      const map = this._getSubjectsMap();
      map[targetSubjectId] = JSON.parse(JSON.stringify(catalogSubj));
      this._saveSubjectsMap(map);
    }
  }

  updateQuestion(exerciseId, updatedQuestion) {
    const exercises = this.getExercises();
    const ex = exercises.find(e => e.id === exerciseId);
    if (!ex) return false;

    // Mark as user-customized to prevent automated sync from overwriting user edits
    const questionToSave = {
      ...updatedQuestion,
      isCustomized: true,
      customEditedAt: new Date().toISOString()
    };

    const idx = ex.questions.findIndex(q => q.id === questionToSave.id);
    if (idx !== -1) {
      ex.questions[idx] = questionToSave;
    } else {
      ex.questions.push(questionToSave);
    }
    this.saveExercises(exercises);
    return true;
  }

  deleteQuestion(exerciseId, questionId) {
    const exercises = this.getExercises();
    const ex = exercises.find(e => e.id === exerciseId);
    if (!ex) return false;

    ex.questions = ex.questions.filter(q => q.id !== questionId);
    // Renumber
    ex.questions.forEach((q, idx) => {
      q.number = idx + 1;
    });
    this.saveExercises(exercises);
    return true;
  }

  addQuestion(exerciseId, newQuestion) {
    const exercises = this.getExercises();
    const ex = exercises.find(e => e.id === exerciseId);
    if (!ex) return false;

    const qNum = ex.questions.length + 1;
    const q = {
      ...newQuestion,
      id: `${exerciseId}-custom-${Date.now()}`,
      number: qNum,
      isCustomized: true,
      customEditedAt: new Date().toISOString()
    };
    ex.questions.push(q);
    this.saveExercises(exercises);
    return q;
  }

  // --- Wrong Questions Collection ---
  getWrongQuestions() {
    try {
      const storage = getStorage();
      const data = storage.getItem(STORAGE_KEYS.WRONG_QUESTIONS);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  }

  recordQuestionResult(questionId, isCorrect, questionData = null) {
    const storage = getStorage();
    let list = this.getWrongQuestions();
    const existingIdx = list.findIndex(item => item.id === questionId);

    if (!isCorrect) {
      if (existingIdx === -1) {
        list.push({
          id: questionId,
          failedCount: 1,
          lastFailedAt: new Date().toISOString(),
          questionData: questionData
        });
      } else {
        list[existingIdx].failedCount = (list[existingIdx].failedCount || 1) + 1;
        list[existingIdx].lastFailedAt = new Date().toISOString();
        if (questionData) list[existingIdx].questionData = questionData;
      }
    } else {
      // If answered correctly in review, decrement or remove
      if (existingIdx !== -1) {
        list[existingIdx].failedCount = (list[existingIdx].failedCount || 1) - 1;
        if (list[existingIdx].failedCount <= 0) {
          list.splice(existingIdx, 1);
        }
      }
    }
    storage.setItem(STORAGE_KEYS.WRONG_QUESTIONS, JSON.stringify(list));
  }

  removeWrongQuestion(questionId) {
    const storage = getStorage();
    let list = this.getWrongQuestions().filter(item => item.id !== questionId);
    storage.setItem(STORAGE_KEYS.WRONG_QUESTIONS, JSON.stringify(list));
  }

  clearWrongQuestions() {
    const storage = getStorage();
    storage.setItem(STORAGE_KEYS.WRONG_QUESTIONS, JSON.stringify([]));
  }

  // Find question objects for wrong question mode
  getWrongQuestionObjects() {
    const wrongItems = this.getWrongQuestions();
    if (wrongItems.length === 0) return [];

    const wrongIds = new Set(wrongItems.map(w => w.id));
    const allExercises = this.getExercises();
    const result = [];

    allExercises.forEach(ex => {
      (ex.questions || []).forEach(q => {
        if (wrongIds.has(q.id)) {
          result.push({
            ...q,
            exerciseId: ex.id,
            exerciseTitle: ex.title
          });
        }
      });
    });

    return result;
  }

  // --- Profile ---
  getProfile() {
    try {
      const storage = getStorage();
      const data = storage.getItem(STORAGE_KEYS.USER_PROFILE);
      return data ? JSON.parse(data) : { name: 'Nguyễn Duy Trường', studentId: 'dtc245200120' };
    } catch (e) {
      return { name: 'Nguyễn Duy Trường', studentId: 'dtc245200120' };
    }
  }

  saveProfile(profile) {
    const storage = getStorage();
    storage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(profile));
  }

  // --- History & Attempts ---
  getAttempts() {
    try {
      const storage = getStorage();
      const data = storage.getItem(STORAGE_KEYS.ATTEMPTS_HISTORY);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  }

  saveAttempt(attempt) {
    const storage = getStorage();
    const history = this.getAttempts();
    history.unshift({
      id: 'att-' + Date.now(),
      date: new Date().toISOString(),
      ...attempt
    });
    // Keep max 50 recent
    if (history.length > 50) history.length = 50;
    storage.setItem(STORAGE_KEYS.ATTEMPTS_HISTORY, JSON.stringify(history));
  }

  // --- Backup & Restore ---
  getBackupExercises() {
    try {
      const storage = getStorage();
      const backupStr = storage.getItem(STORAGE_KEYS.BACKUP_EXERCISES);
      return backupStr ? JSON.parse(backupStr) : null;
    } catch (e) {
      return null;
    }
  }

  restoreBackupExercises() {
    const backup = this.getBackupExercises();
    if (backup && Array.isArray(backup)) {
      this.saveExercises(backup);
      return true;
    }
    return false;
  }

  // --- Backup & Export / Import ---
  exportAllData() {
    return JSON.stringify({
      version: CURRENT_DATA_VERSION,
      exportedAt: new Date().toISOString(),
      exercises: this.getExercises(),
      wrongQuestions: this.getWrongQuestions(),
      profile: this.getProfile(),
      history: this.getAttempts()
    }, null, 2);
  }

  importAllData(jsonString) {
    const storage = getStorage();
    try {
      if (!jsonString || typeof jsonString !== 'string') {
        return { success: false, error: 'Dữ liệu file JSON trống hoặc không hợp lệ.' };
      }
      const data = JSON.parse(jsonString);
      if (!data || typeof data !== 'object') {
        return { success: false, error: 'Nội dung file JSON phải là một đối tượng.' };
      }
      if (!data.exercises || !Array.isArray(data.exercises)) {
        return { success: false, error: 'File JSON thiếu danh sách bài học (trường "exercises").' };
      }

      // Strict schema validation
      const validation = validateExercisesSchema(data.exercises);
      if (!validation.valid) {
        return { success: false, error: `Cấu trúc dữ liệu không hợp lệ: ${validation.error}` };
      }

      // Safe saving only after schema verified
      this.saveExercises(data.exercises);
      if (data.wrongQuestions && Array.isArray(data.wrongQuestions)) {
        storage.setItem(STORAGE_KEYS.WRONG_QUESTIONS, JSON.stringify(data.wrongQuestions));
      }
      if (data.profile && typeof data.profile === 'object' && data.profile.name) {
        this.saveProfile(data.profile);
      }
      return { success: true, count: data.exercises.length };
    } catch (e) {
      console.warn('Import parse error:', e.message);
      return { success: false, error: 'Lỗi phân tích JSON: ' + e.message };
    }
  }

  // --- Active Quiz Session Persistence ---
  saveActiveSession(sessionData) {
    const storage = getStorage();
    try {
      if (!sessionData) {
        storage.removeItem(STORAGE_KEYS.ACTIVE_SESSION);
      } else {
        storage.setItem(STORAGE_KEYS.ACTIVE_SESSION, JSON.stringify(sessionData));
      }
    } catch (e) {
      console.warn('Failed to save active session', e);
    }
  }

  getActiveSession() {
    const storage = getStorage();
    try {
      const raw = storage.getItem(STORAGE_KEYS.ACTIVE_SESSION);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  clearActiveSession() {
    const storage = getStorage();
    storage.removeItem(STORAGE_KEYS.ACTIVE_SESSION);
  }
}

export const store = new Store();
