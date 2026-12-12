import { wordList, planets, updateNotes } from "./assets.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// Firebase 初期化
const firebaseConfig = {
  apiKey: "AIzaSyCDI5Nl3dAPiZqua1vtzwKN5I_eb1yJiIE",
  authDomain: "typing-planet-62f50.firebaseapp.com",
  databaseURL: "https://typing-planet-62f50-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "typing-planet-62f50",
  storageBucket: "typing-planet-62f50.firebasestorage.app",
  messagingSenderId: "758471959013",
  appId: "1:758471959013:web:272d6a74a45bac2cbdcf0c",
  measurementId: "G-XC88LX27L2"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let gameState = "standby";
let score = 0;
let missCount = 0;
let timeLeft = 60;
let timerId = null;
let countIntervalId = null;

let currentWordObj = null;
let typedIndex = 0;
let activeRomas = [];

// ハイスコアと最高到達レベルをローカルストレージから読み込む
let highscore = Number(localStorage.getItem("typing_planet_highscore")) || 0;
let highscoreLevel = localStorage.getItem("typing_planet_highlevel") || "Lv.1 小さな隕石";

// 解放されたレベルのリスト（データがなければ初期状態として「Lv.1」のみ）
let unlockedLevels = JSON.parse(localStorage.getItem("typing_planet_unlocked_levels")) || [1];

// プレイヤーレベルと経験値（ハイスコアリセットとは別で永続保存）
let playerLevel = Number(localStorage.getItem("typing_planet_player_level")) || 1;
let playerExp = Number(localStorage.getItem("typing_planet_player_exp")) || 0;

// アカウント状態管理
let authMode = "signin"; // "signin" または "signup"
let currentUser = null; // { uid, username }

const containerEl = document.getElementById("game-container");
const jpEl = document.getElementById("japanese-word");
const romaEl = document.getElementById("romaji-word");
const scoreEl = document.getElementById("score");
const missEl = document.getElementById("miss");
const timerEl = document.getElementById("timer");
const highscoreValEl = document.getElementById("highscore-val");
const highscoreLevelEl = document.getElementById("highscore-level");
const playerLevelValEl = document.getElementById("player-level-val");
const playerExpValEl = document.getElementById("player-exp-val");
const playerExpGaugeBarEl = document.getElementById("player-exp-gauge-bar");

const actionBtn = document.getElementById("action-btn");
const resetBtn = document.getElementById("reset-btn");
const subButtonsContainer = document.getElementById("sub-buttons-container");
const titleListBtn = document.getElementById("title-list-btn");
const titleModal = document.getElementById("title-modal");
const closeModalBtn = document.getElementById("close-modal-btn");
const titleListContainer = document.getElementById("title-list-container");
const feverOverlay = document.getElementById("fever-overlay");

const updateInfoBtn = document.getElementById("update-info-btn");
const updateModal = document.getElementById("update-modal");
const closeUpdateModalBtn = document.getElementById("close-update-modal-btn");
const updateListContainer = document.getElementById("update-list-container");

// アカウント関連の要素
const accountStatusEl = document.getElementById("account-status");
const openSigninBtn = document.getElementById("open-signin-btn");
const openSignupBtn = document.getElementById("open-signup-btn");
const signoutBtn = document.getElementById("signout-btn");
const authModal = document.getElementById("auth-modal");
const authModalTitle = document.getElementById("auth-modal-title");
const authModalDesc = document.getElementById("auth-modal-desc");
const authUsernameInput = document.getElementById("auth-username");
const authPasswordInput = document.getElementById("auth-password");
const authErrorMsg = document.getElementById("auth-error-msg");
const authSubmitBtn = document.getElementById("auth-submit-btn");
const closeAuthModalBtn = document.getElementById("close-auth-modal-btn");

const planetIconEl = document.getElementById("planet-icon");
const planetNameEl = document.getElementById("planet-name");
const gaugeBarEl = document.getElementById("gauge-bar");

// ユーザーネームをFirebase Auth用の疑似メールアドレスに変換
function usernameToEmail(username) {
  return `${username.toLowerCase()}@typing-planet.local`;
}

// 疑似メールアドレスからユーザーネームを復元
function emailToUsername(email) {
  if (!email) return "プレイヤー";
  return email.replace(/@typing-planet\.local$/i, "");
}

// 現在のセーブデータをまとめる
function buildSaveData() {
  return {
    username: currentUser ? currentUser.username : "",
    highscore,
    highscoreLevel,
    unlockedLevels,
    playerLevel,
    playerExp,
    updatedAt: Date.now()
  };
}

// ローカルストレージへ保存
function saveToLocalStorage() {
  localStorage.setItem("typing_planet_highscore", highscore);
  localStorage.setItem("typing_planet_highlevel", highscoreLevel);
  localStorage.setItem("typing_planet_unlocked_levels", JSON.stringify(unlockedLevels));
  localStorage.setItem("typing_planet_player_level", playerLevel);
  localStorage.setItem("typing_planet_player_exp", playerExp);
}

// Firestoreへクラウド保存（サインイン中のみ）
async function saveToCloud() {
  if (!currentUser || !currentUser.uid) return;
  try {
    await setDoc(doc(db, "players", currentUser.uid), buildSaveData(), { merge: true });
  } catch (err) {
    console.error("クラウド保存エラー:", err);
  }
}

// セーブデータ反映（ローカル＋クラウド）
async function syncAllProgress() {
  saveToLocalStorage();
  await saveToCloud();
}

// サブボタン群の表示/非表示を切り替える
function setSubButtonsVisible(visible) {
  const displayValue = visible ? "" : "none";
  if (resetBtn) resetBtn.style.display = displayValue;
  if (subButtonsContainer) subButtonsContainer.style.display = displayValue;
}

// アカウント表示を更新
function updateAccountUI() {
  if (!accountStatusEl) return;
  if (currentUser) {
    accountStatusEl.innerText = `🧑‍🚀 ${currentUser.username}（同期済）`;
    if (openSigninBtn) openSigninBtn.classList.add("hidden");
    if (openSignupBtn) openSignupBtn.classList.add("hidden");
    if (signoutBtn) signoutBtn.classList.remove("hidden");
  } else {
    accountStatusEl.innerText = "👤 ゲストプレイ中";
    if (openSigninBtn) openSigninBtn.classList.remove("hidden");
    if (openSignupBtn) openSignupBtn.classList.remove("hidden");
    if (signoutBtn) signoutBtn.classList.add("hidden");
  }
}

// 認証モーダルを開く
function openAuthModal(mode) {
  authMode = mode;
  if (authErrorMsg) authErrorMsg.innerText = "";
  if (authUsernameInput) authUsernameInput.value = "";
  if (authPasswordInput) authPasswordInput.value = "";

  if (mode === "signup") {
    if (authModalTitle) authModalTitle.innerText = "✨ 新規登録";
    if (authModalDesc) authModalDesc.innerText = "半角英数字・_- のユーザーネームと6文字以上のパスワード";
    if (authSubmitBtn) authSubmitBtn.innerText = "アカウントを作成する";
  } else {
    if (authModalTitle) authModalTitle.innerText = "🔑 サインイン";
    if (authModalDesc) authModalDesc.innerText = "登録したユーザーネームとパスワードを入力してね";
    if (authSubmitBtn) authSubmitBtn.innerText = "サインインする";
  }

  if (authModal) authModal.classList.remove("hidden");
  if (authUsernameInput) authUsernameInput.focus();
}

// 認証モーダルを閉じる
function closeAuthModal() {
  if (authModal) authModal.classList.add("hidden");
  if (authErrorMsg) authErrorMsg.innerText = "";
}

// ハイスコアとレベルの表示を更新
function updateHighscoreDisplay() {
  highscoreValEl.innerText = highscore;
  if (highscoreLevelEl) {
    highscoreLevelEl.innerText = highscoreLevel;
  }
}

function getRequiredExp(level) {
  return 100 + (level - 1) * 40;
}

function updatePlayerLevelDisplay() {
  const needed = getRequiredExp(playerLevel);
  if (playerLevelValEl) playerLevelValEl.innerText = playerLevel;
  if (playerExpValEl) playerExpValEl.innerText = `(EXP: ${playerExp} / ${needed})`;
  if (playerExpGaugeBarEl) {
    let progress = (playerExp / needed) * 100;
    if (progress > 100) progress = 100;
    if (progress < 0) progress = 0;
    playerExpGaugeBarEl.style.width = progress + "%";
  }
}

function savePlayerProgress() {
  syncAllProgress();
}

function showTitleScreen() {
  gameState = "standby";
  if (timerId) clearInterval(timerId);
  if (countIntervalId) clearInterval(countIntervalId);

  score = 0;
  missCount = 0;
  timeLeft = 60;

  scoreEl.innerText = "スコア: 0";
  missEl.innerText = "ミス: 0";
  timerEl.innerText = "制限時間: 60秒";

  updateAccountUI();
  updateHighscoreDisplay();
  updatePlayerLevelDisplay();
  updatePlanetDisplay();

  jpEl.innerText = "スペースキーかボタンで開始";
  romaEl.innerText = "";
  actionBtn.style.display = "inline-block";
  actionBtn.innerText = "ゲームスタート";
  setSubButtonsVisible(true);
}

function triggerCountdown() {
  if (gameState !== "standby") return;
  if (authModal && !authModal.classList.contains("hidden")) return;
  gameState = "countdown";
  actionBtn.style.display = "none";
  setSubButtonsVisible(false);

  score = 0;
  missCount = 0;
  timeLeft = 60;
  scoreEl.innerText = "スコア: 0";
  missEl.innerText = "ミス: 0";
  timerEl.innerText = "制限時間: 60秒";
  updatePlanetDisplay();

  let count = 3;
  jpEl.innerText = count;
  romaEl.innerText = "まもなくスタート...";

  countIntervalId = setInterval(() => {
    count--;
    if (count > 0) {
      jpEl.innerText = count;
    } else if (count === 0) {
      jpEl.innerText = "スタート！";
      romaEl.innerText = "";
    } else {
      clearInterval(countIntervalId);
      startActualGame();
    }
  }, 1000);
}

function startActualGame() {
  gameState = "playing";
  nextWord();

  timerId = setInterval(() => {
    timeLeft--;
    timerEl.innerText = "制限時間: " + timeLeft + "秒";
    if (timeLeft <= 0) {
      endGame();
    }
  }, 1000);
}

function nextWord() {
  const randomIndex = Math.floor(Math.random() * wordList.length);
  currentWordObj = wordList[randomIndex];
  activeRomas = [...currentWordObj.romas];
  typedIndex = 0;
  updateDisplay();
}

function updateDisplay() {
  // 漢字が含まれているときだけフリガナを振る（全部ひらがな/カタカナのときはそのまま表示）
  const hasKanji = /[\u4e00-\u9faf]/.test(currentWordObj.jp);
  if (hasKanji && currentWordObj.kana) {
    jpEl.innerHTML = `<ruby>${currentWordObj.jp}<rt>${currentWordObj.kana}</rt></ruby>`;
  } else {
    jpEl.innerText = currentWordObj.jp;
  }

  const displayRoma = activeRomas[0];
  const typedPart = displayRoma.substring(0, typedIndex);
  const untypedPart = displayRoma.substring(typedIndex);
  romaEl.innerHTML = `<span class="typed">${typedPart}</span><span class="untyped">${untypedPart}</span>`;
}

function updatePlanetDisplay() {
  let currentPlanet = planets[0];
  let nextThreshold = planets[1].threshold;

  for (let i = planets.length - 1; i >= 0; i--) {
    if (score >= planets[i].threshold) {
      currentPlanet = planets[i];
      nextThreshold = planets[i + 1] ? planets[i + 1].threshold : planets[i].threshold + 300;
      break;
    }
  }

  planetIconEl.innerText = currentPlanet.icon;
  planetNameEl.innerText = currentPlanet.name;

  let prevThreshold = currentPlanet.threshold;
  let progress = ((score - prevThreshold) / (nextThreshold - prevThreshold)) * 100;
  if (progress > 100) progress = 100;
  if (progress < 0) progress = 0;
  gaugeBarEl.style.width = progress + "%";
}

function bouncePlanet() {
  planetIconEl.classList.add("bounce");
  setTimeout(() => planetIconEl.classList.remove("bounce"), 200);
}

// アカウントボタンのイベント
if (openSigninBtn) {
  openSigninBtn.onclick = () => openAuthModal("signin");
}
if (openSignupBtn) {
  openSignupBtn.onclick = () => openAuthModal("signup");
}
if (closeAuthModalBtn) {
  closeAuthModalBtn.onclick = () => closeAuthModal();
}
if (signoutBtn) {
  signoutBtn.onclick = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error("サインアウトエラー:", err);
    }
  };
}

