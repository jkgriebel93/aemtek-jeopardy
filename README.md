# Jeopardy for Aemtek

A multiplayer Jeopardy-style trivia game where players can join from their phones and buzz in to answer questions.

## Features

- **Easy Game Setup**: Create and edit games through a visual UI
- **Mobile Buzzer**: Players join from their phones and buzz in to answer
- **Real-time Sync**: All players and displays stay synchronized via WebSockets
- **Game Board Display**: Full-screen game board for TV/projector
- **Multiple Rounds**: Supports Jeopardy, Double Jeopardy, and Final Jeopardy
- **Daily Doubles**: Mark any clue as a Daily Double
- **Score Tracking**: Automatic scoring with manual adjustment options
- **Persistent Storage**: Games are saved and can be reused

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the server:
   ```bash
   npm start
   ```

3. Open http://localhost:3000 in your browser

## How to Play

### As the Host

1. Go to `/host` to access the host dashboard
2. Click "Create New Game" to create a new game
3. Edit the game: add categories, clues, and answers
4. Click "Start" on a game to create a session
5. Share the 4-letter game code with players
6. Open the game board on a TV/projector
7. Control the game: select clues, open buzzers, judge answers

### As a Player

1. Go to `/play` on your phone
2. Enter the 4-letter game code
3. Enter your name
4. Wait for the host to start the game
5. When the buzzer opens, tap the red button to buzz in
6. Answer when called upon by the host

## Pages

| URL | Description |
|-----|-------------|
| `/` | Home page with role selection |
| `/host` | Host dashboard for managing and running games |
| `/edit/:id` | Game editor for creating clues |
| `/board/:code` | Game board display (for TV/projector) |
| `/play` | Player join page (mobile-friendly) |

## Tech Stack

- **Backend**: Node.js, Express
- **Real-time**: Socket.io
- **Storage**: JSON file-based persistence
- **Frontend**: Vanilla HTML/CSS/JavaScript

## File Structure

```
├── server.js         # Main server with API and WebSocket handlers
├── package.json      # Project dependencies
├── public/
│   ├── index.html    # Home page
│   ├── host.html     # Host dashboard
│   ├── edit.html     # Game editor
│   ├── board.html    # Game board display
│   ├── player.html   # Player buzzer interface
│   └── styles.css    # Shared styles
└── data/
    └── games.json    # Saved games (auto-generated)
```

## Tips

- Display the game board on a TV that everyone can see
- Players should keep their phones handy for quick buzzing
- The host can adjust scores manually if needed
- Games are auto-saved as you edit them
