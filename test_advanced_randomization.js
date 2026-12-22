/**
 * Automated Test Suite: Advanced Randomization, Balanced Option Distribution,
 * Order-Dependent Question Protection, New Question Types, UI Refactor & Session State
 *
 * Covers all 13 mandatory test scenarios:
 * 1. Đảo 50 câu không làm mất hoặc trùng câu hỏi.
 * 2. Đảo đáp án không làm thay đổi nội dung hoặc dữ liệu gốc.
 * 3. Đáp án đúng chuyển từ A sang D vẫn được chấm chính xác.
 * 4. Câu có nhiều đáp án đúng vẫn được chấm chính xác và ánh xạ đúng visualKey.
 * 5. Câu phụ thuộc vị trí không bị đảo sai (không false positive / false negative).
 * 6. Bật/tắt đảo đáp án hoạt động đúng.
 * 7. Chuyển câu và quay lại giữ nguyên vị trí và đáp án đã chọn.
 * 8. F5 không làm đổi thứ tự câu hỏi hoặc đáp án.
 * 9. Tạo phiên mới sinh thứ tự khác (hỗ trợ injectable/seeded RNG xác định).
 * 10. Phân bố vị trí đáp án đúng đồng đều, không bị lệch bất thường trên tập đủ lớn.
 * 11. Không xuất hiện quy luật vị trí đáp án đúng cố định (A -> B -> C -> D) hoặc chuỗi lặp dài.
 * 12. Màn hình xem lại bài hiển thị đúng vị trí (visualKey) và nội dung đáp án.
 * 13. Giao diện và các nút tương tác không bị lỗi sau refactor.
 */
import {
  QuizEngine,
  shuffleArray,
  shuffleQuestionOptions,
  isOptionOrderDependent,
  createSeededRandom
} from './js/quizEngine.js';
import { store } from './js/store.js';
import { INITIAL_QUIZ_DATA } from './js/data.js';
import { App } from './js/app.js';

console.log('================================================================');
console.log('  BỘ KIỂM THỬ TỰ ĐỘNG: TRỘN ĐỀ, PHÂN BỐ ĐÁP ÁN & GIAO DIỆN     ');
console.log('================================================================\n');

let passedTests = 0;
let failedTests = 0;
const errors = [];

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function runTestCase(id, name, testFn) {
  try {
    testFn();
    passedTests++;
    console.log(`  ✅ [PASS] ${id.padEnd(16)}: ${name}`);
  } catch (err) {
    failedTests++;
    errors.push({ id, name, err: err.message });
    console.error(`  ❌ [FAIL] ${id.padEnd(16)}: ${name}`);
    console.error(`     Chi tiết: ${err.message}`);
  }
}

// -----------------------------------------------------------------------------
// TEST GROUP 1: TRỘN THỨ TỰ CÂU HỎI & FISHER-YATES
// -----------------------------------------------------------------------------
console.log('--- TEST GROUP 1: Trộn thứ tự câu hỏi & Thuật toán Fisher–Yates ---');

runTestCase('SHUF-50', 'Đảo 50 câu không làm mất hoặc trùng câu hỏi, không đổi dữ liệu gốc', () => {
  const dummy50 = Array.from({ length: 50 }, (_, i) => ({
    id: `q-${i + 1}`,
    number: i + 1,
    type: 'single_choice',
    content: `Câu hỏi số ${i + 1}`,
    options: [
      { key: 'A', content: `Nội dung A câu ${i + 1}`, isCorrect: true },
      { key: 'B', content: `Nội dung B câu ${i + 1}`, isCorrect: false },
      { key: 'C', content: `Nội dung C câu ${i + 1}`, isCorrect: false },
      { key: 'D', content: `Nội dung D câu ${i + 1}`, isCorrect: false }
    ],
    correctAnswers: ['A']
  }));
  const snapshot = JSON.stringify(dummy50);

  const rng = createSeededRandom('shuffle-50-seed');
  const shuffled = shuffleArray(dummy50, rng);
  assert(shuffled.length === 50, `Độ dài sau khi trộn phải đúng 50 (thực tế: ${shuffled.length})`);
  assert(JSON.stringify(dummy50) === snapshot, 'Mảng câu hỏi gốc không được bị biến đổi');

  const ids = new Set(shuffled.map(q => q.id));
  assert(ids.size === 50, `Phải có đúng 50 ID phân biệt, không được trùng câu (thực tế: ${ids.size})`);

  dummy50.forEach(q => {
    assert(ids.has(q.id), `Thiếu câu hỏi ${q.id} sau khi trộn`);
  });

  const isIdentical = dummy50.every((q, idx) => q.id === shuffled[idx].id);
  assert(!isIdentical, 'Trật tự 50 câu sau khi trộn không được giống hoàn toàn ban đầu');
});

runTestCase('SHUF-CONTENT', 'Đảo đáp án không làm mất, trùng hoặc thay đổi nội dung đáp án và câu hỏi gốc', () => {
  const sourceEx = store.getExercise('bai-1');
  const sourceSnapshot = JSON.stringify(sourceEx);

  const engine = new QuizEngine({ seed: 2026 });
  const sessionQuestions = engine.startQuiz({
    exerciseId: 'bai-1',
    mode: 'random',
    shuffleQuestions: true,
    shuffleOptions: true
  });
  engine.clearTimer();

  assert(JSON.stringify(store.getExercise('bai-1')) === sourceSnapshot, 'Dữ liệu câu hỏi gốc trong store không được bị thay đổi');

  sessionQuestions.forEach(sq => {
    const origQ = sourceEx.questions.find(oq => oq.id === sq.id);
    assert(Boolean(origQ), `Câu hỏi ${sq.id} phải tồn tại trong đề gốc`);
    assert(sq.content === origQ.content, `Nội dung câu hỏi ${sq.id} không được thay đổi`);

    if (Array.isArray(origQ.options)) {
      assert(sq.options.length === origQ.options.length, `Số lượng đáp án câu ${sq.id} phải giữ nguyên`);
      const origContents = origQ.options.map(o => o.content).sort();
      const shuffledContents = sq.options.map(o => o.content).sort();
      assert(JSON.stringify(origContents) === JSON.stringify(shuffledContents), `Tập hợp nội dung đáp án câu ${sq.id} phải giữ nguyên tuyệt đối`);

      // Verify visualKey sequence is A, B, C, D and no duplicate origKey
      const origKeys = new Set(sq.options.map(o => o.origKey));
      assert(origKeys.size === origQ.options.length, `Không được trùng origKey trong câu ${sq.id}`);
      sq.options.forEach((opt, i) => {
        const expectedVisual = String.fromCharCode(65 + i);
        assert(opt.visualKey === expectedVisual, `visualKey tại vị trí ${i} phải là ${expectedVisual}`);
        assert(!('displayKey' in opt), 'Thuộc tính dư thừa displayKey đã được loại bỏ và chuẩn hóa về visualKey');
      });
    }
  });
});

runTestCase('SHUF-TOGGLE', 'Bật/tắt đảo đáp án hoạt động đúng', () => {
  const engineOff = new QuizEngine({ seed: 42 });
  const questionsOff = engineOff.startQuiz({
    exerciseId: 'bai-1',
    mode: 'all',
    shuffleQuestions: false,
    shuffleOptions: false
  });
  engineOff.clearTimer();

  const baseBai1 = store.getExercise('bai-1').questions;
  assert(questionsOff.length === baseBai1.length, 'Số lượng câu hỏi phải trùng khớp');
  questionsOff.forEach((q, idx) => {
    assert(q.id === baseBai1[idx].id, `Câu ở vị trí ${idx} bị thay đổi khi tắt trộn`);
    if (q.options && baseBai1[idx].options) {
      q.options.forEach((opt, oIdx) => {
        assert(opt.origKey === baseBai1[idx].options[oIdx].key, `Phương án ${oIdx} của câu ${q.id} bị thay đổi khi tắt trộn`);
        assert(opt.visualKey === baseBai1[idx].options[oIdx].key, `visualKey phải khớp key gốc khi tắt trộn`);
        assert(opt.content === baseBai1[idx].options[oIdx].content, `Nội dung phương án phải giữ nguyên thứ tự gốc`);
      });
    }
  });

  const engineOn = new QuizEngine({ seed: 42 });
  const questionsOn = engineOn.startQuiz({
    exerciseId: 'bai-1',
    mode: 'all',
    shuffleQuestions: false,
    shuffleOptions: true
  });
  engineOn.clearTimer();

  const changedOptionOrderCount = questionsOn.filter((q, idx) => {
    if (!Array.isArray(q.options)) return false;
    return q.options.some((opt, oIdx) => opt.origKey !== baseBai1[idx].options[oIdx].key);
  }).length;
  assert(changedOptionOrderCount > 10, 'Khi bật đảo đáp án, thứ tự các phương án phải được xáo trộn');
});

runTestCase('SHUF-NEW-RUN', 'Tạo phiên mới sinh thứ tự khác (và cùng seed sinh thứ tự xác định)', () => {
  const engine1 = new QuizEngine({ seed: 101 });
  const run1 = engine1.startQuiz({ exerciseId: 'bai-1', shuffleQuestions: true, shuffleOptions: true });
  engine1.clearTimer();

  const engine2 = new QuizEngine({ seed: 202 });
  const run2 = engine2.startQuiz({ exerciseId: 'bai-1', shuffleQuestions: true, shuffleOptions: true });
  engine2.clearTimer();

  const engine1Twin = new QuizEngine({ seed: 101 });
  const run1Twin = engine1Twin.startQuiz({ exerciseId: 'bai-1', shuffleQuestions: true, shuffleOptions: true });
  engine1Twin.clearTimer();

  const ids1 = run1.map(q => q.id).join(',');
  const ids2 = run2.map(q => q.id).join(',');
  const ids1Twin = run1Twin.map(q => q.id).join(',');

  assert(ids1 !== ids2, 'Các phiên có seed khác nhau phải tạo ra thứ tự câu hỏi khác nhau');
  assert(ids1 === ids1Twin, 'Cùng một seed phải tạo ra thứ tự xác định giống hệt nhau');
});

