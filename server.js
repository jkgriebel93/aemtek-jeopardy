const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const OpenAI = require('openai');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Data storage paths
const DATA_DIR = path.join(__dirname, 'data');
const GAMES_FILE = path.join(DATA_DIR, 'games.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Load/Save games
function loadGames() {
  try {
    if (fs.existsSync(GAMES_FILE)) {
      return JSON.parse(fs.readFileSync(GAMES_FILE, 'utf8'));
    }
  } catch (e) {
    console.error('Error loading games:', e);
  }
  return {};
}

function saveGames(games) {
  fs.writeFileSync(GAMES_FILE, JSON.stringify(games, null, 2));
}

// In-memory state
let savedGames = loadGames();
let activeSessions = {}; // gameCode -> session state

// Generate a short game code
function generateGameCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

// Create default game template
function createDefaultGame() {
  return {
    id: uuidv4(),
    name: 'New Jeopardy Game',
    createdAt: new Date().toISOString(),
    rounds: [
      {
        name: 'Jeopardy',
        categories: [
          { name: 'Category 1', clues: createDefaultClues([200, 400, 600, 800, 1000]) },
          { name: 'Category 2', clues: createDefaultClues([200, 400, 600, 800, 1000]) },
          { name: 'Category 3', clues: createDefaultClues([200, 400, 600, 800, 1000]) },
          { name: 'Category 4', clues: createDefaultClues([200, 400, 600, 800, 1000]) },
          { name: 'Category 5', clues: createDefaultClues([200, 400, 600, 800, 1000]) },
          { name: 'Category 6', clues: createDefaultClues([200, 400, 600, 800, 1000]) }
        ]
      },
      {
        name: 'Double Jeopardy',
        categories: [
          { name: 'Category 1', clues: createDefaultClues([400, 800, 1200, 1600, 2000]) },
          { name: 'Category 2', clues: createDefaultClues([400, 800, 1200, 1600, 2000]) },
          { name: 'Category 3', clues: createDefaultClues([400, 800, 1200, 1600, 2000]) },
          { name: 'Category 4', clues: createDefaultClues([400, 800, 1200, 1600, 2000]) },
          { name: 'Category 5', clues: createDefaultClues([400, 800, 1200, 1600, 2000]) },
          { name: 'Category 6', clues: createDefaultClues([400, 800, 1200, 1600, 2000]) }
        ]
      }
    ],
    finalJeopardy: {
      category: 'Final Category',
      clue: 'Enter the final clue here',
      answer: 'Enter the answer here'
    }
  };
}

function createDefaultClues(values) {
  return values.map(value => ({
    value,
    clue: '',
    answer: '',
    isDailyDouble: false
  }));
}

// API Routes
app.get('/api/games', (req, res) => {
  const gameList = Object.values(savedGames).map(g => ({
    id: g.id,
    name: g.name,
    createdAt: g.createdAt
  }));
  res.json(gameList);
});

app.post('/api/games', (req, res) => {
  const game = createDefaultGame();
  savedGames[game.id] = game;
  saveGames(savedGames);
  res.json(game);
});

app.get('/api/games/:id', (req, res) => {
  const game = savedGames[req.params.id];
  if (!game) {
    return res.status(404).json({ error: 'Game not found' });
  }
  res.json(game);
});

app.put('/api/games/:id', (req, res) => {
  const game = savedGames[req.params.id];
  if (!game) {
    return res.status(404).json({ error: 'Game not found' });
  }
  savedGames[req.params.id] = { ...game, ...req.body, id: game.id };
  saveGames(savedGames);
  res.json(savedGames[req.params.id]);
});

app.delete('/api/games/:id', (req, res) => {
  if (!savedGames[req.params.id]) {
    return res.status(404).json({ error: 'Game not found' });
  }
  delete savedGames[req.params.id];
  saveGames(savedGames);
  res.json({ success: true });
});

// Generate clues using AI
app.post('/api/generate-clues', async (req, res) => {
  const { apiKey, categories, round, difficulty } = req.body;

  if (!apiKey) {
    return res.status(400).json({ error: 'API key is required' });
  }

  if (!categories || !Array.isArray(categories) || categories.length === 0) {
    return res.status(400).json({ error: 'Categories are required' });
  }

  try {
    const openai = new OpenAI({ apiKey });

    // Determine point values based on round
    const values = round === 1
      ? [400, 800, 1200, 1600, 2000]  // Double Jeopardy
      : [200, 400, 600, 800, 1000];    // Regular Jeopardy

    const difficultyDesc = difficulty || 'moderate';

    const prompt = `You are a Jeopardy game clue writer. Generate clues for the following categories.
For each category, create exactly 5 clues with increasing difficulty corresponding to point values: ${values.join(', ')}.

IMPORTANT RULES:
1. Clues should be written as statements (answers), and the "answer" field should be in the form of a question ("What is...", "Who is...", etc.)
2. Lower point values should have easier clues, higher values should be harder
3. Clues should be factually accurate and interesting
4. Keep clues concise but informative (1-2 sentences max)
5. Difficulty level for this game: ${difficultyDesc}

Categories to generate clues for:
${categories.map((cat, i) => `${i + 1}. ${cat}`).join('\n')}

Respond with a JSON object in this exact format:
{
  "categories": [
    {
      "name": "Category Name",
      "clues": [
        { "value": ${values[0]}, "clue": "The clue statement", "answer": "What is the answer?" },
        { "value": ${values[1]}, "clue": "The clue statement", "answer": "What is the answer?" },
        { "value": ${values[2]}, "clue": "The clue statement", "answer": "What is the answer?" },
        { "value": ${values[3]}, "clue": "The clue statement", "answer": "What is the answer?" },
        { "value": ${values[4]}, "clue": "The clue statement", "answer": "What is the answer?" }
      ]
    }
  ]
}

Only respond with valid JSON, no additional text.`;

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: 'You are a helpful assistant that generates Jeopardy-style trivia clues. Always respond with valid JSON only.' },
        { role: 'user', content: prompt }
      ],
      temperature: 0.8,
      max_tokens: 4000
    });

    const responseText = completion.choices[0].message.content.trim();

    // Parse the JSON response
    let generatedData;
    try {
      // Remove potential markdown code blocks
      const jsonText = responseText.replace(/```json\n?|\n?```/g, '').trim();
      generatedData = JSON.parse(jsonText);
    } catch (parseError) {
      console.error('Failed to parse AI response:', responseText);
      return res.status(500).json({ error: 'Failed to parse AI response. Please try again.' });
    }

    // Add isDailyDouble: false to all clues
    if (generatedData.categories) {
      generatedData.categories = generatedData.categories.map(cat => ({
        ...cat,
        clues: cat.clues.map(clue => ({
          ...clue,
          isDailyDouble: false
        }))
      }));
    }

    res.json(generatedData);
  } catch (error) {
    console.error('AI generation error:', error);
    if (error.status === 401) {
      return res.status(401).json({ error: 'Invalid API key' });
    }
    if (error.status === 429) {
      return res.status(429).json({ error: 'Rate limit exceeded. Please try again later.' });
    }
    res.status(500).json({ error: error.message || 'Failed to generate clues' });
  }
});