// 新規登録・サインイン送信処理（Firebase Auth + Firestore）
if (authSubmitBtn) {
  authSubmitBtn.onclick = async () => {
    const rawUsername = (authUsernameInput ? authUsernameInput.value : "").trim();
    const password = authPasswordInput ? authPasswordInput.value : "";

    if (!rawUsername) {
      authErrorMsg.innerText = "ユーザーネームを入力してね";
      return;
    }
    if (!/^[a-zA-Z0-9_-]{2,20}$/.test(rawUsername)) {
      authErrorMsg.innerText = "ユーザーネームは半角英数字・_-（2〜20文字）にしてね";
      return;
    }
    if (password.length < 6) {
      authErrorMsg.innerText = "パスワードは6文字以上にしてね";
      return;
    }

    const pseudoEmail = usernameToEmail(rawUsername);
    authSubmitBtn.disabled = true;
    authErrorMsg.innerText = "通信中...";

    try {
      if (authMode === "signup") {
        const cred = await createUserWithEmailAndPassword(auth, pseudoEmail, password);
        currentUser = { uid: cred.user.uid, username: rawUsername };
        await saveToCloud();
        saveToLocalStorage();
        updateAccountUI();
        closeAuthModal();
      } else {
        const cred = await signInWithEmailAndPassword(auth, pseudoEmail, password);
        const snap = await getDoc(doc(db, "players", cred.user.uid));
        currentUser = { uid: cred.user.uid, username: rawUsername };

        if (snap.exists()) {
          const d = snap.data();
          highscore = Number(d.highscore) || 0;
          highscoreLevel = d.highscoreLevel || "Lv.1 小さな隕石";
          unlockedLevels = Array.isArray(d.unlockedLevels) && d.unlockedLevels.length > 0 ? d.unlockedLevels : [1];
          playerLevel = Number(d.playerLevel) || 1;
          playerExp = Number(d.playerExp) || 0;
          saveToLocalStorage();
        } else {
          await saveToCloud();
        }

        updateAccountUI();
        updateHighscoreDisplay();
        updatePlayerLevelDisplay();
        closeAuthModal();
      }
    } catch (err) {
      console.error("認証エラー:", err);
      if (err.code === "auth/email-already-in-use") {
        authErrorMsg.innerText = "そのユーザーネームはすでに使われているよ";
      } else if (
        err.code === "auth/invalid-credential" ||
        err.code === "auth/user-not-found" ||
        err.code === "auth/wrong-password"
      ) {
        authErrorMsg.innerText = "ユーザーネームかパスワードが正しくないよ";
      } else if (err.code === "auth/operation-not-allowed") {
        authErrorMsg.innerText = "Firebaseで「メール/パスワード」を有効にしてね";
      } else {
        authErrorMsg.innerText = "通信に失敗したよ。Firebaseの設定を確認してね";
      }
    } finally {
      authSubmitBtn.disabled = false;
    }
  };
}

