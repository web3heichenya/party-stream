# Party Stream Smoke Checklist

## Runtime State

- Select a region on a supported source tab.
- Open popup on another supported tab and confirm the source appears in Pending.
- Close popup, reopen popup, and confirm Pending state is still present.
- Deploy a PiP window, close popup, reopen popup, and confirm Deployed state is still present.

## Source Tab Mute Restore

- Start with source tab manually muted.
- Deploy that source to a target tab.
- Close the PiP.
- Confirm the source tab returns to its original muted state.

## Shadow DOM Overlay

- Deploy one or more PiP windows.
- Confirm the host page CSS does not break PiP controls.
- Enter fullscreen on the target page.
- Confirm PiP controls remain styled and interactive in fullscreen.
- Exit fullscreen and confirm PiP windows still work.

## Keepalive

- On an opted-in platform, deploy a PiP and switch to another tab.
- Confirm video keeps updating in the PiP.
- Close all PiP windows from that source tab.
- Confirm the page returns to normal behavior without stale keepalive effects.

## Scene Transaction Rollback

- Save a scene with multiple source streams.
- Break one source intentionally, for example close one tab before apply or use an unsupported page.
- Apply the scene.
- Confirm partially deployed PiP windows are rolled back and created tabs are cleaned up.

## Scene Success Path

- Apply a valid scene.
- Confirm all PiP windows appear with saved size, position, and volume.
- Confirm the target tab ends focused when apply completes.