// -----------------------------------------------------------------------------
// TEST GROUP 2: TRỘN VỊ TRÍ ĐÁP ÁN, PHÂN BỐ ĐỒNG ĐỀU & BẢO TOÀN CHẤM ĐIỂM
// -----------------------------------------------------------------------------
console.log('\n--- TEST GROUP 2: Trộn vị trí đáp án, phân bố đồng đều & Bảo toàn chấm điểm ---');

runTestCase('OPT-A-TO-D', 'Đáp án đúng chuyển từ A sang D vẫn được chấm chính xác', () => {
  const engine = new QuizEngine();
  const testQuestion = {
    id: 'test-q-a-to-d',
    type: 'single_choice',
    content: 'Tuyên ngôn của Đảng Cộng sản ra đời năm nào?',
    options: [
      { key: 'A', content: '1848', isCorrect: true },
      { key: 'B', content: '1871', isCorrect: false },
      { key: 'C', content: '1917', isCorrect: false },
      { key: 'D', content: '1945', isCorrect: false }
    ],
    correctAnswers: ['A']
  };

  // Shuffled with deterministic RNG () => 0 places original index 0 ('A') at index 3 (visualKey 'D')
  const sessionQuestion = shuffleQuestionOptions(testQuestion, () => 0);
  const optAtD = sessionQuestion.options[3];
  assert(optAtD.visualKey === 'D', `Vị trí cuối phải có visualKey là D (thực tế: ${optAtD.visualKey})`);
  assert(optAtD.origKey === 'A', `Đáp án tại vị trí D phải có origKey là A (thực tế: ${optAtD.origKey})`);
  assert(optAtD.content === '1848', 'Nội dung đáp án tại vị trí D phải là 1848');

  // User clicks option D on UI -> system stores origKey 'A'
  const evalCorrect = engine.evaluateQuestion(sessionQuestion, optAtD.origKey);
  assert(evalCorrect.isCorrect === true, 'Chọn đáp án hiển thị tại D (origKey A) phải được chấm ĐÚNG');
  assert(evalCorrect.score === 1, 'Điểm số phải là 1');
  assert(evalCorrect.correctVisualKey === 'D', `Visual key của đáp án đúng phải là D (thực tế: ${evalCorrect.correctVisualKey})`);
  assert(evalCorrect.userVisualKey === 'D', `Visual key của người dùng phải là D (thực tế: ${evalCorrect.userVisualKey})`);

  // User clicks option A on UI (which holds origKey 'B', content '1871')
  const optAtA = sessionQuestion.options[0];
  assert(optAtA.visualKey === 'A' && optAtA.origKey === 'B', 'Vị trí A hiện tại chứa đáp án gốc B');
  const evalWrong = engine.evaluateQuestion(sessionQuestion, optAtA.origKey);
  assert(evalWrong.isCorrect === false, 'Chọn đáp án sai hiển thị tại A (origKey B) phải được chấm SAI');
  assert(evalWrong.score === 0, 'Điểm số phải là 0');
  assert(evalWrong.userVisualKey === 'A', 'userVisualKey phải ghi nhận là A');
  assert(evalWrong.correctVisualKey === 'D', 'correctVisualKey vẫn phải chỉ đúng vị trí D');
});

runTestCase('OPT-MULTI-SHUF', 'Câu có nhiều đáp án đúng vẫn được chấm chính xác và ánh xạ đúng visualKey', () => {
  const engine = new QuizEngine();
  const multiQ = {
    id: 'multi-test',
    type: 'multiple_choice',
    content: 'Chọn các phát minh tiền đề khoa học tự nhiên của CNXHKH:',
    options: [
      { origKey: 'C', key: 'C', visualKey: 'A', content: 'Thuyết tế bào', isCorrect: true },
      { origKey: 'D', key: 'D', visualKey: 'B', content: 'Thuyết tương đối', isCorrect: false },
      { origKey: 'A', key: 'A', visualKey: 'C', content: 'Thuyết tiến hóa', isCorrect: true },
      { origKey: 'B', key: 'B', visualKey: 'D', content: 'Định luật bảo toàn năng lượng', isCorrect: true }
    ],
    correctAnswers: ['A', 'B', 'C']
  };

  // User chooses origKey A, B, C (displayed at visual positions C, D, A)
  const evalRight = engine.evaluateQuestion(multiQ, ['A', 'B', 'C']);
  assert(evalRight.isCorrect === true, 'Chọn đủ 3 đáp án đúng phải đạt 1 điểm');
  assert(evalRight.score === 1, 'Điểm số phải là 1');
  assert(JSON.stringify(evalRight.correctVisualKeys) === JSON.stringify(['A', 'C', 'D']), `correctVisualKeys phải khớp vị trí hiển thị A, C, D (thực tế: ${evalRight.correctVisualKeys})`);

  // User misses 1 key
  const evalMissed = engine.evaluateQuestion(multiQ, ['A', 'B']);
  assert(evalMissed.isCorrect === false, 'Thiếu 1 đáp án không đạt điểm tối đa');

  // User picks wrong key D
  const evalWrong = engine.evaluateQuestion(multiQ, ['A', 'B', 'D']);
  assert(evalWrong.isCorrect === false, 'Chọn lẫn đáp án sai D phải được chấm sai');
});

runTestCase('OPT-ORDER-DEP', 'Câu phụ thuộc vị trí không bị đảo sai (không false positive / false negative)', () => {
  const dependentSamples = [
    'Tất cả các đáp án trên đều đúng',
    'Cả A và B đều đúng',
    'Ý A và C',
    'Các phương án trên đều sai',
    'Các đáp án phía dưới',
    'Không có đáp án nào đúng ở trên',
    'Cả 3 phương án trên đều đúng',
    'A, B và C đều đúng',
    'Chỉ A và D là đúng',
    'Phương án A đúng, B sai',
    'Tất cả đều đúng'
  ];

  dependentSamples.forEach((sampleText, i) => {
    const q = {
      id: `dep-sample-${i}`,
      type: 'single_choice',
      content: 'Câu hỏi kiểm tra phụ thuộc vị trí:',
      options: [
        { key: 'A', content: 'Phương án 1', isCorrect: false },
        { key: 'B', content: 'Phương án 2', isCorrect: false },
        { key: 'C', content: 'Phương án 3', isCorrect: false },
        { key: 'D', content: sampleText, isCorrect: true }
      ],
      correctAnswers: ['D']
    };
    assert(isOptionOrderDependent(q) === true, `Phải phát hiện mẫu phụ thuộc thứ tự: "${sampleText}"`);

    const processed = shuffleQuestionOptions(q, createSeededRandom(i + 1));
    assert(
      processed.options.map(o => o.origKey).join(',') === 'A,B,C,D',
      `Câu có phương án "${sampleText}" tuyệt đối không được bị đảo vị trí`
    );
  });

  // Check zero false positives on normal academic sentences containing "trên", "dưới", "cả", "tất cả"
  const independentSamples = [
    'Có quan hệ hữu nghị và hợp tác với các nước trên thế giới',
    'Dưới sự lãnh đạo của Đảng Cộng sản',
    'Phát triển giai cấp công nhân cả về số lượng và chất lượng',
    'Cả hai vợ chồng cùng làm chủ gia đình',
    'Liên hiệp công nhân tất cả các dân tộc'
  ];

  independentSamples.forEach((text, i) => {
    const q = {
      id: `indep-sample-${i}`,
      type: 'single_choice',
      content: 'Chọn 1 phương án đúng nhất (A, B, C hoặc D):',
      options: [
        { key: 'A', content: text, isCorrect: true },
        { key: 'B', content: 'Phương án độc lập 2', isCorrect: false },
        { key: 'C', content: 'Phương án độc lập 3', isCorrect: false },
        { key: 'D', content: 'Phương án độc lập 4', isCorrect: false }
      ],
      correctAnswers: ['A']
    };
    assert(isOptionOrderDependent(q) === false, `Không được báo nhầm (false positive) câu độc lập: "${text}"`);
  });
});

runTestCase('OPT-DISTRIBUTION', 'Phân bố vị trí đáp án đúng đồng đều và không có quy luật cố định dễ đoán', () => {
  // Even if all 60 source questions originally had 'A' as the correct answer:
  const biased60 = Array.from({ length: 60 }, (_, i) => ({
    id: `bias-q-${i + 1}`,
    number: i + 1,
    type: 'single_choice',
    content: `Câu hỏi kiểm thử phân bố số ${i + 1}?`,
    options: [
      { key: 'A', content: `Đáp án đúng của câu ${i + 1}`, isCorrect: true },
      { key: 'B', content: `Nhiễu B của câu ${i + 1}`, isCorrect: false },
      { key: 'C', content: `Nhiễu C của câu ${i + 1}`, isCorrect: false },
      { key: 'D', content: `Nhiễu D của câu ${i + 1}`, isCorrect: false }
    ],
    correctAnswers: ['A']
  }));

  const engine = new QuizEngine({ seed: 'distribution-verify-2026' });
  const sessionQs = engine.startQuiz({
    questionsList: biased60,
    mode: 'random',
    shuffleQuestions: true,
    shuffleOptions: true
  });
  engine.clearTimer();

  const counts = { A: 0, B: 0, C: 0, D: 0 };
  const visualSequence = [];
  let maxConsecutiveStreak = 1;
  let currentStreak = 1;

  sessionQs.forEach((q, idx) => {
    const correctOpt = q.options.find(o => o.isCorrect);
    assert(Boolean(correctOpt), `Câu ${q.id} phải có đáp án đúng`);
    assert(correctOpt.origKey === 'A', 'Định danh gốc origKey vẫn phải là A');
    const vKey = correctOpt.visualKey;
    counts[vKey] = (counts[vKey] || 0) + 1;
    visualSequence.push(vKey);

    if (idx > 0) {
      if (vKey === visualSequence[idx - 1]) {
        currentStreak++;
        if (currentStreak > maxConsecutiveStreak) maxConsecutiveStreak = currentStreak;
      } else {
        currentStreak = 1;
      }
    }
  });

  // 1. Distribution must be balanced across 60 questions (expected 15 each; balanced algorithm keeps each between 13 and 17)
  ['A', 'B', 'C', 'D'].forEach(letter => {
    assert(
      counts[letter] >= 13 && counts[letter] <= 17,
      `Phân bố vị trí ${letter} trên 60 câu phải nằm trong [13..17] (thực tế: ${JSON.stringify(counts)})`
    );
  });

  // 2. Streak guard: never 3 or more identical correct positions in a row
  assert(
    maxConsecutiveStreak <= 2,
    `Không được có từ 3 câu liên tiếp trở lên trùng vị trí đáp án đúng (maxStreak thực tế: ${maxConsecutiveStreak})`
  );

  // 3. Anti-pattern check: must not follow a fixed cycle A -> B -> C -> D -> A
  const cyclicTransitions = { A: 'B', B: 'C', C: 'D', D: 'A' };
  let cyclicMatches = 0;
  for (let i = 1; i < visualSequence.length; i++) {
    if (visualSequence[i] === cyclicTransitions[visualSequence[i - 1]]) {
      cyclicMatches++;
    }
  }
  const cyclicRatio = cyclicMatches / (visualSequence.length - 1);
  assert(
    cyclicRatio < 0.5,
    `Không được có quy luật vòng lặp cố định A->B->C->D (tỷ lệ chuyển tiếp tuần hoàn: ${cyclicRatio.toFixed(2)})`
  );
});

