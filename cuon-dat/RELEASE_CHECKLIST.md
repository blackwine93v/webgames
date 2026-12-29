# Release readiness checklist

Status: ✅ done and tested · ⚠ partly done or untested on real devices · ❌ not done
Severity: P0 blocks release · P1 fix before release · P2 fix soon after · P3 nice to have

Last audit: 2026-12-29 (headless Chrome with SwiftShader, no real phone or GPU).

## 1. Blockers (P0)

| # | Item | Status | Notes |
|---|------|--------|-------|
| 1 | **Own identity: name, text, art** | ⚠ Renamed to "Cuộn Đất" (2026-12-29): new title, tool, upgrade and story names. Still needs a new look for the map and hut, and a trademark check on the new name. Old notes: | The game is a close clone of "Peel the Earth" (kohlgames), which is itself coming to Steam. Code and assets are original, but the title, the sign text ("Cục Bản Đồ Chính Xác") and the exact loop are too close. Stores can reject it, and the name may carry trademark risk. Pick a new name, rewrite the lore text, and change at least the look of the map and the tool names before any store release. |
| 2 | Real device test (iPhone Safari, mid-range Android) | ❌ | Never run on a real phone. WebGL2, MSAA render target, audio unlock and touch look must be checked by hand. |
| 3 | Pick the store target | ❌ | Decision needed: web/PWA, App Store / Google Play (wrapper), or Steam (desktop wrapper). Each needs different packaging. |

## 2. Stability and performance

| Item | Sev | Status | Result |
|------|-----|--------|--------|
| No console or page errors in main flows (desktop, mobile size, resize, vacuum, tape, upgrade tree, night) | P0 | ✅ | 0 errors |
| Memory leak soak (6000 bot steps) | P0 | ✅ | Heap flat at ~18 MB. A leak in the floating-text list was found and fixed. DOM returns to baseline. |
| Random input monkey test (4 seeds, 9000–12000 steps) | P0 | ✅ | 0 invariant breaks: no NaN, bag never above cap, no negative money, always inside the world, mask count matches area |
| Corrupt or hostile save data | P0 | ✅ | Garbage text, wrong version, null, bad mask, huge numbers, level above max, bad robots: all load safely. The bad save is copied to a backup key. |
| localStorage full or blocked | P1 | ✅ | Errors are swallowed, game keeps running |
| Dynamic resolution to hold frame rate | P1 | ✅ | Scale 0.5–1.0, off with `?dyn=0` |
| Real GPU frame rate on phones | P1 | ⚠ | Only measured on software rendering |
| Save size on very fragmented maps | P2 | ⚠ | Normal play is far below the limit. A map with 400k random speckles reaches 1.7M of the 4.6M code limit. Move to IndexedDB or a compact encoding later. |
| Minified production build | P2 | ⚠ | Offline single file is minified. The repo version is not. |
| Crash and error reporting | P2 | ❌ | None. Needed once there are real players. |

## 3. Player options and accessibility

| Item | Sev | Status |
|------|-----|--------|
| Settings screen: volume, mute (saved), look sensitivity, invert Y, quality | P1 | ✅ |
| Reduce motion (follows the system setting by default): no screen shake, flash, FOV punch, sprint blur, less bob and confetti, no CSS animation | P1 | ✅ |
| Touch targets at least 44 px, no overlaps (landscape phones) | P1 | ✅ |
| Portrait layout | P2 | ⚠ A rotate hint shows. HUD is crowded in portrait. |
| Colour-blind and contrast review | P2 | ❌ |
| Key rebinding, gamepad | P3 | ❌ |
| Screen reader support | P3 | ❌ (not realistic for a first-person 3D game) |

## 4. Content and onboarding

| Item | Sev | Status | Notes |
|------|-----|--------|-------|
| Guided tutorial for first 2 minutes | P1 | ❌ | Only a short help card. Needs step prompts: peel, deposit, sell, buy. |
| Languages | P1 | ⚠ | Vietnamese only. Move strings to a table and add English. |
| Economy balance | P1 | ⚠ | See section 6. |
| Zones, goals, surprises, New Earth (prestige) | P1 | ❌ | Proposed to the owner, waiting for the decision. |
| Credits, version number, change log screen | P2 | ❌ |
| Win screen and endgame | P2 | ⚠ Single overlay with "keep playing". |

## 5. Packaging

| Item | Sev | Status |
|------|-----|--------|
| Web app manifest, icons (192, 512, maskable, apple-touch) | P1 | ✅ |
| Service worker, offline play after first visit | P1 | ✅ Tested: offline reload works |
| Single-file offline build | P2 | ✅ |
| GitHub Pages hosting | P1 | ⚠ Needs the owner to enable it in repo settings (branch main, root folder) |
| iOS and Android store wrapper (Capacitor) | — | ❌ Only if the owner picks that target |
| Steam wrapper (Tauri or Electron) | — | ❌ Only if the owner picks that target |
| Privacy policy, age rating, store listing, screenshots | P0 for stores | ❌ The game collects no data and has no network calls beyond loading its own files, so the policy is short. |

## 6. Economy findings (simulation with a simple bot)

- 98.5% of the map is peeled in about 12.6 minutes.
- 55 of 78 upgrade levels are bought within 5 minutes, 66 within 15 minutes.
- Total possible income is about $552M, but the whole tree costs about $1.9B. The last tier can never be afforded. Raise income or lower late prices.
- Longest wait between purchases: 1.8 minutes. Early game pacing is good.
- Problem: the map runs out before the upgrade tree does. The map is the only income source, so progress stops. Fix with zones behind fences, a regrow or "New Earth" prestige, and bonuses.

## 7. Known test gaps

- iOS WebKit on a real device, and the Claude artifact sandbox runtime.
- The owner reported the offline HTML "opens but does not work" in iOS Files. The red `#boot` banner was added to show the reason. The report is still missing. Hosting on Pages (or the PWA) avoids the file:// limits.
- Vacuum and some robot upgrades were rarely unlocked in the random tests. A targeted test is still worth adding.
