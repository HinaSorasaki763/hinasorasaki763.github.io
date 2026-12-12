(function (root) {
  const demo = {
    id: "wildlife", title: "野外觀察挑戰", seconds: 20,
    questions: [
      {
        prompt: "照片裡的動物是哪一種？", image: "./fox.jpg",
        options: ["灰狼", "赤狐", "浣熊", "郊狼"], correct: 1,
      },
      {
        prompt: "照片中，牠背部的毛接近哪種顏色？", image: "./fox.jpg",
        options: ["深藍色", "銀灰色", "橘棕色", "白色"], correct: 2,
      },
      {
        prompt: "牠正站在哪種地面上？", image: "./fox.jpg",
        options: ["積雪", "沙灘", "石板路", "泥沼"], correct: 0,
      },
    ],
  };
  const markers = ["A", "B", "C", "D"];
  function createLayout(quiz) {
    function shuffle(values) {
      for (let index = values.length - 1; index > 0; index--) {
        const other = Math.floor(Math.random() * (index + 1));
        [values[index], values[other]] = [values[other], values[index]];
      }
      return values;
    }
    return shuffle(quiz.questions.map((_, question) => ({ question, options: shuffle([0, 1, 2, 3]) })));
  }
  function orderedQuestion(quiz, layout, position) {
    if (!layout) return quiz.questions[position];
    const order = layout[position];
    if (!order) return undefined;
    const question = quiz.questions[order.question];
    return { ...question, options: order.options.map(index => question.options[index]), correct: order.options.indexOf(question.correct) };
  }
  function grade(quiz, answers) {
    return answers.reduce((total, answer, index) =>
      total + Number(answer === quiz.questions[index].correct), 0);
  }
  function summarize(quiz, entries) {
    const ordered = [...entries].sort((a, b) => b.score - a.score || a.ms - b.ms);
    const distribution = quiz.questions.map(() => [0, 0, 0, 0, 0]);
    for (const row of entries) {
      row.answers.forEach((answer, index) => distribution[index][answer === null ? 4 : answer]++);
    }
    return {
      count: entries.length,
      leaders: ordered.slice(0, 30).map(({ nickname, score, ms }) => ({ nickname, score, ms })),
      distribution,
    };
  }
  const data = { demo, markers, grade, summarize, createLayout, orderedQuestion };
  if (typeof module === "object" && module.exports) module.exports = data;
  root.quizData = data;
})(globalThis);