// Generate Final Jeopardy using AI
app.post('/api/generate-final', async (req, res) => {
  const { apiKey, category, difficulty } = req.body;

  if (!apiKey) {
    return res.status(400).json({ error: 'API key is required' });
  }

  if (!category) {
    return res.status(400).json({ error: 'Category is required' });
  }

  try {
    const openai = new OpenAI({ apiKey });
    const difficultyDesc = difficulty || 'challenging';

    const prompt = `Generate a Final Jeopardy clue for the category: "${category}"

The difficulty should be: ${difficultyDesc}

IMPORTANT RULES:
1. The clue should be written as a statement
2. The answer should be in question form ("What is...", "Who is...", etc.)
3. Final Jeopardy clues should be more challenging and often require connecting multiple pieces of knowledge
4. Keep the clue to 1-3 sentences

Respond with a JSON object in this exact format:
{
  "category": "${category}",
  "clue": "The Final Jeopardy clue statement",
  "answer": "What is the answer?"
}

Only respond with valid JSON, no additional text.`;

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: 'You are a helpful assistant that generates Jeopardy-style trivia clues. Always respond with valid JSON only.' },
        { role: 'user', content: prompt }
      ],
      temperature: 0.8,
      max_tokens: 500
    });

    const responseText = completion.choices[0].message.content.trim();

    let generatedData;
    try {
      const jsonText = responseText.replace(/```json\n?|\n?```/g, '').trim();
      generatedData = JSON.parse(jsonText);
    } catch (parseError) {
      console.error('Failed to parse AI response:', responseText);
      return res.status(500).json({ error: 'Failed to parse AI response. Please try again.' });
    }

    res.json(generatedData);
  } catch (error) {
    console.error('AI generation error:', error);
    if (error.status === 401) {
      return res.status(401).json({ error: 'Invalid API key' });
    }
    if (error.status === 429) {
      return res.status(429).json({ error: 'Rate limit exceeded. Please try again later.' });
    }
    res.status(500).json({ error: error.message || 'Failed to generate clue' });
  }
});