runTestCase('OPT-MULTI-SEEDS', 'Kiểm tra tính chính xác, phân bố và câu phụ thuộc thứ tự trên nhiều seed khác nhau', () => {
  const mixedQuestions = Array.from({ length: 48 }, (_, i) => {
    const isOrderDep = i % 6 === 0; // 8 câu phụ thuộc thứ tự ("Tất cả các đáp án trên"), 40 câu đảo được
    return {
      id: `mixed-q-${i + 1}`,
      number: i + 1,
      type: 'single_choice',
      content: `Câu hỏi hỗn hợp số ${i + 1}?`,
      options: isOrderDep
        ? [
            { key: 'A', content: 'Ý thành phần 1', isCorrect: false },
            { key: 'B', content: 'Ý thành phần 2', isCorrect: false },
            { key: 'C', content: 'Ý thành phần 3', isCorrect: false },
            { key: 'D', content: 'Tất cả các đáp án trên đều đúng', isCorrect: true }
          ]
        : [
            { key: 'A', content: `Đáp án đúng gốc A câu ${i + 1}`, isCorrect: true },
            { key: 'B', content: `Đáp án nhiễu B câu ${i + 1}`, isCorrect: false },
            { key: 'C', content: `Đáp án nhiễu C câu ${i + 1}`, isCorrect: false },
            { key: 'D', content: `Đáp án nhiễu D câu ${i + 1}`, isCorrect: false }
          ],
      correctAnswers: [isOrderDep ? 'D' : 'A']
    };
  });

  const seeds = ['seed-alpha', 'seed-beta', 'seed-gamma', 'seed-delta', 'seed-omega', 1001, 2026, 9999];
  for (const seed of seeds) {
    const engine = new QuizEngine({ seed });
    const sessionQs = engine.startQuiz({
      questionsList: mixedQuestions,
      mode: 'random',
      shuffleQuestions: true,
      shuffleOptions: true
    });
    engine.clearTimer();

    const shuffleableCounts = { A: 0, B: 0, C: 0, D: 0 };

    sessionQs.forEach(q => {
      const isDep = isOptionOrderDependent(q);
      const correctOpt = q.options.find(o => o.isCorrect);
      assert(Boolean(correctOpt), `Seed ${seed}: Câu ${q.id} phải có đúng 1 đáp án đúng`);

      if (isDep) {
        // Order-dependent question must preserve A, B, C, D order and D as correct
        assert(
          q.options.map(o => o.origKey).join(',') === 'A,B,C,D',
          `Seed ${seed}: Câu phụ thuộc vị trí ${q.id} không được bị đảo`
        );
        assert(correctOpt.visualKey === 'D' && correctOpt.origKey === 'D', `Seed ${seed}: Đáp án đúng của câu phụ thuộc phải giữ ở D`);
      } else {
        assert(correctOpt.origKey === 'A', `Seed ${seed}: Định danh gốc origKey phải giữ nguyên là A`);
        shuffleableCounts[correctOpt.visualKey]++;
      }

      // Answer using origKey and verify scoring is 100% accurate
      engine.setAnswer(q.id, correctOpt.origKey);
      const evalRes = engine.evaluateQuestion(q, engine.getAnswer(q.id));
      assert(evalRes.isCorrect === true && evalRes.score === 1, `Seed ${seed}: Chấm điểm câu ${q.id} phải chính xác`);
      assert(evalRes.correctVisualKey === correctOpt.visualKey, `Seed ${seed}: correctVisualKey phải khớp vị trí hiển thị`);
    });

    const summary = engine.submitQuiz(false);
    assert(summary.correctCount === 48 && summary.score10 === 10, `Seed ${seed}: Tổng điểm 48 câu phải đạt 10/10`);

    // 40 shuffleable questions should be distributed ~10 per letter (within [8..12]) without being skewed by the 8 fixed-D questions
    ['A', 'B', 'C', 'D'].forEach(letter => {
      assert(
        shuffleableCounts[letter] >= 8 && shuffleableCounts[letter] <= 12,
        `Seed ${seed}: Phân bố 40 câu đảo được ở vị trí ${letter} phải cân bằng trong [8..12], không bị câu cố định làm lệch (thực tế: ${JSON.stringify(shuffleableCounts)})`
      );
    });
  }
});

// -----------------------------------------------------------------------------
// TEST GROUP 3: CÁC DẠNG CÂU HỎI MỚI (FILL_BLANK, MATCHING, TABLE_COMPLETION)
// -----------------------------------------------------------------------------
console.log('\n--- TEST GROUP 3: Các dạng câu hỏi mới ---');

runTestCase('Q-FILL-BLANK', 'Điền từ vào chỗ trống: hoa/thường, khoảng trắng, dấu tiếng Việt & tương đương', () => {
  const engine = new QuizEngine();
  const fbQuestion = {
    id: 'fb-test-1',
    type: 'fill_blank',
    content: 'Chủ nghĩa xã hội khoa học ra đời vào năm ______ do C.Mác và ______ sáng lập.',
    blanks: [
      {
        id: 'blank-1',
        order: 1,
        label: 'Năm ra đời',
        acceptedAnswers: ['1848', 'năm 1848']
      },
      {
        id: 'blank-2',
        order: 2,
        label: 'Đồng sáng lập',
        acceptedAnswers: ['Ph.Ăngghen', 'Ăngghen', 'Friedrich Engels', 'Ph. Ăngghen']
      }
    ]
  };

  const eval1 = engine.evaluateQuestion(fbQuestion, {
    'blank-1': '   1848  ',
    'blank-2': '  PH. ĂNGGHEN '
  });
  assert(eval1.isCorrect === true, 'Chuẩn hóa chữ hoa/thường và khoảng trắng phải pass');
  assert(eval1.score === 1, 'Điểm số đạt tối đa');
  assert(eval1.correctCount === 2, 'Cả 2 chỗ trống đều đúng');

  const eval2 = engine.evaluateQuestion(fbQuestion, {
    'blank-1': 'năm 1848',
    'blank-2': 'Friedrich Engels'
  });
  assert(eval2.isCorrect === true, 'Đáp án tương đương cấu hình sẵn phải được tính đúng');

  const eval3 = engine.evaluateQuestion(fbQuestion, {
    'blank-1': '1848',
    'blank-2': 'V.I. Lênin'
  });
  assert(eval3.isCorrect === false, 'Không đúng toàn bộ thì isCorrect là false');
  assert(eval3.score === 0.5, 'Điểm thành phần 1/2 chỗ trống phải là 0.5');
});

runTestCase('Q-MATCHING', 'Nối cột: trộn độc lập 2 cột, chấm bằng ID cặp ghép & xem đúng/sai', () => {
  const engine = new QuizEngine({ seed: 77 });
  const matchQuestion = {
    id: 'match-test-1',
    type: 'matching',
    content: 'Hãy ghép các nhân vật và sự kiện tương ứng:',
    pairs: [
      { id: 'pair-1', left: 'Karl Marx', right: 'Tác giả bộ Tư bản' },
      { id: 'pair-2', left: 'Friedrich Engels', right: 'Đồng tác giả Tuyên ngôn của Đảng Cộng sản' },
      { id: 'pair-3', left: 'V.I. Lênin', right: 'Lãnh đạo Cách mạng Tháng Mười Nga 1917' }
    ]
  };

  const prep = engine.startQuiz({
    exerciseId: 'custom',
    questionsList: [matchQuestion],
    shuffleQuestions: false,
    shuffleOptions: true
  });
  engine.clearTimer();

  const sessionQ = prep[0];
  assert(Array.isArray(sessionQ.sessionColumnA) && sessionQ.sessionColumnA.length === 3, 'Cột A có đủ 3 mục');
  assert(Array.isArray(sessionQ.sessionColumnB) && sessionQ.sessionColumnB.length === 3, 'Cột B có đủ 3 mục');

  const evalPerfect = engine.evaluateQuestion(sessionQ, {
    'pair-1': 'pair-1',
    'pair-2': 'pair-2',
    'pair-3': 'pair-3'
  });
  assert(evalPerfect.isCorrect === true && evalPerfect.score === 1, 'Ghép đúng cả 3 cặp đạt 1.0 điểm');

  const evalPartial = engine.evaluateQuestion(sessionQ, {
    'pair-1': 'pair-1',
    'pair-2': 'pair-3',
    'pair-3': 'pair-2'
  });
  assert(evalPartial.isCorrect === false && evalPartial.correctCount === 1, 'Ghép sai 2 cặp chỉ có 1 cặp đúng');
});

