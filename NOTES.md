# Pulse — Technical Assessment Notes

## Phase 1 — Core Functionality

### What was broken

The initial application had issues with connection handling, signaling, and real-time communication between users.

### How I found and fixed them

- Tested the application using two separate browser sessions.
- Investigated API signaling and presence handling.
- Fixed connection and WebRTC data channel message handling.
- Improved connection teardown and stale presence cleanup.
- Verified connection requests, acceptance, decline, cancellation, chat, video calls, and disconnection behavior.

## Phase 2 — UI/UX Improvements

### What changed

- Redesigned the application interface to provide a cleaner and more polished experience.
- Improved the world map discovery interface and online status display.
- Refined connection prompts and chat/video panels.
- Improved visual hierarchy, spacing, and responsive layouts.
- Added connection duration to the map's online status area.

### Design approach

Kept the map as the primary focus while making connection status and communication controls easier to understand and use.

## Phase 3 — Security and Reliability

### What I reviewed and improved

- Replaced client-managed identity with server-managed sessions.
- Generated cryptographically random session tokens.
- Stored session identity in an HttpOnly cookie with appropriate security settings.
- Derived user identity from the session on protected API routes.
- Added validation and authorization checks to signaling requests.
- Added payload size limits and transaction timeouts.
- Improved stale presence and signal cleanup.

### Remaining considerations

- A production deployment should still receive additional security testing and monitoring.
- TURN server configuration is recommended to improve WebRTC connectivity across restrictive networks.
- Rate limiting and additional abuse protections are areas for further improvement.

## Phase 4 — Standout Feature

### Connection Duration

Added a live connection duration timer.

### Why

It gives users immediate feedback on how long they have been connected, making the anonymous interaction feel more engaging.

### Implementation

- Starts counting when the WebRTC data channel successfully opens.
- Updates every second.
- Displays the formatted duration in the map's online status area.
- Resets when the connection ends.

### Future improvements

Potential additions include connection quality indicators, improved reconnection handling, and optional TURN server support.

---

## Testing and Deployment

- Tested with multiple browser sessions.
- Verified connection and communication flows.
- Ran ESLint and TypeScript checks.
- Verified the production build.
- Deployed the application using Vercel.
- Configured a dedicated Neon PostgreSQL database for the deployment.