// Start a game session
app.post('/api/sessions', (req, res) => {
  const { gameId } = req.body;
  const game = savedGames[gameId];
  if (!game) {
    return res.status(404).json({ error: 'Game not found' });
  }

  const code = generateGameCode();
  activeSessions[code] = {
    code,
    gameId,
    game: JSON.parse(JSON.stringify(game)), // Deep copy
    players: {},
    currentRound: 0,
    revealedClues: {},
    currentClue: null,
    buzzerOpen: false,
    buzzOrder: [],
    hostSocketId: null,
    boardSocketId: null,
    state: 'lobby', // lobby, playing, finalJeopardy, ended
    finalWagers: {},
    finalAnswers: {}
  };

  res.json({ code });
});

app.get('/api/sessions/:code', (req, res) => {
  const session = activeSessions[req.params.code.toUpperCase()];
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }
  res.json({
    code: session.code,
    gameName: session.game.name,
    players: Object.values(session.players),
    state: session.state
  });
});

// Socket.IO handling
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  // Host joins
  socket.on('host:join', (code) => {
    const session = activeSessions[code];
    if (!session) {
      socket.emit('error', { message: 'Session not found' });
      return;
    }
    session.hostSocketId = socket.id;
    socket.join(`session:${code}`);
    socket.join(`host:${code}`);
    socket.emit('host:state', getHostState(session));
  });

  // Board joins
  socket.on('board:join', (code) => {
    const session = activeSessions[code];
    if (!session) {
      socket.emit('error', { message: 'Session not found' });
      return;
    }
    session.boardSocketId = socket.id;
    socket.join(`session:${code}`);
    socket.join(`board:${code}`);
    socket.emit('board:state', getBoardState(session));
  });

  // Player joins
  socket.on('player:join', ({ code, name }) => {
    const session = activeSessions[code.toUpperCase()];
    if (!session) {
      socket.emit('error', { message: 'Game not found. Check your code.' });
      return;
    }

    const playerId = socket.id;
    session.players[playerId] = {
      id: playerId,
      name: name.trim().substring(0, 20),
      score: 0
    };

    socket.join(`session:${code}`);
    socket.join(`players:${code}`);
    socket.emit('player:joined', {
      playerId,
      name: session.players[playerId].name,
      gameState: session.state
    });

    broadcastPlayers(session);
    io.to(`host:${code}`).emit('host:state', getHostState(session));
    io.to(`board:${code}`).emit('board:state', getBoardState(session));
  });

  // Host starts game
  socket.on('host:startGame', (code) => {
    const session = activeSessions[code];
    if (!session || session.hostSocketId !== socket.id) return;

    session.state = 'playing';
    io.to(`session:${code}`).emit('game:started');
    io.to(`host:${code}`).emit('host:state', getHostState(session));
    io.to(`board:${code}`).emit('board:state', getBoardState(session));
    io.to(`players:${code}`).emit('player:state', getPlayerState(session));
  });

  // Host selects a clue
  socket.on('host:selectClue', ({ code, categoryIndex, clueIndex }) => {
    const session = activeSessions[code];
    if (!session || session.hostSocketId !== socket.id) return;

    const round = session.game.rounds[session.currentRound];
    const clue = round.categories[categoryIndex].clues[clueIndex];

    session.currentClue = {
      categoryIndex,
      clueIndex,
      category: round.categories[categoryIndex].name,
      value: clue.value,
      clue: clue.clue,
      answer: clue.answer,
      isDailyDouble: clue.isDailyDouble
    };
    session.buzzerOpen = false;
    session.buzzOrder = [];

    // Mark as revealed
    const key = `${session.currentRound}-${categoryIndex}-${clueIndex}`;
    session.revealedClues[key] = true;

    io.to(`host:${code}`).emit('host:state', getHostState(session));
    io.to(`board:${code}`).emit('board:clueSelected', session.currentClue);
    io.to(`players:${code}`).emit('player:clueSelected', {
      category: session.currentClue.category,
      value: session.currentClue.value,
      isDailyDouble: session.currentClue.isDailyDouble
    });
  });

  // Host opens buzzer
  socket.on('host:openBuzzer', (code) => {
    const session = activeSessions[code];
    if (!session || session.hostSocketId !== socket.id) return;

    session.buzzerOpen = true;
    session.buzzOrder = [];
    io.to(`players:${code}`).emit('buzzer:open');
    io.to(`board:${code}`).emit('buzzer:open');
    io.to(`host:${code}`).emit('host:state', getHostState(session));
  });

  // Player buzzes in
  socket.on('player:buzz', (code) => {
    const session = activeSessions[code];
    if (!session || !session.buzzerOpen) return;

    const player = session.players[socket.id];
    if (!player) return;

    // Check if player already buzzed
    if (session.buzzOrder.find(b => b.playerId === socket.id)) return;

    const buzzTime = Date.now();
    session.buzzOrder.push({ playerId: socket.id, time: buzzTime });

    // First buzzer wins
    if (session.buzzOrder.length === 1) {
      session.buzzerOpen = false;
      io.to(`players:${code}`).emit('buzzer:closed', { winnerId: socket.id });
      io.to(`board:${code}`).emit('buzzer:winner', { name: player.name });
      io.to(`host:${code}`).emit('host:buzzWinner', {
        playerId: socket.id,
        name: player.name
      });
      io.to(`host:${code}`).emit('host:state', getHostState(session));
    }
  });

  // Host judges answer
  socket.on('host:judgeAnswer', ({ code, playerId, correct }) => {
    const session = activeSessions[code];
    if (!session || session.hostSocketId !== socket.id) return;

    const player = session.players[playerId];
    if (!player || !session.currentClue) return;

    const value = session.currentClue.value;
    if (correct) {
      player.score += value;
    } else {
      player.score -= value;
    }

    broadcastPlayers(session);
    io.to(`host:${code}`).emit('host:state', getHostState(session));
    io.to(`board:${code}`).emit('board:state', getBoardState(session));

    if (correct) {
      // Clear clue on correct answer
      io.to(`board:${code}`).emit('board:clueComplete');
      io.to(`players:${code}`).emit('player:clueComplete');
      session.currentClue = null;
    } else {
      // Reopen buzzer for others
      const remainingPlayers = Object.keys(session.players).filter(
        id => !session.buzzOrder.find(b => b.playerId === id)
      );
      if (remainingPlayers.length > 0) {
        session.buzzerOpen = true;
        io.to(`players:${code}`).emit('buzzer:open');
        io.to(`board:${code}`).emit('buzzer:open');
        io.to(`host:${code}`).emit('host:state', getHostState(session));
      }
    }
  });

  // Host reveals answer (no one got it)
  socket.on('host:revealAnswer', (code) => {
    const session = activeSessions[code];
    if (!session || session.hostSocketId !== socket.id) return;

    io.to(`board:${code}`).emit('board:showAnswer', {
      answer: session.currentClue?.answer
    });
  });

  // Host closes clue
  socket.on('host:closeClue', (code) => {
    const session = activeSessions[code];
    if (!session || session.hostSocketId !== socket.id) return;

    session.currentClue = null;
    session.buzzerOpen = false;
    session.buzzOrder = [];

    io.to(`board:${code}`).emit('board:clueComplete');
    io.to(`players:${code}`).emit('player:clueComplete');
    io.to(`host:${code}`).emit('host:state', getHostState(session));
    io.to(`board:${code}`).emit('board:state', getBoardState(session));
  });

  // Host changes round
  socket.on('host:nextRound', (code) => {
    const session = activeSessions[code];
    if (!session || session.hostSocketId !== socket.id) return;

    if (session.currentRound < session.game.rounds.length - 1) {
      session.currentRound++;
      session.currentClue = null;
      session.buzzerOpen = false;
      session.buzzOrder = [];

      io.to(`host:${code}`).emit('host:state', getHostState(session));
      io.to(`board:${code}`).emit('board:state', getBoardState(session));
      io.to(`players:${code}`).emit('player:roundChanged', { round: session.currentRound });
    }
  });

  // Host starts Final Jeopardy
  socket.on('host:startFinal', (code) => {
    const session = activeSessions[code];
    if (!session || session.hostSocketId !== socket.id) return;

    session.state = 'finalJeopardy';
    session.finalWagers = {};
    session.finalAnswers = {};

    io.to(`host:${code}`).emit('host:state', getHostState(session));
    io.to(`board:${code}`).emit('board:finalCategory', {
      category: session.game.finalJeopardy.category
    });
    io.to(`players:${code}`).emit('player:finalWager', {
      category: session.game.finalJeopardy.category
    });
  });

  // Player submits wager
  socket.on('player:submitWager', ({ code, wager }) => {
    const session = activeSessions[code];
    if (!session || session.state !== 'finalJeopardy') return;

    const player = session.players[socket.id];
    if (!player) return;

    const maxWager = Math.max(player.score, 0);
    session.finalWagers[socket.id] = Math.min(Math.max(0, wager), maxWager);

    socket.emit('player:wagerAccepted');
    io.to(`host:${code}`).emit('host:state', getHostState(session));
  });

  // Host reveals final clue
  socket.on('host:revealFinalClue', (code) => {
    const session = activeSessions[code];
    if (!session || session.hostSocketId !== socket.id) return;

    io.to(`board:${code}`).emit('board:finalClue', {
      clue: session.game.finalJeopardy.clue
    });
    io.to(`players:${code}`).emit('player:finalClue', {
      clue: session.game.finalJeopardy.clue
    });
  });

  // Player submits final answer
  socket.on('player:submitFinalAnswer', ({ code, answer }) => {
    const session = activeSessions[code];
    if (!session || session.state !== 'finalJeopardy') return;

    session.finalAnswers[socket.id] = answer;
    socket.emit('player:answerAccepted');
    io.to(`host:${code}`).emit('host:state', getHostState(session));
  });

  // Host judges final answers
  socket.on('host:judgeFinal', ({ code, playerId, correct }) => {
    const session = activeSessions[code];
    if (!session || session.hostSocketId !== socket.id) return;

    const player = session.players[playerId];
    const wager = session.finalWagers[playerId] || 0;

    if (player) {
      if (correct) {
        player.score += wager;
      } else {
        player.score -= wager;
      }
    }

    broadcastPlayers(session);
    io.to(`host:${code}`).emit('host:state', getHostState(session));
    io.to(`board:${code}`).emit('board:state', getBoardState(session));
  });

  // Host shows final results
  socket.on('host:showResults', (code) => {
    const session = activeSessions[code];
    if (!session || session.hostSocketId !== socket.id) return;

    session.state = 'ended';
    io.to(`board:${code}`).emit('board:showResults', {
      answer: session.game.finalJeopardy.answer
    });
    io.to(`host:${code}`).emit('host:state', getHostState(session));
    io.to(`players:${code}`).emit('player:gameEnded');
  });

  // Host adjusts score
  socket.on('host:adjustScore', ({ code, playerId, amount }) => {
    const session = activeSessions[code];
    if (!session || session.hostSocketId !== socket.id) return;

    const player = session.players[playerId];
    if (player) {
      player.score += amount;
      broadcastPlayers(session);
      io.to(`host:${code}`).emit('host:state', getHostState(session));
      io.to(`board:${code}`).emit('board:state', getBoardState(session));
    }
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);

    // Remove player from any session
    for (const code in activeSessions) {
      const session = activeSessions[code];
      if (session.players[socket.id]) {
        delete session.players[socket.id];
        broadcastPlayers(session);
        io.to(`host:${code}`).emit('host:state', getHostState(session));
        io.to(`board:${code}`).emit('board:state', getBoardState(session));
      }
    }
  });
});