runTestCase('Q-TABLE', 'Điền bảng: ô chỉ đọc giữ nguyên, chấm từng ô nhập liệu, đáp án tương đương', () => {
  const engine = new QuizEngine();
  const tableQuestion = {
    id: 'tbl-test-1',
    type: 'table_completion',
    content: 'Hoàn thành bảng thông tin về ba phát minh khoa học tự nhiên thế kỷ XIX:',
    headers: ['STT', 'Tên phát minh', 'Tác giả'],
    rows: [
      [
        { text: '1', isInput: false },
        { text: 'Học thuyết tiến hóa', isInput: false },
        { isInput: true, id: 'c-darwin', placeholder: 'Nhập tác giả...', acceptedAnswers: ['S.Đác-uyn', 'Đác-uyn', 'Charles Darwin', 'Darwin'] }
      ],
      [
        { text: '2', isInput: false },
        { isInput: true, id: 'c-te-bao', placeholder: 'Nhập tên học thuyết...', acceptedAnswers: ['Học thuyết tế bào', 'Thuyết tế bào'] },
        { text: 'M.Slai-đen và T.Svan-nơ', isInput: false }
      ]
    ]
  };

  const evalPerfect = engine.evaluateQuestion(tableQuestion, {
    'c-darwin': '  charles darwin ',
    'c-te-bao': 'Thuyết tế bào'
  });
  assert(evalPerfect.isCorrect === true && evalPerfect.score === 1, 'Cả 2 ô nhập liệu đúng đạt 1 điểm');

  const evalPartial = engine.evaluateQuestion(tableQuestion, {
    'c-darwin': 'Darwin',
    'c-te-bao': 'Thuyết nguyên tử'
  });
  assert(evalPartial.isCorrect === false && evalPartial.score === 0.5, 'Đúng 1/2 ô được 0.5 điểm');
});

// -----------------------------------------------------------------------------
// TEST GROUP 4: TRẠNG THÁI LÀM BÀI, ĐIỀU HƯỚNG, F5 RELOAD & GIAO DIỆN XEM LẠI
// -----------------------------------------------------------------------------
console.log('\n--- TEST GROUP 4: Trạng thái phiên làm bài, điều hướng, F5 reload & UI Review ---');

runTestCase('PERSIST-F5', 'Tải lại trang (F5) khôi phục chính xác phiên, thứ tự câu hỏi và thứ tự đáp án', () => {
  store.clearActiveSession();
  const engine1 = new QuizEngine({ seed: 999 });
  engine1.startQuiz({
    exerciseId: 'bai-1',
    mode: 'random',
    shuffleQuestions: true,
    shuffleOptions: true
  });
  engine1.clearTimer();

  const q0 = engine1.questions[0];
  const q1 = engine1.questions[1];
  engine1.setAnswer(q0.id, 'A');
  engine1.setAnswer(q1.id, 'B');
  engine1.toggleFlag(q0.id);

  const savedSession = store.getActiveSession();
  assert(Boolean(savedSession), 'Phải có active session lưu trong storage');

  const engine2 = new QuizEngine();
  const restoreSuccess = engine2.restoreSession(savedSession);
  engine2.clearTimer();

  assert(restoreSuccess === true, 'Khôi phục phiên thành công');
  assert(engine2.questions.length === engine1.questions.length, 'Số lượng câu hỏi khớp hoàn toàn');
  engine1.questions.forEach((q, idx) => {
    assert(engine2.questions[idx].id === q.id, `Thứ tự câu hỏi tại vị trí ${idx} được bảo toàn sau F5`);
    if (Array.isArray(q.options)) {
      const origOrder1 = q.options.map(o => `${o.visualKey}:${o.origKey}`).join(',');
      const origOrder2 = engine2.questions[idx].options.map(o => `${o.visualKey}:${o.origKey}`).join(',');
      assert(origOrder1 === origOrder2, `Thứ tự đáp án của câu ${q.id} được bảo toàn tuyệt đối sau F5`);
    }
  });
  assert(engine2.userAnswers[q0.id] === 'A', 'Đáp án người dùng chọn được giữ nguyên sau reload');
  assert(engine2.isFlagged(q0.id) === true, 'Cờ xem lại được giữ nguyên sau reload');

  store.clearActiveSession();
});

runTestCase('NAV-PRESERVE', 'Chuyển câu, chọn đáp án và quay lại giữ nguyên vị trí đáp án và lựa chọn', () => {
  const engine = new QuizEngine({ seed: 1234 });
  engine.startQuiz({ exerciseId: 'bai-1', mode: 'all', shuffleOptions: true });
  engine.clearTimer();

  const q1 = engine.questions[0];
  const q2 = engine.questions[1];
  const q1OptionsSnapshot = JSON.stringify(q1.options);
  const q2OptionsSnapshot = JSON.stringify(q2.options);

  engine.goToQuestion(0);
  engine.setAnswer(q1.id, 'B');
  assert(JSON.stringify(engine.getCurrentQuestion().options) === q1OptionsSnapshot, 'Chọn đáp án không làm đảo lại đáp án câu 1');

  engine.nextQuestion();
  assert(engine.currentIndex === 1, 'Đang ở câu 2');
  engine.setAnswer(q2.id, 'C');
  assert(JSON.stringify(engine.getCurrentQuestion().options) === q2OptionsSnapshot, 'Chọn đáp án không làm đảo lại đáp án câu 2');

  engine.prevQuestion();
  assert(engine.currentIndex === 0, 'Đã quay lại câu 1');
  assert(engine.getUserAnswer(q1.id) === 'B', 'Đáp án câu 1 vẫn nguyên vẹn sau khi quay lại');
  assert(JSON.stringify(engine.getCurrentQuestion().options) === q1OptionsSnapshot, 'Thứ tự đáp án câu 1 giữ nguyên khi quay lại');

  engine.nextQuestion();
  assert(engine.currentIndex === 1, 'Đã tới lại câu 2');
  assert(engine.getUserAnswer(q2.id) === 'C', 'Đáp án câu 2 vẫn nguyên vẹn');
  assert(JSON.stringify(engine.getCurrentQuestion().options) === q2OptionsSnapshot, 'Thứ tự đáp án câu 2 giữ nguyên');
});

runTestCase('NO-LEAK-BEFORE-CHECK', 'Chưa nhấn kiểm tra thì không lộ đáp án, sau khi kiểm tra khóa sửa đáp án', () => {
  const engine = new QuizEngine({ seed: 555 });
  engine.startQuiz({ exerciseId: 'bai-1', mode: 'all' });
  engine.clearTimer();
  const q = engine.getCurrentQuestion();

  assert(engine.checkCurrentQuestion() === null, 'Chưa chọn đáp án thì không thể bấm kiểm tra');
  engine.setAnswer(q.id, 'A');
  assert(engine.isChecked(q.id) === false, 'Chưa nhấn kiểm tra thì isChecked phải là false');

  const checkResult = engine.checkCurrentQuestion();
  assert(engine.isChecked(q.id) === true, 'Sau khi nhấn kiểm tra thì isChecked là true');
  assert(typeof checkResult.isCorrect === 'boolean', 'Kết quả đánh giá trả về boolean');

  // Trying to change answer after checking must be ignored
  engine.setAnswer(q.id, 'C');
  assert(engine.getUserAnswer(q.id) === 'A', 'Đáp án sau khi đã bấm kiểm tra không được phép thay đổi');
  assert(engine.checkCurrentQuestion() === null, 'Bấm kiểm tra lần 2 trên cùng câu hỏi không thực hiện lại');
});

runTestCase('UI-REVIEW-MAPPING', 'Giao diện làm bài và màn hình xem lại hiển thị khớp vị trí visualKey và nội dung', () => {
  class MockDOMElement {
    constructor(tag = 'div') {
      this.tagName = tag;
      this.children = [];
      this.listeners = {};
      this.style = {};
      this.dataset = {};
      this.className = '';
      this._html = '';
      this.classList = {
        add: (...names) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          names.forEach(n => set.add(n));
          this.className = Array.from(set).join(' ');
        },
        remove: (...names) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          names.forEach(n => set.delete(n));
          this.className = Array.from(set).join(' ');
        },
        toggle: (name, force) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          const shouldHave = force !== undefined ? Boolean(force) : !set.has(name);
          if (shouldHave) set.add(name);
          else set.delete(name);
          this.className = Array.from(set).join(' ');
        },
        contains: (name) => this.className.split(/\s+/).includes(name)
      };
    }
    set innerHTML(val) { this._html = String(val); this.children = []; }
    get innerHTML() { return this._html; }
    set textContent(val) { this._html = String(val); }
    get textContent() { return this._html; }
    appendChild(child) { this.children.push(child); return child; }
    addEventListener(evt, fn) { this.listeners[evt] = fn; }
    click() { if (this.listeners.click) this.listeners.click({ stopPropagation() {} }); }
  }

  const prevDoc = globalThis.document;
  const reviewListEl = new MockDOMElement('div');
  globalThis.document = {
    createElement: (tag) => new MockDOMElement(tag),
    getElementById: (id) => (id === 'review-items-list' ? reviewListEl : new MockDOMElement('div')),
    querySelectorAll: () => []
  };

  try {
    // Question where A ('1848') is correct, shuffled with () => 0 so '1848' moves to visualKey 'D'
    const qSource = {
      id: 'ui-review-q1',
      type: 'single_choice',
      content: 'Tuyên ngôn của Đảng Cộng sản ra đời năm nào?',
      options: [
        { key: 'A', content: 'Năm 1848', isCorrect: true },
        { key: 'B', content: 'Năm 1871', isCorrect: false },
        { key: 'C', content: 'Năm 1917', isCorrect: false },
        { key: 'D', content: 'Năm 1945', isCorrect: false }
      ],
      correctAnswers: ['A']
    };

    const engine = new QuizEngine({ random: () => 0 });
    const app = Object.create(App.prototype);
    app.quizEngine = engine;
    app.quizAnswersContainer = new MockDOMElement('div');

    engine.startQuiz({
      questionsList: [qSource],
      mode: 'all',
      shuffleQuestions: false,
      shuffleOptions: true
    });
    engine.clearTimer();

    const sessionQ = engine.getCurrentQuestion();
    assert(sessionQ.options[3].visualKey === 'D' && sessionQ.options[3].origKey === 'A', 'Đáp án gốc A nằm ở vị trí hiển thị D');

    // Render quiz options and simulate user clicking option D (index 3)
    app.renderQuestionAnswers(sessionQ, {
      questions: engine.questions,
      currentIndex: 0,
      currentQuestion: sessionQ,
      userAnswers: engine.userAnswers,
      flaggedQuestions: [],
      checkedQuestions: [],
      isSubmitted: false,
      instantCheck: true
    });

    const grid = app.quizAnswersContainer.children[0];
    const rowD = grid.children[3];
    assert(rowD.children[0].textContent === 'D', 'Nhãn hiển thị trên giao diện làm bài ở dòng 4 phải là D');
    const cardD = rowD.children[1];
    cardD.click();

    assert(engine.getUserAnswer(sessionQ.id) === 'A', 'Khi chọn dòng D trên giao diện, hệ thống phải lưu đúng origKey là A');

    // Submit and verify review screen HTML
    const summary = engine.submitQuiz(false);
    assert(summary.correctCount === 1 && summary.score10 === 10, 'Chấm điểm sau nộp bài phải chính xác 10/10');

    app.lastResultSummary = summary;
    app.renderResultQuestionsList('all');

    assert(reviewListEl.children.length === 1, 'Màn hình xem lại phải render 1 thẻ câu hỏi');
    const reviewHtml = reviewListEl.children[0].innerHTML;
    assert(reviewHtml.includes('<span class="opt-tag">D.</span>'), 'Màn hình xem lại phải hiển thị nhãn D.');
    assert(reviewHtml.includes('Năm 1848') && reviewHtml.includes('[Bạn chọn]'), 'Màn hình xem lại phải gắn [Bạn chọn] đúng vào phương án Năm 1848 ở vị trí D');
  } finally {
    globalThis.document = prevDoc;
  }
});