// ログイン状態の監視（別端末・リロード時にも自動復元）
onAuthStateChanged(auth, async (user) => {
  if (user) {
    const username = emailToUsername(user.email);
    currentUser = { uid: user.uid, username };
    try {
      const snap = await getDoc(doc(db, "players", user.uid));
      if (snap.exists()) {
        const d = snap.data();
        highscore = Number(d.highscore) || 0;
        highscoreLevel = d.highscoreLevel || "Lv.1 小さな隕石";
        unlockedLevels = Array.isArray(d.unlockedLevels) && d.unlockedLevels.length > 0 ? d.unlockedLevels : [1];
        playerLevel = Number(d.playerLevel) || 1;
        playerExp = Number(d.playerExp) || 0;
        saveToLocalStorage();
      }
    } catch (err) {
      console.error("クラウドデータ読み込みエラー:", err);
    }
  } else {
    currentUser = null;
  }
  updateAccountUI();
  updateHighscoreDisplay();
  updatePlayerLevelDisplay();
});

actionBtn.onclick = () => {
  if (gameState === "standby") {
    triggerCountdown();
  } else if (gameState === "result") {
    showTitleScreen();
  }
};

// ハイスコアリセットボタンの処理
resetBtn.onclick = () => {
  if (confirm("ハイスコアと到達レベルの記録をリセットしますか？")) {
    highscore = 0;
    highscoreLevel = "Lv.1 小さな隕石";
    unlockedLevels = [1];

    syncAllProgress();
    updateHighscoreDisplay();
  }
};

