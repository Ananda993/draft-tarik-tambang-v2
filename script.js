import { initializeApp } from 'https://www.gstatic.com/firebasejs/9.14.0/firebase-app.js';
import { getDatabase, ref, set, onValue, get, child, update, off, runTransaction } from 'https://www.gstatic.com/firebasejs/9.14.0/firebase-database.js';

// --- FIREBASE CONFIGURATION ---
const firebaseConfig = {
    apiKey: "AIzaSyDZqtcpdUH7ljFRCsnlGtgLDYERaoXcCxI",
    authDomain: "kas-ku-9ea9d.firebaseapp.com",
    projectId: "kas-ku-9ea9d",
    storageBucket: "kas-ku-9ea9d.firebasestorage.app",
    messagingSenderId: "565645564081",
    appId: "1:565645564081:web:d1d397e490c57f40e22a90",
    measurementId: "G-XQCBH062QH",
    databaseURL: "https://kas-ku-9ea9d-default-rtdb.firebaseio.com"
};

// --- INITIALIZE FIREBASE ---
const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

// --- DOM ELEMENTS ---
const lobbyScreen = document.getElementById('lobby-screen');
const waitingScreen = document.getElementById('waiting-screen');
const gameScreen = document.getElementById('game-screen');
const gameOverScreen = document.getElementById('game-over-screen');

const createGameBtn = document.getElementById('create-game-btn');
const joinGameBtn = document.getElementById('join-game-btn');
const roomCodeInput = document.getElementById('room-code-input');
const roomCodeWrapper = document.getElementById('room-code-wrapper');
const roomCodeDisplay = document.getElementById('room-code-display');
const errorMessage = document.getElementById('error-message');

const marker = document.querySelector('.marker');
const myProblem = document.getElementById('my-problem');
const myAnswer = document.getElementById('my-answer');
const submitAnswerBtn = document.getElementById('submit-answer-btn');
const winnerMessage = document.getElementById('winner-message');
const backToLobbyBtn = document.getElementById('back-to-lobby-btn');

// --- GAME STATE ---
let currentRoom = null;
let currentPlayerId = null;
let gameRef = null;

// --- LOBBY LOGIC ---
createGameBtn.addEventListener('click', () => {
    const roomCode = Math.floor(10000 + Math.random() * 90000).toString();
    currentRoom = roomCode;
    currentPlayerId = 'player1';
    
    gameRef = ref(db, 'rooms/' + roomCode);

    const newGame = {
        ropePosition: 50,
        status: 'waiting',
        players: {
            player1: { id: 'player1' }
        }
    };

    set(gameRef, newGame).then(() => {
        showScreen('waiting');
        roomCodeDisplay.textContent = roomCode;
        listenForGameChanges();
    });
});

joinGameBtn.addEventListener('click', () => {
    const roomCode = roomCodeInput.value.trim().toUpperCase();
    if (roomCode.length !== 5) {
        showError('Kode room harus 5 digit.');
        return;
    }

    const potentialGameRef = ref(db, 'rooms/' + roomCode);
    get(potentialGameRef).then(snapshot => {
        if (snapshot.exists()) {
            const game = snapshot.val();
            if (game.status === 'waiting') {
                currentRoom = roomCode;
                currentPlayerId = 'player2';
                gameRef = potentialGameRef;
                update(ref(db, `rooms/${roomCode}`), { 
                    'players/player2': { id: 'player2' },
                    'status': 'playing'
                });
                listenForGameChanges();
            } else {
                showError('Room sudah penuh atau permainan sudah dimulai.');
            }
        } else {
            showError('Room tidak ditemukan.');
        }
    });
});

backToLobbyBtn.addEventListener('click', () => {
    if (gameRef) {
        off(gameRef); // Stop listening to changes
    }
    currentRoom = null;
    currentPlayerId = null;
    gameRef = null;
    showScreen('lobby');
});

roomCodeWrapper.addEventListener('click', () => {
    const code = roomCodeDisplay.textContent;
    navigator.clipboard.writeText(code).then(() => {
        roomCodeWrapper.classList.add('copied');
        setTimeout(() => roomCodeWrapper.classList.remove('copied'), 1500);
    });
});