runTestCase('UI-INTERACTIONS-REGRESSION', 'Kiểm tra nhập liệu tiếng Việt không mất focus DOM, đồng hồ đếm ngược và chuyển màn hình', () => {
  class MockInputEl {
    constructor(tag = 'div') {
      this.tagName = tag;
      this.children = [];
      this.listeners = {};
      this.style = {};
      this.dataset = {};
      this.className = '';
      this.value = '';
      this._html = '';
      this.classList = {
        add: (...names) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          names.forEach(n => set.add(n));
          this.className = Array.from(set).join(' ');
        },
        remove: (...names) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          names.forEach(n => set.delete(n));
          this.className = Array.from(set).join(' ');
        },
        toggle: (name, force) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          const shouldHave = force !== undefined ? Boolean(force) : !set.has(name);
          if (shouldHave) set.add(name);
          else set.delete(name);
          this.className = Array.from(set).join(' ');
        },
        contains: (name) => this.className.split(/\s+/).includes(name)
      };
    }
    set innerHTML(val) { this._html = String(val); this.children = []; }
    get innerHTML() { return this._html; }
    set textContent(val) { this._html = String(val); }
    get textContent() { return this._html; }
    appendChild(child) { this.children.push(child); return child; }
    addEventListener(evt, fn) { this.listeners[evt] = fn; }
    querySelector(sel) {
      if (!this._queries) this._queries = {};
      return (this._queries[sel] ||= new MockInputEl('input'));
    }
  }

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  globalThis.document = {
    body: new MockInputEl('body'),
    createElement: (tag) => new MockInputEl(tag),
    getElementById: () => new MockInputEl('div'),
    querySelectorAll: () => []
  };
  globalThis.window = { scrollTo() {} };

  try {
    const fbQ = {
      id: 'fb-vn-input',
      type: 'fill_blank',
      content: 'Tác giả bộ Tư bản là ______.',
      blanks: [{ id: 'blank-1', order: 1, label: 'Tác giả', acceptedAnswers: ['C.Mác', 'Các Mác'] }]
    };

    const engine = new QuizEngine();
    const app = Object.create(App.prototype);
    app.quizEngine = engine;
    app.screens = {
      home: new MockInputEl('section'),
      quiz: new MockInputEl('section'),
      result: new MockInputEl('section'),
      admin: new MockInputEl('section')
    };
    app.topSubmitBtn = new MockInputEl('button');
    app.digitalClockEl = new MockInputEl('div');
    app.digitalClockDigits = new MockInputEl('span');
    app.progressTextEl = new MockInputEl('span');
    app.progressFillEl = new MockInputEl('div');
    app.answeredBadgeEl = new MockInputEl('span');
    app.btnCheckInstant = new MockInputEl('button');
    app.paginationBubblesList = new MockInputEl('div');
    app.quizAnswersContainer = new MockInputEl('div');
    app.renderHome = () => {};

    // 1. Check screen switching and countdown timer visibility
    app.switchScreen('quiz');
    assert(app.digitalClockEl.style.display === 'flex', 'Màn hình quiz phải hiển thị đồng hồ đếm ngược');
    assert(app.topSubmitBtn.style.display === 'flex', 'Màn hình quiz phải hiển thị nút Nộp bài');

    app.onTimerTick('01:45', 105);
    assert(app.digitalClockDigits.textContent === '01:45', 'Đồng hồ hiển thị đúng chuỗi thời gian');
    assert(app.digitalClockEl.classList.contains('warning') === true, 'Còn <= 120 giây đồng hồ phải bật trạng thái cảnh báo warning');

    app.onTimerTick('10:00', 600);
    assert(app.digitalClockEl.classList.contains('warning') === false, 'Còn > 120 giây đồng hồ tắt cảnh báo warning');

    // 2. Check Vietnamese text typing does not destroy DOM container
    engine.questions = [fbQ];
    engine.instantCheck = true;
    app.renderQuestionAnswers(fbQ, {
      questions: engine.questions,
      currentIndex: 0,
      currentQuestion: fbQ,
      userAnswers: engine.userAnswers,
      flaggedQuestions: [],
      checkedQuestions: [],
      isSubmitted: false,
      instantCheck: true
    });

    const fbContainerBefore = app.quizAnswersContainer.children[0];
    const fieldEl = fbContainerBefore.children[0];
    const inputEl = fieldEl.querySelector('input');

    // Simulate typing Vietnamese characters via IME sequence: "C", "Cá", "Các Mác"
    for (const stroke of ['C', 'Cá', 'Các', 'Các Mác']) {
      inputEl.listeners.input({ target: { value: stroke } });
    }

    const fbContainerAfter = app.quizAnswersContainer.children[0];
    assert(fbContainerAfter === fbContainerBefore, 'Gõ tiếng Việt không được xóa và dựng lại DOM container đang focus');
    assert(engine.getUserAnswer(fbQ.id)['blank-1'] === 'Các Mác', 'Giá trị tiếng Việt phải được lưu chính xác vào QuizEngine');
    assert(app.btnCheckInstant.disabled === false, 'Sau khi nhập câu trả lời, nút Kiểm tra đáp án phải được kích hoạt');
    assert(engine.evaluateQuestion(fbQ, engine.getUserAnswer(fbQ.id)).isCorrect === true, 'Chấm điểm câu điền khuyết tiếng Việt chính xác');

    app.switchScreen('home');
    assert(app.digitalClockEl.style.display === 'none', 'Về trang chủ phải ẩn đồng hồ đếm ngược');
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

// -----------------------------------------------------------------------------
// TEST GROUP 5: TƯƠNG THÍCH TOÀN BỘ 235 CÂU HỎI HIỆN TẠI
// -----------------------------------------------------------------------------
console.log('\n--- TEST GROUP 5: Tương thích 100% dữ liệu 235 câu hỏi hiện tại ---');

runTestCase('COMPAT-ALL-235', 'Toàn bộ 235 câu hỏi hiện có hoạt động trơn tru với QuizEngine mới', () => {
  let count = 0;
  INITIAL_QUIZ_DATA.forEach(exercise => {
    exercise.questions.forEach(q => {
      count++;
      assert(Boolean(q.id), `Câu thiếu ID trong ${exercise.id}`);
      assert(Boolean(q.type), `Câu ${q.id} thiếu type`);
      assert(Boolean(q.content), `Câu ${q.id} thiếu content`);

      const engine = new QuizEngine();
      const evalEmpty = engine.evaluateQuestion(q, null);
      assert(evalEmpty.isCorrect === false, `Empty eval failed on ${q.id}`);
    });
  });
  assert(count === 235, `Phải kiểm thử đúng 235 câu hỏi (thực tế: ${count})`);
});

runTestCase('SUBJECT-CATALOG', 'Hệ thống phân chia Chủ đề / Môn học và cô lập giao diện riêng cho môn Lịch sử Đảng Cộng sản Việt Nam', () => {
  const subjects = store.getSubjects();
  assert(subjects.length >= 2, `Phải có ít nhất 2 chủ đề / môn học trên giao diện (thực tế: ${subjects.length})`);

  const ptqlyc = subjects.find(s => s.id === 'phan-tich-quan-ly-yeu-cau');
  const lsd = subjects.find(s => s.id === 'lich-su-dang');
  assert(Boolean(ptqlyc), 'Phải có chủ đề Phân tích và quản lý yêu cầu');
  assert(Boolean(lsd), 'Phải có chủ đề Lịch sử Đảng Cộng sản Việt Nam');
  assert(lsd.exerciseCount === 6, `Môn Lịch sử Đảng Cộng sản Việt Nam phải có 6 bài học (thực tế: ${lsd.exerciseCount})`);
  assert(lsd.questionCount === 246, `Môn Lịch sử Đảng Cộng sản Việt Nam phải có đủ 246 câu hỏi từ Bài 1 đến Bài 6 (thực tế: ${lsd.questionCount})`);

  // Test UI Isolation between Lịch sử Đảng and Chủ nghĩa xã hội khoa học / các môn khác
  class MockNode {
    constructor(tag = 'div') {
      this.tagName = tag;
      this.children = [];
      this.listeners = {};
      this.style = {};
      this.dataset = {};
      this.className = '';
      this._html = '';
      this.classList = {
        add: (...names) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          names.forEach(n => set.add(n));
          this.className = Array.from(set).join(' ');
        },
        remove: (...names) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          names.forEach(n => set.delete(n));
          this.className = Array.from(set).join(' ');
        },
        toggle: (name, force) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          const shouldHave = force !== undefined ? Boolean(force) : !set.has(name);
          if (shouldHave) set.add(name);
          else set.delete(name);
          this.className = Array.from(set).join(' ');
        },
        contains: (name) => this.className.split(/\s+/).includes(name)
      };
    }
    set innerHTML(val) { this._html = String(val); this.children = []; }
    get innerHTML() { return this._html; }
    set textContent(val) { this._html = String(val); }
    get textContent() { return this._html; }
    appendChild(child) { this.children.push(child); return child; }
    addEventListener(evt, fn) { this.listeners[evt] = fn; }
    click() { if (this.listeners.click) this.listeners.click({ stopPropagation() {} }); }
  }

  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: (tag) => new MockNode(tag),
    getElementById: () => new MockNode('div'),
    querySelectorAll: () => []
  };

  try {
    const engine = new QuizEngine({ random: () => 0 });
    const app = Object.create(App.prototype);
    app.quizEngine = engine;
    app.screens = { quiz: new MockNode('section') };
    app.quizAnswersContainer = new MockNode('div');

    // 1. Enter "Lịch sử Đảng Cộng sản Việt Nam" -> must render .history-answer-list and attach .history-party-quiz
    store.setCurrentSubject('lich-su-dang');
    const lsdQuestions = engine.startQuiz({
      exerciseId: 'lsd-bai-1',
      mode: 'exam',
      shuffleQuestions: false,
      shuffleOptions: true
    });
    engine.clearTimer();
    assert(lsdQuestions.length === 40, 'Đề Lịch sử Đảng tải đủ 40 câu hỏi');

    const lsdQ0 = engine.getCurrentQuestion();
    app.renderQuestionAnswers(lsdQ0, {
      exercise: engine.exercise,
      questions: engine.questions,
      currentIndex: 0,
      currentQuestion: lsdQ0,
      userAnswers: engine.userAnswers,
      flaggedQuestions: [],
      checkedQuestions: [],
      isSubmitted: false,
      instantCheck: false
    });

    assert(app.screens.quiz.classList.contains('history-party-quiz') === true, 'Màn hình quiz môn Lịch sử Đảng phải được gắn class .history-party-quiz');
    const historyList = app.quizAnswersContainer.children[0];
    assert(historyList && historyList.className.includes('history-answer-list'), 'Phải render .history-answer-list cho môn Lịch sử Đảng');
    assert(historyList.children.length === 4, 'Phải có 4 hàng đáp án A, B, C, D theo chiều dọc');

    // Click option D (where original correct answer 'A' moved due to random: () => 0)
    const rowD = historyList.children[3];
    assert(rowD.children[0].textContent === 'D', 'Ký hiệu bên trái hàng 4 phải là D');
    rowD.children[1].click();
    assert(engine.getUserAnswer(lsdQ0.id) === 'A', 'Chọn hàng D phải lưu đúng origKey là A');
    assert(!rowD.className.includes('eval-'), 'Ở chế độ thi thử (exam), trước khi nộp bài không được lộ đáp án đúng/sai');
    assert(engine.evaluateQuestion(lsdQ0, engine.getUserAnswer(lsdQ0.id)).isCorrect === true, 'Chấm điểm sau khi đảo đáp án trong giao diện Lịch sử Đảng chính xác');

    // 2. Switch back to default subject (Chủ nghĩa xã hội khoa học) -> must remove .history-party-quiz and render default .options-grid-container
    store.setCurrentSubject('cnxh-triet-mac-lenin');
    engine.startQuiz({
      exerciseId: 'bai-1',
      mode: 'all',
      shuffleQuestions: false,
      shuffleOptions: true
    });
    engine.clearTimer();
    const cnxhQ0 = engine.getCurrentQuestion();
    app.renderQuestionAnswers(cnxhQ0, {
      exercise: engine.exercise,
      questions: engine.questions,
      currentIndex: 0,
      currentQuestion: cnxhQ0,
      userAnswers: engine.userAnswers,
      flaggedQuestions: [],
      checkedQuestions: [],
      isSubmitted: false,
      instantCheck: true
    });

    assert(app.screens.quiz.classList.contains('history-party-quiz') === false, 'Khi chuyển sang môn khác, class .history-party-quiz phải được gỡ bỏ hoàn toàn (không rò rỉ CSS)');
    const defaultGrid = app.quizAnswersContainer.children[0];
    assert(defaultGrid && defaultGrid.className.includes('options-grid-container'), 'Môn khác vẫn giữ nguyên giao diện mặc định .options-grid-container');

    // 3. Verify Bài 2 Lịch sử Đảng (lsd-bai-2): 44 questions (30 single_choice, 8 multiple_choice, 1 true_false_group, 5 drag_drop) + dedicated UI
    store.setCurrentSubject('lich-su-dang');
    const lsd2Questions = engine.startQuiz({
      exerciseId: 'lsd-bai-2',
      mode: 'exam',
      shuffleQuestions: false,
      shuffleOptions: true
    });
    engine.clearTimer();
    assert(lsd2Questions.length === 44, `Bài 2 Lịch sử Đảng phải có đủ 44 câu hỏi (thực tế: ${lsd2Questions.length})`);
    assert(lsd2Questions.filter(q => q.type === 'single_choice').length === 30, 'Bài 2 Lịch sử Đảng phải có 30 câu single_choice');
    assert(lsd2Questions.filter(q => q.type === 'multiple_choice').length === 8, 'Bài 2 Lịch sử Đảng phải có 8 câu multiple_choice');
    assert(lsd2Questions.filter(q => q.type === 'true_false_group').length === 1, 'Bài 2 Lịch sử Đảng phải có 1 câu true_false_group');
    assert(lsd2Questions.filter(q => q.type === 'drag_drop').length === 5, 'Bài 2 Lịch sử Đảng phải có 5 câu drag_drop');

    // Check Bài 2 renders with .history-party-quiz
    const lsd2Q0 = engine.getCurrentQuestion();
    app.renderQuestionAnswers(lsd2Q0, {
      exercise: engine.exercise,
      questions: engine.questions,
      currentIndex: 0,
      currentQuestion: lsd2Q0,
      userAnswers: engine.userAnswers,
      flaggedQuestions: [],
      checkedQuestions: [],
      isSubmitted: false,
      instantCheck: false
    });
    assert(app.screens.quiz.classList.contains('history-party-quiz') === true, 'Bài 2 Lịch sử Đảng phải gắn class .history-party-quiz');
    assert(app.quizAnswersContainer.children[0].className.includes('history-answer-list'), 'Bài 2 Lịch sử Đảng phải dùng renderer .history-answer-list');

    // Verify evaluation of all 44 questions in lsd-bai-2 (including Q20 EE0000, Q31-38 multi, Q39 TF, Q40-44 drag_drop)
    lsd2Questions.forEach(q => {
      if (q.type === 'single_choice') {
        assert(engine.evaluateQuestion(q, q.correctAnswers[0]).isCorrect === true, `Đáp án đúng của ${q.id} phải chấm đúng`);
      } else if (q.type === 'multiple_choice') {
        assert(engine.evaluateQuestion(q, [...q.correctAnswers]).isCorrect === true, `Đáp án nhiều lựa chọn của ${q.id} phải chấm đúng`);
      } else if (q.type === 'true_false_group') {
        const tfAns = {};
        q.items.forEach(it => { tfAns[it.order] = it.correctAnswer; });
        assert(engine.evaluateQuestion(q, tfAns).isCorrect === true, `Câu Đúng/Sai ${q.id} phải chấm đúng`);
      } else if (q.type === 'drag_drop') {
        const ddAns = {};
        q.pairs.forEach(p => { ddAns[p.id] = p.correctAnswer; });
        assert(engine.evaluateQuestion(q, ddAns).isCorrect === true, `Câu kéo thả ${q.id} phải chấm đúng`);
      }
    });

    // 4. Verify Bài 3 Lịch sử Đảng (lsd-bai-3): 44 questions (29 single_choice, 7 multiple_choice, 5 true_false_group, 3 drag_drop_columns) + dedicated UI
    store.setCurrentSubject('lich-su-dang');
    const lsd3Questions = engine.startQuiz({
      exerciseId: 'lsd-bai-3',
      mode: 'exam',
      shuffleQuestions: false,
      shuffleOptions: true
    });
    engine.clearTimer();
    assert(lsd3Questions.length === 44, `Bài 3 Lịch sử Đảng phải có đủ 44 câu hỏi (thực tế: ${lsd3Questions.length})`);
    assert(lsd3Questions.filter(q => q.type === 'single_choice').length === 29, 'Bài 3 Lịch sử Đảng phải có 29 câu single_choice');
    assert(lsd3Questions.filter(q => q.type === 'multiple_choice').length === 7, 'Bài 3 Lịch sử Đảng phải có 7 câu multiple_choice');
    assert(lsd3Questions.filter(q => q.type === 'true_false_group').length === 5, 'Bài 3 Lịch sử Đảng phải có 5 câu true_false_group');
    assert(lsd3Questions.filter(q => q.type === 'drag_drop_columns').length === 3, 'Bài 3 Lịch sử Đảng phải có 3 câu drag_drop_columns');

    const lsd3Q0 = engine.getCurrentQuestion();
    app.renderQuestionAnswers(lsd3Q0, {
      exercise: engine.exercise,
      questions: engine.questions,
      currentIndex: 0,
      currentQuestion: lsd3Q0,
      userAnswers: engine.userAnswers,
      flaggedQuestions: [],
      checkedQuestions: [],
      isSubmitted: false,
      instantCheck: false
    });
    assert(app.screens.quiz.classList.contains('history-party-quiz') === true, 'Bài 3 Lịch sử Đảng phải gắn class .history-party-quiz');
    assert(app.quizAnswersContainer.children[0].className.includes('history-answer-list'), 'Bài 3 Lịch sử Đảng phải dùng renderer .history-answer-list');

    lsd3Questions.forEach(q => {
      if (q.type === 'single_choice') {
        assert(engine.evaluateQuestion(q, q.correctAnswers[0]).isCorrect === true, `Đáp án đúng của ${q.id} phải chấm đúng`);
      } else if (q.type === 'multiple_choice') {
        assert(engine.evaluateQuestion(q, [...q.correctAnswers]).isCorrect === true, `Đáp án nhiều lựa chọn của ${q.id} phải chấm đúng`);
      } else if (q.type === 'true_false_group') {
        const tfAns = {};
        q.items.forEach(it => { tfAns[it.order] = it.correctAnswer; });
        assert(engine.evaluateQuestion(q, tfAns).isCorrect === true, `Câu Đúng/Sai ${q.id} phải chấm đúng`);
      } else if (q.type === 'drag_drop_columns') {
        const colAns = {};
        q.columns.forEach(c => { colAns[c.id] = [...c.correctItems]; });
        assert(engine.evaluateQuestion(q, colAns).isCorrect === true, `Câu kéo thả phân loại cột ${q.id} phải chấm đúng`);
      }
    });

    // 5. Verify Bài 4 Lịch sử Đảng (lsd-bai-4): 45 questions (30 single_choice, 7 multiple_choice, 5 true_false_group, 2 drag_drop, 1 drag_drop_columns) + dedicated UI
    store.setCurrentSubject('lich-su-dang');
    const lsd4Questions = engine.startQuiz({
      exerciseId: 'lsd-bai-4',
      mode: 'exam',
      shuffleQuestions: false,
      shuffleOptions: true
    });
    engine.clearTimer();
    assert(lsd4Questions.length === 45, `Bài 4 Lịch sử Đảng phải có đủ 45 câu hỏi (thực tế: ${lsd4Questions.length})`);
    assert(lsd4Questions.filter(q => q.type === 'single_choice').length === 30, 'Bài 4 Lịch sử Đảng phải có 30 câu single_choice');
    assert(lsd4Questions.filter(q => q.type === 'multiple_choice').length === 7, 'Bài 4 Lịch sử Đảng phải có 7 câu multiple_choice');
    assert(lsd4Questions.filter(q => q.type === 'true_false_group').length === 5, 'Bài 4 Lịch sử Đảng phải có 5 câu true_false_group');
    assert(lsd4Questions.filter(q => q.type === 'drag_drop').length === 2, 'Bài 4 Lịch sử Đảng phải có 2 câu drag_drop');
    assert(lsd4Questions.filter(q => q.type === 'drag_drop_columns').length === 1, 'Bài 4 Lịch sử Đảng phải có 1 câu drag_drop_columns');

    const lsd4Q0 = engine.getCurrentQuestion();
    app.renderQuestionAnswers(lsd4Q0, {
      exercise: engine.exercise,
      questions: engine.questions,
      currentIndex: 0,
      currentQuestion: lsd4Q0,
      userAnswers: engine.userAnswers,
      flaggedQuestions: [],
      checkedQuestions: [],
      isSubmitted: false,
      instantCheck: false
    });
    assert(app.screens.quiz.classList.contains('history-party-quiz') === true, 'Bài 4 Lịch sử Đảng phải gắn class .history-party-quiz');
    assert(app.quizAnswersContainer.children[0].className.includes('history-answer-list'), 'Bài 4 Lịch sử Đảng phải dùng renderer .history-answer-list');

    lsd4Questions.forEach(q => {
      if (q.type === 'single_choice') {
        assert(engine.evaluateQuestion(q, q.correctAnswers[0]).isCorrect === true, `Đáp án đúng của ${q.id} phải chấm đúng`);
      } else if (q.type === 'multiple_choice') {
        assert(engine.evaluateQuestion(q, [...q.correctAnswers]).isCorrect === true, `Đáp án nhiều lựa chọn của ${q.id} phải chấm đúng`);
      } else if (q.type === 'true_false_group') {
        const tfAns = {};
        q.items.forEach(it => { tfAns[it.order] = it.correctAnswer; });
        assert(engine.evaluateQuestion(q, tfAns).isCorrect === true, `Câu Đúng/Sai ${q.id} phải chấm đúng`);
      } else if (q.type === 'drag_drop') {
        const ddAns = {};
        q.pairs.forEach(p => { ddAns[p.id] = p.correctAnswer; });
        assert(engine.evaluateQuestion(q, ddAns).isCorrect === true, `Câu kéo thả ${q.id} phải chấm đúng`);
      } else if (q.type === 'drag_drop_columns') {
        const colAns = {};
        q.columns.forEach(c => { colAns[c.id] = [...c.correctItems]; });
        assert(engine.evaluateQuestion(q, colAns).isCorrect === true, `Câu kéo thả phân loại cột ${q.id} phải chấm đúng`);
      }
    });

    // 6. Verify Bài 5 Lịch sử Đảng (lsd-bai-5): 44 questions (29 single_choice, 10 multiple_choice, 2 true_false_group, 2 drag_drop, 1 drag_drop_columns)
    store.setCurrentSubject('lich-su-dang');
    const lsd5Questions = engine.startQuiz({
      exerciseId: 'lsd-bai-5',
      mode: 'exam',
      shuffleQuestions: false,
      shuffleOptions: true
    });
    engine.clearTimer();
    assert(lsd5Questions.length === 44, `Bài 5 Lịch sử Đảng phải có đủ 44 câu hỏi (thực tế: ${lsd5Questions.length})`);
    assert(lsd5Questions.filter(q => q.type === 'single_choice').length === 29, 'Bài 5 Lịch sử Đảng phải có 29 câu single_choice');
    assert(lsd5Questions.filter(q => q.type === 'multiple_choice').length === 10, 'Bài 5 Lịch sử Đảng phải có 10 câu multiple_choice');
    assert(lsd5Questions.filter(q => q.type === 'true_false_group').length === 2, 'Bài 5 Lịch sử Đảng phải có 2 câu true_false_group');
    assert(lsd5Questions.filter(q => q.type === 'drag_drop').length === 2, 'Bài 5 Lịch sử Đảng phải có 2 câu drag_drop');
    assert(lsd5Questions.filter(q => q.type === 'drag_drop_columns').length === 1, 'Bài 5 Lịch sử Đảng phải có 1 câu drag_drop_columns');

    const lsd5Q0 = engine.getCurrentQuestion();
    app.renderQuestionAnswers(lsd5Q0, {
      exercise: engine.exercise,
      questions: engine.questions,
      currentIndex: 0,
      currentQuestion: lsd5Q0,
      userAnswers: engine.userAnswers,
      flaggedQuestions: [],
      checkedQuestions: [],
      isSubmitted: false,
      instantCheck: false
    });
    assert(app.screens.quiz.classList.contains('history-party-quiz') === true, 'Bài 5 Lịch sử Đảng phải gắn class .history-party-quiz');
    assert(app.quizAnswersContainer.children[0].className.includes('history-answer-list'), 'Bài 5 Lịch sử Đảng phải dùng renderer .history-answer-list');

    lsd5Questions.forEach(q => {
      if (q.type === 'single_choice') {
        assert(engine.evaluateQuestion(q, q.correctAnswers[0]).isCorrect === true, `Đáp án đúng của ${q.id} phải chấm đúng`);
      } else if (q.type === 'multiple_choice') {
        assert(engine.evaluateQuestion(q, [...q.correctAnswers]).isCorrect === true, `Đáp án nhiều lựa chọn của ${q.id} phải chấm đúng`);
      } else if (q.type === 'true_false_group') {
        const tfAns = {};
        q.items.forEach(it => { tfAns[it.order] = it.correctAnswer; });
        assert(engine.evaluateQuestion(q, tfAns).isCorrect === true, `Câu Đúng/Sai ${q.id} phải chấm đúng`);
      } else if (q.type === 'drag_drop') {
        const ddAns = {};
        q.pairs.forEach(p => { ddAns[p.id] = p.correctAnswer; });
        assert(engine.evaluateQuestion(q, ddAns).isCorrect === true, `Câu kéo thả ${q.id} phải chấm đúng`);
      } else if (q.type === 'drag_drop_columns') {
        const colAns = {};
        q.columns.forEach(c => { colAns[c.id] = [...c.correctItems]; });
        assert(engine.evaluateQuestion(q, colAns).isCorrect === true, `Câu kéo thả phân loại cột ${q.id} phải chấm đúng`);
      }
    });

    // 7. Verify Bài 6 Lịch sử Đảng (lsd-bai-6): 29 questions (27 single_choice, 2 multiple_choice)
    store.setCurrentSubject('lich-su-dang');
    const lsd6Questions = engine.startQuiz({
      exerciseId: 'lsd-bai-6',
      mode: 'exam',
      shuffleQuestions: false,
      shuffleOptions: true
    });
    engine.clearTimer();
    assert(lsd6Questions.length === 29, `Bài 6 Lịch sử Đảng phải có đủ 29 câu hỏi (thực tế: ${lsd6Questions.length})`);
    assert(lsd6Questions.filter(q => q.type === 'single_choice').length === 27, 'Bài 6 Lịch sử Đảng phải có 27 câu single_choice');
    assert(lsd6Questions.filter(q => q.type === 'multiple_choice').length === 2, 'Bài 6 Lịch sử Đảng phải có 2 câu multiple_choice');

    const lsd6Q0 = engine.getCurrentQuestion();
    app.renderQuestionAnswers(lsd6Q0, {
      exercise: engine.exercise,
      questions: engine.questions,
      currentIndex: 0,
      currentQuestion: lsd6Q0,
      userAnswers: engine.userAnswers,
      flaggedQuestions: [],
      checkedQuestions: [],
      isSubmitted: false,
      instantCheck: false
    });
    assert(app.screens.quiz.classList.contains('history-party-quiz') === true, 'Bài 6 Lịch sử Đảng phải gắn class .history-party-quiz');
    assert(app.quizAnswersContainer.children[0].className.includes('history-answer-list'), 'Bài 6 Lịch sử Đảng phải dùng renderer .history-answer-list');

    lsd6Questions.forEach(q => {
      if (q.type === 'single_choice') {
        assert(engine.evaluateQuestion(q, q.correctAnswers[0]).isCorrect === true, `Đáp án đúng của ${q.id} phải chấm đúng`);
      } else if (q.type === 'multiple_choice') {
        assert(engine.evaluateQuestion(q, [...q.correctAnswers]).isCorrect === true, `Đáp án nhiều lựa chọn của ${q.id} phải chấm đúng`);
      }
    });
  } finally {
    store.setCurrentSubject('cnxh-triet-mac-lenin');
    globalThis.document = prevDoc;
  }
});