// 称号一覧（図鑑）ボタンを押したとき
titleListBtn.onclick = () => {
  titleListContainer.innerHTML = "";

  planets.forEach(p => {
    const card = document.createElement("div");
    card.classList.add("title-card");

    if (unlockedLevels.includes(p.level)) {
      card.classList.add("unlocked");
      card.innerHTML = `<span>${p.icon} ${p.name}</span><span>🔓 解禁済</span>`;
    } else {
      card.innerHTML = `<span>🔒 ？？？？？ (Lv.${p.level})</span><span>🔒 未解放</span>`;
    }
    titleListContainer.appendChild(card);
  });

  titleModal.classList.remove("hidden");
};

// 図鑑の閉じるボタンを押したとき
closeModalBtn.onclick = () => {
  titleModal.classList.add("hidden");
};

// アップデート情報ボタンを押したとき
updateInfoBtn.onclick = () => {
  updateListContainer.innerHTML = "";

  updateNotes.forEach(note => {
    const card = document.createElement("div");
    card.classList.add("update-card");
    card.innerHTML = `
      <div class="update-header">${note.version} (${note.date})</div>
      <div class="update-text">${note.text}</div>
    `;
    updateListContainer.appendChild(card);
  });

  updateModal.classList.remove("hidden");
};

// アップデート情報の閉じるボタンを押したとき
closeUpdateModalBtn.onclick = () => {
  updateModal.classList.add("hidden");
};

