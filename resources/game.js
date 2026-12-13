/**
 * 대통령 시뮬레이션 게임 엔진 및 화면 제어
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const scenarios = require('./scenarios.js');
    module.exports = factory(scenarios);
  } else {
    root.PresidentGame = factory(root.SCENARIOS);
  }
}(typeof self !== 'undefined' ? self : this, function (SCENARIOS) {
  const INITIAL_SCORE = 50;
  const COLLAPSE_THRESHOLD = 20;
  const MAX_SCORE = 100;
  const MIN_SCORE = 0;
  const DEFAULT_TURNS = 10;

  const STAT_KEYS = ['environment', 'society', 'economy'];
  const STAT_LABELS = {
    environment: '환경',
    society: '사회',
    economy: '경제'
  };

  function clampScore(value) {
    return Math.max(MIN_SCORE, Math.min(MAX_SCORE, value));
  }

  function shuffleArray(items, rng) {
    const copy = items.slice();
    const randomFn = rng || Math.random;
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(randomFn() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function hasNegativeEffect(choice) {
    return STAT_KEYS.some((key) => choice.effects[key] < 0);
  }

  function findCollapsedStat(stats) {
    let worstKey = null;
    let worstVal = Infinity;
    for (const key of STAT_KEYS) {
      if (stats[key] <= COLLAPSE_THRESHOLD && stats[key] < worstVal) {
        worstVal = stats[key];
        worstKey = key;
      }
    }
    return worstKey;
  }

  function evaluatePresidency(stats, collapsedBy) {
    if (collapsedBy) {
      const statName = STAT_LABELS[collapsedBy];
      return {
        rankId: 'collapse',
        title: `나라 멸망 (${statName} 무너짐)`,
        kicker: '비상 사태 · 임기 중단',
        seal: '💀',
        summary: `${statName} 점수가 ${stats[collapsedBy]}점으로 떨어져 20점 이하 멸망 기준에 닿았습니다. 나라가 더 이상 버티지 못해 임기가 끝났습니다.`
      };
    }

    const minScore = Math.min(stats.environment, stats.society, stats.economy);
    if (minScore >= 70) {
      return {
        rankId: 'great',
        title: '위대한 대통령',
        kicker: '최고의 대통령 성적',
        seal: '👑',
        summary: `환경(${stats.environment}), 사회(${stats.society}), 경제(${stats.economy}) 세 점수 모두 70점 이상을 기록했습니다! 균형 잡힌 판단으로 나라를 멋지게 이끌었습니다.`
      };
    }
    if (minScore >= 60) {
      return {
        rankId: 'good',
        title: '좋은 대통령',
        kicker: '멋진 임기 마무리',
        seal: '🏅',
        summary: `모든 점수가 60점 이상으로 나라가 골고루 발전했습니다. 국민에게 믿음을 주는 좋은 대통령으로 기억될 것입니다.`
      };
    }
    if (minScore >= 50) {
      return {
        rankId: 'pass',
        title: '합격',
        kicker: '무난한 임기 마무리',
        seal: '📜',
        summary: `환경, 사회, 경제 모두 처음 시작했던 50점 이상을 지켜내며 무사히 임기를 마쳤습니다.`
      };
    }
    return {
      rankId: 'fail',
      title: '불합격 (아슬아슬한 마무리)',
      kicker: '합격 기준 부족',
      seal: '⚖️',
      summary: `나라가 멸망하지는 않았지만, 가장 낮은 점수가 50점 미만(${minScore}점)이라 합격 기준을 넘지 못했습니다.`
    };
  }

  function pickTermScenarios(turns, rng) {
    const randomFn = rng || Math.random;
    const normals = shuffleArray(
      SCENARIOS.filter((s) => !s.eventType || s.eventType === 'normal'),
      randomFn
    );
    const bonuses = shuffleArray(
      SCENARIOS.filter((s) => s.eventType === 'bonus'),
      randomFn
    );
    const emergencies = shuffleArray(
      SCENARIOS.filter((s) => s.eventType === 'emergency'),
      randomFn
    );

    if (turns < 4 || bonuses.length === 0 || emergencies.length === 0) {
      return shuffleArray(SCENARIOS, randomFn).slice(0, turns);
    }

    // 10문제 기준으로 보통 1~2번의 보너스 상황과 1~2번의 나라 비상 상황이 중간에 갑작스럽게 등장
    const bonusCount = Math.min(bonuses.length, randomFn() < 0.45 ? 2 : 1);
    const emergencyCount = Math.min(emergencies.length, randomFn() < 0.45 ? 2 : 1);
    const normalRestCount = Math.max(0, turns - 1 - bonusCount - emergencyCount);

    const firstTurn = normals[0];
    const middlePool = shuffleArray(
      normals
        .slice(1, 1 + normalRestCount)
        .concat(bonuses.slice(0, bonusCount))
        .concat(emergencies.slice(0, emergencyCount)),
      randomFn
    );

    return [firstTurn].concat(middlePool).slice(0, turns);
  }

  function createGameState(options) {
    const opts = options || {};
    const turns = Math.min(opts.turns || DEFAULT_TURNS, SCENARIOS.length);
    const pool = opts.scenarios || pickTermScenarios(turns, opts.rng);

    const initialStats = {
      environment: INITIAL_SCORE,
      society: INITIAL_SCORE,
      economy: INITIAL_SCORE
    };

    return {
      presidentName: (opts.presidentName || '').trim() || '대통령',
      totalTurns: pool.length,
      currentTurnIndex: 0,
      phase: 'choosing', // 'choosing' | 'outcome' | 'ended'
      stats: Object.assign({}, initialStats),
      lastDeltas: null,
      lastChoice: null,
      collapsedBy: null,
      recorded: false,
      scenarios: pool,
      timeline: [Object.assign({ turn: 0 }, initialStats)],
      history: []
    };
  }

  function applyChoice(state, choiceIndex) {
    if (state.phase !== 'choosing') {
      throw new Error('선택할 수 있는 단계가 아닙니다.');
    }
    const scenario = state.scenarios[state.currentTurnIndex];
    const choice = scenario.choices[choiceIndex];
    if (!choice) {
      throw new Error('유효하지 않은 선택지입니다.');
    }
    if (!hasNegativeEffect(choice)) {
      throw new Error('게임 규칙 위반: 최소 1개 지표는 감소해야 합니다.');
    }

    const appliedDeltas = {};
    for (const key of STAT_KEYS) {
      const prev = state.stats[key];
      const next = clampScore(prev + choice.effects[key]);
      state.stats[key] = next;
      appliedDeltas[key] = next - prev;
    }

    state.lastDeltas = choice.effects;
    state.lastChoice = choice;

    const turnNumber = state.currentTurnIndex + 1;
    state.timeline.push(Object.assign({ turn: turnNumber }, state.stats));
    state.history.push({
      turn: turnNumber,
      eventType: scenario.eventType || 'normal',
      category: scenario.category,
      headline: scenario.headline,
      choiceTitle: choice.title,
      effects: Object.assign({}, choice.effects),
      appliedDeltas: appliedDeltas,
      statsAfter: Object.assign({}, state.stats)
    });

    const collapsed = findCollapsedStat(state.stats);
    if (collapsed) {
      state.collapsedBy = collapsed;
    }

    state.phase = 'outcome';
    return {
      scenario,
      choice,
      collapsedBy: state.collapsedBy,
      stats: Object.assign({}, state.stats)
    };
  }

  function advanceTurn(state) {
    if (state.phase !== 'outcome') {
      return state.phase;
    }
    if (state.collapsedBy || state.currentTurnIndex + 1 >= state.totalTurns) {
      state.phase = 'ended';
      return 'ended';
    }
    state.currentTurnIndex += 1;
    state.phase = 'choosing';
    return 'choosing';
  }

  function formatExactImpact(delta) {
    if (delta > 0) return `+${delta}`;
    if (delta < 0) return `${delta}`;
    return '0';
  }

  function getStatStatus(score) {
    if (score <= COLLAPSE_THRESHOLD) return { text: '멸망 위험 (20 이하)', cls: 'status-danger' };
    if (score <= 30) return { text: '위험 경고', cls: 'status-danger' };
    if (score < 50) return { text: '주의 (50점 미만)', cls: 'status-warn' };
    if (score >= 70) return { text: '최고 (70점 이상)', cls: 'status-great' };
    if (score >= 60) return { text: '좋음 (60점 이상)', cls: 'status-good' };
    return { text: '보통 (합격권)', cls: 'status-pass' };
  }

  function buildIntroStory(presidentName) {
    const customName = presidentName && presidentName !== '대통령' ? presidentName : null;
    const heroLabel = customName ? `시민 '${customName}'` : '평범한 시민이었던 당신';
    const electedLabel = customName ? `'${customName}'` : '당신';

    return [
      {
        visual: '🏘️',
        title: '평범한 시민에서 대통령 후보로',
        text: `${heroLabel} — 원래 동네의 작은 불편을 살피고 이웃들을 돕던 평범한 사람이었습니다. 하지만 나라 곳곳의 문제를 진심으로 걱정하는 마음이 알려지면서, 많은 사람들이 '우리 나라를 맡아 달라'며 대통령 선거에 나가기를 권했습니다.`
      },
      {
        visual: '🗳️',
        title: '뜨거운 선거와 국민의 선택',
        text: `밤낮없이 전국을 돌며 이야기를 들은 끝에, 마침내 개표 방송 화면에 ${electedLabel}의 이름이 1위로 떠올랐습니다! 국민들은 자연(환경), 사람들의 삶(사회), 나라 살림(경제)을 모두 지켜주길 바라며 소중한 한 표를 보냈습니다.`
      },
      {
        visual: '🏛️',
        title: '엄숙한 대통령 취임 선서',
        text: `맑은 아침, 수많은 국민 앞에서 오른손을 들고 약속합니다. "어떤 어려운 순간이 오더라도 나라와 국민을 위해 용기 있게 결정하겠습니다." 이제 환경·사회·경제 각 50점의 나라를 이끌 무거운 책임이 주어졌습니다.`
      },
      {
        visual: '📂',
        title: '집무실 책상에 오른 첫 번째 서류',
        text: `대통령 집무실에 들어서자마자 비서가 급히 두툼한 보고서를 들고 뛰어 들어옵니다. "대통령님! 지금 당장 결정하셔야 할 나라 문제가 올라왔습니다!" 이제부터 10번의 선택이 시작됩니다.`
      }
    ];
  }

  const CAREER_STORAGE_KEY = 'president_sim_career_v1';

  function createEmptyCareerStats() {
    return {
      totalRuns: 0,
      fullTermRuns: 0,
      collapseRuns: 0,
      sumEnvironment: 0,
      sumSociety: 0,
      sumEconomy: 0,
      bestOverallAvg: 0,
      bestMinScore: 0,
      rankCounts: {
        great: 0,
        good: 0,
        pass: 0,
        fail: 0,
        collapse: 0
      },
      recentRuns: []
    };
  }

  function loadCareerStats(storage) {
    const empty = createEmptyCareerStats();
    try {
      const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      if (!store) return empty;
      const raw = store.getItem(CAREER_STORAGE_KEY);
      if (!raw) return empty;
      const parsed = JSON.parse(raw);
      return Object.assign(empty, parsed, {
        rankCounts: Object.assign({}, empty.rankCounts, parsed.rankCounts || {}),
        recentRuns: Array.isArray(parsed.recentRuns) ? parsed.recentRuns : []
      });
    } catch (_) {
      return empty;
    }
  }

  function saveCareerStats(career, storage) {
    try {
      const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      if (!store) return false;
      store.setItem(CAREER_STORAGE_KEY, JSON.stringify(career));
      return true;
    } catch (_) {
      return false;
    }
  }

  function recordRunToCareer(career, state) {
    if (!state || state.recorded) return career;
    state.recorded = true;

    const evalResult = evaluatePresidency(state.stats, state.collapsedBy);
    const minScore = Math.min(state.stats.environment, state.stats.society, state.stats.economy);
    const overallAvg = Number(
      ((state.stats.environment + state.stats.society + state.stats.economy) / 3).toFixed(1)
    );
    const isFullTerm = !state.collapsedBy && state.history.length >= state.totalTurns;

    career.totalRuns += 1;
    if (isFullTerm) {
      career.fullTermRuns += 1;
    } else if (state.collapsedBy) {
      career.collapseRuns += 1;
    }

    career.sumEnvironment += state.stats.environment;
    career.sumSociety += state.stats.society;
    career.sumEconomy += state.stats.economy;

    if (career.totalRuns === 1 || overallAvg > career.bestOverallAvg) {
      career.bestOverallAvg = overallAvg;
    }
    if (career.totalRuns === 1 || minScore > career.bestMinScore) {
      career.bestMinScore = minScore;
    }

    if (Object.prototype.hasOwnProperty.call(career.rankCounts, evalResult.rankId)) {
      career.rankCounts[evalResult.rankId] += 1;
    }

    career.recentRuns.unshift({
      runNumber: career.totalRuns,
      presidentName: state.presidentName,
      turnsPlayed: state.history.length,
      totalTurns: state.totalTurns,
      stats: {
        environment: state.stats.environment,
        society: state.stats.society,
        economy: state.stats.economy
      },
      minScore,
      overallAvg,
      rankId: evalResult.rankId,
      rankTitle: evalResult.title,
      seal: evalResult.seal
    });

    if (career.recentRuns.length > 50) {
      career.recentRuns.length = 50;
    }
    return career;
  }

  function computeCareerAnalytics(career) {
    const total = career.totalRuns || 0;
    if (total === 0) {
      return {
        totalRuns: 0,
        fullTermRuns: 0,
        collapseRuns: 0,
        avgEnvironment: 0,
        avgSociety: 0,
        avgEconomy: 0,
        avgOverall: 0,
        tierTitle: '기록 없음',
        styleSummary: '아직 끝까지 마친 대통령 임기가 없습니다. 첫 임기를 완료하면 평균 점수와 성향을 분석해 드립니다.',
        strongest: null,
        weakest: null,
        bestOverallAvg: 0,
        bestMinScore: 0,
        rankCounts: Object.assign({}, career.rankCounts),
        recentRuns: []
      };
    }

    const avgEnvironment = Number((career.sumEnvironment / total).toFixed(1));
    const avgSociety = Number((career.sumSociety / total).toFixed(1));
    const avgEconomy = Number((career.sumEconomy / total).toFixed(1));
    const avgOverall = Number(
      ((career.sumEnvironment + career.sumSociety + career.sumEconomy) / (total * 3)).toFixed(1)
    );

    const avgs = [
      { key: 'environment', label: '환경', val: avgEnvironment },
      { key: 'society', label: '사회', val: avgSociety },
      { key: 'economy', label: '경제', val: avgEconomy }
    ];
    const sorted = avgs.slice().sort((a, b) => b.val - a.val);
    const strongest = sorted[0];
    const weakest = sorted[sorted.length - 1];
    const spread = Number((strongest.val - weakest.val).toFixed(1));

    const minAvg = weakest.val;
    let tierTitle = '';
    if (minAvg <= COLLAPSE_THRESHOLD) {
      tierTitle = '위험한 대통령 수준 (평균 20점 이하)';
    } else if (minAvg >= 70) {
      tierTitle = '위대한 대통령 수준';
    } else if (minAvg >= 60) {
      tierTitle = '좋은 대통령 수준';
    } else if (minAvg >= 50) {
      tierTitle = '합격권 대통령 수준';
    } else {
      tierTitle = '아슬아슬한 대통령 수준 (50점 미만)';
    }

    const balanceComment =
      spread <= 5
        ? '세 분야를 매우 고르게 챙기는 균형형 리더입니다.'
        : `${strongest.label}(${strongest.val}점)은 잘 지키지만 ${weakest.label}(${weakest.val}점) 점수가 상대적으로 낮아 조금 더 신경 쓰면 성적이 크게 오릅니다.`;

    const styleSummary = `지금까지 총 ${total}번 대통령이 되어 평균 ${avgOverall}점을 기록했습니다. 세 분야의 가장 낮은 평균이 ${minAvg}점으로 "${tierTitle}"에 해당하며, ${balanceComment}`;

    return {
      totalRuns: total,
      fullTermRuns: career.fullTermRuns || 0,
      collapseRuns: career.collapseRuns || 0,
      avgEnvironment,
      avgSociety,
      avgEconomy,
      avgOverall,
      tierTitle,
      styleSummary,
      strongest,
      weakest,
      bestOverallAvg: career.bestOverallAvg || 0,
      bestMinScore: career.bestMinScore || 0,
      rankCounts: Object.assign({}, career.rankCounts),
      recentRuns: career.recentRuns || []
    };
  }

  // 브라우저 환경 UI 바인딩
  function initUI() {
    if (typeof document === 'undefined') return;

    const screens = {
      start: document.getElementById('start-screen'),
      story: document.getElementById('story-screen'),
      game: document.getElementById('game-screen'),
      end: document.getElementById('end-screen')
    };

    const topbarControls = document.getElementById('topbar-controls');
    const toggleLogBtn = document.getElementById('toggle-log-btn');
    const closeLogBtn = document.getElementById('close-log-btn');
    const logBackdrop = document.getElementById('log-drawer-backdrop');
    const drawerLogList = document.getElementById('drawer-log-list');
    const logCountEl = document.getElementById('log-count');
    const restartTopBtn = document.getElementById('restart-top-btn');

    const presidentInput = document.getElementById('president-name');
    const startBtn = document.getElementById('start-game-btn');
    const playAgainBtn = document.getElementById('play-again-btn');
    const nextTurnBtn = document.getElementById('next-turn-btn');

    const storyChapterEl = document.getElementById('story-chapter');
    const storyVisualEl = document.getElementById('story-visual');
    const storyTitleEl = document.getElementById('story-title');
    const storyTextEl = document.getElementById('story-text');
    const storyDotsEl = document.getElementById('story-dots');
    const prevStoryBtn = document.getElementById('prev-story-btn');
    const nextStoryBtn = document.getElementById('next-story-btn');
    const skipStoryBtn = document.getElementById('skip-story-btn');

    const openAnalyticsBtn = document.getElementById('open-analytics-btn');
    const startOpenAnalyticsBtn = document.getElementById('start-open-analytics-btn');
    const careerCountBadge = document.getElementById('career-count-badge');
    const startCareerStrip = document.getElementById('start-career-strip');
    const startCareerTitle = document.getElementById('start-career-title');
    const startCareerSub = document.getElementById('start-career-sub');
    const endCareerPanel = document.getElementById('end-career-panel');
    const analyticsModalBackdrop = document.getElementById('analytics-modal-backdrop');
    const analyticsModalBody = document.getElementById('analytics-modal-body');
    const closeAnalyticsBtn = document.getElementById('close-analytics-btn');
    const resetCareerBtn = document.getElementById('reset-career-btn');
    const pcDownloadStrip = document.getElementById('pc-download-strip');

    if (
      pcDownloadStrip &&
      typeof window !== 'undefined' &&
      window.location &&
      window.location.pathname.indexOf('/resources/') !== -1
    ) {
      pcDownloadStrip.hidden = true;
    }

    let careerStats = loadCareerStats();
    let confirmResetArmed = false;
    let gameState = null;
    let storyPages = [];
    let storyIndex = 0;

    function refreshCareerSummaryUI() {
      const a = computeCareerAnalytics(careerStats);
      careerCountBadge.textContent = a.totalRuns;
      if (a.totalRuns > 0) {
        startCareerStrip.hidden = false;
        startCareerTitle.textContent =
          `대통령 누적 ${a.totalRuns}회 · 전체 평균 ${a.avgOverall}점 (${a.tierTitle})`;
        startCareerSub.textContent =
          `환경 평균 ${a.avgEnvironment} · 사회 평균 ${a.avgSociety} · 경제 평균 ${a.avgEconomy} | 10번 완주 ${a.fullTermRuns}회`;
      } else {
        startCareerStrip.hidden = true;
      }
    }

    function renderCareerPanelInto(container, headingText) {
      const a = computeCareerAnalytics(careerStats);
      container.innerHTML = '';

      const header = document.createElement('div');
      header.className = 'career-header';
      const h3 = document.createElement('h3');
      h3.textContent = headingText || '역대 대통령 누적 분석';
      const pill = document.createElement('span');
      pill.className = 'career-tier-pill';
      pill.textContent = a.tierTitle;
      header.appendChild(h3);
      header.appendChild(pill);
      container.appendChild(header);

      if (a.totalRuns === 0) {
        const empty = document.createElement('p');
        empty.className = 'empty-log';
        empty.textContent = a.styleSummary;
        container.appendChild(empty);
        return;
      }

      const kpis = document.createElement('div');
      kpis.className = 'career-kpis';
      const kpiItems = [
        { label: '대통령 된 횟수', val: `${a.totalRuns}회`, highlight: true },
        { label: '🌿 환경 평균', val: `${a.avgEnvironment}점` },
        { label: '🤝 사회 평균', val: `${a.avgSociety}점` },
        { label: '📈 경제 평균', val: `${a.avgEconomy}점` },
        { label: '⭐ 전체 평균', val: `${a.avgOverall}점`, highlight: true }
      ];
      kpiItems.forEach((item) => {
        const box = document.createElement('div');
        box.className = `career-kpi${item.highlight ? ' kpi-highlight' : ''}`;
        const lbl = document.createElement('span');
        lbl.className = 'career-kpi-label';
        lbl.textContent = item.label;
        const val = document.createElement('strong');
        val.className = 'career-kpi-val';
        val.textContent = item.val;
        box.appendChild(lbl);
        box.appendChild(val);
        kpis.appendChild(box);
      });
      container.appendChild(kpis);

      const insight = document.createElement('div');
      insight.className = 'career-insight-box';
      const insightMain = document.createElement('div');
      insightMain.textContent = a.styleSummary;
      const insightSub = document.createElement('div');
      insightSub.style.marginTop = '6px';
      insightSub.style.color = '#94a3b8';
      insightSub.textContent =
        `10번 임무 완주 ${a.fullTermRuns}회 · 나라 멸망 ${a.collapseRuns}회 | 역대 최고 전체 평균 ${a.bestOverallAvg}점 · 최고 최저점 ${a.bestMinScore}점`;
      insight.appendChild(insightMain);
      insight.appendChild(insightSub);
      container.appendChild(insight);

      const ranksRow = document.createElement('div');
      ranksRow.className = 'career-ranks-row';
      const rankLabels = [
        { key: 'great', label: '👑 위대한 대통령' },
        { key: 'good', label: '🏅 좋은 대통령' },
        { key: 'pass', label: '📜 합격' },
        { key: 'fail', label: '⚖️ 불합격' },
        { key: 'collapse', label: '💀 나라 멸망' }
      ];
      rankLabels.forEach((r) => {
        const chip = document.createElement('span');
        chip.className = 'career-rank-chip';
        chip.textContent = `${r.label} ${a.rankCounts[r.key] || 0}회`;
        ranksRow.appendChild(chip);
      });
      container.appendChild(ranksRow);

      const runsList = document.createElement('div');
      runsList.className = 'career-runs-list';
      a.recentRuns.forEach((run) => {
        const row = document.createElement('div');
        row.className = 'career-run-row';

        const left = document.createElement('span');
        left.textContent = `#${run.runNumber} ${run.seal || ''} ${run.presidentName} · ${run.rankTitle} (${run.turnsPlayed}/${run.totalTurns}문제)`;

        const right = document.createElement('span');
        right.className = 'career-run-scores';
        right.textContent = `환 ${run.stats.environment} · 사 ${run.stats.society} · 경 ${run.stats.economy} (평균 ${run.overallAvg})`;

        row.appendChild(left);
        row.appendChild(right);
        runsList.appendChild(row);
      });
      container.appendChild(runsList);
    }

    function openAnalyticsModal() {
      confirmResetArmed = false;
      resetCareerBtn.textContent = '기록 초기화';
      renderCareerPanelInto(analyticsModalBody, '지금까지의 대통령 성적 요약');
      analyticsModalBackdrop.hidden = false;
    }

    function showScreen(name) {
      Object.keys(screens).forEach((k) => {
        screens[k].classList.toggle('active', k === name);
      });
      topbarControls.hidden = name === 'start' || name === 'story';
    }

    function createImpactChip(key, delta) {
      const span = document.createElement('span');
      const cls = delta > 0 ? 'pos' : delta < 0 ? 'neg' : 'zero';
      span.className = `impact-chip ${cls}`;
      span.textContent = `${STAT_LABELS[key]} ${formatExactImpact(delta)}`;
      return span;
    }

    function renderStats(showDelta) {
      for (const key of STAT_KEYS) {
        const val = gameState.stats[key];
        const card = document.getElementById(`stat-card-${key}`);
        const scoreEl = document.getElementById(`score-${key}`);
        const barEl = document.getElementById(`bar-${key}`);
        const deltaEl = document.getElementById(`delta-${key}`);
        const statusEl = document.getElementById(`status-${key}`);

        scoreEl.textContent = val;
        barEl.style.width = `${val}%`;
        barEl.classList.toggle('critical', val <= 25);
        card.classList.toggle('danger-pulse', val <= 30);

        const status = getStatStatus(val);
        statusEl.textContent = status.text;
        statusEl.className = `stat-status ${status.cls}`;

        if (showDelta && gameState.lastDeltas) {
          const d = gameState.lastDeltas[key];
          deltaEl.textContent = formatExactImpact(d);
          deltaEl.className = `stat-delta visible ${d > 0 ? 'pos' : d < 0 ? 'neg' : 'zero'}`;
        } else {
          deltaEl.textContent = '';
          deltaEl.className = 'stat-delta';
        }
      }
    }

    function renderLogItems(container) {
      container.innerHTML = '';
      if (!gameState || gameState.history.length === 0) {
        const p = document.createElement('p');
        p.className = 'empty-log';
        p.textContent = '아직 내린 결정이 없습니다.';
        container.appendChild(p);
        return;
      }

      gameState.history.forEach((item) => {
        const card = document.createElement('div');
        card.className = 'history-item';

        const head = document.createElement('div');
        head.className = 'history-item-head';
        const typeTag =
          item.eventType === 'bonus'
            ? '<span class="event-type-tag tag-bonus">보너스</span>'
            : item.eventType === 'emergency'
              ? '<span class="event-type-tag tag-emergency">비상</span>'
              : '';
        head.innerHTML = `<span>#${item.turn} ${typeTag}${item.headline}</span><span style="color:#94a3b8;font-weight:500">${item.category}</span>`;

        const choiceLine = document.createElement('div');
        choiceLine.className = 'history-item-choice';
        choiceLine.textContent = `선택: ${item.choiceTitle}`;

        const deltas = document.createElement('div');
        deltas.className = 'history-item-deltas';
        STAT_KEYS.forEach((k) => {
          deltas.appendChild(createImpactChip(k, item.effects[k]));
        });

        card.appendChild(head);
        card.appendChild(choiceLine);
        card.appendChild(deltas);
        container.appendChild(card);
      });
    }

    function renderTurn() {
      const scenario = gameState.scenarios[gameState.currentTurnIndex];
      const turnNum = gameState.currentTurnIndex + 1;

      document.getElementById('president-tag').textContent =
        `${gameState.presidentName} 집무실`;
      document.getElementById('turn-indicator').textContent =
        `${turnNum} / ${gameState.totalTurns} 번째 문제`;
      document.getElementById('term-progress-fill').style.width =
        `${(turnNum / gameState.totalTurns) * 100}%`;

      logCountEl.textContent = gameState.history.length;

      const situationCard = document.getElementById('situation-card');
      const categoryPill = document.getElementById('event-category');
      const specialBanner = document.getElementById('special-event-banner');
      const eventType = scenario.eventType || 'normal';

      situationCard.classList.toggle('is-bonus', eventType === 'bonus');
      situationCard.classList.toggle('is-emergency', eventType === 'emergency');
      categoryPill.classList.toggle('is-bonus', eventType === 'bonus');
      categoryPill.classList.toggle('is-emergency', eventType === 'emergency');

      if (eventType === 'bonus') {
        specialBanner.hidden = false;
        specialBanner.className = 'special-event-banner banner-bonus';
        specialBanner.textContent = '🎁 깜짝 보너스 상황! 나라에 반가운 기회가 찾아왔어요!';
      } else if (eventType === 'emergency') {
        specialBanner.hidden = false;
        specialBanner.className = 'special-event-banner banner-emergency';
        specialBanner.textContent = '🚨 긴급! 나라 비상 상황이 터졌어요! 빠르게 대책을 고르세요!';
      } else {
        specialBanner.hidden = true;
        specialBanner.className = 'special-event-banner';
        specialBanner.textContent = '';
      }

      categoryPill.textContent = scenario.category;
      document.getElementById('event-headline').textContent = scenario.headline;
      document.getElementById('event-description').textContent = scenario.description;

      const choicesContainer = document.getElementById('choices-container');
      const outcomePanel = document.getElementById('outcome-panel');

      if (gameState.phase === 'choosing') {
        choicesContainer.hidden = false;
        outcomePanel.hidden = true;
        choicesContainer.innerHTML = '';

        // 선택지에는 환경/사회/경제 상승·하락 힌트를 표시하지 않는다.
        scenario.choices.forEach((choice, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'choice-btn';
          btn.dataset.choiceIndex = String(idx);

          const topRow = document.createElement('div');
          topRow.className = 'choice-top-row';
          topRow.innerHTML = `<span class="choice-num">${idx + 1}</span><span class="choice-title"></span>`;
          topRow.querySelector('.choice-title').textContent = choice.title;

          const detail = document.createElement('p');
          detail.className = 'choice-detail';
          detail.textContent = choice.detail;

          btn.appendChild(topRow);
          btn.appendChild(detail);
          btn.addEventListener('click', () => handleChoice(idx));
          choicesContainer.appendChild(btn);
        });
      } else if (gameState.phase === 'outcome') {
        choicesContainer.hidden = true;
        outcomePanel.hidden = false;

        document.getElementById('outcome-choice-title').textContent =
          `선택: ${gameState.lastChoice.title}`;
        document.getElementById('outcome-text').textContent =
          gameState.lastChoice.outcome;

        const outcomeDeltas = document.getElementById('outcome-deltas');
        outcomeDeltas.innerHTML = '';
        STAT_KEYS.forEach((k) => {
          outcomeDeltas.appendChild(
            createImpactChip(k, gameState.lastChoice.effects[k])
          );
        });

        if (gameState.collapsedBy) {
          nextTurnBtn.textContent = '결과 확인하기 (Enter)';
        } else if (gameState.currentTurnIndex + 1 >= gameState.totalTurns) {
          nextTurnBtn.textContent = '최종 성적 확인하기 (Enter)';
        } else {
          nextTurnBtn.textContent = '다음 문제로 (Enter)';
        }
      }

      renderStats(gameState.phase === 'outcome');
      renderLogItems(drawerLogList);
    }

    function renderTrendChart(timeline) {
      const wrap = document.getElementById('trend-chart-wrap');
      const w = 640;
      const h = 210;
      const padL = 34;
      const padR = 16;
      const padT = 14;
      const padB = 26;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const maxX = Math.max(1, timeline.length - 1);

      const xOf = (i) => padL + (i / maxX) * plotW;
      const yOf = (val) => padT + ((100 - val) / 100) * plotH;

      const gridLines = [0, 20, 50, 60, 70, 100]
        .map((v) => {
          const y = yOf(v).toFixed(1);
          const isDanger = v === 20;
          const stroke = isDanger ? '#ef4444' : 'rgba(148,163,184,0.22)';
          const dash = isDanger ? 'stroke-dasharray="5,4"' : '';
          return `
            <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="${stroke}" stroke-width="${isDanger ? 1.5 : 1}" ${dash} />
            <text x="${padL - 6}" y="${Number(y) + 3}" fill="${isDanger ? '#fca5a5' : '#94a3b8'}" font-size="10" text-anchor="end">${v}</text>
          `;
        })
        .join('');

      const xLabels = timeline
        .map((pt, i) => {
          const x = xOf(i).toFixed(1);
          return `<text x="${x}" y="${h - 6}" fill="#94a3b8" font-size="10" text-anchor="middle">${pt.turn === 0 ? '시작' : pt.turn + '번'}</text>`;
        })
        .join('');

      const colors = {
        environment: '#22c55e',
        society: '#38bdf8',
        economy: '#f59e0b'
      };

      const seriesSvg = STAT_KEYS.map((key) => {
        const points = timeline
          .map((pt, i) => `${xOf(i).toFixed(1)},${yOf(pt[key]).toFixed(1)}`)
          .join(' ');
        const dots = timeline
          .map(
            (pt, i) =>
              `<circle cx="${xOf(i).toFixed(1)}" cy="${yOf(pt[key]).toFixed(1)}" r="3.2" fill="${colors[key]}" />`
          )
          .join('');
        return `
          <polyline fill="none" stroke="${colors[key]}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" points="${points}" />
          ${dots}
        `;
      }).join('');

      wrap.innerHTML = `
        <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="임기 중 환경, 사회, 경제 점수 변화 그래프">
          ${gridLines}
          ${xLabels}
          ${seriesSvg}
        </svg>
      `;
    }

    function renderEndScreen() {
      if (!gameState.recorded) {
        recordRunToCareer(careerStats, gameState);
        saveCareerStats(careerStats);
        refreshCareerSummaryUI();
      }

      const evalResult = evaluatePresidency(gameState.stats, gameState.collapsedBy);
      const endCard = document.getElementById('end-card');
      endCard.className = `end-card rank-${evalResult.rankId}`;

      document.getElementById('end-seal').textContent = evalResult.seal;
      document.getElementById('end-kicker').textContent =
        `${gameState.presidentName} · ${evalResult.kicker}`;
      document.getElementById('end-title').textContent = evalResult.title;
      document.getElementById('end-summary').textContent = evalResult.summary;

      const minVal = Math.min(
        gameState.stats.environment,
        gameState.stats.society,
        gameState.stats.economy
      );
      document.getElementById('final-environment').textContent = gameState.stats.environment;
      document.getElementById('final-society').textContent = gameState.stats.society;
      document.getElementById('final-economy').textContent = gameState.stats.economy;
      document.getElementById('final-min').textContent = minVal;

      renderTrendChart(gameState.timeline);
      renderLogItems(document.getElementById('end-history-list'));
      renderCareerPanelInto(endCareerPanel, '📊 내 누적 대통령 기록 분석');
      showScreen('end');
    }

    function handleChoice(idx) {
      applyChoice(gameState, idx);
      renderTurn();
    }

    function handleNextTurn() {
      const nextPhase = advanceTurn(gameState);
      if (nextPhase === 'ended') {
        renderEndScreen();
      } else {
        renderTurn();
      }
    }

    function renderStory() {
      const page = storyPages[storyIndex];
      storyChapterEl.textContent = `프롤로그 · ${storyIndex + 1} / ${storyPages.length}`;
      storyVisualEl.textContent = page.visual;
      storyTitleEl.textContent = page.title;
      storyTextEl.textContent = page.text;

      storyDotsEl.innerHTML = '';
      storyPages.forEach((_, i) => {
        const dot = document.createElement('span');
        dot.className = `story-dot${i === storyIndex ? ' active' : ''}`;
        storyDotsEl.appendChild(dot);
      });

      prevStoryBtn.hidden = storyIndex === 0;
      nextStoryBtn.textContent =
        storyIndex + 1 >= storyPages.length
          ? '대통령 집무 시작하기 (Enter)'
          : '다음 이야기 (Enter)';
    }

    function enterGameFromStory() {
      showScreen('game');
      renderTurn();
    }

    function startNewGame() {
      gameState = createGameState({
        presidentName: presidentInput.value
      });
      logBackdrop.hidden = true;
      storyPages = buildIntroStory(gameState.presidentName);
      storyIndex = 0;
      showScreen('story');
      renderStory();
    }

    startBtn.addEventListener('click', startNewGame);
    prevStoryBtn.addEventListener('click', () => {
      if (storyIndex > 0) {
        storyIndex -= 1;
        renderStory();
      }
    });
    nextStoryBtn.addEventListener('click', () => {
      if (storyIndex + 1 < storyPages.length) {
        storyIndex += 1;
        renderStory();
      } else {
        enterGameFromStory();
      }
    });
    skipStoryBtn.addEventListener('click', enterGameFromStory);

    playAgainBtn.addEventListener('click', () => showScreen('start'));
    restartTopBtn.addEventListener('click', () => showScreen('start'));
    nextTurnBtn.addEventListener('click', handleNextTurn);

    openAnalyticsBtn.addEventListener('click', openAnalyticsModal);
    startOpenAnalyticsBtn.addEventListener('click', openAnalyticsModal);
    closeAnalyticsBtn.addEventListener('click', () => {
      analyticsModalBackdrop.hidden = true;
    });
    analyticsModalBackdrop.addEventListener('click', (e) => {
      if (e.target === analyticsModalBackdrop) analyticsModalBackdrop.hidden = true;
    });
    resetCareerBtn.addEventListener('click', () => {
      if (!confirmResetArmed) {
        confirmResetArmed = true;
        resetCareerBtn.textContent = '정말 삭제할까요? (다시 클릭)';
        return;
      }
      confirmResetArmed = false;
      resetCareerBtn.textContent = '기록 초기화';
      careerStats = createEmptyCareerStats();
      saveCareerStats(careerStats);
      refreshCareerSummaryUI();
      renderCareerPanelInto(analyticsModalBody, '지금까지의 대통령 성적 요약');
      if (screens.end.classList.contains('active')) {
        renderCareerPanelInto(endCareerPanel, '📊 내 누적 대통령 기록 분석');
      }
    });

    toggleLogBtn.addEventListener('click', () => {
      logBackdrop.hidden = false;
    });
    closeLogBtn.addEventListener('click', () => {
      logBackdrop.hidden = true;
    });
    logBackdrop.addEventListener('click', (e) => {
      if (e.target === logBackdrop) logBackdrop.hidden = true;
    });

    document.addEventListener('keydown', (e) => {
      if (!analyticsModalBackdrop.hidden) {
        if (e.key === 'Escape') analyticsModalBackdrop.hidden = true;
        return;
      }
      if (!gameState) return;
      if (screens.story.classList.contains('active')) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
          e.preventDefault();
          nextStoryBtn.click();
        } else if (e.key === 'ArrowLeft' && storyIndex > 0) {
          e.preventDefault();
          prevStoryBtn.click();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          enterGameFromStory();
        }
        return;
      }
      if (!screens.game.classList.contains('active')) return;
      if (!logBackdrop.hidden) {
        if (e.key === 'Escape') logBackdrop.hidden = true;
        return;
      }
      if (gameState.phase === 'choosing') {
        if (e.key === '1' || e.key === '2' || e.key === '3') {
          e.preventDefault();
          handleChoice(Number(e.key) - 1);
        }
      } else if (gameState.phase === 'outcome') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleNextTurn();
        }
      }
    });

    refreshCareerSummaryUI();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initUI);
    } else {
      initUI();
    }
  }

  return {
    INITIAL_SCORE,
    COLLAPSE_THRESHOLD,
    DEFAULT_TURNS,
    STAT_KEYS,
    STAT_LABELS,
    CAREER_STORAGE_KEY,
    clampScore,
    hasNegativeEffect,
    findCollapsedStat,
    evaluatePresidency,
    buildIntroStory,
    createEmptyCareerStats,
    loadCareerStats,
    saveCareerStats,
    recordRunToCareer,
    computeCareerAnalytics,
    createGameState,
    applyChoice,
    advanceTurn
  };
}));