// Helper functions
function getHostState(session) {
  return {
    code: session.code,
    game: session.game,
    players: session.players,
    currentRound: session.currentRound,
    revealedClues: session.revealedClues,
    currentClue: session.currentClue,
    buzzerOpen: session.buzzerOpen,
    buzzOrder: session.buzzOrder,
    state: session.state,
    finalWagers: session.finalWagers,
    finalAnswers: session.finalAnswers
  };
}

function getBoardState(session) {
  const round = session.game.rounds[session.currentRound];
  return {
    gameName: session.game.name,
    roundName: round?.name,
    categories: round?.categories.map(c => ({
      name: c.name,
      clues: c.clues.map((clue, i) => ({
        value: clue.value,
        revealed: session.revealedClues[`${session.currentRound}-${round.categories.indexOf(c)}-${i}`] || false
      }))
    })),
    players: Object.values(session.players),
    currentRound: session.currentRound,
    state: session.state
  };
}

function getPlayerState(session) {
  return {
    state: session.state,
    buzzerOpen: session.buzzerOpen
  };
}

function broadcastPlayers(session) {
  io.to(`session:${session.code}`).emit('players:update',
    Object.values(session.players)
  );
}

// Serve pages
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/host', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'host.html'));
});

app.get('/board/:code', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'board.html'));
});

app.get('/play', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'player.html'));
});

app.get('/edit/:id', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'edit.html'));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Jeopardy server running on http://localhost:${PORT}`);
  console.log(`\nQuick Start:`);
  console.log(`  1. Open http://localhost:${PORT}/host to create/manage games`);
  console.log(`  2. Players join at http://localhost:${PORT}/play`);
});