runTestCase('PTQLYC-BAI1-FEATURES', 'Chủ đề Phân tích & Quản lý yêu cầu (Bài 1): 28 câu, giao diện cũ, điền Đúng/Sai tiếng Việt có dấu & kéo thả 2 ô theo mẫu', () => {
  const subjects = store.getSubjects();
  const ptqlyc = subjects.find(s => s.id === 'phan-tich-quan-ly-yeu-cau');
  assert(Boolean(ptqlyc), 'Phải có chủ đề phan-tich-quan-ly-yeu-cau');
  assert(ptqlyc.exerciseCount === 1 && ptqlyc.questionCount === 28, `Bài 1 PT&QLYC phải có đủ 28 câu hỏi (thực tế: ${ptqlyc.questionCount})`);

  const ex = store.getExercise('ptqlyc-bai-1', 'phan-tich-quan-ly-yeu-cau');
  assert(Boolean(ex) && ex.questions.length === 28, 'Tải đúng 28 câu của ptqlyc-bai-1');

  const singleQs = ex.questions.filter(q => q.type === 'single_choice');
  const tfTextQs = ex.questions.filter(q => q.type === 'true_false_group' && q.inputMode === 'text');
  const ddGridQs = ex.questions.filter(q => q.type === 'drag_drop' && q.layout === 'grid_slots');
  assert(singleQs.length === 14, `Phải có 14 câu trắc nghiệm 1 đáp án (thực tế: ${singleQs.length})`);
  assert(tfTextQs.length === 8, `Phải có 8 câu Đúng/Sai dạng điền chữ (thực tế: ${tfTextQs.length})`);
  assert(ddGridQs.length === 6, `Phải có 6 câu kéo thả dạng 2 ô lưới theo mẫu (thực tế: ${ddGridQs.length})`);

  class MockEl {
    constructor(tag = 'div') {
      this.tagName = tag;
      this.children = [];
      this.listeners = {};
      this.style = {};
      this.dataset = {};
      this.className = '';
      this._html = '';
      this.classList = {
        add: (...names) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          names.forEach(n => set.add(n));
          this.className = Array.from(set).join(' ');
        },
        remove: (...names) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          names.forEach(n => set.delete(n));
          this.className = Array.from(set).join(' ');
        },
        toggle: (name, force) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          const shouldHave = force !== undefined ? Boolean(force) : !set.has(name);
          if (shouldHave) set.add(name);
          else set.delete(name);
          this.className = Array.from(set).join(' ');
        },
        contains: (name) => this.className.split(/\s+/).includes(name)
      };
    }
    set innerHTML(val) { this._html = String(val); this.children = []; }
    get innerHTML() { return this._html; }
    set textContent(val) { this._html = String(val); }
    get textContent() { return this._html; }
    appendChild(child) { this.children.push(child); return child; }
    addEventListener(evt, fn) { this.listeners[evt] = fn; }
    querySelector(sel) {
      if (!this._q) this._q = {};
      return (this._q[sel] ||= new MockEl('input'));
    }
  }

  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: (tag) => new MockEl(tag),
    getElementById: () => new MockEl('div'),
    querySelectorAll: () => []
  };

  try {
    store.setCurrentSubject('phan-tich-quan-ly-yeu-cau');
    const engine = new QuizEngine({ seed: 2026 });
    engine.startQuiz({
      exerciseId: 'ptqlyc-bai-1',
      mode: 'all',
      shuffleQuestions: false,
      shuffleOptions: true
    });
    engine.clearTimer();

    const app = Object.create(App.prototype);
    app.quizEngine = engine;
    app.screens = { quiz: new MockEl('section') };
    app.quizAnswersContainer = new MockEl('div');
    app.progressTextEl = new MockEl('span');
    app.progressFillEl = new MockEl('div');
    app.answeredBadgeEl = new MockEl('span');
    app.btnCheckInstant = new MockEl('button');
    app.paginationBubblesList = new MockEl('div');

    // 1. Single choice uses OLD default UI (.options-grid-container), NOT .history-party-quiz
    const qSingle = engine.questions[0];
    app.renderQuestionAnswers(qSingle, {
      exercise: engine.exercise,
      questions: engine.questions,
      currentIndex: 0,
      currentQuestion: qSingle,
      userAnswers: engine.userAnswers,
      flaggedQuestions: [],
      checkedQuestions: [],
      isSubmitted: false,
      instantCheck: true
    });
    assert(app.screens.quiz.classList.contains('history-party-quiz') === false, 'Chủ đề Phân tích & QLYC không được gắn class .history-party-quiz');
    assert(app.quizAnswersContainer.children[0].className.includes('options-grid-container'), 'Câu trắc nghiệm PT&QLYC dùng giao diện cũ .options-grid-container');

    // 2. True/False uses text input mode requiring Vietnamese diacritics
    const qTF = engine.questions.find(q => q.type === 'true_false_group');
    assert(qTF && qTF.inputMode === 'text', 'Câu Đúng/Sai PT&QLYC phải có inputMode = text');
    app.renderQuestionAnswers(qTF, {
      exercise: engine.exercise,
      questions: engine.questions,
      currentIndex: 14,
      currentQuestion: qTF,
      userAnswers: engine.userAnswers,
      flaggedQuestions: [],
      checkedQuestions: [],
      isSubmitted: false,
      instantCheck: true
    });

    const tfContainerBefore = app.quizAnswersContainer.children[0];
    assert(tfContainerBefore.className.includes('tf-text-mode'), 'Câu Đúng/Sai PT&QLYC render dạng nhập chữ .tf-text-mode');
    assert(tfContainerBefore.children[0].innerHTML.includes('tf-text-input'), 'Mỗi phát biểu có ô nhập văn bản .tf-text-input thay vì nút bấm');
    assert(!tfContainerBefore.children[0].innerHTML.includes('btn-tf-true'), 'Không hiển thị nút bấm Đúng/Sai ở chế độ điền chữ');

    // Simulate Vietnamese typing without losing DOM focus
    const firstInput = tfContainerBefore.children[0].querySelector('.tf-text-input');
    firstInput.listeners.input({ target: { value: 'Đúng' } });
    assert(app.quizAnswersContainer.children[0] === tfContainerBefore, 'Gõ tiếng Việt trong câu Đúng/Sai không được dựng lại DOM');

    // Test grading: accented "đúng"/"Đúng"/"Sai" pass, unaccented "Dung" MUST fail!
    const exactAccented = {};
    const missingDiacritics = {};
    qTF.items.forEach(it => {
      exactAccented[it.order] = it.correctAnswer === 'Đúng' ? '  đúng ' : 'sai';
      missingDiacritics[it.order] = it.correctAnswer === 'Đúng' ? 'Dung' : 'Sai';
    });
    const evalGood = engine.evaluateQuestion(qTF, exactAccented);
    assert(evalGood.isCorrect === true && evalGood.score === 1, 'Điền đúng chữ Đúng/Sai có dấu tiếng Việt (không phân biệt hoa/thường) phải đạt 1 điểm');

    const evalNoAccent = engine.evaluateQuestion(qTF, missingDiacritics);
    assert(evalNoAccent.isCorrect === false, 'Điền "Dung" không có dấu tiếng Việt phải bị chấm sai');

    // 3. Drag & Drop uses grid_slots layout matching uploaded photo
    const qDD = engine.questions.find(q => q.type === 'drag_drop');
    assert(qDD && qDD.layout === 'grid_slots', 'Câu kéo thả PT&QLYC phải dùng layout = grid_slots');
    app.renderQuestionAnswers(qDD, {
      exercise: engine.exercise,
      questions: engine.questions,
      currentIndex: 22,
      currentQuestion: qDD,
      userAnswers: engine.userAnswers,
      flaggedQuestions: [],
      checkedQuestions: [],
      isSubmitted: false,
      instantCheck: true
    });
    const ddMount = app.quizAnswersContainer.children[0];
    const gridWrapper = ddMount.children[0];
    assert(gridWrapper && gridWrapper.className.includes('dd-grid-slots-wrapper'), 'Câu kéo thả PT&QLYC render layout .dd-grid-slots-wrapper theo mẫu ảnh');

    const ddAns = {};
    qDD.pairs.forEach(p => { ddAns[p.id] = p.correctAnswer; });
    assert(engine.evaluateQuestion(qDD, ddAns).isCorrect === true, 'Chấm điểm câu kéo thả grid_slots chính xác');
  } finally {
    store.setCurrentSubject('cnxh-triet-mac-lenin');
    globalThis.document = prevDoc;
  }
});

// -----------------------------------------------------------------------------
// TỔNG KẾT
// -----------------------------------------------------------------------------
console.log('\n================================================================');
console.log('                 TỔNG KẾT KIỂM THỬ NÂNG CẤP                    ');
console.log('================================================================');
console.log(`- Tổng số ca kiểm thử:  ${passedTests + failedTests}`);
console.log(`- Ca kiểm thử PASS:     ${passedTests}`);
console.log(`- Ca kiểm thử FAIL:     ${failedTests}`);
console.log(`- Tỷ lệ thành công:     ${Math.round((passedTests / (passedTests + failedTests)) * 100)}%`);

if (failedTests > 0) {
  console.error('\n❌ Có bài kiểm thử thất bại! Vui lòng kiểm tra lại mã nguồn.');
  process.exit(1);
} else {
  console.log(`\n🎉 TẤT CẢ ${passedTests}/${passedTests} CA KIỂM THỬ NÂNG CẤP ĐÃ ĐẠT PASS 100%!`);
  console.log('================================================================\n');
  process.exit(0);
}
