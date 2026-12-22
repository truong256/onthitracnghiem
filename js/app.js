/**
 * Main Application Orchestrator
 */
import { store } from './store.js';
import { sounds } from './audio.js';
import { QuizEngine, escapeHtml, normalizeTextAnswer } from './quizEngine.js';
import { DragDropEngine } from './dragDropEngine.js';
import { AdminEngine } from './adminEngine.js';
import { StatsEngine } from './statsEngine.js';
import {
  isHistoryPartyQuiz,
  applyHistoryPartyQuizScope,
  renderHistoryPartyChoiceQuestion
} from './components/historyPartyAnswerRenderer.js';

export { escapeHtml };

const DEFAULT_INSTRUCTION_NOTES = {
  multiple_choice: 'Sinh viên chọn 2 hoặc nhiều phương án đúng',
  single_choice: 'Chọn 1 phương án đúng nhất (A, B, C hoặc D)',
  fill_blank: 'Điền từ hoặc cụm từ thích hợp vào ô trống',
  matching: 'Nối nội dung ở Cột A với đáp án tương ứng ở Cột B',
  table_completion: 'Nhập câu trả lời chính xác vào các ô trống trong bảng',
  true_false_group: 'Đánh giá Đúng hoặc Sai cho từng nhận định'
};

const EXERCISE_BADGE_CLASSES = [
  'ex-badge-bai1',
  'ex-badge-bai2',
  'ex-badge-bai3',
  'ex-badge-bai4',
  'ex-badge-bai5',
  'ex-badge-bai6'
];

export class App {
  constructor() {
    this.currentScreen = 'home';
    this.isSubjectSelected = false; // Show Subject / Topic chooser first on entry
    this.selectedExerciseId = 'bai-1';
    this.selectedMode = 'all';
    this.quizEngine = null;
    this.dragDropEngine = null;
    this.adminEngine = null;
    this.statsEngine = null;
    this.lastResultSummary = null;
    this.resultFilter = 'all';

    this.init();
  }

  init() {
    this.bindDOM();
    this.initEngines();
    this.renderHome();
    if (this.adminEngine && this.adminEngine.container) {
      this.adminEngine.render();
    }
    this.setupEventListeners();

    // Check for active unsubmitted session and restore
    try {
      const active = store.getActiveSession();
      if (active && Array.isArray(active.questions) && active.questions.length > 0 && !active.isSubmitted) {
        if (this.quizEngine.restoreSession(active)) {
          this.switchScreen('quiz');
        }
      }
    } catch (err) {
      console.warn('Failed to restore active quiz session:', err);
    }
  }

  bindDOM() {
    // Screens
    this.screens = {
      home: document.getElementById('screen-home'),
      quiz: document.getElementById('screen-quiz'),
      result: document.getElementById('screen-result'),
      admin: document.getElementById('screen-admin')
    };

    // Header & Global
    this.topSubmitBtn = document.getElementById('btn-top-submit');
    this.btnGotoSubjects = document.getElementById('btn-goto-subjects');
    this.btnGotoHome = document.getElementById('btn-goto-home');
    this.btnGotoAdmin = document.getElementById('btn-goto-admin');
    this.digitalClockEl = document.getElementById('digital-lcd-clock');
    this.digitalClockDigits = document.getElementById('digital-clock-digits');

    // Subject Selection & Home Views
    this.subjectsSelectorView = document.getElementById('subjects-selector-view');
    this.subjectsListGrid = document.getElementById('subjects-list-grid');
    this.subjectExercisesView = document.getElementById('subject-exercises-view');
    this.activeSubjectBadge = document.getElementById('active-subject-badge');
    this.activeSubjectTitle = document.getElementById('active-subject-title');
    this.activeSubjectDesc = document.getElementById('active-subject-desc');
    this.btnChangeSubject = document.getElementById('btn-change-subject');

    // Quiz Elements
    this.progressTextEl = document.getElementById('quiz-progress-text');
    this.progressFillEl = document.getElementById('quiz-progress-fill');
    this.answeredBadgeEl = document.getElementById('quiz-answered-badge');
    this.currentQNumEl = document.getElementById('current-q-number');
    this.currentQTextEl = document.getElementById('current-q-text');
    this.flagReviewContainer = document.getElementById('flag-review-container');
    this.flagCheckbox = document.getElementById('flag-checkbox');
    this.instructionBadgeContainer = document.getElementById('instruction-badge-container');
    this.quizAnswersContainer = document.getElementById('quiz-answers-container');
    this.bottomBannerTitle = document.getElementById('bottom-banner-title');
    this.bottomBannerSub = document.getElementById('bottom-banner-sub');
    this.paginationBubblesList = document.getElementById('pagination-bubbles-list');
    this.btnPrevQ = document.getElementById('btn-prev-q');
    this.btnNextQ = document.getElementById('btn-next-q');
    this.btnCheckInstant = document.getElementById('btn-check-instant');
    this.btnOpenDrawer = document.getElementById('btn-open-drawer');

    // Modals
    this.modeModal = document.getElementById('mode-modal-overlay');
    this.drawerModal = document.getElementById('drawer-modal-overlay');
    this.drawerGrid = document.getElementById('drawer-questions-grid');
  }

  initEngines() {
    this.quizEngine = new QuizEngine({
      onStateChanged: (state) => this.onQuizStateChanged(state),
      onTimerTick: (formattedTime, secondsLeft) => this.onTimerTick(formattedTime, secondsLeft),
      onQuizFinished: (summary) => this.onQuizFinished(summary)
    });

    this.adminEngine = new AdminEngine(
      document.getElementById('admin-cms-mount'),
      () => this.renderHome()
    );

    this.statsEngine = new StatsEngine();
    this.statsEngine.init().catch((err) => {
      console.warn('StatsEngine initialization notice:', err);
    });
  }