document.addEventListener("keydown", (e) => {
  if (e.code === "Escape") {
    if (authModal && !authModal.classList.contains("hidden")) {
      closeAuthModal();
      return;
    }
    if (!titleModal.classList.contains("hidden")) {
      titleModal.classList.add("hidden");
      return;
    }
    if (!updateModal.classList.contains("hidden")) {
      updateModal.classList.add("hidden");
      return;
    }
    e.preventDefault();
    showTitleScreen();
    return;
  }

  // 認証モーダルが開いている間はゲームキー操作を止める
  if (authModal && !authModal.classList.contains("hidden")) {
    return;
  }

  if (gameState === "standby") {
    if (e.code === "Space") {
      e.preventDefault();
      triggerCountdown();
    }
    return;
  }

  if (gameState === "result") {
    if (e.code === "Space") {
      e.preventDefault();
      showTitleScreen();
    }
    return;
  }

  if (gameState !== "playing") return;

  if (e.key.length !== 1) return;
  const pressedKey = e.key.toLowerCase();

  const nextCandidates = activeRomas.filter(roma => roma[typedIndex] === pressedKey);

  if (nextCandidates.length > 0) {
    activeRomas = nextCandidates;
    typedIndex++;
    score += 10;
    scoreEl.innerText = "スコア: " + score;

    updatePlanetDisplay();
    bouncePlanet();

    const completed = activeRomas.some(roma => typedIndex >= roma.length);
    if (completed) {
      score += 50;
      scoreEl.innerText = "スコア: " + score;
      updatePlanetDisplay();
      nextWord();
    } else {
      updateDisplay();
    }
  } else {
    missCount++;
    missEl.innerText = "ミス: " + missCount;
    score = Math.max(0, score - 5);
    scoreEl.innerText = "スコア: " + score;
    updatePlanetDisplay();

    containerEl.classList.add("miss-flash");
    setTimeout(() => containerEl.classList.remove("miss-flash"), 100);
  }
});

