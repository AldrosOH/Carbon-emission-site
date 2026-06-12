/**
 * EcoTrace — Dashboard Controller
 * Handles all dashboard UI, navigation, and data binding.
 */

'use strict';

document.addEventListener('DOMContentLoaded', () => {
  // ---- Auth Guard ----
  const session = Auth.requireAuth();
  if (!session) return;

  const user = Auth.getCurrentUser();
  if (!user) { Auth.signOut(); return; }

  // ---- Initialize User Info ----
  const avatarLetter = (user.name || 'E')[0].toUpperCase();
  document.getElementById('user-avatar-sidebar').textContent = avatarLetter;
  document.getElementById('mobile-avatar').textContent = avatarLetter;
  document.getElementById('welcome-name').textContent = Auth.sanitize(user.name.split(' ')[0]);
  document.getElementById('user-name-sidebar').textContent = Auth.sanitize(user.name);
  document.getElementById('today-date').textContent = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  // ---- Navigation ----
  const navItems = document.querySelectorAll('.sidebar-item');
  const sections = document.querySelectorAll('.dash-section');
  let currentSection = 'overview';

  const navigateTo = (sectionName) => {
    currentSection = sectionName;
    navItems.forEach(item => item.classList.toggle('active', item.dataset.section === sectionName));
    sections.forEach(sec => {
      const isTarget = sec.id === `section-${sectionName}`;
      sec.classList.toggle('hidden', !isTarget);
    });
    // Close mobile sidebar
    document.getElementById('sidebar').classList.remove('open');

    // Trigger section-specific init
    if (sectionName === 'tree') initTreeSection();
    if (sectionName === 'history') initHistorySection();
    if (sectionName === 'tips') initTipsSection();
    if (sectionName === 'overview') refreshOverview();
  };

  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      navigateTo(item.dataset.section);
    });
  });

  // Mobile sidebar toggle
  document.getElementById('sidebar-toggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
  });

  // Quick nav buttons
  document.getElementById('btn-view-tree')?.addEventListener('click', () => navigateTo('tree'));
  document.getElementById('go-calculator')?.addEventListener('click', () => navigateTo('calculator'));
  document.getElementById('nav-overview').addEventListener('click', (e) => { e.preventDefault(); navigateTo('overview'); });

  // Logout
  document.getElementById('logout-btn').addEventListener('click', () => {
    if (confirm('Sign out of EcoTrace?')) Auth.signOut();
  });

  // ---- Load saved data ----
  const savedData    = user.carbonData || null;
  const savedResults = user.results    || null;

  // ---- Refresh Overview ----
  const refreshOverview = () => {
    if (!savedResults) {
      document.getElementById('no-data-msg').style.display = 'flex';
      document.getElementById('total-emissions-display').style.opacity = '0.3';
      document.getElementById('user-score-sidebar').textContent = '--';
      renderMiniTree(0);
      return;
    }
    document.getElementById('no-data-msg').style.display = 'none';
    document.getElementById('total-emissions-display').style.opacity = '1';

    const r = savedResults;
    const score = r.ecoScore || 0;

    // Eco score ring
    updateScoreRing(score);
    document.getElementById('user-score-sidebar').textContent = score;

    // Score grade
    const gradeInfo = Calculator.getScoreGrade(score);
    const gradeEl = document.getElementById('score-grade');
    gradeEl.textContent = gradeInfo.grade;
    gradeEl.style.color = gradeInfo.color;

    // Metric cards
    const total = r.total || 0;
    const updateMetric = (id, barId, value, max) => {
      const el = document.getElementById(id);
      const bar = document.getElementById(barId);
      if (el) el.textContent = `${value.toLocaleString()} kg CO₂/yr`;
      if (bar) bar.style.width = `${Math.min(100, (value / max) * 100)}%`;
    };

    updateMetric('metric-transport', 'bar-transport', r.transport || 0, 3000);
    updateMetric('metric-energy',    'bar-energy',    r.energy    || 0, 2000);
    updateMetric('metric-food',      'bar-food',      r.food      || 0, 2500);
    updateMetric('metric-shopping',  'bar-shopping',  r.shopping  || 0, 1500);

    // Total
    animateCounter('total-co2-num', total, 1500);
    const maxBar = 10000;
    document.getElementById('your-bar').style.width = `${Math.min(100, (total / maxBar) * 100)}%`;
    document.getElementById('your-bar-val').textContent = `${total.toLocaleString()} kg`;

    // Mini tree
    renderMiniTree(score);

    // Tree stage
    const stageInfo = Calculator.getTreeStage(score);
    document.getElementById('tree-stage-overview').textContent = stageInfo.label;
    document.getElementById('mini-tree-progress').style.width = `${Math.round(stageInfo.progress * 100)}%`;
    document.getElementById('mini-progress-label').textContent =
      `${Math.round(stageInfo.progress * 100)}% to next stage`;

    // Quick tips
    if (savedData) {
      const tips = Calculator.getTips(r, savedData).slice(0, 3);
      const tipsList = document.getElementById('quick-tips-list');
      tipsList.innerHTML = tips.map(t =>
        `<div class="quick-tip">${escapeHtml(t.icon)} <strong>${escapeHtml(t.title)}</strong> — ${escapeHtml(t.body.substring(0, 80))}...</div>`
      ).join('');
    }

    // Calc badge hide
    document.getElementById('calc-badge')?.classList.add('hidden');
  };

  // ---- Score Ring ----
  const updateScoreRing = (score) => {
    const ring = document.getElementById('ring-fill');
    if (!ring) return;

    // Add gradient defs
    const svg = ring.closest('svg');
    if (svg && !svg.querySelector('defs')) {
      const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      const grad = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
      grad.setAttribute('id', 'score-gradient');
      grad.setAttribute('x1', '0%'); grad.setAttribute('y1', '0%');
      grad.setAttribute('x2', '100%'); grad.setAttribute('y2', '100%');
      const s1 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
      s1.setAttribute('offset', '0%'); s1.setAttribute('stop-color', '#00e676');
      const s2 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
      s2.setAttribute('offset', '100%'); s2.setAttribute('stop-color', '#1de9b6');
      grad.appendChild(s1); grad.appendChild(s2);
      defs.appendChild(grad);
      svg.insertBefore(defs, svg.firstChild);
    }

    ring.setAttribute('stroke', 'url(#score-gradient)');
    const circumference = 314;
    const offset = circumference - (score / 100) * circumference;
    setTimeout(() => {
      ring.style.strokeDashoffset = offset;
    }, 100);

    animateCounter('eco-score-display', score, 1200);
  };

  // ---- Mini Tree (2D Canvas) ----
  const renderMiniTree = (score) => {
    const canvas = document.getElementById('mini-tree-canvas');
    if (!canvas || typeof THREE === 'undefined') return;
    Tree3D.init(canvas, score, { mini: true });
  };

  // ---- Counter Animation ----
  const animateCounter = (id, target, duration = 1000) => {
    const el = document.getElementById(id);
    if (!el) return;
    const start = performance.now();
    const startVal = parseFloat(el.textContent) || 0;
    const step = (ts) => {
      const progress = Math.min((ts - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(startVal + (target - startVal) * eased);
      el.textContent = current;
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  // ---- XSS Helper ----
  const escapeHtml = (str) => {
    if (typeof str !== 'string') return '';
    return str
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;');
  };

  // ======================================================
  // CALCULATOR SECTION
  // ======================================================
  const TOTAL_STEPS = 5;
  let currentStep = 0;
  let formData = {
    transportMode: null,
    kmPerWeek:     50,
    flightsPerYear: 1,
    flightType:    'short',
    electricityKwh: 150,
    energySource:  'mixed',
    lpgCylinders:  1,
    homeType:      'apartment',
    diet:          null,
    localFood:     'sometimes',
    foodWaste:     'moderate',
    clothesShopping: 'monthly',
    electronicsPerYear: 2,
    onlineShopping: 4,
    recycling:     'sometimes',
    shower:        'medium',
    screenTime:    3,
    ecoActions:    [],
  };

  const updateStepDots = () => {
    document.querySelectorAll('.step-dot').forEach((dot, i) => {
      dot.classList.toggle('active', i === currentStep);
      dot.classList.toggle('done',   i < currentStep);
    });
    document.getElementById('calc-step-label').textContent = `Step ${currentStep + 1} of ${TOTAL_STEPS}`;
  };

  const showStep = (stepNum) => {
    document.querySelectorAll('.calc-step').forEach((el, i) => {
      el.classList.toggle('hidden', i !== stepNum);
    });
    document.getElementById('calc-prev').classList.toggle('hidden', stepNum === 0);
    document.getElementById('calc-next').classList.toggle('hidden', stepNum === TOTAL_STEPS - 1);
    document.getElementById('calc-submit').classList.toggle('hidden', stepNum !== TOTAL_STEPS - 1);
    updateStepDots();
    updateLivePreview();
  };

  // Transport mode selection
  document.querySelectorAll('.transport-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.transport-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      formData.transportMode = btn.dataset.value;
      document.getElementById('transport-mode-error').textContent = '';
    });
  });

  // Diet selection
  document.querySelectorAll('.diet-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.diet-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      formData.diet = btn.dataset.value;
      document.getElementById('diet-error').textContent = '';
    });
  });

  // Pill buttons
  const initPills = (containerId, dataKey) => {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.querySelectorAll('.pill-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        container.querySelectorAll('.pill-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        formData[dataKey] = btn.dataset.value;
        updateLivePreview();
      });
    });
  };

  initPills('flight-type-pills',      'flightType');
  initPills('energy-source-pills',    'energySource');
  initPills('home-type-pills',        'homeType');
  initPills('local-food-pills',       'localFood');
  initPills('food-waste-pills',       'foodWaste');
  initPills('clothes-shopping-pills', 'clothesShopping');
  initPills('recycling-pills',        'recycling');
  initPills('shower-pills',           'shower');

  // Sliders
  const initSlider = (sliderId, displayId, dataKey, unit, decimals = 0) => {
    const slider  = document.getElementById(sliderId);
    const display = document.getElementById(displayId);
    if (!slider || !display) return;
    slider.addEventListener('input', () => {
      const val = parseFloat(slider.value);
      formData[dataKey] = val;
      display.textContent = `${decimals ? val.toFixed(1) : val} ${unit}`;
      updateLivePreview();
    });
  };

  initSlider('km-per-week',        'km-value',              'kmPerWeek',          'km');
  initSlider('flights-per-year',   'flights-value',         'flightsPerYear',     'flight(s)');
  initSlider('electricity-kwh',    'electricity-value',     'electricityKwh',     'kWh');
  initSlider('lpg-cylinders',      'lpg-value',             'lpgCylinders',       'cylinder(s)', 1);
  initSlider('electronics-per-year','electronics-value',    'electronicsPerYear', 'items');
  initSlider('online-shopping',    'online-shopping-value', 'onlineShopping',     'deliveries');
  initSlider('screen-time',        'screen-time-value',     'screenTime',         'hours', 1);

  // Eco actions checkboxes
  document.querySelectorAll('input[name="ecoAction"]').forEach(cb => {
    cb.addEventListener('change', () => {
      formData.ecoActions = Array.from(document.querySelectorAll('input[name="ecoAction"]:checked'))
        .map(c => c.value);
      updateLivePreview();
    });
  });

  // Live Preview
  const updateLivePreview = () => {
    if (!formData.transportMode) formData.transportMode = 'car';
    if (!formData.diet) formData.diet = 'mixed';
    const r = Calculator.calculate(formData);
    document.getElementById('live-co2').textContent = `${r.total.toLocaleString()} kg CO₂/yr`;
  };

  // Step navigation
  const validateStep = (step) => {
    if (step === 0 && !formData.transportMode) {
      document.getElementById('transport-mode-error').textContent = 'Please select a transport mode.';
      return false;
    }
    if (step === 2 && !formData.diet) {
      document.getElementById('diet-error').textContent = 'Please select your dietary preference.';
      return false;
    }
    return true;
  };

  document.getElementById('calc-next').addEventListener('click', () => {
    if (!validateStep(currentStep)) return;
    if (currentStep < TOTAL_STEPS - 1) {
      currentStep++;
      showStep(currentStep);
    }
  });

  document.getElementById('calc-prev').addEventListener('click', () => {
    if (currentStep > 0) {
      currentStep--;
      showStep(currentStep);
    }
  });

  // Form submit
  document.getElementById('carbon-calculator-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validateStep(currentStep)) return;

    const submitBtn = document.getElementById('calc-submit');
    const spinner   = document.getElementById('calc-spinner');
    const text      = document.getElementById('calc-submit-text');
    submitBtn.disabled = true;
    spinner.hidden = false;
    text.hidden = true;

    // Simulate processing delay
    await new Promise(r => setTimeout(r, 800));

    const results = Calculator.calculate(formData);
    const stageInfo = Calculator.getTreeStage(results.ecoScore);

    // Save to user storage
    Auth.updateUserData('carbonData', formData);
    Auth.updateUserData('results', results);

    // Push to history
    const histEntry = {
      date:     new Date().toISOString(),
      ecoScore: results.ecoScore,
      total:    results.total,
    };
    const currentUser = Auth.getCurrentUser();
    const history = currentUser?.history || [];
    history.push(histEntry);
    Auth.updateUserData('history', history.slice(-20)); // Keep last 20

    submitBtn.disabled = false;
    spinner.hidden = true;
    text.hidden = false;

    // Show result modal
    showResultModal(results, stageInfo);
  });

  // ======================================================
  // RESULT MODAL
  // ======================================================
  const showResultModal = (results, stageInfo) => {
    const modal = document.getElementById('result-modal');
    const treeEmojis = ['🌱', '🌿', '🌳', '🌲', '✨🌳'];
    const emoji = treeEmojis[stageInfo.index] || '🌱';

    document.getElementById('modal-tree-anim').textContent = emoji;
    document.getElementById('modal-score-num').textContent = results.ecoScore;
    document.getElementById('modal-total-co2').textContent = `${results.total.toLocaleString()} kg CO₂/yr`;

    const gradeInfo = Calculator.getScoreGrade(results.ecoScore);
    document.getElementById('modal-title').textContent = `${gradeInfo.grade}`;

    const messages = {
      seedling: "You're just getting started. Every green choice counts! 🌱",
      sprout:   "Good progress! You're becoming more eco-aware. Keep growing! 🌿",
      sapling:  "You're making a real difference. Your tree is thriving! 🌳",
      mature:   "Impressive! You're a true eco-hero. Your tree stands tall! 🌲",
      ancient:  "Extraordinary! You're an Eco Champion. Your tree is legendary! ✨",
    };
    document.getElementById('modal-message').textContent = messages[stageInfo.stage];

    modal.classList.remove('hidden');

    // Animate score counter
    animateCounter('modal-score-num', results.ecoScore, 1000);

    // GSAP entrance animation
    if (typeof gsap !== 'undefined') {
      gsap.from('#result-modal-card', {
        scale: 0.8, opacity: 0, duration: 0.4, ease: 'back.out(1.7)',
      });
    }
  };

  document.getElementById('modal-close').addEventListener('click', () => {
    document.getElementById('result-modal').classList.add('hidden');
    // Reload user and refresh
    refreshOverview();
  });
  document.getElementById('modal-ok').addEventListener('click', () => {
    document.getElementById('result-modal').classList.add('hidden');
    refreshOverview();
  });
  document.getElementById('modal-view-tree').addEventListener('click', () => {
    document.getElementById('result-modal').classList.add('hidden');
    navigateTo('tree');
  });

  // ======================================================
  // TREE SECTION
  // ======================================================
  let treeInitialized = false;
  const initTreeSection = () => {
    const score = Auth.getCurrentUser()?.results?.ecoScore || 0;
    const canvas = document.getElementById('main-tree-canvas');
    if (!canvas || typeof THREE === 'undefined') return;

    Tree3D.init(canvas, score);
    treeInitialized = true;

    // Update UI
    document.getElementById('tree-score-display').textContent = `Eco Score: ${score}`;
    const stageInfo = Calculator.getTreeStage(score);
    document.getElementById('tree-stage-text').textContent = stageInfo.label;
    document.getElementById('tree-stage-badge').querySelector('span').textContent = stageInfo.label;

    // Stage markers
    const stages = ['seedling', 'sprout', 'sapling', 'mature', 'ancient'];
    stages.forEach((st, i) => {
      const statusEl = document.getElementById(`status-${st}`);
      const stageEl  = document.getElementById(`stage-${st}`);
      if (!statusEl || !stageEl) return;
      if (i < stageInfo.index) {
        statusEl.className = 'stage-status done';
        stageEl.classList.add('current');
      } else if (i === stageInfo.index) {
        statusEl.className = 'stage-status active';
        stageEl.classList.add('current');
      } else {
        statusEl.className = 'stage-status';
      }
    });

    // Controls
    document.getElementById('tree-reset-cam')?.addEventListener('click', () => {
      Tree3D.resetCamera(canvas);
    });
    let rotating = true;
    document.getElementById('tree-auto-rotate')?.addEventListener('click', () => {
      rotating = !rotating;
      Tree3D.setAutoRotate(rotating);
    });
  };

  // Fun facts rotation
  const facts = [
    'A mature oak tree absorbs ~22 kg of CO₂ per year and produces enough oxygen for two people.',
    'Forests cover about 31% of the Earth\'s land area and absorb ~2.6 billion tonnes of CO₂ annually.',
    'Planting 1 trillion trees could capture about 25% of current annual global carbon emissions.',
    'A single car produces about 4.6 metric tonnes of CO₂ per year on average.',
    'Going vegetarian for one year saves approximately 0.5 tonnes of CO₂ — equivalent to flying from Mumbai to London!',
    'Solar panels generate electricity with 20x less CO₂ than coal power plants.',
    'Every kg of food wasted generates 3.3 kg of CO₂ during disposal.',
    'Cycling instead of driving 10 km per day saves about 1.3 tonnes of CO₂ per year.',
  ];
  let factIdx = 0;
  document.getElementById('next-fact')?.addEventListener('click', () => {
    factIdx = (factIdx + 1) % facts.length;
    document.getElementById('fun-fact-display').textContent = facts[factIdx];
  });

  // Share button
  document.getElementById('share-btn')?.addEventListener('click', () => {
    const score = Auth.getCurrentUser()?.results?.ecoScore || '--';
    const name  = Auth.getCurrentUser()?.name || 'Eco Warrior';
    const stageInfo = Calculator.getTreeStage(parseInt(score));
    const treeEmojis = ['🌱', '🌿', '🌳', '🌲', '✨🌳'];

    document.getElementById('share-score-val').textContent = score;
    document.getElementById('share-name-val').textContent = escapeHtml(name);
    document.getElementById('share-tree-emoji').textContent = treeEmojis[stageInfo?.index || 0];
    document.getElementById('share-modal').classList.remove('hidden');
  });
  document.getElementById('share-modal-close')?.addEventListener('click', () => {
    document.getElementById('share-modal').classList.add('hidden');
  });
  document.getElementById('copy-share-text')?.addEventListener('click', () => {
    const score = Auth.getCurrentUser()?.results?.ecoScore || '--';
    const text = `🌿 EcoTrace: My Eco Score is ${score}/100! I'm growing my virtual tree and reducing my carbon footprint. Join me at EcoTrace!`;
    navigator.clipboard?.writeText(text).then(() => {
      const btn = document.getElementById('copy-share-text');
      btn.textContent = '✓ Copied!';
      setTimeout(() => { btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg> Copy Text'; }, 2000);
    });
  });

  // ======================================================
  // HISTORY SECTION
  // ======================================================
  const initHistorySection = () => {
    const user = Auth.getCurrentUser();
    const history = user?.history || [];
    const list = document.getElementById('history-list');
    const noMsg = document.getElementById('no-history-msg');

    if (history.length === 0) {
      list.innerHTML = '<div class="no-history-item">No calculations yet. Complete the calculator to start tracking!</div>';
      if (noMsg) noMsg.style.display = 'flex';
      return;
    }

    if (noMsg) noMsg.style.display = 'none';
    list.innerHTML = [...history].reverse().map(item => {
      const d = new Date(item.date);
      const dateStr = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
      const stageInfo = Calculator.getTreeStage(item.ecoScore);
      return `<div class="history-item">
        <span class="history-item-date">${dateStr}</span>
        <span class="history-item-score">Eco Score: ${item.ecoScore}/100 ${stageInfo.label.split(' ')[0]}</span>
        <span class="history-item-co2">${item.total.toLocaleString()} kg CO₂/yr</span>
      </div>`;
    }).join('');

    // Draw chart
    drawHistoryChart(history);
  };

  // ======================================================
  // SIMPLE CHART (Canvas 2D)
  // ======================================================
  const drawHistoryChart = (history) => {
    const canvas = document.getElementById('history-chart');
    if (!canvas || history.length < 1) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;

    ctx.clearRect(0, 0, W, H);

    const scores = history.map(h => h.ecoScore);
    const minS = 0, maxS = 100;
    const padX = 50, padY = 30;
    const chartW = W - padX * 2;
    const chartH = H - padY * 2;

    // Grid
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = padY + chartH - (i / 4) * chartH;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(W - padX, y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(165,214,167,0.5)';
      ctx.font = '11px Inter, sans-serif';
      ctx.fillText(`${i * 25}`, padX - 30, y + 4);
    }

    if (scores.length < 2) {
      // Single point
      const x = padX + chartW / 2;
      const y = padY + chartH - ((scores[0] - minS) / (maxS - minS)) * chartH;
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#00e676';
      ctx.fill();
      return;
    }

    // Line
    const gradient = ctx.createLinearGradient(0, 0, W, 0);
    gradient.addColorStop(0, '#00e676');
    gradient.addColorStop(1, '#1de9b6');

    ctx.beginPath();
    scores.forEach((s, i) => {
      const x = padX + (i / (scores.length - 1)) * chartW;
      const y = padY + chartH - ((s - minS) / (maxS - minS)) * chartH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Fill under line
    ctx.lineTo(padX + chartW, padY + chartH);
    ctx.lineTo(padX, padY + chartH);
    ctx.closePath();
    const areaGrad = ctx.createLinearGradient(0, padY, 0, padY + chartH);
    areaGrad.addColorStop(0, 'rgba(0,230,118,0.15)');
    areaGrad.addColorStop(1, 'rgba(0,230,118,0)');
    ctx.fillStyle = areaGrad;
    ctx.fill();

    // Points
    scores.forEach((s, i) => {
      const x = padX + (i / (scores.length - 1)) * chartW;
      const y = padY + chartH - ((s - minS) / (maxS - minS)) * chartH;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#00e676';
      ctx.fill();
      ctx.strokeStyle = '#030b03';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Label
      ctx.fillStyle = 'rgba(165,214,167,0.8)';
      ctx.font = '10px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(s, x, y - 10);
    });
  };

  // ======================================================
  // TIPS SECTION
  // ======================================================
  const initTipsSection = () => {
    const user = Auth.getCurrentUser();
    const results = user?.results;
    const data    = user?.carbonData;
    const grid    = document.getElementById('tips-grid');

    let tips;
    if (results && data) {
      tips = Calculator.getTips(results, data);
    } else {
      // Generic tips
      tips = [
        { icon: '🚌', category: 'Transport', title: 'Use Public Transport', body: 'Switching from car to bus or metro can save over 800 kg CO₂ per year.', impact: 'Save ~800 kg CO₂/year' },
        { icon: '☀️', category: 'Energy',    title: 'Go Solar',              body: 'Install rooftop solar panels to cut electricity emissions by up to 90%.', impact: 'Save ~600 kg CO₂/year' },
        { icon: '🥗', category: 'Food',      title: 'Eat Less Meat',         body: 'Reduce meat consumption by 50% to save 400-600 kg CO₂ annually.', impact: 'Save ~400 kg CO₂/year' },
        { icon: '♻️', category: 'Shopping',  title: 'Recycle Everything',    body: 'Proper waste separation and recycling reduces landfill methane emissions.', impact: 'Save ~120 kg CO₂/year' },
        { icon: '💡', category: 'Energy',    title: 'LED Lights',            body: 'Replace all incandescent bulbs with LED to use 75% less energy.', impact: 'Save ~100 kg CO₂/year' },
        { icon: '🚲', category: 'Transport', title: 'Bike Short Distances',   body: 'For trips under 5 km, cycling saves ~1 kg CO₂ per trip.', impact: 'Save ~50–300 kg CO₂/year' },
      ];
    }

    grid.innerHTML = tips.map(t => `
      <div class="tip-card">
        <div class="tip-card-icon">${escapeHtml(t.icon)}</div>
        <div class="tip-card-category">${escapeHtml(t.category)}</div>
        <h3>${escapeHtml(t.title)}</h3>
        <p>${escapeHtml(t.body)}</p>
        <div class="tip-impact">💚 ${escapeHtml(t.impact)}</div>
      </div>
    `).join('');
  };

  // ======================================================
  // INITIAL LOAD
  // ======================================================
  refreshOverview();
  renderMiniTree(savedResults?.ecoScore || 0);

  // If no data, show the calculator badge
  if (!savedResults) {
    document.getElementById('calc-badge')?.classList.remove('hidden');
  }

  // Initialize GSAP animations for dashboard
  if (typeof gsap !== 'undefined') {
    gsap.from('.score-cards, .overview-lower', {
      opacity: 0, y: 30, duration: 0.6, stagger: 0.1, ease: 'power2.out',
    });
  }
});
