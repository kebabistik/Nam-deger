(() => {
  const $ = (sel) => document.querySelector(sel);

  const startScreen = $("#startScreen");
  const gameScreen = $("#gameScreen");
  const endScreen = $("#endScreen");

  const startBtn = $("#startBtn");
  const restartBtn = $("#restartBtn");

  const scoreEl = $("#score");
  const timeEl = $("#time");

  const motivationEl = $("#motivation");
  const boardEl = $("#board");

  const holeEls = Array.from(document.querySelectorAll(".hole"));

  const GAME_DURATION_MS = 30_000;
  const NORMAL_POINTS = 1;
  const LOVE_POINTS = 4;
  const LOVE_CHANCE = 0.14; // Kalpli ayı nadir

  // Ayıcık görünme süresi (yakalamak için kısa ama tepki verecek kadar)
  const VISIBLE_MIN_MS = 420;
  const VISIBLE_MAX_MS = 860;

  // Ayıcık çıkış aralığı (tek bir ayıcık olacak şekilde sırayla)
  const SPAWN_DELAY_MIN_MS = 180;
  const SPAWN_DELAY_MAX_MS = 520;

  const hitMessages = ["Harika!", "Güzel refleks!", "Hızlıydın!", "Kapabildin!"];
  const loveHitBase = "Şanslı isabet!";
  const loveHitExtras = ["Şanslı çekiş!", "Çok hızlıydı!"];
  const missMessages = ["Hop!", "Tekrar dene!"];
  const infoMessages = ["Odaklan!", "Bir tane daha geliyor!", "Devam et!"];

  let running = false;
  let score = 0;
  let endAt = 0;

  let audioCtx = null;
  let audioUnlocked = false;

  let tickInterval = null;
  let spawnTimeout = null;
  let active = null; // { id, holeEl, variant, points, hideTimeout, element }
  let bearIdSeq = 1;

  const leaderboardKey = "bearHuntLeaderboard_v1";
  const leaderboardTop = 3;
  const maxStored = 60;

  const playerInput = $("#playerName");
  let currentPlayerName = "Oyuncu";

  function randInt(min, maxInclusive) {
    return Math.floor(Math.random() * (maxInclusive - min + 1)) + min;
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function setScreen(which) {
    startScreen.classList.remove("active");
    gameScreen.classList.remove("active");
    endScreen.classList.remove("active");
    which.classList.add("active");
  }

  function showMotivation(text) {
    if (!motivationEl) return;
    motivationEl.textContent = text;
    motivationEl.classList.remove("show");
    // Reflow to restart animation on the same frame
    // eslint-disable-next-line no-unused-expressions
    motivationEl.offsetWidth;
    motivationEl.classList.add("show");
    window.clearTimeout(showMotivation._t);
    showMotivation._t = window.setTimeout(() => {
      motivationEl.classList.remove("show");
    }, 900);
  }

  function initStars() {
    const starsRoot = document.getElementById("stars");
    if (!starsRoot) return;
    // Çok fazla DOM yaratmadan, yeterince “yıldızlı” görünüm
    const count = 90;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const s = document.createElement("span");
      s.className = "star";
      const left = Math.random() * 100;
      const top = Math.random() * 100;
      const size = Math.random() < 0.18 ? 3 : 2;
      s.style.left = `${left}%`;
      s.style.top = `${top}%`;
      s.style.width = `${size}px`;
      s.style.height = `${size}px`;
      s.style.setProperty("--tw", `${2.2 + Math.random() * 2.8}s`);
      s.style.setProperty("--td", `${Math.random() * 2.2}s`);
      s.style.opacity = String(0.2 + Math.random() * 0.55);
      frag.appendChild(s);
    }
    starsRoot.appendChild(frag);
  }

  function unlockAudio() {
    if (audioUnlocked) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = new Ctx();
      audioCtx.resume?.();
      audioUnlocked = true;
    } catch {
      // Ses kapalı/engelli olabilir; oyunu yine de oynat.
      audioUnlocked = false;
    }
  }

  function playSFX(kind) {
    if (!audioUnlocked || !audioCtx) return;

    const now = audioCtx.currentTime;
    const master = audioCtx.createGain();
    master.gain.value = 0.03; // tatlı, düşük ses
    master.connect(audioCtx.destination);

    const osc = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    const osc3 = audioCtx.createOscillator();

    osc.type = "triangle";
    osc2.type = "sine";
    osc3.type = "sine";

    const makeEnv = (attack, peak, decay, duration) => {
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(0.0001, now);
      master.gain.exponentialRampToValueAtTime(peak, now + attack);
      master.gain.exponentialRampToValueAtTime(0.0001, now + attack + decay);
      return duration;
    };

    if (kind === "boing") {
      const dur = makeEnv(0.005, 0.045, 0.055, 0.08);
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + dur);
      osc.connect(master);
      osc.start(now);
      osc.stop(now + dur);
      return;
    }

    if (kind === "pop") {
      const dur = makeEnv(0.002, 0.045, 0.045, 0.07);
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + dur);
      osc.connect(master);
      osc.start(now);
      osc.stop(now + dur);
      return;
    }

    if (kind === "bling") {
      const dur = makeEnv(0.002, 0.05, 0.08, 0.11);
      osc.frequency.setValueAtTime(1240, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + dur);
      osc2.frequency.setValueAtTime(1760, now);
      osc2.frequency.exponentialRampToValueAtTime(1320, now + dur);
      osc3.frequency.setValueAtTime(2100, now);
      osc3.frequency.exponentialRampToValueAtTime(1600, now + dur);
      osc.connect(master);
      osc2.connect(master);
      osc3.connect(master);
      osc.start(now);
      osc2.start(now);
      osc3.start(now);
      osc.stop(now + dur);
      osc2.stop(now + dur);
      osc3.stop(now + dur);
      return;
    }

    // Victory (zafer)
    if (kind === "victory") {
      const dur = 0.28;
      master.gain.value = 0.035;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(0.0001, now);
      master.gain.exponentialRampToValueAtTime(0.05, now + 0.02);
      master.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      const freqs = [523.25, 659.25, 783.99, 1046.5];
      const baseOsc = audioCtx.createOscillator();
      const baseGain = audioCtx.createGain();
      baseOsc.type = "sine";
      baseGain.gain.value = 0.9;
      baseOsc.connect(baseGain);
      baseGain.connect(master);

      let t = now;
      for (const f of freqs) {
        baseOsc.frequency.setValueAtTime(f, t);
        t += 0.07;
      }
      baseOsc.start(now);
      baseOsc.stop(now + dur);
      return;
    }
  }

  function createHeartBurst(holeEl, isLove) {
    const burst = document.createElement("div");
    burst.className = "heartBurst";

    const count = isLove ? 10 : 5;
    const size = isLove ? 18 : 14;

    for (let i = 0; i < count; i++) {
      const h = document.createElement("span");
      h.className = "heartParticle";
      h.textContent = "❤️";

      const angle = (Math.PI * 2 * i) / count + (Math.random() * 0.3 - 0.15);
      const dx = Math.cos(angle) * (12 + Math.random() * 20);
      const dy = -1 * (26 + Math.random() * (isLove ? 44 : 34));

      h.style.setProperty("--dx", `${dx}px`);
      h.style.setProperty("--dy", `${dy}px`);
      h.style.setProperty("--fs", `${size + Math.random() * 4}px`);
      burst.appendChild(h);
    }

    holeEl.appendChild(burst);
    window.setTimeout(() => burst.remove(), 560);
  }

  function loadLeaderboard() {
    try {
      const raw = localStorage.getItem(leaderboardKey);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((x) => x && typeof x.name === "string" && typeof x.score === "number");
    } catch {
      return [];
    }
  }

  function saveLeaderboardEntry(name, entryScore) {
    const list = loadLeaderboard();
    list.push({ name, score: entryScore, t: Date.now() });
    list.sort((a, b) => b.score - a.score || b.t - a.t);
    localStorage.setItem(leaderboardKey, JSON.stringify(list.slice(0, maxStored)));
  }

  function updateLeaderboardUI() {
    const listEl = $("#leaderboardList");
    if (!listEl) return;
    const list = loadLeaderboard();
    const top = list.slice(0, leaderboardTop);

    const total = leaderboardTop;
    listEl.innerHTML = "";
    for (let i = 0; i < total; i++) {
      const item = top[i];
      if (item) {
        const li = document.createElement("li");
        li.className = "leaderboard__item";
        li.textContent = `${i + 1}. ${item.name} – ${item.score}`;
        listEl.appendChild(li);
      } else {
        const li = document.createElement("li");
        li.className = "leaderboard__item";
        li.textContent = `${i + 1}. Oyuncu – 0`;
        listEl.appendChild(li);
      }
    }
  }

  function variantToPoints(variant) {
    if (variant === "love") return LOVE_POINTS;
    return NORMAL_POINTS;
  }

  function createBearSVG(variant) {
    // Basit “tatlı” teddy çizimi (SVG). Aksesuarlar varyantlara göre eklenir.
    const baseTop = "#c68642";
    const baseBottom = "#9a5b2e";
    const outline = "rgba(0,0,0,.12)";

    const loveOverlay =
      variant === "love"
        ? `
        <g>
          <!-- Kalp göğüs -->
          <path d="M60 90
                   C55 82 45 78 40 85
                   C35 92 40 100 50 104
                   C55 106 58 106 60 104
                   C62 106 65 106 70 104
                   C80 100 85 92 80 85
                   C75 78 65 82 60 90 Z"
                fill="#ff4fa6" opacity="0.95" stroke="rgba(0,0,0,.10)" stroke-width="2"/>
          <path d="M60 92
                   C57 86 50 84 46 88
                   C42 92 46 98 54 100
                   C57 101 59 101 60 100
                   C61 101 63 101 66 100
                   C74 98 78 92 74 88
                   C70 84 63 86 60 92 Z"
                fill="rgba(255,255,255,.25)"/>
        </g>
      `
        : "";

    return `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" aria-hidden="true">
        <defs>
          <linearGradient id="gBody" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="${baseTop}" />
            <stop offset="1" stop-color="${baseBottom}" />
          </linearGradient>
        </defs>

        <!-- Kulaklar -->
        <circle cx="36" cy="44" r="15" fill="url(#gBody)" stroke="${outline}" stroke-width="2" />
        <circle cx="84" cy="44" r="15" fill="url(#gBody)" stroke="${outline}" stroke-width="2" />

        <!-- Kafa -->
        <circle cx="60" cy="55" r="30" fill="url(#gBody)" stroke="${outline}" stroke-width="2" />

        <!-- Yüz -->
        <circle cx="49" cy="56" r="5.2" fill="#0b1220" opacity="0.92" />
        <circle cx="71" cy="56" r="5.2" fill="#0b1220" opacity="0.92" />
        <circle cx="47.7" cy="54.6" r="1.6" fill="#ffffff" opacity="0.55" />
        <circle cx="69.7" cy="54.6" r="1.6" fill="#ffffff" opacity="0.55" />
        <ellipse cx="60" cy="66" rx="6.2" ry="4.1" fill="rgba(11,18,32,.18)" />
        <path d="M52 72 Q60 79 68 72" stroke="#0b1220" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.85" />

        <!-- Vücut -->
        <path d="M25 96 C28 78 40 73 50 75 C55 76 60 80 60 80 C60 80 65 76 70 75 C80 73 92 78 95 96
                 C98 108 22 108 25 96 Z" fill="url(#gBody)" stroke="${outline}" stroke-width="2"/>

        <!-- Kollar -->
        <path d="M34 86 C26 84 22 76 25 69 C28 63 35 63 40 70" fill="none" stroke="url(#gBody)" stroke-width="10" stroke-linecap="round" opacity="0.95"/>
        <path d="M86 86 C94 84 98 76 95 69 C92 63 85 63 80 70" fill="none" stroke="url(#gBody)" stroke-width="10" stroke-linecap="round" opacity="0.95"/>

        ${loveOverlay}
      </svg>
    `;
  }

  function createExplosion(holeEl, variant) {
    const explosion = document.createElement("div");
    explosion.className = "explosion";

    // Daha “şeker” bir patlama: küçük partiküller
    const particleCount = variant === "love" ? 18 : 12;

    for (let i = 0; i < particleCount; i++) {
      const p = document.createElement("span");
      p.className = "particle";
      const angle = (Math.PI * 2 * i) / particleCount + Math.random() * 0.3;
      const dx = Math.cos(angle) * randInt(14, 32);
      const dy = Math.sin(angle) * randInt(10, 36) - randInt(6, 18);

      p.style.setProperty("--dx", `${dx}px`);
      p.style.setProperty("--dy", `${dy}px`);
      p.style.setProperty("--size", `${randInt(6, variant === "love" ? 10 : 9)}px`);
      p.style.setProperty("--delay", `${randInt(0, 30)}ms`);
      p.style.setProperty(
        "--color",
        variant === "love"
          ? i % 3 === 0
            ? "#ff7abf"
            : "#ff4fa6"
          : i % 3 === 0
            ? "#93c5fd"
            : "#ffffff"
      );
      explosion.appendChild(p);
    }

    holeEl.appendChild(explosion);
    window.setTimeout(() => explosion.remove(), 380);
  }

  function hideBear({ reason = "miss" } = {}) {
    if (!active) return;
    const current = active;
    if (current.hideTimeout) window.clearTimeout(current.hideTimeout);

    active = null;

    if (reason === "hit") return; // hit'te zaten temizliyoruz
    if (current.element) {
      current.element.classList.add("bearWrap--miss");
      window.setTimeout(() => {
        current.element?.remove();
      }, 140);
    }
  }

  function scheduleNextSpawn() {
    if (!running) return;
    const delay = randInt(SPAWN_DELAY_MIN_MS, SPAWN_DELAY_MAX_MS);
    spawnTimeout = window.setTimeout(() => {
      spawnBear();
    }, delay);
  }

  function chooseVariant() {
    return Math.random() < LOVE_CHANCE ? "love" : "normal";
  }

  function spawnBear() {
    if (!running) return;
    if (active) return; // tek ayıcık

    const holeEl = holeEls[randInt(0, holeEls.length - 1)];
    if (!holeEl) return;

    const variant = chooseVariant();
    const points = variantToPoints(variant);
    const id = bearIdSeq++;

    const bearWrap = document.createElement("div");
    bearWrap.className = "bearWrap bearWrap--enter";
    bearWrap.dataset.variant = variant;
    bearWrap.dataset.bearId = String(id);
    bearWrap.innerHTML = createBearSVG(variant);

    const activeItem = {
      id,
      holeEl,
      variant,
      points,
      hideTimeout: null,
      element: bearWrap,
    };
    active = activeItem;

    holeEl.appendChild(bearWrap);
    playSFX("boing");

    // Ayıcık belirli süre sonra kaybolur (yakalanmazsa puan yok)
    const visibleMs = randInt(VISIBLE_MIN_MS, VISIBLE_MAX_MS);
    activeItem.hideTimeout = window.setTimeout(() => {
      if (!running) return;
      // Zaman dolduysa skorla uğraşma
      if (performance.now() >= endAt) {
        return;
      }
      // Kaçtı: küçük mesaj bazen gelsin
      if (Math.random() < 0.15) showMotivation(pick(missMessages));
      hideBear({ reason: "miss" });
      scheduleNextSpawn();
    }, visibleMs);

    bearWrap.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (!running) return;
        if (!active || active.id !== id) return; // başka ayıcıkla çakışma olmasın

        const isLove = variant === "love";

        // Vurulunca: küçük kalp animasyonu + mesaj
        showMotivation(isLove ? loveHitBase : pick(hitMessages));
        createHeartBurst(holeEl, isLove);

        // Özel: bazen ekstra hafif love mesajı
        if (isLove && Math.random() < 0.45) {
          window.setTimeout(() => {
            showMotivation(pick(loveHitExtras));
          }, 420);
        }

        score += points;
        scoreEl.textContent = String(score);

        // Ses
        playSFX(isLove ? "bling" : "pop");

        // Patlama ve temizleme
        createExplosion(holeEl, variant);
        bearWrap.classList.add("bearWrap--hit");

        // Timeout çakışmasını temizle
        if (active.hideTimeout) window.clearTimeout(active.hideTimeout);
        active = null;

        window.setTimeout(() => {
          bearWrap.remove();
        }, 140);

        // Süre bittiyse bitir
        if (performance.now() >= endAt) {
          endGame();
          return;
        }

        scheduleNextSpawn();
      },
      { passive: false }
    );

    // Oyun sırasında bazen motivasyon mesajı (yakalanacak ayıcık çıkmadan önce)
    if (Math.random() < 0.12) showMotivation(pick(infoMessages));
  }

  function endGame() {
    if (!running) return;
    running = false;

    if (tickInterval) window.clearInterval(tickInterval);
    if (spawnTimeout) window.clearTimeout(spawnTimeout);
    if (active?.hideTimeout) window.clearTimeout(active.hideTimeout);

    // Aktif ayıyı temizle
    if (active?.element) active.element.remove();
    active = null;

    const final = score;
    scoreEl.textContent = String(final);
    timeEl.textContent = "0";

    const endTitle =
      final >= 30 ? "Vay canına!" : final >= 20 ? "Çok iyi!" : final >= 10 ? "Fena değil!" : "Bir daha dene!";
    $("#endTitle").textContent = endTitle;

    const finalSeconds = Math.round(GAME_DURATION_MS / 1000);
    $("#finalScore").textContent = String(final);
    $("#finalTime").textContent = `${finalSeconds}s`;

    const bigCongrats = $("#bigCongrats");
    const isImpressive = final >= 30;
    if (bigCongrats) bigCongrats.hidden = !isImpressive;

    // Leaderboard (localStorage)
    const name = (currentPlayerName || "Oyuncu").trim() || "Oyuncu";
    saveLeaderboardEntry(name, final);
    updateLeaderboardUI();

    // Ses: zafer
    playSFX("victory");

    setScreen(endScreen);
  }

  function startGame() {
    unlockAudio();
    const typedName = (playerInput?.value || "").trim();
    currentPlayerName = typedName || "Oyuncu";

    // Ön temizlik (restart vs.)
    if (tickInterval) window.clearInterval(tickInterval);
    if (spawnTimeout) window.clearTimeout(spawnTimeout);
    if (active?.hideTimeout) window.clearTimeout(active.hideTimeout);
    if (active?.element) active.element.remove();
    active = null;

    score = 0;
    scoreEl.textContent = "0";
    timeEl.textContent = "30";
    motivationEl.textContent = "";
    motivationEl.classList.remove("show");

    running = true;
    const now = performance.now();
    endAt = now + GAME_DURATION_MS;

    setScreen(gameScreen);

    // Timer: sadece ekrandaki sayacı güncelle
    if (tickInterval) window.clearInterval(tickInterval);
    tickInterval = window.setInterval(() => {
      const remainingMs = endAt - performance.now();
      const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
      timeEl.textContent = String(remainingSec);
      if (remainingMs <= 0) endGame();
    }, 120);

    // İlk spawn kısa gecikmeyle başlasın
    if (spawnTimeout) window.clearTimeout(spawnTimeout);
    spawnTimeout = window.setTimeout(() => spawnBear(), 240);
  }

  function resetAndStart() {
    startGame();
  }

  initStars();
  updateLeaderboardUI();

  startBtn.addEventListener("click", resetAndStart);
  restartBtn.addEventListener("click", resetAndStart);
  window.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      if (!running && startScreen.classList.contains("active")) startGame();
      if (!running && endScreen.classList.contains("active")) startGame();
    }
  });

  // Mobilde gereksiz kaydırmayı azalt
  window.addEventListener(
    "touchmove",
    (e) => {
      if (running) e.preventDefault();
    },
    { passive: false }
  );
})();