// --- GAME LOGIC ---
function listenForGameChanges() {
    onValue(gameRef, (snapshot) => {
        if (!snapshot.exists()) {
            alert('Room sudah tidak ada. Kembali ke lobby.');
            backToLobbyBtn.click();
            return;
        }

        const game = snapshot.val();

        if (game.status === 'waiting' && currentPlayerId === 'player1') {
            showScreen('waiting');
        } else if (game.status === 'playing') {
            showScreen('game');
            if (!game.problems && currentPlayerId === 'player1') {
                generateNewProblemsForGame();
            }
            updateGameState(game);
        } else if (game.status === 'finished') {
            updateGameState(game);
            showGameOver(game.winner);
        }
    });
}

function updateGameState(game) {
    marker.style.left = `${game.ropePosition}%`;
    if (game.problems && game.problems[currentPlayerId]) {
        myProblem.textContent = game.problems[currentPlayerId].problem;
    }
}

submitAnswerBtn.addEventListener('click', checkAnswer);
myAnswer.addEventListener('keyup', (e) => {
    if (e.key === 'Enter') checkAnswer();
});

async function checkAnswer() {
    const userAnswer = parseInt(myAnswer.value);
    if (isNaN(userAnswer)) return;

    const problemRef = ref(db, `rooms/${currentRoom}/problems/${currentPlayerId}`);
    const snapshot = await get(problemRef);
    const problemData = snapshot.val();

    if (userAnswer === problemData.answer) {
        const ropeRef = ref(db, `rooms/${currentRoom}/ropePosition`);
        runTransaction(ropeRef, (currentPosition) => {
            return currentPlayerId === 'player1' ? currentPosition - 5 : currentPosition + 5;
        }).then(({ committed, snapshot }) => {
            if (committed) {
                const finalPosition = snapshot.val();
                if (finalPosition <= 20) {
                    update(gameRef, { status: 'finished', winner: 'player1' });
                } else if (finalPosition >= 80) {
                    update(gameRef, { status: 'finished', winner: 'player2' });
                } else {
                    generateNewProblemForPlayer();
                }
            }
        });
    }
    myAnswer.value = '';
}

function generateNewProblemForPlayer() {
    const newProblem = generateProblem();
    set(ref(db, `rooms/${currentRoom}/problems/${currentPlayerId}`), newProblem);
}

function generateNewProblemsForGame() {
    const problems = {
        player1: generateProblem(),
        player2: generateProblem()
    };
    update(gameRef, { problems });
}

function generateProblem() {
    const operators = ['+', '-', '*'];
    const num1 = Math.floor(Math.random() * 10) + 1;
    const num2 = Math.floor(Math.random() * 10) + 1;
    const operator = operators[Math.floor(Math.random() * operators.length)];
    let answer;
    let problem;

    if (operator === '-') {
        problem = `${num1 + num2} - ${num2} = ?`;
        answer = num1;
    } else {
        problem = `${num1}${operator}${num2}`;
        answer = eval(problem);
        problem += ' = ?';
    }
    return { problem, answer };
}

// --- UI MANAGEMENT ---
function showScreen(screenName) {
    lobbyScreen.style.display = 'none';
    waitingScreen.style.display = 'none';
    gameScreen.style.display = 'none';
    gameOverScreen.style.display = 'none';

    if (screenName === 'lobby') lobbyScreen.style.display = 'block';
    else if (screenName === 'waiting') waitingScreen.style.display = 'block';
    else if (screenName === 'game') gameScreen.style.display = 'block';
}

function showGameOver(winnerId) {
    const winnerName = winnerId === 'player1' ? 'Tim Merah' : 'Tim Biru';
    winnerMessage.textContent = `${winnerName} Menang! 🎉`;
    winnerMessage.style.color = winnerId === 'player1' ? '#ff4444' : '#4444ff';
    gameOverScreen.style.display = 'flex';
}

function showError(message) {
    errorMessage.textContent = message;
    setTimeout(() => errorMessage.textContent = '', 3000);
}
