/**
 * Dedicated Answer Renderer for "Lịch sử Đảng Cộng sản Việt Nam" (subjectId: 'lich-su-dang')
 * Renders vertical computer-based exam answer rows (A/B/C/D on left + radio/checkbox + content box)
 * while reusing QuizEngine's origKey/visualKey mapping, instant check, and scoring logic.
 */
import { escapeHtml } from '../quizEngine.js';

export const HISTORY_PARTY_SUBJECT_ID = 'lich-su-dang';
export const HISTORY_PARTY_QUIZ_CLASS = 'history-party-quiz';

/**
 * Determines whether the active quiz session/question belongs to
 * "Lịch sử Đảng Cộng sản Việt Nam" using stable IDs rather than display titles.
 */
export function isHistoryPartyQuiz({ state = null, question = null, currentSubjectId = null } = {}) {
  const qId = question && typeof question.id === 'string' ? question.id : '';
  const qSubjId = question && typeof question.subjectId === 'string' ? question.subjectId : '';
  const ex = state && state.exercise ? state.exercise : null;
  const exId = ex && typeof ex.id === 'string' ? ex.id : '';
  const exSubjId = ex && typeof ex.subjectId === 'string' ? ex.subjectId : '';

  // 1. Explicit question or exercise subjectId match
  if (qSubjId === HISTORY_PARTY_SUBJECT_ID || exSubjId === HISTORY_PARTY_SUBJECT_ID) {
    return true;
  }
  if (qSubjId && qSubjId !== HISTORY_PARTY_SUBJECT_ID) {
    return false;
  }
  if (exSubjId && exSubjId !== HISTORY_PARTY_SUBJECT_ID) {
    return false;
  }

  // 2. Question ID or Exercise ID prefix match ('lsd-')
  if (qId.startsWith('lsd-') || exId.startsWith('lsd-') || exId === HISTORY_PARTY_SUBJECT_ID) {
    return true;
  }

  // 3. Explicit non-history exercise IDs (e.g. bai-1..bai-6 of CNXHKH or ptqlyc-)
  if (/^bai-\d+/i.test(qId) || /^bai-\d+/i.test(exId) || qId.startsWith('ptqlyc-') || exId.startsWith('ptqlyc-')) {
    return false;
  }

  // 4. Fallback to active store subject ID
  return currentSubjectId === HISTORY_PARTY_SUBJECT_ID;
}

/**
 * Toggles the scoped .history-party-quiz CSS class on the quiz screen container.
 * Ensures no CSS leakage when switching to other subjects.
 */
export function applyHistoryPartyQuizScope(targetElements = [], isActive = false) {
  targetElements.forEach(el => {
    if (!el || !el.classList) return;
    if (isActive) {
      el.classList.add(HISTORY_PARTY_QUIZ_CLASS);
    } else if (typeof el.classList.remove === 'function') {
      el.classList.remove(HISTORY_PARTY_QUIZ_CLASS);
    }
  });
}

/**
 * Renders single_choice or multiple_choice options in the computer-based exam layout
 * specifically for "Lịch sử Đảng Cộng sản Việt Nam".
 */