  switchScreen(screenName) {
    this.currentScreen = screenName;
    Object.keys(this.screens).forEach(key => {
      if (this.screens[key]) {
        this.screens[key].classList.toggle('active', key === screenName);
      }
    });

    const isQuiz = screenName === 'quiz';
    document.body.classList.toggle('quiz-mode', isQuiz);
    if (this.topSubmitBtn) this.topSubmitBtn.style.display = isQuiz ? 'flex' : 'none';
    if (this.digitalClockEl) this.digitalClockEl.style.display = isQuiz ? 'flex' : 'none';
    if (!isQuiz) {
      applyHistoryPartyQuizScope([this.screens?.quiz, this.quizAnswersContainer], false);
    }

    if (screenName === 'admin') {
      this.adminEngine.render();
    } else if (screenName === 'home') {
      this.renderHome();
    }

    if (this.statsEngine) {
      this.statsEngine.setScreen(screenName);
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  selectSubject(subjectId) {
    const subj = store.setCurrentSubject(subjectId);
    this.isSubjectSelected = true;
    const exercises = subj.exercises || [];
    if (exercises.length > 0) {
      this.selectedExerciseId = exercises[0].id;
    }
    sounds.playClick();
    this.renderHome();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  openSubjectChooser() {
    this.isSubjectSelected = false;
    sounds.playClick();
    if (this.currentScreen !== 'home') {
      this.switchScreen('home');
    } else {
      this.renderHome();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  renderSubjectsGrid() {
    if (!this.subjectsListGrid) return;
    this.subjectsListGrid.innerHTML = '';
    const subjects = store.getSubjects();
    const currentSubj = store.getCurrentSubject();

    subjects.forEach((subj) => {
      const card = document.createElement('div');
      const isCurrent = currentSubj && currentSubj.id === subj.id;
      card.className = `exercise-card subject-card${subj.isPrimary ? ' card-random-50 is-primary-subject' : ''}${isCurrent ? ' is-active-subject' : ''}`;

      card.innerHTML = `
        <div>
          <div class="subject-card-top">
            <div class="ex-card-avatar-pill ${subj.isPrimary ? 'ex-avatar-random50' : ''}">${escapeHtml(subj.icon || '📘')}</div>
            <span class="subject-code-pill">${escapeHtml(subj.code || 'MÔN HỌC')}</span>
          </div>
          <span class="ex-badge-tag ${escapeHtml(subj.badgeClass || 'ex-badge-bai1')}">${escapeHtml(subj.badge || 'CHỦ ĐỀ ÔN TẬP')}</span>
          <h3 class="ex-card-title">${escapeHtml(subj.title)}</h3>
          <p class="ex-card-desc">${escapeHtml(subj.description)}</p>
        </div>
        <div>
          <div class="ex-meta-info">
            <span>📚 ${subj.exerciseCount} bài học</span>
            <span>📝 ${subj.questionCount} câu hỏi</span>
            <span>${subj.wrongCount > 0 ? `⚠️ ${subj.wrongCount} câu sai` : '✅ Sẵn sàng'}</span>
          </div>
          <button class="ex-action-btn ${subj.isPrimary ? 'btn-start-random50-practice' : ''} btn-select-subject" data-subject-id="${escapeHtml(subj.id)}">
            Vào Ôn Luyện Chủ Đề Này ➔
          </button>
        </div>
      `;

      card.querySelector('.btn-select-subject').addEventListener('click', () => {
        this.selectSubject(subj.id);
      });

      this.subjectsListGrid.appendChild(card);
    });
  }

  // --- Home Screen Rendering ---
  renderHome() {
    if (this.statsEngine) {
      this.statsEngine.updateUI();
    }

    // 1. Render Subject / Topic Selection Grid
    this.renderSubjectsGrid();

    if (this.subjectsSelectorView && this.subjectExercisesView) {
      this.subjectsSelectorView.style.display = this.isSubjectSelected ? 'none' : 'flex';
      this.subjectExercisesView.style.display = this.isSubjectSelected ? 'flex' : 'none';
    }

    // 2. Render Active Subject Banner & Exercises Grid
    const currentSubject = store.getCurrentSubject();
    const exercises = store.getExercises();
    const subjectQuestionIds = new Set();
    exercises.forEach(ex => (ex.questions || []).forEach(q => subjectQuestionIds.add(q.id)));
    const totalWrong = store.getWrongQuestions().filter(w => subjectQuestionIds.has(w.id)).length;
    const totalQuestions = exercises.reduce((sum, ex) => sum + (ex.questions ? ex.questions.length : 0), 0);

    if (currentSubject) {
      if (this.activeSubjectBadge) {
        this.activeSubjectBadge.textContent = `${currentSubject.icon || '📘'} CHỦ ĐỀ: ${currentSubject.code || currentSubject.title} (${exercises.length} bài • ${totalQuestions} câu hỏi)`;
      }
      if (this.activeSubjectTitle) {
        this.activeSubjectTitle.textContent = currentSubject.title;
      }
      if (this.activeSubjectDesc) {
        this.activeSubjectDesc.textContent = currentSubject.description;
      }
    }

    const grid = document.getElementById('exercises-list-grid');
    if (!grid) return;
    grid.innerHTML = '';

    if (exercises.length === 0) {
      const emptyCard = document.createElement('div');
      emptyCard.className = 'exercise-card';
      emptyCard.innerHTML = `
        <div>
          <div class="ex-card-avatar-pill">${escapeHtml(currentSubject ? currentSubject.icon : '📘')}</div>
          <span class="ex-badge-tag ex-badge-bai3">CHƯA CÓ CÂU HỎI</span>
          <h3 class="ex-card-title">${escapeHtml(currentSubject ? currentSubject.title : 'CHỦ ĐỀ ÔN LUYỆN')}</h3>
          <p class="ex-card-desc">Chủ đề này hiện chưa có bài học hoặc câu hỏi nào. Bạn có thể vào mục Quản trị để thêm bài học và tạo câu hỏi mới.</p>
        </div>
        <div>
          <div class="ex-meta-info">
            <span>0 bài học</span>
            <span>0 câu hỏi</span>
            <span>Sẵn sàng tạo mới</span>
          </div>
          <button class="ex-action-btn btn-goto-admin-from-empty">
            ⚙️ Vào Quản Trị Thêm Bài Học &amp; Câu Hỏi
          </button>
        </div>
      `;
      emptyCard.querySelector('.btn-goto-admin-from-empty').addEventListener('click', () => {
        this.switchScreen('admin');
      });
      grid.appendChild(emptyCard);
      return;
    }

    // Exercise Cards
    exercises.forEach((ex, idx) => {
      const card = document.createElement('div');
      card.className = 'exercise-card';
      const tagClass = EXERCISE_BADGE_CLASSES[idx] || 'ex-badge-bai1';

      card.innerHTML = `
        <div>
          <div class="ex-card-avatar-pill">${idx + 1}</div>
          <span class="ex-badge-tag ${tagClass}">Bài Học ${idx + 1}</span>
          <h3 class="ex-card-title">${escapeHtml(ex.title)}</h3>
          <p class="ex-card-desc">${escapeHtml(ex.description)}</p>
        </div>
        <div>
          <div class="ex-meta-info">
            <span>${ex.questions.length} câu hỏi</span>
            <span>15-45 phút</span>
            <span>Đa dạng câu hỏi</span>
          </div>
          <button class="ex-action-btn btn-start-ex" data-id="${escapeHtml(ex.id)}">
            Bắt Đầu Ôn Luyện
          </button>
        </div>
      `;

      card.querySelector('.btn-start-ex').addEventListener('click', () => {
        this.openModeSelector(ex.id, ex.title);
      });

      grid.appendChild(card);
    });

    // "50 câu ngẫu nhiên" Card
    const random50Card = document.createElement('div');
    random50Card.className = 'exercise-card card-random-50';
    random50Card.innerHTML = `
      <div>
        <div class="ex-card-avatar-pill ex-avatar-random50">50</div>
        <span class="ex-badge-tag ex-badge-random50">🎯 ĐỀ THI CHUẨN 50 CÂU</span>
        <h3 class="ex-card-title">LÀM 50 CÂU NGẪU NHIÊN</h3>
        <p class="ex-card-desc">Tự động chọn lọc 50 câu hỏi ngẫu nhiên từ toàn bộ 6 bài học, trộn đề và đảo phương án đáp án chuẩn theo cấu trúc kỳ thi kết thúc học phần.</p>
      </div>
      <div>
        <div class="ex-meta-info">
          <span>⚡ 50 câu chọn lọc</span>
          <span>🎲 Trộn ngẫu nhiên</span>
          <span>⏱️ 45 phút / Tự do</span>
        </div>
        <div class="ex-card-actions-double">
          <button class="ex-action-btn btn-start-random50-practice" title="Bắt đầu luyện tập 50 câu tự do có kiểm tra đáp án tức thì">
            Luyện Tự Do (50 câu)
          </button>
          <button class="ex-action-btn btn-start-random50-exam" title="Thi thử 50 câu có bấm giờ 45 phút chuẩn phòng thi">
            Thi Thử (45 Phút)
          </button>
        </div>
        <button class="btn-config-random50" title="Tùy biến bộ lọc dạng câu hỏi hoặc chế độ">
          ⚙️ Tùy biến bộ lọc &amp; cấu hình
        </button>
      </div>
    `;

    random50Card.querySelector('.btn-start-random50-practice').addEventListener('click', () => {
      this.startQuizSession({
        exerciseId: 'random_50',
        mode: 'random_50',
        shuffleQuestions: true,
        shuffleOptions: true,
        questionCount: 50,
        instantCheck: true
      });
    });

    random50Card.querySelector('.btn-start-random50-exam').addEventListener('click', () => {
      this.startQuizSession({
        exerciseId: 'random_50',
        mode: 'exam',
        isRandom50: true,
        shuffleQuestions: true,
        shuffleOptions: true,
        questionCount: 50,
        instantCheck: false,
        timeLimitMinutes: 45
      });
    });

    random50Card.querySelector('.btn-config-random50').addEventListener('click', () => {
      this.openModeSelector('random_50', '50 CÂU HỎI NGẪU NHIÊN', 50, 'random_50');
    });

    grid.appendChild(random50Card);

    // "Tất cả các bài" (All questions) Card
    const allCard = document.createElement('div');
    allCard.className = 'exercise-card';
    allCard.innerHTML = `
      <div>
        <div class="ex-card-avatar-pill">ALL</div>
        <span class="ex-badge-tag ex-badge-all">TỔNG HỢP TOÀN BỘ</span>
        <h3 class="ex-card-title">TẤT CẢ CÁC BÀI ÔN TẬP</h3>
        <p class="ex-card-desc">Luyện tập toàn bộ ${totalQuestions} câu hỏi trắc nghiệm của tất cả các bài để chuẩn bị tốt nhất cho kỳ thi.</p>
      </div>
      <div>
        <div class="ex-meta-info">
          <span>${totalQuestions} câu hỏi</span>
          <span>Đề tổng hợp</span>
          <span>Phản xạ nhanh</span>
        </div>
        <button class="ex-action-btn btn-start-all" data-id="all">
          Luyện Toàn Bộ Bộ Đề
        </button>
      </div>
    `;
    allCard.querySelector('.btn-start-all').addEventListener('click', () => {
      this.openModeSelector('all', 'TẤT CẢ CÁC BÀI ÔN TẬP');
    });
    grid.appendChild(allCard);

    // "Ôn câu làm sai" Card
    const wrongCard = document.createElement('div');
    wrongCard.className = 'exercise-card';
    wrongCard.innerHTML = `
      <div>
        <div class="ex-card-avatar-pill">ERR</div>
        <span class="ex-badge-tag ex-badge-wrong">LUYỆN CÂU SAI</span>
        <h3 class="ex-card-title">ÔN TẬP CÁC CÂU LÀM SAI</h3>
        <p class="ex-card-desc">Hệ thống tự động ghi nhớ các câu trả lời sai. Luyện lại cho đến khi không còn câu nào sai.</p>
      </div>
      <div>
        <div class="ex-meta-info">
          <span>${totalWrong} câu cần sửa</span>
          <span>Lưu tự động</span>
          <span>Xóa khi đúng</span>
        </div>
        <button class="ex-action-btn btn-wrong-mode ${totalWrong === 0 ? 'disabled' : ''}" id="btn-start-wrong-mode" ${totalWrong === 0 ? 'disabled' : ''}>
          ${totalWrong > 0 ? `Ôn Luyện ${totalWrong} Câu Sai` : 'Chưa Có Câu Sai'}
        </button>
      </div>
    `;

    if (totalWrong > 0) {
      wrongCard.querySelector('#btn-start-wrong-mode').addEventListener('click', () => {
        this.startQuizSession({ exerciseId: 'wrong_only', mode: 'wrong_only' });
      });
    }
    grid.appendChild(wrongCard);
  }

  // --- Mode Selector Modal ---
  openModeSelector(exerciseId, exerciseTitle, defaultCount = null, defaultMode = null) {
    this.selectedExerciseId = exerciseId;
    document.getElementById('mode-modal-title').textContent = `Ôn luyện: ${exerciseTitle}`;

    if (defaultCount) {
      const selCount = document.getElementById('cfg-question-count');
      if (selCount) selCount.value = String(defaultCount);
    }

    if (defaultMode) {
      this.selectedMode = defaultMode;
      document.querySelectorAll('.mode-option-card').forEach(c => {
        c.classList.toggle('selected', c.dataset.mode === defaultMode);
      });
      const chkShuffleQ = document.getElementById('cfg-shuffle-questions');
      const chkShuffleOpt = document.getElementById('cfg-shuffle-options');
      if (chkShuffleQ) chkShuffleQ.checked = true;
      if (chkShuffleOpt) chkShuffleOpt.checked = true;
    }

    this.modeModal.style.display = 'flex';
  }

  closeModeSelector() {
    this.modeModal.style.display = 'none';
  }

  startQuizSession(config) {
    try {
      this.lastQuizConfig = { ...config };
      this.quizEngine.startQuiz(config);
      this.switchScreen('quiz');
      sounds.playClick();
    } catch (e) {
      alert(e.message);
    }
  }

  // --- Quiz Screen Rendering & Handlers ---
  onTimerTick(formattedTime, secondsLeft) {
    if (this.digitalClockDigits) this.digitalClockDigits.textContent = formattedTime;
    if (this.digitalClockEl) {
      this.digitalClockEl.classList.toggle('warning', secondsLeft <= 120 && secondsLeft > 0);
    }
  }

  /**
   * Updates progress bar, instant-check button state, and active pagination bubble without
   * wiping and recreating the answers container (used on silent text input updates).
   */
  updateProgressAndActionState(questions, currentQuestion, instantCheck, isSubmitted, checkedQuestions) {
    const totalQ = questions.length;
    const answeredCount = questions.filter(q => this.quizEngine.hasAnswered(q.id)).length;
    const percentProgress = totalQ > 0 ? Math.round((answeredCount / totalQ) * 100) : 0;

    if (this.progressTextEl) this.progressTextEl.textContent = `Tiến độ làm bài: ${answeredCount} / ${totalQ} câu (${percentProgress}%)`;
    if (this.progressFillEl) this.progressFillEl.style.width = `${percentProgress}%`;
    if (this.answeredBadgeEl) this.answeredBadgeEl.textContent = `Đã trả lời: ${answeredCount} câu`;

    if (this.btnCheckInstant) {
      if (instantCheck && !isSubmitted) {
        this.btnCheckInstant.style.display = 'block';
        const isChecked = checkedQuestions.includes(currentQuestion.id);
        if (isChecked) {
          this.btnCheckInstant.textContent = 'Đã kiểm tra';
          this.btnCheckInstant.disabled = true;
          this.btnCheckInstant.style.opacity = '0.7';
        } else {
          this.btnCheckInstant.textContent = 'Kiểm tra đáp án';
          this.btnCheckInstant.disabled = !this.quizEngine.hasAnswered(currentQuestion.id);
          this.btnCheckInstant.style.opacity = '1';
        }
      } else {
        this.btnCheckInstant.style.display = 'none';
      }
    }

    if (this.paginationBubblesList) {
      const activeBubble = this.paginationBubblesList.querySelector('.q-bubble.active');
      if (activeBubble) {
        activeBubble.classList.toggle('answered', this.quizEngine.hasAnswered(currentQuestion.id));
      }
    }
  }

  onQuizStateChanged(state) {
    const q = state.currentQuestion;
    if (!q) return;

    // 1. Update Progress Bar & Instant Check Button
    this.updateProgressAndActionState(
      state.questions,
      q,
      state.instantCheck,
      state.isSubmitted,
      state.checkedQuestions
    );

    // 2. Update Bottom Banner / Exercise info
    const isExam = state.instantCheck === false;
    const isHistorySubject = isHistoryPartyQuiz({
      state,
      question: q,
      currentSubjectId: store.currentSubjectId
    });
    const isReqAnalysisSubject = (
      q.subjectId === 'phan-tich-quan-ly-yeu-cau' ||
      (state.exercise && state.exercise.subjectId === 'phan-tich-quan-ly-yeu-cau') ||
      (typeof q.id === 'string' && q.id.startsWith('ptqlyc-')) ||
      store.currentSubjectId === 'phan-tich-quan-ly-yeu-cau'
    );
    this.bottomBannerTitle.textContent = state.exercise ? state.exercise.title : 'KIỂM TRA 15 PHÚT';
    this.bottomBannerSub.textContent = isHistorySubject
      ? 'Môn: Lịch sử Đảng Cộng sản Việt Nam'
      : (isReqAnalysisSubject
        ? 'Môn: Phân tích và quản lý yêu cầu'
        : (isExam ? 'Chế độ thi thử có tính giờ' : 'Chủ nghĩa xã hội khoa học'));

    // 3. Update Question Header
    this.currentQNumEl.textContent = `Câu ${q.sessionNumber || (state.currentIndex + 1)}:`;
    this.currentQTextEl.textContent = (q.content || '').replace(/^câu\s+\d+[:.]?\s*/i, '');

    // Flag checkbox
    const isFlagged = state.flaggedQuestions.includes(q.id);
    this.flagCheckbox.checked = isFlagged;
    this.flagReviewContainer.classList.toggle('flagged', isFlagged);

    // Instruction Badge
    const defaultNote = (q.type === 'true_false_group' && q.inputMode === 'text')
      ? 'Điền chữ Đúng hoặc Sai (có dấu tiếng Việt) cho từng phát biểu'
      : (DEFAULT_INSTRUCTION_NOTES[q.type] || '');
    const noteText = q.instructionNote || defaultNote;
    this.instructionBadgeContainer.innerHTML = noteText ? `
      <div class="instruction-badge">
        <span class="instruction-badge-icon">i</span>
        <span>${escapeHtml(noteText)}</span>
      </div>
    ` : '';

    // 4. Render Answers area based on Type
    this.renderQuestionAnswers(q, state);

    // 5. Update Navigation Buttons
    this.btnPrevQ.disabled = state.currentIndex === 0;
    this.btnPrevQ.style.opacity = state.currentIndex === 0 ? '0.5' : '1';
    this.btnNextQ.textContent = state.currentIndex === state.questions.length - 1 ? 'Nộp bài' : 'Câu hỏi tiếp theo';

    // 6. Update Pagination Number Bubbles
    this.renderPaginationBubbles(state);
  }

  renderExplanationBox(explanation) {
    if (!explanation) return;
    const box = document.createElement('div');
    box.className = 'quiz-explanation-box';
    box.innerHTML = `
      <div class="explanation-title">
        <span class="explanation-icon">💡</span>
        <span>Lời Giải &amp; Ghi Chú Kiến Thức:</span>
      </div>
      <div class="explanation-text">${escapeHtml(explanation)}</div>
    `;
    this.quizAnswersContainer.appendChild(box);
  }

  renderEvaluationSummary(isCorrect, correctHtml, wrongHtml, explanation) {
    const banner = document.createElement('div');
    banner.className = `mc-eval-banner ${isCorrect ? 'correct' : 'wrong'}`;
    banner.innerHTML = `<span>${isCorrect ? correctHtml : wrongHtml}</span>`;
    this.quizAnswersContainer.appendChild(banner);

    if (explanation) {
      this.renderExplanationBox(explanation);
    }
  }

  /**
   * Unified renderer for single_choice and multiple_choice questions.
   * Preserves origKey for answer storage/evaluation and visualKey for display.
   */
  renderChoiceQuestion(question, state, userAnswer, isChecked, evalRes) {
    const isMultiple = question.type === 'multiple_choice';
    const grid = document.createElement('div');
    grid.className = 'options-grid-container';

    const userSelectedKeys = isMultiple
      ? (Array.isArray(userAnswer) ? userAnswer : (userAnswer ? [userAnswer] : []))
      : (userAnswer ? [userAnswer] : []);

    const correctSet = new Set(
      ((evalRes && evalRes.correctAnswers) || question.correctAnswers || [])
        .map(k => String(k).toUpperCase())
    );

    (question.options || []).forEach(opt => {
      const optKey = opt.origKey || opt.key;
      const isSelected = isMultiple
        ? userSelectedKeys.includes(optKey)
        : userAnswer === optKey;

      const optionRow = document.createElement('div');
      optionRow.className = 'answer-option-row';

      const keyLabel = document.createElement('span');
      keyLabel.className = 'option-key-label';
      keyLabel.textContent = opt.visualKey || opt.key;

      const card = document.createElement('div');
      card.className = `answer-card${isMultiple ? ' multiple' : ''}${isSelected ? ' selected' : ''}`;

      let feedbackBadge = '';
      if (isChecked && evalRes) {
        const isCorrectOpt = Boolean(opt.isCorrect || correctSet.has(String(optKey).toUpperCase()));
        if (isMultiple) {
          if (isCorrectOpt && isSelected) {
            card.classList.add('eval-correct');
            feedbackBadge = '<span class="option-feedback-tag correct">✓ Chọn đúng</span>';
          } else if (!isCorrectOpt && isSelected) {
            card.classList.add('eval-wrong');
            feedbackBadge = '<span class="option-feedback-tag wrong">✗ Chọn sai</span>';
          } else if (isCorrectOpt && !isSelected) {
            card.classList.add('eval-missed');
            feedbackBadge = '<span class="option-feedback-tag missed">✓ Đáp án đúng bị bỏ sót</span>';
          }
        } else {
          if (isCorrectOpt) {
            card.classList.add('eval-correct');
            feedbackBadge = '<span class="option-feedback-tag correct">✓ Đáp án đúng</span>';
          } else if (isSelected) {
            card.classList.add('eval-wrong');
            feedbackBadge = '<span class="option-feedback-tag wrong">✗ Lựa chọn sai</span>';
          }
        }
      }

      card.innerHTML = `
        <span class="option-input-indicator"></span>
        <span class="option-content-text">${escapeHtml(opt.content)}</span>
        ${feedbackBadge}
      `;

      card.addEventListener('click', () => {
        if (state.isSubmitted || isChecked) return;
        sounds.playClick();
        if (isMultiple) {
          const nextKeys = userSelectedKeys.includes(optKey)
            ? userSelectedKeys.filter(k => k !== optKey)
            : [...userSelectedKeys, optKey];
          this.quizEngine.setAnswer(question.id, nextKeys);
        } else {
          this.quizEngine.setAnswer(question.id, optKey);
        }
      });

      optionRow.appendChild(keyLabel);
      optionRow.appendChild(card);
      grid.appendChild(optionRow);
    });

    this.quizAnswersContainer.appendChild(grid);

    if (isMultiple) {
      if (state.instantCheck && !state.isSubmitted && !isChecked) {
        const targetCount = question.correctAnswers
          ? question.correctAnswers.length
          : (question.options || []).filter(o => o.isCorrect).length;
        const actionBar = document.createElement('div');
        actionBar.className = 'mc-action-bar';
        actionBar.innerHTML = `
          <div class="mc-status-counter">
            <span>Đã chọn: <strong>${userSelectedKeys.length}</strong> ${targetCount ? `/ <strong>${targetCount}</strong>` : ''} phương án</span>
          </div>
        `;
        this.quizAnswersContainer.appendChild(actionBar);
      }

      if (isChecked && evalRes) {
        const displayCorrectKeys = (evalRes.correctVisualKeys && evalRes.correctVisualKeys.length > 0)
          ? evalRes.correctVisualKeys
          : (evalRes.correctAnswers || []);
        this.renderEvaluationSummary(
          evalRes.isCorrect,
          `✓ Chính xác! Bạn đã chọn đúng ${userSelectedKeys.length}/${userSelectedKeys.length} đáp án (+1 điểm)`,
          `✗ Chưa chính xác. Đáp án đúng là: <strong>${escapeHtml(displayCorrectKeys.join(', '))}</strong>`,
          question.explanation
        );
      }
    } else if (isChecked && question.explanation) {
      this.renderExplanationBox(question.explanation);
    }
  }

  renderQuestionAnswers(question, state) {
    this.quizAnswersContainer.innerHTML = '';
    const userAnswer = state.userAnswers[question.id];
    const isChecked = state.checkedQuestions.includes(question.id) || state.isSubmitted;
    const evalRes = isChecked ? this.quizEngine.evaluateQuestion(question, userAnswer) : null;

    const useHistoryPartyUI = isHistoryPartyQuiz({
      state,
      question,
      currentSubjectId: store.currentSubjectId
    });
    applyHistoryPartyQuizScope([this.screens?.quiz, this.quizAnswersContainer], useHistoryPartyUI);

    if (question.type === 'single_choice' || question.type === 'multiple_choice') {
      if (useHistoryPartyUI) {
        renderHistoryPartyChoiceQuestion({
          container: this.quizAnswersContainer,
          question,
          state,
          userAnswer,
          isChecked,
          evalRes,
          onSelectAnswer: (val) => {
            sounds.playClick();
            this.quizEngine.setAnswer(question.id, val);
          },
          onRenderExplanation: (exp) => this.renderExplanationBox(exp),
          onRenderEvaluationSummary: (ok, cHtml, wHtml, exp) => this.renderEvaluationSummary(ok, cHtml, wHtml, exp)
        });
      } else {
        this.renderChoiceQuestion(question, state, userAnswer, isChecked, evalRes);
      }

    } else if (question.type === 'fill_blank') {
      const fbContainer = document.createElement('div');
      fbContainer.className = 'fill-blank-container';

      const blanks = (question.blanks && question.blanks.length > 0) ? question.blanks : [{
        id: 'blank-1',
        order: 1,
        label: 'Câu trả lời điền khuyết',
        placeholder: 'Nhập câu trả lời...',
        acceptedAnswers: question.acceptedAnswers || []
      }];

      const currentAnswers = (typeof userAnswer === 'object' && userAnswer !== null)
        ? { ...userAnswer }
        : { [blanks[0].id]: (typeof userAnswer === 'string' ? userAnswer : '') };

      blanks.forEach((b, bIdx) => {
        const bId = b.id || `blank-${bIdx + 1}`;
        const userVal = currentAnswers[bId] || '';
        const bResult = (isChecked && evalRes && Array.isArray(evalRes.blankResults))
          ? evalRes.blankResults.find(r => r.id === bId)
          : null;

        const field = document.createElement('div');
        field.className = 'fill-blank-field';

        let statusClass = '';
        let feedbackHtml = '';
        if (bResult) {
          if (bResult.isCorrect) {
            statusClass = 'is-correct';
            feedbackHtml = `<span class="fill-blank-feedback correct">✓ Chính xác (+${(1 / blanks.length).toFixed(2).replace(/\.?0+$/, '')} điểm)</span>`;
          } else {
            statusClass = 'is-wrong';
            const acceptedList = (bResult.acceptedAnswers || []).join(' / ');
            feedbackHtml = `<span class="fill-blank-feedback wrong">✗ Chưa đúng (Đáp án đúng: <strong>${escapeHtml(acceptedList)}</strong>)</span>`;
          }
        }

        const orderNum = b.order || (bIdx + 1);
        field.innerHTML = `
          <label class="fill-blank-label">
            <span class="blank-badge">${orderNum}</span>
            <span>${escapeHtml(b.label || `Chỗ trống (${orderNum})`)}</span>
          </label>
          <div class="fill-blank-input-group">
            <input type="text" class="fill-blank-input ${statusClass}" data-blank-id="${escapeHtml(bId)}" value="${escapeHtml(userVal)}" placeholder="${escapeHtml(b.placeholder || 'Nhập từ hoặc cụm từ...')}" ${isChecked ? 'readonly' : ''} />
            ${feedbackHtml}
          </div>
        `;

        const inputEl = field.querySelector('input');
        inputEl.addEventListener('input', (e) => {
          if (state.isSubmitted || isChecked) return;
          currentAnswers[bId] = e.target.value;
          this.quizEngine.setAnswer(question.id, { ...currentAnswers }, { silent: true });
          this.updateProgressAndActionState(
            this.quizEngine.questions,
            question,
            this.quizEngine.instantCheck,
            this.quizEngine.isSubmitted,
            Array.from(this.quizEngine.checkedQuestions)
          );
        });

        fbContainer.appendChild(field);
      });

      this.quizAnswersContainer.appendChild(fbContainer);

      if (isChecked && evalRes) {
        this.renderEvaluationSummary(
          evalRes.isCorrect,
          '✓ Chính xác! Bạn đã điền đúng toàn bộ chỗ trống (+1 điểm)',
          `✗ Điền đúng: <strong>${evalRes.correctCount || 0}/${evalRes.totalBlanks || blanks.length}</strong> chỗ trống`,
          question.explanation
        );
      }

    } else if (question.type === 'matching') {
      const matchingContainer = document.createElement('div');
      matchingContainer.className = 'matching-container';

      const pairs = question.pairs || [];
      const colA = question.sessionColumnA || pairs.map((p, idx) => ({ id: p.id || `pair-${idx + 1}`, text: p.left }));
      const colB = question.sessionColumnB || pairs.map((p, idx) => ({ id: p.id || `pair-${idx + 1}`, text: p.right }));

      const currentMatches = (typeof userAnswer === 'object' && userAnswer !== null) ? userAnswer : {};

      const instructions = document.createElement('div');
      instructions.className = 'matching-helper-text';
      instructions.textContent = '💡 Chọn nội dung ghép đôi phù hợp từ Cột B cho từng mục ở Cột A:';
      matchingContainer.appendChild(instructions);

      const listGrid = document.createElement('div');
      listGrid.className = 'matching-pairs-list';

      colA.forEach((itemA, aIdx) => {
        const pairId = itemA.id;
        const selectedBId = currentMatches[pairId] || '';
        const pairResult = (isChecked && evalRes && Array.isArray(evalRes.pairResults))
          ? evalRes.pairResults.find(r => r.id === pairId)
          : null;

        const row = document.createElement('div');
        row.className = 'matching-row-card';

        let statusClass = '';
        let feedbackHtml = '';
        if (pairResult) {
          if (pairResult.isCorrect) {
            statusClass = 'eval-correct';
            feedbackHtml = '<span class="matching-feedback correct">✓ Ghép đúng</span>';
          } else {
            statusClass = 'eval-wrong';
            feedbackHtml = `<span class="matching-feedback wrong">✗ Sai (Đáp án đúng: <strong>${escapeHtml(pairResult.correctRight)}</strong>)</span>`;
          }
        }

        const optionsHtml = colB.map((itemB, bIdx) => {
          const letter = String.fromCharCode(65 + bIdx);
          const isSelected = selectedBId === itemB.id;
          return `<option value="${escapeHtml(itemB.id)}" ${isSelected ? 'selected' : ''}>[${letter}] ${escapeHtml(itemB.text)}</option>`;
        }).join('');

        row.innerHTML = `
          <div class="matching-left-item ${statusClass}">
            <div class="matching-index-badge">${aIdx + 1}</div>
            <div class="matching-left-text">${escapeHtml(itemA.text)}</div>
          </div>
          <div class="matching-connect-arrow">➔</div>
          <div class="matching-right-selector">
            <select class="matching-select ${statusClass}" data-pair-id="${escapeHtml(pairId)}" ${isChecked ? 'disabled' : ''}>
              <option value="">-- Chọn đáp án ghép tương ứng --</option>
              ${optionsHtml}
            </select>
            ${feedbackHtml}
          </div>
        `;

        const selectEl = row.querySelector('.matching-select');
        selectEl.addEventListener('change', (e) => {
          if (state.isSubmitted || isChecked) return;
          sounds.playClick();
          const nextMatches = { ...currentMatches, [pairId]: e.target.value };
          this.quizEngine.setAnswer(question.id, nextMatches);
        });

        listGrid.appendChild(row);
      });

      matchingContainer.appendChild(listGrid);
      this.quizAnswersContainer.appendChild(matchingContainer);

      if (isChecked && evalRes) {
        this.renderEvaluationSummary(
          evalRes.isCorrect,
          '✓ Chính xác! Bạn đã ghép đúng tất cả các cặp (+1 điểm)',
          `✗ Ghép đúng: <strong>${evalRes.correctCount || 0}/${evalRes.totalPairs || pairs.length}</strong> cặp`,
          question.explanation
        );
      }

    } else if (question.type === 'table_completion') {
      const tableWrapper = document.createElement('div');
      tableWrapper.className = 'table-completion-wrapper';

      const headers = question.headers || ['Tiêu chí', 'Nội dung'];
      const rows = question.rows || [];
      const currentTableAns = (typeof userAnswer === 'object' && userAnswer !== null) ? { ...userAnswer } : {};

      const table = document.createElement('table');
      table.className = 'table-completion-grid';

      const thead = document.createElement('thead');
      const headerTr = document.createElement('tr');
      headers.forEach(h => {
        const th = document.createElement('th');
        th.textContent = h;
        headerTr.appendChild(th);
      });
      thead.appendChild(headerTr);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      rows.forEach((rowCells, rIdx) => {
        const tr = document.createElement('tr');
        (rowCells || []).forEach((cell, cIdx) => {
          const td = document.createElement('td');
          if (cell && cell.isInput) {
            td.className = 'cell-input-wrapper';
            const cellId = cell.id || `cell-${rIdx + 1}-${cIdx + 1}`;
            const cellVal = currentTableAns[cellId] || '';
            const cellResult = (isChecked && evalRes && Array.isArray(evalRes.cellResults))
              ? evalRes.cellResults.find(r => r.id === cellId)
              : null;

            let inputClass = '';
            let fbHtml = '';
            if (cellResult) {
              if (cellResult.isCorrect) {
                inputClass = 'is-correct';
                fbHtml = '<div class="cell-feedback correct">✓ Đúng</div>';
              } else {
                inputClass = 'is-wrong';
                const acceptedList = (cellResult.acceptedAnswers || []).join(' / ');
                fbHtml = `<div class="cell-feedback wrong">✗ Sai (Đ/A: ${escapeHtml(acceptedList)})</div>`;
              }
            }

            td.innerHTML = `
              <input type="text" class="table-cell-input ${inputClass}" data-cell-id="${escapeHtml(cellId)}" value="${escapeHtml(cellVal)}" placeholder="${escapeHtml(cell.placeholder || 'Nhập câu trả lời...')}" ${isChecked ? 'readonly' : ''} />
              ${fbHtml}
            `;

            const inputEl = td.querySelector('input');
            inputEl.addEventListener('input', (e) => {
              if (state.isSubmitted || isChecked) return;
              currentTableAns[cellId] = e.target.value;
              this.quizEngine.setAnswer(question.id, { ...currentTableAns }, { silent: true });
              this.updateProgressAndActionState(
                this.quizEngine.questions,
                question,
                this.quizEngine.instantCheck,
                this.quizEngine.isSubmitted,
                Array.from(this.quizEngine.checkedQuestions)
              );
            });
          } else {
            td.className = 'cell-readonly';
            td.textContent = cell ? (cell.text || cell.content || '') : '';
          }
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      tableWrapper.appendChild(table);
      this.quizAnswersContainer.appendChild(tableWrapper);

      if (isChecked && evalRes) {
        this.renderEvaluationSummary(
          evalRes.isCorrect,
          '✓ Chính xác! Bạn đã điền đúng toàn bộ các ô trong bảng (+1 điểm)',
          `✗ Điền đúng: <strong>${evalRes.correctCount || 0}/${evalRes.totalCells || 1}</strong> ô`,
          question.explanation
        );
      }

    } else if (question.type === 'true_false_group') {
      const isTextInputMode = question.inputMode === 'text';
      const container = document.createElement('div');
      container.className = `tf-group-container${isTextInputMode ? ' tf-text-mode' : ''}`;
      const currentTF = (userAnswer && typeof userAnswer === 'object') ? { ...userAnswer } : {};
      const totalItemsCount = (question.items || []).length;
      const countFilledItems = () => (question.items || []).filter(it => {
        const val = currentTF[it.order];
        return typeof val === 'string' && val.trim() !== '';
      }).length;
      let answeredItemsCount = countFilledItems();
      let counterValueEl = null;

      (question.items || []).forEach(it => {
        const userChoice = currentTF[it.order] || '';
        const isItemAnswered = typeof userChoice === 'string' && userChoice.trim() !== '';

        const row = document.createElement('div');
        row.className = `tf-item-row${isTextInputMode ? ' tf-text-row' : ''}`;

        let tfFeedbackHtml = '';
        let btnTrueClass = userChoice === 'Đúng' ? 'selected-true' : '';
        let btnFalseClass = userChoice === 'Sai' ? 'selected-false' : '';
        let inputStatusClass = '';

        if (isChecked && evalRes) {
          const correctAns = (it.correctAnswer || '').trim();
          const isItemCorrect = isItemAnswered && (normalizeTextAnswer(userChoice) === normalizeTextAnswer(correctAns));

          if (isItemAnswered) {
            row.classList.add(isItemCorrect ? 'eval-correct' : 'eval-wrong');
            if (isItemCorrect) {
              inputStatusClass = 'is-correct';
              tfFeedbackHtml = '<span class="tf-eval-tag correct">✓ Chính xác</span>';
              if (userChoice === 'Đúng') btnTrueClass = 'eval-btn-correct';
              if (userChoice === 'Sai') btnFalseClass = 'eval-btn-correct';
            } else {
              inputStatusClass = 'is-wrong';
              tfFeedbackHtml = `<span class="tf-eval-tag wrong">✗ Chưa chính xác (Đáp án đúng: <strong>${escapeHtml(correctAns)}</strong>)</span>`;
              if (userChoice === 'Đúng') {
                btnTrueClass = 'eval-btn-wrong';
                btnFalseClass = 'eval-btn-hint';
              } else if (userChoice === 'Sai') {
                btnFalseClass = 'eval-btn-wrong';
                btnTrueClass = 'eval-btn-hint';
              }
            }
          } else {
            row.classList.add('eval-wrong');
            inputStatusClass = 'is-wrong';
            tfFeedbackHtml = `<span class="tf-eval-tag wrong">✗ Chưa điền (Đáp án đúng: <strong>${escapeHtml(correctAns)}</strong>)</span>`;
            if (normalizeTextAnswer(correctAns) === 'đúng') btnTrueClass = 'eval-btn-hint';
            if (normalizeTextAnswer(correctAns) === 'sai') btnFalseClass = 'eval-btn-hint';
          }
        }

        if (isTextInputMode) {
          row.innerHTML = `
            <div class="tf-item-statement">
              <span class="tf-num">${it.order}.</span>
              <span>${escapeHtml(it.statement)}</span>
              ${tfFeedbackHtml ? `<div>${tfFeedbackHtml}</div>` : ''}
            </div>
            <div class="tf-input-group">
              <input
                type="text"
                class="tf-text-input ${inputStatusClass}"
                data-tf-order="${it.order}"
                value="${escapeHtml(userChoice)}"
                placeholder="Nhập Đúng hoặc Sai..."
                autocomplete="off"
                spellcheck="false"
                ${isChecked ? 'readonly' : ''}
              />
            </div>
          `;

          const inputEl = row.querySelector('.tf-text-input');
          inputEl.addEventListener('input', (e) => {
            if (state.isSubmitted || isChecked) return;
            currentTF[it.order] = e.target.value;
            this.quizEngine.setAnswer(question.id, { ...currentTF }, { silent: true });
            if (counterValueEl) {
              counterValueEl.textContent = String(countFilledItems());
            }
            this.updateProgressAndActionState(
              this.quizEngine.questions,
              question,
              this.quizEngine.instantCheck,
              this.quizEngine.isSubmitted,
              Array.from(this.quizEngine.checkedQuestions)
            );
          });
        } else {
          row.innerHTML = `
            <div class="tf-item-statement">
              <span class="tf-num">${it.order}.</span>
              <span>${escapeHtml(it.statement)}</span>
              ${tfFeedbackHtml ? `<div>${tfFeedbackHtml}</div>` : ''}
            </div>
            <div class="tf-buttons-group">
              <button class="btn-tf btn-tf-true ${btnTrueClass}" data-ans="Đúng">
                ${btnTrueClass === 'eval-btn-correct' ? '✓ Đúng' : (btnTrueClass === 'eval-btn-wrong' ? '✗ Đúng' : 'Đúng')}
              </button>
              <button class="btn-tf btn-tf-false ${btnFalseClass}" data-ans="Sai">
                ${btnFalseClass === 'eval-btn-correct' ? '✓ Sai' : (btnFalseClass === 'eval-btn-wrong' ? '✗ Sai' : 'Sai')}
              </button>
            </div>
          `;

          row.querySelector('.btn-tf-true').addEventListener('click', () => {
            if (state.isSubmitted || isChecked) return;
            sounds.playClick();
            this.quizEngine.setAnswer(question.id, { ...currentTF, [it.order]: 'Đúng' });
          });

          row.querySelector('.btn-tf-false').addEventListener('click', () => {
            if (state.isSubmitted || isChecked) return;
            sounds.playClick();
            this.quizEngine.setAnswer(question.id, { ...currentTF, [it.order]: 'Sai' });
          });
        }

        container.appendChild(row);
      });

      this.quizAnswersContainer.appendChild(container);

      if (state.instantCheck && !state.isSubmitted && !isChecked) {
        const actionBar = document.createElement('div');
        actionBar.className = 'mc-action-bar';
        actionBar.innerHTML = `
          <div class="mc-status-counter">
            <span>${isTextInputMode ? 'Đã điền' : 'Đã đánh giá'}: <strong class="tf-live-count">${answeredItemsCount}</strong> / <strong>${totalItemsCount}</strong> nhận định${isTextInputMode ? ' (gõ Đúng hoặc Sai có dấu tiếng Việt)' : ''}</span>
          </div>
        `;
        counterValueEl = actionBar.querySelector('.tf-live-count');
        this.quizAnswersContainer.appendChild(actionBar);
      }

      if (isChecked && evalRes) {
        const total = evalRes.totalItems || totalItemsCount;
        this.renderEvaluationSummary(
          evalRes.isCorrect,
          `✓ Chính xác! Bạn đã ${isTextInputMode ? 'điền' : 'đánh giá'} đúng tất cả ${total}/${total} nhận định (+1 điểm)`,
          `✗ Chưa chính xác. Đã ${isTextInputMode ? 'điền' : 'đánh giá'} đúng: <strong>${evalRes.correctItems || 0}/${total}</strong> nhận định`,
          question.explanation
        );
      }

    } else if (question.type === 'drag_drop' || question.type === 'drag_drop_columns') {
      const ddMount = document.createElement('div');
      ddMount.id = 'dd-interactive-mount';
      this.quizAnswersContainer.appendChild(ddMount);

      const isLocked = state.isSubmitted || state.checkedQuestions.includes(question.id);
      this.dragDropEngine = new DragDropEngine(ddMount, (updatedState) => {
        if (isLocked) return;
        sounds.playClick();
        this.quizEngine.setAnswer(question.id, updatedState);
      }, {
        isReadOnly: isLocked,
        isChecked: isChecked,
        evalRes: isChecked ? evalRes : null
      });

      this.dragDropEngine.render(question, userAnswer);

      if (isChecked && question.explanation) {
        this.renderExplanationBox(question.explanation);
      }
    }
  }

  createQuestionBubble(q, idx, state, onClick) {
    const bubble = document.createElement('div');
    bubble.className = 'q-bubble';
    bubble.textContent = q.sessionNumber || (idx + 1);

    if (idx === state.currentIndex) bubble.classList.add('active');
    if (state.flaggedQuestions.includes(q.id)) bubble.classList.add('flagged');
    if (this.quizEngine.hasAnswered(q.id)) bubble.classList.add('answered');

    if (state.isSubmitted || state.checkedQuestions.includes(q.id)) {
      const evalRes = this.quizEngine.evaluateQuestion(q, state.userAnswers[q.id]);
      bubble.classList.add(evalRes.isCorrect ? 'correct' : 'wrong');
    }

    bubble.addEventListener('click', onClick);
    return bubble;
  }

  renderPaginationBubbles(state) {
    this.paginationBubblesList.innerHTML = '';

    state.questions.forEach((q, idx) => {
      const bubble = this.createQuestionBubble(q, idx, state, () => {
        this.quizEngine.goToQuestion(idx);
      });
      this.paginationBubblesList.appendChild(bubble);
    });

    const activeBubble = this.paginationBubblesList.querySelector('.q-bubble.active');
    if (activeBubble && typeof activeBubble.scrollIntoView === 'function') {
      activeBubble.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }

  // --- Result Screen Rendering ---
  onQuizFinished(summary) {
    this.lastResultSummary = summary;
    this.switchScreen('result');

    const percent = Number(summary.percentage) || 0;
    const percentEl = document.getElementById('result-percent-text');
    if (percentEl) percentEl.textContent = `${percent}%`;

    try {
      const circle = document.getElementById('gauge-score-circle');
      if (circle) {
        const circumference = 2 * Math.PI * 50;
        const offset = circumference - (percent / 100) * circumference;
        circle.style.strokeDashoffset = offset;
        const scoreClass = percent < 50 ? 'score-low' : (percent < 80 ? 'score-mid' : 'score-high');
        circle.setAttribute('class', `gauge-val ${scoreClass}`);
      }
    } catch (err) {
      console.warn('SVG Gauge animation warning:', err);
    }

    const headline = document.getElementById('result-headline');
    const subhead = document.getElementById('result-subhead');
    const answered = summary.answeredCount || 0;
    const total = summary.totalQuestions || 1;
    const score10Str = summary.score10Formatted || (summary.score10 !== undefined ? Number(summary.score10).toFixed(1) : ((summary.score / total) * 10).toFixed(1));

    if (headline && subhead) {
      if (percent >= 80 && answered >= total * 0.8) {
        headline.textContent = 'Xuất Sắc! Bạn Đã Nắm Rất Vững Kiến Thức';
        subhead.textContent = `Bạn đã hoàn thành ${total} câu với điểm số ${score10Str}/10 (${percent}%).`;
      } else if (percent >= 50 && answered >= total * 0.5) {
        headline.textContent = 'Khá Tốt! Bạn Đã Đạt Chuẩn';
        subhead.textContent = `Bạn đạt ${score10Str}/10. Hãy ôn lại một số câu chưa chính xác hoặc chưa làm bên dưới.`;
      } else {
        headline.textContent = 'Cần Cố Gắng Thêm!';
        subhead.textContent = `Bạn đạt ${score10Str}/10. Có ${summary.correctCount} câu đúng, ${summary.wrongCount} câu sai và ${summary.unansweredCount} câu chưa trả lời.`;
      }
    }

    const setEl = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setEl('metric-score-val', `${score10Str}/10`);
    setEl('metric-total-val', summary.totalQuestions);
    setEl('metric-answered-val', summary.answeredCount);
    setEl('metric-correct-val', summary.correctCount);
    setEl('metric-wrong-val', summary.wrongCount);
    setEl('metric-unanswered-val', summary.unansweredCount);

    const timeSpent = summary.timeSpentSeconds || 0;
    const mins = Math.floor(timeSpent / 60);
    const secs = timeSpent % 60;
    setEl('metric-time-val', `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`);

    const btnRetryWrong = document.getElementById('btn-retry-wrong-only');
    if (btnRetryWrong) {
      if (summary.wrongCount > 0) {
        btnRetryWrong.style.display = 'flex';
        btnRetryWrong.textContent = `Ôn lại ${summary.wrongCount} câu làm sai`;
      } else {
        btnRetryWrong.style.display = 'none';
      }
    }

    setEl('filter-all-cnt', summary.totalQuestions);
    setEl('filter-correct-cnt', summary.correctCount);
    setEl('filter-wrong-cnt', summary.wrongCount);
    setEl('filter-unanswered-cnt', summary.unansweredCount);

    document.querySelectorAll('.review-filter-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.filter === 'all');
    });

    this.renderResultQuestionsList('all');
  }

  renderResultQuestionsList(filter = 'all') {
    this.resultFilter = filter;
    const listContainer = document.getElementById('review-items-list');
    if (!listContainer) return;
    listContainer.innerHTML = '';

    if (!this.lastResultSummary || !Array.isArray(this.lastResultSummary.results)) {
      listContainer.innerHTML = '<div class="review-empty-msg">Chưa có dữ liệu bài làm.</div>';
      return;
    }

    let items = this.lastResultSummary.results;
    if (filter === 'wrong') {
      items = items.filter(it => it.isAnswered && !it.isCorrect);
    } else if (filter === 'correct') {
      items = items.filter(it => it.isCorrect);
    } else if (filter === 'unanswered') {
      items = items.filter(it => it.isUnanswered);
    }

    if (items.length === 0) {
      listContainer.innerHTML = '<div class="review-empty-msg">Không có câu hỏi nào trong mục này.</div>';
      return;
    }

    items.forEach((item) => {
      const q = item.question;
      const isUnanswered = Boolean(item.isUnanswered);
      const isCorrect = Boolean(item.isCorrect);

      const card = document.createElement('div');
      const cardStateClass = isUnanswered ? 'is-unanswered' : (isCorrect ? 'is-correct' : 'is-wrong');
      card.className = `review-item-card ${cardStateClass}`;

      let statusBadge = '';
      if (isUnanswered) {
        statusBadge = '<span class="review-status-badge unanswered">Chưa trả lời (0 điểm)</span>';
      } else if (isCorrect) {
        const scoreDisplay = Number(item.score).toFixed(1).replace(/\.0$/, '');
        statusBadge = `<span class="review-status-badge correct">Chính xác (+${scoreDisplay} điểm)</span>`;
      } else {
        statusBadge = '<span class="review-status-badge wrong">Trả lời sai (0 điểm)</span>';
      }

      let answersComparisonHtml = '';
      if (q.options) {
        const correctSet = new Set((q.correctAnswers || []).map(k => String(k).toUpperCase()));
        answersComparisonHtml = `
          <div class="admin-options-preview review-options-grid">
            ${q.options.map(opt => {
              const optKey = String(opt.origKey || opt.key).toUpperCase();
              const isUserPick = !isUnanswered && item.userAnswer && (
                Array.isArray(item.userAnswer)
                  ? item.userAnswer.some(k => String(k).toUpperCase() === optKey)
                  : String(item.userAnswer).toUpperCase() === optKey
              );
              const isCorrectOpt = Boolean(opt.isCorrect || correctSet.has(optKey));
              const displayTag = opt.visualKey || opt.key;
              return `
                <div class="admin-opt-item ${isCorrectOpt ? 'is-correct-opt' : ''}">
                  <span class="opt-tag">${escapeHtml(displayTag)}.</span>
                  <span class="opt-text">${escapeHtml(opt.content)}</span>
                  ${isUserPick ? '<span class="review-user-pick-tag">[Bạn chọn]</span>' : ''}
                  ${isCorrectOpt ? '<span class="correct-badge">✓ Đáp án đúng</span>' : ''}
                </div>
              `;
            }).join('')}
          </div>
          ${isUnanswered ? '<div class="review-unanswered-note">Bạn đã bỏ trống câu này (chưa chọn phương án nào).</div>' : ''}
        `;
      } else if (q.type === 'fill_blank' || q.blanks) {
        const blanks = q.blanks || [{ id: 'blank-1', order: 1, label: 'Chỗ trống', acceptedAnswers: q.acceptedAnswers || [] }];
        const userAnsObj = (typeof item.userAnswer === 'object' && item.userAnswer !== null)
          ? item.userAnswer
          : { 'blank-1': (typeof item.userAnswer === 'string' ? item.userAnswer : '') };
        answersComparisonHtml = `
          <div class="review-detail-list">
            ${blanks.map((b, bIdx) => {
              const bId = b.id || `blank-${bIdx + 1}`;
              const uVal = isUnanswered ? '' : (userAnsObj[bId] || '');
              const accepted = b.acceptedAnswers || (b.acceptedAnswer ? [b.acceptedAnswer] : []);
              const normUser = normalizeTextAnswer(uVal);
              const isItemCorrect = normUser !== '' && accepted.map(normalizeTextAnswer).includes(normUser);
              const valClass = isItemCorrect ? 'text-correct' : (uVal ? 'text-wrong' : 'text-muted');
              return `
                <div class="review-detail-card">
                  <div class="review-detail-title">Chỗ trống ${b.order || (bIdx + 1)}: ${escapeHtml(b.label || '')}</div>
                  <div class="review-detail-body">
                    Bạn điền: <strong class="${valClass}">${escapeHtml(uVal || 'Bỏ trống')}</strong>
                    ${isItemCorrect
                      ? '<span class="review-inline-tag correct">✓ Đúng</span>'
                      : `<span class="review-inline-tag wrong">✗ Sai</span> (Đáp án đúng: <strong class="text-correct">${escapeHtml(accepted.join(' / '))}</strong>)`}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `;
      } else if (q.type === 'matching') {
        const pairs = q.pairs || [];
        const uAnsObj = (typeof item.userAnswer === 'object' && item.userAnswer !== null) ? item.userAnswer : {};
        answersComparisonHtml = `
          <div class="review-detail-list">
            ${pairs.map((p, idx) => {
              const pairId = p.id || `pair-${idx + 1}`;
              const matchedRightId = uAnsObj[pairId];
              const matchedRight = pairs.find((it, pIdx) => (it.id || `pair-${pIdx + 1}`) === matchedRightId);
              const isPairCorrect = matchedRightId === pairId;
              const valClass = isPairCorrect ? 'text-correct' : (matchedRight ? 'text-wrong' : 'text-muted');
              return `
                <div class="review-detail-card">
                  <div class="review-detail-title">${idx + 1}. ${escapeHtml(p.left)}</div>
                  <div class="review-detail-body">
                    Ghép: <strong class="${valClass}">${escapeHtml(matchedRight ? matchedRight.right : 'Chưa ghép')}</strong>
                    ${isPairCorrect
                      ? '<span class="review-inline-tag correct">✓ Đúng</span>'
                      : `<span class="review-inline-tag wrong">✗ Sai</span> (Đúng: <strong class="text-correct">${escapeHtml(p.right)}</strong>)`}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `;
      } else if (q.type === 'table_completion' || q.rows) {
        const rows = q.rows || [];
        const uAnsObj = (typeof item.userAnswer === 'object' && item.userAnswer !== null) ? item.userAnswer : {};
        const inputCells = [];
        rows.forEach((r, rIdx) => {
          (r || []).forEach((c, cIdx) => {
            if (c && c.isInput) {
              inputCells.push({ ...c, id: c.id || `cell-${rIdx + 1}-${cIdx + 1}` });
            }
          });
        });
        answersComparisonHtml = `
          <div class="review-detail-list">
            ${inputCells.map(c => {
              const uVal = isUnanswered ? '' : (uAnsObj[c.id] || '');
              const accepted = c.acceptedAnswers || (c.acceptedAnswer ? [c.acceptedAnswer] : []);
              const normUser = normalizeTextAnswer(uVal);
              const isCellCorrect = normUser !== '' && accepted.map(normalizeTextAnswer).includes(normUser);
              const valClass = isCellCorrect ? 'text-correct' : (uVal ? 'text-wrong' : 'text-muted');
              return `
                <div class="review-detail-card">
                  <div class="review-detail-title">${escapeHtml(c.placeholder || c.id)}</div>
                  <div class="review-detail-body">
                    Bạn điền: <strong class="${valClass}">${escapeHtml(uVal || 'Bỏ trống')}</strong>
                    ${isCellCorrect
                      ? '<span class="review-inline-tag correct">✓ Đúng</span>'
                      : `<span class="review-inline-tag wrong">✗ Sai</span> (Đúng: <strong class="text-correct">${escapeHtml(accepted.join(' / '))}</strong>)`}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `;
      } else if (q.items) {
        const itemResults = item.evaluation?.itemResults || q.items.map(it => ({
          order: it.order,
          statement: it.statement,
          correctAnswer: it.correctAnswer,
          userAnswer: isUnanswered ? null : (item.userAnswer ? item.userAnswer[it.order] : null),
          isCorrect: isUnanswered ? false : Boolean(item.userAnswer && normalizeTextAnswer(item.userAnswer[it.order]) === normalizeTextAnswer(it.correctAnswer))
        }));

        const tfVerb = q.inputMode === 'text' ? 'Bạn điền' : 'Bạn chọn';
        const tfEmpty = q.inputMode === 'text' ? 'Chưa điền' : 'Chưa chọn';
        answersComparisonHtml = `
          <div class="review-detail-list">
            ${itemResults.map(r => `
              <div class="review-detail-card review-tf-row">
                <span>${r.order}. ${escapeHtml(r.statement)}</span>
                <span>${tfVerb}: <strong class="${r.isCorrect ? 'text-correct' : (r.userAnswer ? 'text-wrong' : 'text-muted')}">${escapeHtml(r.userAnswer || tfEmpty)}</strong> | Đúng: <strong class="text-correct">${escapeHtml(r.correctAnswer)}</strong></span>
              </div>
            `).join('')}
          </div>
          ${isUnanswered ? `<div class="review-unanswered-note">Bạn đã bỏ trống câu này (${q.inputMode === 'text' ? 'chưa điền nhận định nào' : 'chưa đánh giá nhận định nào'}).</div>` : ''}
        `;
      } else if (q.pairs) {
        const pairResults = item.evaluation?.pairResults || q.pairs.map((p, idx) => ({
          id: p.id || `pair-${idx + 1}`,
          prompt: p.prompt,
          correctAnswer: p.correctAnswer,
          userAnswer: isUnanswered ? null : (item.userAnswer ? item.userAnswer[p.id || `pair-${idx + 1}`] : null),
          isCorrect: isUnanswered ? false : Boolean(item.userAnswer && normalizeTextAnswer(item.userAnswer[p.id || `pair-${idx + 1}`]) === normalizeTextAnswer(p.correctAnswer))
        }));

        answersComparisonHtml = `
          <div class="review-detail-list">
            ${pairResults.map(p => {
              const valClass = p.isCorrect ? 'text-correct' : (p.userAnswer ? 'text-wrong' : 'text-muted');
              return `
                <div class="review-detail-card">
                  <div>${escapeHtml(p.prompt)}</div>
                  <div class="review-detail-body ${valClass}" style="font-weight: 600;">
                    ➔ Ghép: [${escapeHtml(p.userAnswer || 'Chưa ghép')}] ${p.isCorrect ? '✓ Đúng' : `➔ Đáp án đúng: [${escapeHtml(p.correctAnswer)}]`}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          ${isUnanswered ? '<div class="review-unanswered-note">Bạn đã bỏ trống câu này (chưa ghép thẻ nào).</div>' : ''}
        `;
      } else if (q.columns) {
        const colResults = item.evaluation?.colResults || q.columns.map(col => ({
          colId: col.id,
          title: col.title,
          correctItems: col.correctItems || [],
          userItems: isUnanswered ? [] : ((item.userAnswer && item.userAnswer[col.id]) || []),
          isCorrect: false
        }));

        answersComparisonHtml = `
          <div class="review-cols-grid">
            ${colResults.map(col => `
              <div class="review-detail-card">
                <div class="review-col-title ${col.isCorrect ? 'text-correct' : 'text-wrong'}">
                  ${escapeHtml(col.title)} ${col.isCorrect ? '✓ Đúng' : (isUnanswered ? '' : '✗ Chưa đúng')}
                </div>
                <div class="review-col-meta">
                  Bạn chọn: <strong>${col.userItems && col.userItems.length ? escapeHtml(col.userItems.join(', ')) : 'Chưa xếp mục nào'}</strong>
                </div>
                <div class="review-col-meta text-correct">
                  Đáp án đúng: <strong>${escapeHtml((col.correctItems || []).join(', '))}</strong>
                </div>
              </div>
            `).join('')}
          </div>
          ${isUnanswered ? '<div class="review-unanswered-note">Bạn đã bỏ trống câu này (chưa phân loại mục nào).</div>' : ''}
        `;
      }

      const explanationHtml = q.explanation ? `
        <div class="review-explanation-box">
          <strong>💡 Lời giải &amp; Ghi chú:</strong> ${escapeHtml(q.explanation)}
        </div>
      ` : '';

      card.innerHTML = `
        <div class="review-item-header">
          <span class="review-q-num">Câu ${q.sessionNumber || (item.questionIndex + 1)}:</span>
          ${statusBadge}
        </div>
        <div class="review-q-content">${escapeHtml(q.content)}</div>
        ${answersComparisonHtml}
        ${explanationHtml}
      `;

      listContainer.appendChild(card);
    });
  }

  // --- Question Drawer Grid ---
  openDrawer() {
    this.drawerGrid.innerHTML = '';
    const state = {
      questions: this.quizEngine.questions,
      currentIndex: this.quizEngine.currentIndex,
      flaggedQuestions: Array.from(this.quizEngine.flaggedQuestions),
      checkedQuestions: Array.from(this.quizEngine.checkedQuestions),
      userAnswers: this.quizEngine.userAnswers,
      isSubmitted: this.quizEngine.isSubmitted
    };

    state.questions.forEach((q, idx) => {
      const bubble = this.createQuestionBubble(q, idx, state, () => {
        this.quizEngine.goToQuestion(idx);
        this.closeDrawer();
      });
      this.drawerGrid.appendChild(bubble);
    });

    this.drawerModal.style.display = 'flex';
  }

  closeDrawer() {
    this.drawerModal.style.display = 'none';
  }

  // --- Event Listeners Setup ---
  setupEventListeners() {
    if (this.btnGotoSubjects) {
      this.btnGotoSubjects.addEventListener('click', () => {
        if (this.currentScreen === 'quiz' && !this.quizEngine.isSubmitted) {
          if (!confirm('Bạn có chắc muốn thoát bài ôn luyện hiện tại để đổi môn học / chủ đề?')) {
            return;
          }
          store.clearActiveSession();
          this.quizEngine.clearTimer();
        }
        this.openSubjectChooser();
      });
    }

    if (this.btnChangeSubject) {
      this.btnChangeSubject.addEventListener('click', () => {
        this.openSubjectChooser();
      });
    }

    this.btnGotoHome.addEventListener('click', () => {
      if (this.currentScreen === 'quiz' && !this.quizEngine.isSubmitted) {
        if (!confirm('Bạn có chắc muốn thoát bài ôn luyện hiện tại và quay về trang chủ?')) {
          return;
        }
        store.clearActiveSession();
        this.quizEngine.clearTimer();
      }
      this.isSubjectSelected = true;
      this.switchScreen('home');
    });

    this.btnGotoAdmin.addEventListener('click', () => {
      if (this.currentScreen === 'quiz' && !this.quizEngine.isSubmitted) {
        if (!confirm('Bạn có chắc muốn tạm dừng bài làm để mở trang quản trị?')) {
          return;
        }
      }
      this.switchScreen('admin');
    });

    this.topSubmitBtn.addEventListener('click', () => {
      if (confirm('Bạn có chắc chắn muốn nộp bài kiểm tra ngay bây giờ?')) {
        this.quizEngine.submitQuiz(false);
      }
    });

    this.flagReviewContainer.addEventListener('click', () => {
      const q = this.quizEngine.getCurrentQuestion();
      if (q) {
        this.quizEngine.toggleFlag(q.id);
      }
    });

    this.btnPrevQ.addEventListener('click', () => {
      this.quizEngine.prevQuestion();
    });

    this.btnNextQ.addEventListener('click', () => {
      if (this.quizEngine.currentIndex === this.quizEngine.questions.length - 1) {
        if (confirm('Bạn đã đến câu cuối cùng. Bạn có muốn nộp bài kiểm tra ngay không?')) {
          this.quizEngine.submitQuiz(false);
        }
      } else {
        this.quizEngine.nextQuestion();
      }
    });

    this.btnCheckInstant.addEventListener('click', () => {
      this.quizEngine.checkCurrentQuestion();
    });

    this.btnOpenDrawer.addEventListener('click', () => {
      this.openDrawer();
    });

    document.getElementById('btn-close-drawer').addEventListener('click', () => {
      this.closeDrawer();
    });

    document.querySelectorAll('.mode-option-card').forEach(card => {
      card.addEventListener('click', () => {
        document.querySelectorAll('.mode-option-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        this.selectedMode = card.dataset.mode;
        sounds.playClick();

        const chkShuffleQ = document.getElementById('cfg-shuffle-questions');
        const chkShuffleOpt = document.getElementById('cfg-shuffle-options');
        const selCount = document.getElementById('cfg-question-count');

        if (this.selectedMode === 'random' || this.selectedMode === 'exam') {
          if (chkShuffleQ) chkShuffleQ.checked = true;
          if (chkShuffleOpt) chkShuffleOpt.checked = true;
        } else if (this.selectedMode === 'random_50') {
          if (chkShuffleQ) chkShuffleQ.checked = true;
          if (chkShuffleOpt) chkShuffleOpt.checked = true;
          if (selCount) selCount.value = '50';
        } else if (this.selectedMode === 'quick') {
          if (chkShuffleQ) chkShuffleQ.checked = true;
          if (selCount) selCount.value = '10';
        }
      });
    });

    document.getElementById('btn-close-mode-modal').addEventListener('click', () => {
      this.closeModeSelector();
    });

    document.getElementById('btn-start-selected-mode').addEventListener('click', () => {
      this.closeModeSelector();
      const shuffleQuestions = document.getElementById('cfg-shuffle-questions')?.checked ?? true;
      const shuffleOptions = document.getElementById('cfg-shuffle-options')?.checked ?? true;
      const questionFilter = document.getElementById('cfg-question-filter')?.value || 'all';
      const questionCount = document.getElementById('cfg-question-count')?.value || 'all';

      const isRandom50 = this.selectedMode === 'random_50' || questionCount === '50';

      this.startQuizSession({
        exerciseId: isRandom50 && this.selectedExerciseId !== 'random_50' && this.selectedExerciseId !== 'all'
          ? this.selectedExerciseId
          : (isRandom50 ? 'random_50' : this.selectedExerciseId),
        mode: this.selectedMode,
        isRandom50,
        shuffleQuestions,
        shuffleOptions,
        questionFilter,
        questionCount: isRandom50 && questionCount === 'all' ? 50 : questionCount
      });
    });

    document.getElementById('btn-retry-same-quiz').addEventListener('click', () => {
      if (this.lastQuizConfig) {
        this.startQuizSession(this.lastQuizConfig);
      } else if (this.lastResultSummary && this.lastResultSummary.exercise) {
        this.startQuizSession({
          exerciseId: this.lastResultSummary.exercise.id,
          mode: this.lastResultSummary.mode
        });
      } else {
        this.switchScreen('home');
      }
    });

    document.getElementById('btn-retry-wrong-only').addEventListener('click', () => {
      this.startQuizSession({
        exerciseId: 'wrong_only',
        mode: 'wrong_only'
      });
    });

    document.getElementById('btn-result-back-home').addEventListener('click', () => {
      this.switchScreen('home');
    });

    document.querySelectorAll('.review-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.review-filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        sounds.playClick();
        this.renderResultQuestionsList(btn.dataset.filter);
      });
    });
  }
}

// Instantiate on DOM ready (or immediately if DOM is already loaded during Vite HMR)
if (typeof document !== 'undefined') {
  const mountApp = () => {
    store.init();
    if (window.app && window.app.quizEngine) {
      window.app.quizEngine.clearTimer();
    }
    window.app = new App();
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountApp);
  } else {
    mountApp();
  }
}
