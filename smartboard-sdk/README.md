# Academy SmartBoard
The academy's own classroom embeds the open-source Excalidraw SDK (0.18.1) and React (18.3.1). Build output and fonts are self-hosted under assets/smartboard-v1. No Excalidraw public collaboration room or paid service is used.

## Rebuild
From smartboard-sdk, run npm ci --ignore-scripts --no-audit --no-fund, then node build.mjs. Keep the committed lockfile. Build output is deployed with the static site. Maintain EXCALIDRAW-LICENSE.txt and bundled legal notices.

## Data and access
database/academy-smartboard.sql creates a separate lesson-scoped board table and authenticated RPC. Private drawings are held only in memory and are not sent to the RPC. The shared board supports versioned changes and deleted-element tombstones. Student editing is initially enabled; teacher can pause it. Shared boards are read-only after the room is ended or lesson completed. The old stroke canvas remains available independently. PNG and editable .excalidraw downloads are local.

Limits: 1,800 shared elements, 2 MB element payload total, 35 raster files, 4 MB total image JSON size; a single accepted image must be below approximately 1.15 MB as a data URL. External embedded content and SVG image files are not supported on the shared board. Browser refresh can discard private work and any unacknowledged shared edits. Export before leaving if saving fails.

## Verified
Pinned SDK built successfully; local Chromium with mock lesson sessions tested rectangle creation, saving, PNG export, isolation of private changes, reopening shared scene, closing the board, and desktop/mobile presentation layout. The Supabase RPC passed rollback-only checks for assigned-student access, merge, tombstone, teacher-only permission and archive-read-only behavior. Full real two-device lesson and network conditions should be tested by the academy.