function endGame() {
  gameState = "result";
  if (timerId) clearInterval(timerId);
  setSubButtonsVisible(false);

  let finalPlanet = planets[0];
  for (let i = planets.length - 1; i >= 0; i--) {
    if (score >= planets[i].threshold) {
      finalPlanet = planets[i];
      break;
    }
  }

  let isNewRecord = false;
  if (score > highscore) {
    highscore = score;
    highscoreLevel = `${finalPlanet.name} ${finalPlanet.icon}`;
    isNewRecord = true;

    // パチンコ風確定演出
    feverOverlay.classList.remove("hidden");
    setTimeout(() => {
      feverOverlay.classList.add("hidden");
    }, 3000);
  }

  // 今回のプレイで到達したレベルがまだ未登録なら、個別に追加して保存
  if (!unlockedLevels.includes(finalPlanet.level)) {
    unlockedLevels.push(finalPlanet.level);
    unlockedLevels.sort((a, b) => a - b);
  }

  // プレイヤー経験値とレベルアップ計算
  const gainedExp = Math.floor(score / 10) + 20;
  playerExp += gainedExp;

  let leveledUpCount = 0;
  while (playerExp >= getRequiredExp(playerLevel)) {
    playerExp -= getRequiredExp(playerLevel);
    playerLevel++;
    leveledUpCount++;
  }
  savePlayerProgress();
  updatePlayerLevelDisplay();

  let levelUpText = leveledUpCount > 0
    ? `<br><span style="font-size:16px; color:#2ecc71; font-weight:bold;">✨ プレイヤーレベルアップ！ Lv.${playerLevel} に到達！ ✨</span>`
    : "";

  let resultHtml = `ゲーム終了！最終スコア: ${score}点`;
  if (isNewRecord) {
    resultHtml += `<br><span style="color: #f39c12; font-size: 18px;">🎉 確定！新記録！ 🎉</span>`;
  }

  jpEl.innerHTML = resultHtml;
  romaEl.innerHTML = `<span style="font-size:17px; color:#f1c40f;">到達した姿: ${finalPlanet.name} ${finalPlanet.icon}</span><br><span style="font-size:14px; color:#bdc3c7;">ミス回数: ${missCount}回 ／ 獲得EXP: +${gainedExp}</span>${levelUpText}`;

  updateHighscoreDisplay();
  actionBtn.style.display = "inline-block";
  actionBtn.innerText = "タイトルに戻る";
}

showTitleScreen();