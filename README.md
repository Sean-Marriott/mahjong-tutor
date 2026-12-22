# Singapore Mahjong Tutor & Multiplayer

An interactive, zero-dependency **Singapore Mahjong (148-tile · 1–5 Tai)** web app built to take you from zero to playing confidently in one evening.

**Live Demo (GitHub Pages):** https://sean-marriott.github.io/mahjong-tutor/

## Features

- **7 Interactive Lessons (`Learn`)**: Core 34 tiles, Singapore bonus tiles (Seasons, Flowers & the 4 Animals), 4 Melds + 1 Pair, turn flow & discard priority, claiming & Sacred Discard (*Guo Shui*), Tenpai waits, and 1–5 Tai scoring with progress saved in `localStorage`.
- **Full 4-Player Table vs. AI (`Play vs AI`)**:
  - Default **Singapore Mahjong (148 tiles)**: auto-replaced Flowers/Seasons/Animals, instant Bite payouts (Cat↔Mouse, Rooster↔Centipede, Seat Flower+Season pair), 15-tile draw wall reserve, 1-Tai minimum, 5-Tai limit cap (*Man Guan*), Pure Ping Hu (4 Tai) vs. Flower Ping Hu (1 Tai), Wu Hua, and Shooter Pay.
  - Also supports **Classic HK (136 tiles)** rules.
  - Natural AI thinking pace with jittered timing (`Relaxed 2.6s`, `Normal 1.6s`, `Fast 0.7s`) and animated `Thinking...` indicators.
  - Clear pickup cues (`NEW` / `BONUS` badge, pop-in animation, pickup banner, ascending draw sound).
  - **5 Tutor Assistance Levels**: `Full Coach`, `Gentle Nudge`, `Ask on Demand`, `Status Only`, and `Off (Exam)`.
  - Expandable **More hand details** drawer inside **Hand Status** (structure summary, suit mix bar, reachable hand paths, and tiles to watch for).
  - Single-click Undo, Auto-Sort, Beginner Labels toggle, and synthesized Web Audio tile sounds.
- **Multiplayer (1–4 Humans + AI Auto-Fill)**:
  - **Live Online Rooms (Works Directly on GitHub Pages!)**: Uses encrypted WebRTC Peer-to-Peer (`PeerJS`) with 4-letter room codes and shareable invite links (`?room=CODE`) — no server setup required. Empty seats are auto-filled by AI agents, each player gets their own Tutor level (up to the host's ceiling), and concealed hands stay strictly private.
  - **Local / LAN Rooms**: Run `npm start` locally to use the built-in Node HTTP + Server-Sent Events (SSE) backend with open table discovery on your Wi-Fi.
  - **Pass & Play (Same Device)**: Play with 2–4 humans + AI agents on one screen with an automatic Privacy Curtain between turns.
- **Game Review (Chess.com-style `Review` Tab)**: Grade every discard and claim (`★ Best`, `✓ Excellent`, `• Good`, `?! Inaccuracy`, `? Mistake`, `?? Blunder`) with an overall **Accuracy % ring**, interactive clickable SVG hand progress chart, **Coach** explanations, side-by-side `Your Move` vs `Best Move` tile snapshots, `⚡ Key Moment` jump button, keyboard arrow navigation, and saved history of your last 10 hands.
- **Quick Drills**: Tile Flashcards (with toggleable Singapore Flowers, Seasons & Animals and hidden labels), Find the Winning Tile (Tenpai Waits), and Best Discard Trainer.
- **Rules & Cheat Sheet Modal**: Two-box win checklist, Self-Draw vs. Shooter Pay, side-by-side 14-tile Valid Win vs. 0-Tai Trap visual examples, 1–5 Tai scoring table, payout chart, and gallery of all 46 Singapore tiles.

## Run Locally (Enables Online / LAN Multiplayer)

Requires Node.js >= 18 (zero npm packages to install).

```bash
npm start
```

Open `http://127.0.0.1:8080` (friends on the same Wi-Fi can join using the LAN URL printed in the terminal).

## Tests

```bash
npm test
```
