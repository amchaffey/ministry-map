# Ministry Map

A small internal tool for tracking discipleship relationships and ministry connections across a house-church network. Built for a specific ministry context and not designed for general use.

## What it does

- Visualizes people across discipleship tiers (D-Group, Invest, Involve, Invite, Intercede) on an interactive map
- Records established and planned relational connections between people
- Tracks follow-up action items tied to people
- Scopes all activity to meeting **sessions** so each gathering's work is logged separately
- Deploys to [Fly.io](https://fly.io) with a persistent SQLite database

## Tech stack

- **Frontend:** React + Vite, D3 for pan/zoom
- **Backend:** Node.js (22+), Express, SQLite via the built-in `node:sqlite` module
- **Deployment:** Fly.io (single container, 1 GB volume)

## Getting started

See [DEV.md](DEV.md) for full setup, project layout, API reference, and Fly.io deployment instructions.

## Issues

Found a bug or have a suggestion? [Open an issue on GitHub](https://github.com/amchaffey/ministry-map/issues).
