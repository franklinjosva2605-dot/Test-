import { useState, useEffect, useCallback } from "react";

const TOPICS = {
  "Python DSA": ["Arrays & Lists", "Stacks & Queues", "Linked Lists", "Trees & Graphs", "Sorting Algorithms", "Searching Algorithms", "Dynamic Programming", "Recursion", "Hash Maps", "Heaps"],
  "Cloud Computing": ["AWS Basics", "Azure Fundamentals", "Serverless Architecture", "Containers & Docker", "Kubernetes", "Cloud Storage", "Load Balancing", "CI/CD Pipelines", "Microservices", "Cloud Security"],
  "Data Science": ["NumPy & Pandas", "Data Cleaning", "EDA", "Statistics & Probability", "ML Fundamentals", "Model Evaluation", "Feature Engineering", "Matplotlib & Seaborn", "Scikit-learn", "Big Data Basics"],
  "Custom": []
};

const DIFFICULTY_COLORS = { Easy: "#22c55e", Medium: "#f59e0b", Hard: "#ef4444" };
const TOPIC_COLORS = { "Python DSA": "#818cf8", "Cloud Computing": "#38bdf8", "Data Science": "#fb923c", "Custom": "#a78bfa" };

const CODE_FONT = "'JetBrains Mono', 'Fira Code', 'Courier New', monospace";

function TerminalText({ text, speed = 18 }) {
  const [displayed, setDisplayed] = useState("");
  useEffect(() => {
    setDisplayed("");
    let i = 0;
    const interval = setInterval(() => {
      if (i < text.length) { setDisplayed(text.slice(0, i + 1)); i++; }
      else clearInterval(interval);
    }, speed);
    return () => clearInterval(interval);
  }, [text, speed]);
  return <span>{displayed}<span style={{ animation: "blink 1s step-end infinite", color: "#818cf8" }}>█</span></span>;
}

function ScoreRing({ score, total }) {
  const pct = total === 0 ? 0 : Math.round((score / total) * 100);
  const color = pct >= 80 ? "#22c55e" : pct >= 50 ? "#f59e0b" : "#ef4444";
  const r = 28, circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;
  return (
    <div style={{ position: "relative", width: 72, height: 72 }}>
      <svg width="72" height="72" style={{ transform: "rotate(-90deg)" }}>
        <circle cx="36" cy="36" r={r} fill="none" stroke="#1e2035" strokeWidth="6" />
        <circle cx="36" cy="36" r={r} fill="none" stroke={color} strokeWidth="6"
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
          style={{ transition: "stroke-dasharray 0.6s ease" }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: 16, fontWeight: 700, color, fontFamily: CODE_FONT }}>{pct}%</span>
      </div>
    </div>
  );
}

function TopicBadge({ topic, selected, onClick }) {
  const color = TOPIC_COLORS[topic] || "#818cf8";
  return (
    <button onClick={onClick} style={{
      background: selected ? color + "22" : "transparent",
      border: `1px solid ${selected ? color : "#2a2d4a"}`,
      color: selected ? color : "#6b7280",
      padding: "6px 14px", borderRadius: 6, cursor: "pointer",
      fontFamily: CODE_FONT, fontSize: 12, fontWeight: selected ? 700 : 400,
      transition: "all 0.15s", letterSpacing: 0.3
    }}>{topic}</button>
  );
}

function SubtopicChip({ label, selected, onClick, color }) {
  return (
    <button onClick={onClick} style={{
      background: selected ? color + "18" : "#0f1020",
      border: `1px solid ${selected ? color : "#1e2035"}`,
      color: selected ? color : "#4b5280",
      padding: "4px 10px", borderRadius: 4, cursor: "pointer",
      fontFamily: CODE_FONT, fontSize: 11, transition: "all 0.12s"
    }}>{label}</button>
  );
}