export function renderHistoryPartyChoiceQuestion({
  container,
  question,
  state,
  userAnswer,
  isChecked,
  evalRes,
  onSelectAnswer,
  onRenderExplanation,
  onRenderEvaluationSummary
}) {
  if (!container || !question) return;

  const isMultiple = question.type === 'multiple_choice';
  const listEl = document.createElement('div');
  listEl.className = 'history-answer-list';

  const userSelectedKeys = isMultiple
    ? (Array.isArray(userAnswer) ? userAnswer : (userAnswer ? [userAnswer] : []))
    : (userAnswer ? [userAnswer] : []);

  const correctSet = new Set(
    ((evalRes && evalRes.correctAnswers) || question.correctAnswers || [])
      .map(k => String(k).toUpperCase())
  );

  (question.options || []).forEach(opt => {
    const optKey = opt.origKey || opt.key;
    const visualLabel = opt.visualKey || opt.key;
    const isSelected = isMultiple
      ? userSelectedKeys.includes(optKey)
      : userAnswer === optKey;

    const optionRow = document.createElement('div');
    optionRow.className = `history-answer-row ${isMultiple ? 'is-multiple' : 'is-single'}${isSelected ? ' is-selected' : ''}`;
    optionRow.dataset.origKey = optKey;
    optionRow.dataset.visualKey = visualLabel;

    const keyLabel = document.createElement('span');
    keyLabel.className = 'history-answer-label';
    keyLabel.textContent = visualLabel;

    const box = document.createElement('div');
    box.className = `history-answer-box${isMultiple ? ' multiple' : ''}${isSelected ? ' selected' : ''}`;

    let feedbackBadge = '';
    if (isChecked && evalRes) {
      const isCorrectOpt = Boolean(opt.isCorrect || correctSet.has(String(optKey).toUpperCase()));
      if (isMultiple) {
        if (isCorrectOpt && isSelected) {
          optionRow.classList.add('eval-correct');
          box.classList.add('eval-correct');
          feedbackBadge = '<span class="history-answer-feedback correct">✓ Chọn đúng</span>';
        } else if (!isCorrectOpt && isSelected) {
          optionRow.classList.add('eval-wrong');
          box.classList.add('eval-wrong');
          feedbackBadge = '<span class="history-answer-feedback wrong">✗ Chọn sai</span>';
        } else if (isCorrectOpt && !isSelected) {
          optionRow.classList.add('eval-missed');
          box.classList.add('eval-missed');
          feedbackBadge = '<span class="history-answer-feedback missed">✓ Đáp án đúng bị bỏ sót</span>';
        }
      } else {
        if (isCorrectOpt) {
          optionRow.classList.add('eval-correct');
          box.classList.add('eval-correct');
          feedbackBadge = '<span class="history-answer-feedback correct">✓ Đáp án đúng</span>';
        } else if (isSelected) {
          optionRow.classList.add('eval-wrong');
          box.classList.add('eval-wrong');
          feedbackBadge = '<span class="history-answer-feedback wrong">✗ Lựa chọn sai</span>';
        }
      }
    }

    box.innerHTML = `
      <span class="history-answer-radio${isMultiple ? ' is-checkbox' : ''}"></span>
      <span class="history-answer-content">${escapeHtml(opt.content)}</span>
      ${feedbackBadge}
    `;

    const handleTrigger = () => {
      if (state.isSubmitted || isChecked) return;
      if (isMultiple) {
        const nextKeys = userSelectedKeys.includes(optKey)
          ? userSelectedKeys.filter(k => k !== optKey)
          : [...userSelectedKeys, optKey];
        onSelectAnswer(nextKeys);
      } else {
        onSelectAnswer(optKey);
      }
    };

    box.addEventListener('click', handleTrigger);

    optionRow.appendChild(keyLabel);
    optionRow.appendChild(box);
    listEl.appendChild(optionRow);
  });

  container.appendChild(listEl);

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
      container.appendChild(actionBar);
    }

    if (isChecked && evalRes && typeof onRenderEvaluationSummary === 'function') {
      const displayCorrectKeys = (evalRes.correctVisualKeys && evalRes.correctVisualKeys.length > 0)
        ? evalRes.correctVisualKeys
        : (evalRes.correctAnswers || []);
      onRenderEvaluationSummary(
        evalRes.isCorrect,
        `✓ Chính xác! Bạn đã chọn đúng ${userSelectedKeys.length}/${userSelectedKeys.length} đáp án (+1 điểm)`,
        `✗ Chưa chính xác. Đáp án đúng là: <strong>${escapeHtml(displayCorrectKeys.join(', '))}</strong>`,
        question.explanation
      );
    }
  } else if (isChecked && question.explanation && typeof onRenderExplanation === 'function') {
    onRenderExplanation(question.explanation);
  }
}