export default function QuizTrainer() {
  const [screen, setScreen] = useState("home"); // home | config | quiz | result
  const [selectedTopics, setSelectedTopics] = useState(["Python DSA"]);
  const [selectedSubtopics, setSelectedSubtopics] = useState([]);
  const [difficulty, setDifficulty] = useState("Auto");
  const [customTopic, setCustomTopic] = useState("");
  const [question, setQuestion] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(null);
  const [filled, setFilled] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [score, setScore] = useState({ correct: 0, total: 0, streak: 0, bestStreak: 0 });
  const [history, setHistory] = useState([]);
  const [currentDiff, setCurrentDiff] = useState("Easy");
  const [topicStats, setTopicStats] = useState({});
  const [error, setError] = useState("");

  const adaptDifficulty = useCallback((wasCorrect, current) => {
    if (difficulty !== "Auto") return difficulty;
    const levels = ["Easy", "Medium", "Hard"];
    const idx = levels.indexOf(current);
    if (wasCorrect && idx < 2) return levels[idx + 1];
    if (!wasCorrect && idx > 0) return levels[idx - 1];
    return current;
  }, [difficulty]);

  const buildPrompt = () => {
    const topicList = selectedSubtopics.length > 0
      ? selectedSubtopics.join(", ")
      : selectedTopics.join(", ");
    const customNote = customTopic ? ` Also include: ${customTopic}.` : "";
    const diff = difficulty === "Auto" ? currentDiff : difficulty;
    const typeInstruction = `Randomly choose ONE question type from: MCQ (4 options), code_output (show a Python code snippet, ask what it prints), or fill_blank (sentence with ___ to fill).`;

    return `You are a quiz engine for a CS student studying: ${topicList}.${customNote}

Generate a ${diff} difficulty question. ${typeInstruction}

Return ONLY valid JSON with this exact structure (no markdown, no explanation):
{
  "type": "mcq" | "code_output" | "fill_blank",
  "topic": "topic name",
  "subtopic": "specific subtopic",
  "difficulty": "${diff}",
  "question": "the question text",
  "code": "optional: python code block if type is code_output, else null",
  "options": ["A", "B", "C", "D"] or null if fill_blank,
  "answer": "correct answer string (for mcq: the full option text, for others: the answer)",
  "explanation": "2-3 sentence explanation of why this is correct"
}`;
  };

  const fetchQuestion = async () => {
    setLoading(true);
    setSelected(null);
    setFilled("");
    setRevealed(false);
    setError("");
    setQuestion(null);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-6",
          max_tokens: 1000,
          messages: [{ role: "user", content: buildPrompt() }]
        })
      });
      const data = await res.json();
      const raw = data.content?.[0]?.text || "";
      const clean = raw.replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(clean);
      setQuestion(parsed);
      setCurrentDiff(parsed.difficulty || currentDiff);
    } catch (e) {
      setError("Failed to load question. Check connection and try again.");
    }
    setLoading(false);
  };

  const handleAnswer = (ans) => {
    if (revealed) return;
    const isCorrect = ans.trim().toLowerCase() === question.answer.trim().toLowerCase();
    setRevealed(true);
    if (question.type === "mcq") setSelected(ans);
    else setFilled(ans);

    const newStreak = isCorrect ? score.streak + 1 : 0;
    const newScore = {
      correct: score.correct + (isCorrect ? 1 : 0),
      total: score.total + 1,
      streak: newStreak,
      bestStreak: Math.max(score.bestStreak, newStreak)
    };
    setScore(newScore);
    setHistory(h => [...h, { question: question.question, correct: isCorrect, topic: question.topic, difficulty: question.difficulty }]);
    setTopicStats(ts => ({
      ...ts,
      [question.topic]: {
        correct: (ts[question.topic]?.correct || 0) + (isCorrect ? 1 : 0),
        total: (ts[question.topic]?.total || 0) + 1
      }
    }));
    setCurrentDiff(adaptDifficulty(isCorrect, question.difficulty));
  };

  const toggleTopic = (t) => {
    setSelectedTopics(prev => prev.includes(t) ? (prev.length > 1 ? prev.filter(x => x !== t) : prev) : [...prev, t]);
    setSelectedSubtopics([]);
  };

  const toggleSubtopic = (s) => setSelectedSubtopics(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s]);

  const allSubtopics = selectedTopics.flatMap(t => TOPICS[t] || []);

  const startQuiz = () => { setScreen("quiz"); fetchQuestion(); };

  const pct = score.total === 0 ? 0 : Math.round((score.correct / score.total) * 100);

  // ── STYLES ───────────────────────────────────────────────────────────────
  const base = {
    minHeight: "100vh", background: "#080b18",
    color: "#c9d1e8", fontFamily: CODE_FONT,
    display: "flex", flexDirection: "column", alignItems: "center",
    padding: "0 16px 40px"
  };

  // ── HOME ─────────────────────────────────────────────────────────────────
  if (screen === "home") return (
    <div style={base}>
      <style>{`
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }
        @keyframes fadeIn { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:translateY(0)} }
        @keyframes pulse { 0%,100%{box-shadow:0 0 0 0 #818cf840} 50%{box-shadow:0 0 0 8px #818cf800} }
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: #0f1020; }
        ::-webkit-scrollbar-thumb { background: #2a2d4a; border-radius: 2px; }
      `}</style>

      <div style={{ width: "100%", maxWidth: 640, animation: "fadeIn 0.5s ease" }}>
        <div style={{ textAlign: "center", padding: "56px 0 40px" }}>
          <div style={{ fontFamily: CODE_FONT, fontSize: 11, color: "#4b5280", letterSpacing: 4, marginBottom: 16 }}>
            // CS QUIZ ENGINE v2.0
          </div>
          <h1 style={{ fontSize: 36, fontWeight: 800, margin: 0, lineHeight: 1.15, letterSpacing: -1 }}>
            <span style={{ color: "#818cf8" }}>ghost</span>
            <span style={{ color: "#c9d1e8" }}>Learn</span>
          </h1>
          <p style={{ color: "#4b5280", fontSize: 13, marginTop: 12, fontFamily: CODE_FONT }}>
            AI-powered quiz trainer · DSA · Cloud · Data Science
          </p>
        </div>

        <div style={{ background: "#0d1025", border: "1px solid #1e2035", borderRadius: 12, padding: 28 }}>
          <div style={{ fontSize: 11, color: "#4b5280", letterSpacing: 2, marginBottom: 16 }}>SELECT TOPICS</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
            {Object.keys(TOPICS).map(t => (
              <TopicBadge key={t} topic={t} selected={selectedTopics.includes(t)} onClick={() => toggleTopic(t)} />
            ))}
          </div>

          {allSubtopics.length > 0 && (
            <>
              <div style={{ fontSize: 11, color: "#4b5280", letterSpacing: 2, marginBottom: 10 }}>SUBTOPICS (optional)</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 20 }}>
                {allSubtopics.map(s => (
                  <SubtopicChip key={s} label={s} selected={selectedSubtopics.includes(s)}
                    onClick={() => toggleSubtopic(s)}
                    color={TOPIC_COLORS[selectedTopics.find(t => TOPICS[t]?.includes(s))] || "#818cf8"} />
                ))}
              </div>
            </>
          )}

          <div style={{ fontSize: 11, color: "#4b5280", letterSpacing: 2, marginBottom: 10 }}>CUSTOM TOPIC</div>
          <input
            value={customTopic}
            onChange={e => setCustomTopic(e.target.value)}
            placeholder="e.g. LangChain agents, RAG pipelines..."
            style={{
              width: "100%", background: "#080b18", border: "1px solid #1e2035",
              borderRadius: 6, padding: "10px 14px", color: "#c9d1e8",
              fontFamily: CODE_FONT, fontSize: 12, marginBottom: 20, outline: "none"
            }} />

          <div style={{ fontSize: 11, color: "#4b5280", letterSpacing: 2, marginBottom: 10 }}>DIFFICULTY</div>
          <div style={{ display: "flex", gap: 8, marginBottom: 28 }}>
            {["Auto", "Easy", "Medium", "Hard"].map(d => (
              <button key={d} onClick={() => setDifficulty(d)} style={{
                flex: 1, padding: "8px 0", borderRadius: 6, cursor: "pointer",
                fontFamily: CODE_FONT, fontSize: 12, fontWeight: difficulty === d ? 700 : 400,
                background: difficulty === d ? (d === "Auto" ? "#818cf822" : DIFFICULTY_COLORS[d] + "22") : "#080b18",
                border: `1px solid ${difficulty === d ? (d === "Auto" ? "#818cf8" : DIFFICULTY_COLORS[d]) : "#1e2035"}`,
                color: difficulty === d ? (d === "Auto" ? "#818cf8" : DIFFICULTY_COLORS[d]) : "#4b5280",
                transition: "all 0.15s"
              }}>{d}</button>
            ))}
          </div>

          <button onClick={startQuiz} style={{
            width: "100%", padding: "14px 0", borderRadius: 8, cursor: "pointer",
            background: "linear-gradient(135deg, #818cf8, #6366f1)",
            border: "none", color: "#fff", fontFamily: CODE_FONT,
            fontSize: 14, fontWeight: 700, letterSpacing: 1,
            animation: "pulse 2s infinite", transition: "opacity 0.15s"
          }}>
            START QUIZ →
          </button>
        </div>
      </div>
    </div>
  );

  // ── QUIZ ─────────────────────────────────────────────────────────────────
  if (screen === "quiz") return (
    <div style={base}>
      <style>{`
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }
        @keyframes fadeIn { from{opacity:0;transform:translateY(8px)} to{opacity:1;transform:translateY(0)} }
        @keyframes shake { 0%,100%{transform:translateX(0)} 25%{transform:translateX(-6px)} 75%{transform:translateX(6px)} }
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: #0f1020; }
        ::-webkit-scrollbar-thumb { background: #2a2d4a; border-radius: 2px; }
      `}</style>

      <div style={{ width: "100%", maxWidth: 680 }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 0 24px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <span style={{ fontFamily: CODE_FONT, fontSize: 14, fontWeight: 800, color: "#818cf8" }}>ghost<span style={{ color: "#c9d1e8" }}>Learn</span></span>
            {score.streak >= 3 && (
              <span style={{ background: "#f59e0b22", border: "1px solid #f59e0b", color: "#f59e0b", padding: "2px 8px", borderRadius: 4, fontSize: 10, fontFamily: CODE_FONT }}>
                🔥 {score.streak} streak
              </span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <span style={{ fontSize: 11, color: "#4b5280", fontFamily: CODE_FONT }}>{score.correct}/{score.total} correct</span>
            <ScoreRing score={score.correct} total={score.total} />
            <button onClick={() => setScreen("home")} style={{
              background: "transparent", border: "1px solid #1e2035", color: "#4b5280",
              padding: "6px 12px", borderRadius: 6, cursor: "pointer", fontFamily: CODE_FONT, fontSize: 11
            }}>EXIT</button>
          </div>
        </div>

        {/* Question Card */}
        <div style={{ background: "#0d1025", border: "1px solid #1e2035", borderRadius: 12, padding: 28, animation: "fadeIn 0.3s ease" }}>
          {loading && (
            <div style={{ textAlign: "center", padding: "48px 0" }}>
              <div style={{ fontSize: 11, color: "#818cf8", fontFamily: CODE_FONT, letterSpacing: 2 }}>
                <TerminalText text="// Generating question..." speed={30} />
              </div>
            </div>
          )}

          {error && (
            <div style={{ textAlign: "center", padding: "32px 0" }}>
              <div style={{ color: "#ef4444", fontSize: 12, marginBottom: 16 }}>{error}</div>
              <button onClick={fetchQuestion} style={{
                background: "#ef444422", border: "1px solid #ef4444", color: "#ef4444",
                padding: "8px 20px", borderRadius: 6, cursor: "pointer", fontFamily: CODE_FONT, fontSize: 12
              }}>Retry</button>
            </div>
          )}

          {question && !loading && (
            <>
              {/* Meta */}
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 20 }}>
                <span style={{
                  background: (TOPIC_COLORS[question.topic] || "#818cf8") + "18",
                  border: `1px solid ${TOPIC_COLORS[question.topic] || "#818cf8"}`,
                  color: TOPIC_COLORS[question.topic] || "#818cf8",
                  padding: "2px 8px", borderRadius: 4, fontSize: 10, fontFamily: CODE_FONT
                }}>{question.topic}</span>
                <span style={{
                  background: DIFFICULTY_COLORS[question.difficulty] + "18",
                  border: `1px solid ${DIFFICULTY_COLORS[question.difficulty]}`,
                  color: DIFFICULTY_COLORS[question.difficulty],
                  padding: "2px 8px", borderRadius: 4, fontSize: 10, fontFamily: CODE_FONT
                }}>{question.difficulty}</span>
                <span style={{ fontSize: 10, color: "#4b5280", fontFamily: CODE_FONT, marginLeft: "auto" }}>
                  {question.type === "mcq" ? "MCQ" : question.type === "code_output" ? "CODE OUTPUT" : "FILL BLANK"}
                </span>
              </div>

              {/* Question */}
              <div style={{ fontSize: 15, color: "#c9d1e8", lineHeight: 1.7, marginBottom: 20, fontFamily: CODE_FONT }}>
                {question.question}
              </div>

              {/* Code block */}
              {question.code && (
                <div style={{
                  background: "#080b18", border: "1px solid #1e2035", borderRadius: 8,
                  padding: 16, marginBottom: 20, overflowX: "auto"
                }}>
                  <div style={{ fontSize: 10, color: "#4b5280", marginBottom: 8, letterSpacing: 2 }}>// python</div>
                  <pre style={{ margin: 0, fontSize: 13, color: "#a5b4fc", fontFamily: CODE_FONT, lineHeight: 1.6 }}>
                    {question.code}
                  </pre>
                </div>
              )}

              {/* MCQ Options */}
              {question.type === "mcq" && question.options && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {question.options.map((opt, i) => {
                    const isCorrect = opt === question.answer;
                    const isSelected = opt === selected;
                    let bg = "#080b18", border = "#1e2035", color = "#c9d1e8";
                    if (revealed) {
                      if (isCorrect) { bg = "#22c55e18"; border = "#22c55e"; color = "#22c55e"; }
                      else if (isSelected && !isCorrect) { bg = "#ef444418"; border = "#ef4444"; color = "#ef4444"; }
                    } else if (isSelected) { bg = "#818cf818"; border = "#818cf8"; color = "#818cf8"; }
                    return (
                      <button key={i} onClick={() => !revealed && handleAnswer(opt)} style={{
                        background: bg, border: `1px solid ${border}`, color,
                        padding: "12px 16px", borderRadius: 8, cursor: revealed ? "default" : "pointer",
                        fontFamily: CODE_FONT, fontSize: 13, textAlign: "left",
                        transition: "all 0.15s", display: "flex", alignItems: "center", gap: 10
                      }}>
                        <span style={{ color: "#4b5280", fontSize: 11 }}>{String.fromCharCode(65 + i)}.</span>
                        {opt}
                        {revealed && isCorrect && <span style={{ marginLeft: "auto" }}>✓</span>}
                        {revealed && isSelected && !isCorrect && <span style={{ marginLeft: "auto" }}>✗</span>}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Fill blank */}
              {question.type === "fill_blank" && (
                <div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      value={filled}
                      onChange={e => !revealed && setFilled(e.target.value)}
                      onKeyDown={e => e.key === "Enter" && filled && !revealed && handleAnswer(filled)}
                      placeholder="Type your answer..."
                      disabled={revealed}
                      style={{
                        flex: 1, background: "#080b18",
                        border: `1px solid ${revealed ? (filled.trim().toLowerCase() === question.answer.trim().toLowerCase() ? "#22c55e" : "#ef4444") : "#2a2d4a"}`,
                        borderRadius: 8, padding: "12px 16px", color: "#c9d1e8",
                        fontFamily: CODE_FONT, fontSize: 13, outline: "none"
                      }} />
                    {!revealed && (
                      <button onClick={() => filled && handleAnswer(filled)} style={{
                        background: "#818cf822", border: "1px solid #818cf8", color: "#818cf8",
                        padding: "12px 20px", borderRadius: 8, cursor: "pointer",
                        fontFamily: CODE_FONT, fontSize: 12, fontWeight: 700
                      }}>CHECK</button>
                    )}
                  </div>
                </div>
              )}

              {/* Code output answer */}
              {question.type === "code_output" && (
                <div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      value={filled}
                      onChange={e => !revealed && setFilled(e.target.value)}
                      onKeyDown={e => e.key === "Enter" && filled && !revealed && handleAnswer(filled)}
                      placeholder="What does this print?"
                      disabled={revealed}
                      style={{
                        flex: 1, background: "#080b18",
                        border: `1px solid ${revealed ? (filled.trim().toLowerCase() === question.answer.trim().toLowerCase() ? "#22c55e" : "#ef4444") : "#2a2d4a"}`,
                        borderRadius: 8, padding: "12px 16px", color: "#c9d1e8",
                        fontFamily: CODE_FONT, fontSize: 13, outline: "none"
                      }} />
                    {!revealed && (
                      <button onClick={() => filled && handleAnswer(filled)} style={{
                        background: "#818cf822", border: "1px solid #818cf8", color: "#818cf8",
                        padding: "12px 20px", borderRadius: 8, cursor: "pointer",
                        fontFamily: CODE_FONT, fontSize: 12, fontWeight: 700
                      }}>CHECK</button>
                    )}
                  </div>
                </div>
              )}

              {/* Explanation */}
              {revealed && (
                <div style={{
                  marginTop: 20, background: "#080b18", border: "1px solid #1e2035",
                  borderRadius: 8, padding: 16, animation: "fadeIn 0.3s ease"
                }}>
                  <div style={{ fontSize: 10, color: "#818cf8", letterSpacing: 2, marginBottom: 8 }}>// EXPLANATION</div>
                  {question.type !== "mcq" && (
                    <div style={{ marginBottom: 8 }}>
                      <span style={{ color: "#4b5280", fontSize: 11 }}>Correct answer: </span>
                      <span style={{ color: "#22c55e", fontFamily: CODE_FONT, fontSize: 12 }}>{question.answer}</span>
                    </div>
                  )}
                  <p style={{ margin: 0, fontSize: 12, color: "#9ca3b0", lineHeight: 1.7 }}>
                    {question.explanation}
                  </p>
                </div>
              )}

              {/* Next button */}
              {revealed && (
                <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
                  <button onClick={fetchQuestion} style={{
                    flex: 1, padding: "12px 0", borderRadius: 8, cursor: "pointer",
                    background: "linear-gradient(135deg, #818cf8, #6366f1)",
                    border: "none", color: "#fff", fontFamily: CODE_FONT,
                    fontSize: 13, fontWeight: 700, letterSpacing: 1
                  }}>NEXT QUESTION →</button>
                  <button onClick={() => setScreen("result")} style={{
                    padding: "12px 16px", borderRadius: 8, cursor: "pointer",
                    background: "transparent", border: "1px solid #1e2035",
                    color: "#4b5280", fontFamily: CODE_FONT, fontSize: 12
                  }}>RESULTS</button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Topic Stats */}
        {Object.keys(topicStats).length > 0 && (
          <div style={{ marginTop: 16, display: "flex", gap: 8, flexWrap: "wrap" }}>
            {Object.entries(topicStats).map(([t, s]) => (
              <div key={t} style={{
                background: "#0d1025", border: "1px solid #1e2035", borderRadius: 8,
                padding: "8px 14px", display: "flex", alignItems: "center", gap: 10
              }}>
                <span style={{ fontSize: 11, color: TOPIC_COLORS[t] || "#818cf8", fontFamily: CODE_FONT }}>{t}</span>
                <span style={{ fontSize: 11, color: "#4b5280", fontFamily: CODE_FONT }}>{s.correct}/{s.total}</span>
                <div style={{ width: 40, height: 3, background: "#1e2035", borderRadius: 2 }}>
                  <div style={{
                    width: `${Math.round((s.correct / s.total) * 100)}%`,
                    height: "100%", borderRadius: 2,
                    background: s.correct / s.total >= 0.8 ? "#22c55e" : s.correct / s.total >= 0.5 ? "#f59e0b" : "#ef4444"
                  }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  // ── RESULTS ───────────────────────────────────────────────────────────────
  if (screen === "result") return (
    <div style={base}>
      <style>{`
        @keyframes fadeIn { from{opacity:0;transform:translateY(8px)} to{opacity:1;transform:translateY(0)} }
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: #0f1020; }
        ::-webkit-scrollbar-thumb { background: #2a2d4a; border-radius: 2px; }
      `}</style>
      <div style={{ width: "100%", maxWidth: 640, animation: "fadeIn 0.4s ease" }}>
        <div style={{ textAlign: "center", padding: "48px 0 32px" }}>
          <div style={{ fontSize: 11, color: "#4b5280", letterSpacing: 3, marginBottom: 16, fontFamily: CODE_FONT }}>// SESSION COMPLETE</div>
          <ScoreRing score={score.correct} total={score.total} />
          <div style={{ marginTop: 16 }}>
            <span style={{ fontSize: 32, fontWeight: 800, fontFamily: CODE_FONT, color: pct >= 80 ? "#22c55e" : pct >= 50 ? "#f59e0b" : "#ef4444" }}>
              {score.correct}/{score.total}
            </span>
            <span style={{ fontSize: 14, color: "#4b5280", fontFamily: CODE_FONT, marginLeft: 8 }}>correct</span>
          </div>
          <div style={{ fontSize: 12, color: "#4b5280", fontFamily: CODE_FONT, marginTop: 8 }}>
            Best streak: {score.bestStreak} &nbsp;·&nbsp; {pct >= 80 ? "Excellent work 🔥" : pct >= 50 ? "Keep going 💪" : "More practice needed 📚"}
          </div>
        </div>

        {/* Topic breakdown */}
        {Object.keys(topicStats).length > 0 && (
          <div style={{ background: "#0d1025", border: "1px solid #1e2035", borderRadius: 12, padding: 24, marginBottom: 16 }}>
            <div style={{ fontSize: 11, color: "#4b5280", letterSpacing: 2, marginBottom: 16, fontFamily: CODE_FONT }}>TOPIC BREAKDOWN</div>
            {Object.entries(topicStats).map(([t, s]) => (
              <div key={t} style={{ marginBottom: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                  <span style={{ fontSize: 12, color: TOPIC_COLORS[t] || "#818cf8", fontFamily: CODE_FONT }}>{t}</span>
                  <span style={{ fontSize: 12, color: "#c9d1e8", fontFamily: CODE_FONT }}>{s.correct}/{s.total} ({Math.round((s.correct / s.total) * 100)}%)</span>
                </div>
                <div style={{ height: 4, background: "#1e2035", borderRadius: 2 }}>
                  <div style={{
                    width: `${Math.round((s.correct / s.total) * 100)}%`, height: "100%", borderRadius: 2,
                    background: s.correct / s.total >= 0.8 ? "#22c55e" : s.correct / s.total >= 0.5 ? "#f59e0b" : "#ef4444",
                    transition: "width 0.6s ease"
                  }} />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* History */}
        <div style={{ background: "#0d1025", border: "1px solid #1e2035", borderRadius: 12, padding: 24, marginBottom: 20 }}>
          <div style={{ fontSize: 11, color: "#4b5280", letterSpacing: 2, marginBottom: 14, fontFamily: CODE_FONT }}>QUESTION LOG</div>
          <div style={{ maxHeight: 240, overflowY: "auto" }}>
            {history.map((h, i) => (
              <div key={i} style={{
                display: "flex", gap: 10, alignItems: "flex-start",
                padding: "8px 0", borderBottom: "1px solid #1e2035"
              }}>
                <span style={{ color: h.correct ? "#22c55e" : "#ef4444", fontSize: 12, marginTop: 1 }}>{h.correct ? "✓" : "✗"}</span>
                <div style={{ flex: 1 }}>
                  <span style={{ fontSize: 11, color: "#9ca3b0", fontFamily: CODE_FONT, lineHeight: 1.5 }}>{h.question}</span>
                  <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                    <span style={{ fontSize: 9, color: TOPIC_COLORS[h.topic] || "#818cf8", fontFamily: CODE_FONT }}>{h.topic}</span>
                    <span style={{ fontSize: 9, color: DIFFICULTY_COLORS[h.difficulty], fontFamily: CODE_FONT }}>{h.difficulty}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", gap: 10 }}>
          <button onClick={() => { setScore({ correct: 0, total: 0, streak: 0, bestStreak: 0 }); setHistory([]); setTopicStats({}); setScreen("quiz"); fetchQuestion(); }} style={{
            flex: 1, padding: "13px 0", borderRadius: 8, cursor: "pointer",
            background: "linear-gradient(135deg, #818cf8, #6366f1)",
            border: "none", color: "#fff", fontFamily: CODE_FONT, fontSize: 13, fontWeight: 700
          }}>NEW SESSION →</button>
          <button onClick={() => { setScore({ correct: 0, total: 0, streak: 0, bestStreak: 0 }); setHistory([]); setTopicStats({}); setScreen("home"); }} style={{
            flex: 1, padding: "13px 0", borderRadius: 8, cursor: "pointer",
            background: "transparent", border: "1px solid #1e2035",
            color: "#c9d1e8", fontFamily: CODE_FONT, fontSize: 13
          }}>CHANGE TOPICS</button>
        </div>
      </div>
    </div>
  );
}
