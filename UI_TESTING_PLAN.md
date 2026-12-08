# Go Yetis UI testing plan

The target is a mobile game in the Mystic Games style. Two reference images set the bar.

The store image is the list of things to do: cartoon Yetis, thick black outlines, saturated cards, and a green Play button. The cabinet image is the character screen: a full-body Yeti standing in the scene, a pixel name such as `[LOFI]`, short stat lines, and illustrated panels in thick red, purple, and gold frames under a pixel heading.

The current page is a dark map with thin ice-blue panels and small text. A screen fails this plan if it still looks like a settings page.

Test on a phone in portrait, and again on a desktop window. Use a real HTTPS address for the phone, because location and the camera refuse plain HTTP. Check iPhone and Android if both are available. Check the page with the browser chrome, and again after Add to Home Screen.

## Look

On every screen, compare it with both reference images.

- The title reads as a game logo or a pixel heading, like `SELECT GAME MODE`. A line of body text does not pass.
- Yetis are illustrated characters. On the Yeti card, the character is drawn large, the way Lofi stands beside the mode panels, with the real Mystic Yeti artwork. A letter, a dot, or a tiny thumbnail does not pass.
- The Yeti's name is set in the pixel label style, and the rarity, distance, and place read as short stat lines.
- Panels are thick colored frames around an illustration, like the red, purple, and gold mode cards. A 1px ice-colored hairline does not pass.
- The main action is a large filled button, easy to hit with a thumb, with a short label such as Play, Look, or Mint.
- Type is large enough to read outdoors. Secondary text is still readable. Nothing important sits under the phone's notch, home indicator, or browser bar.
- Color is saturated and consistent: snow, ice blue, and the rarity colors. The map may stay a map, but the chrome around it belongs to the game.
- Loading, empty, and error states use the same cards and buttons. A raw red sentence on a dark strip does not pass.

## Phone

- Hold the phone in portrait. No control is cut off the left or right edge. Nothing requires horizontal scrolling except a row of Yeti cards that is meant to swipe.
- Tap targets are at least 44px. The main button can be tapped without hitting Close or another control.
- Rotate to landscape. The camera and the map still show the action. The main button stays on screen.
- Open the page in Safari and in Chrome. Then install it to the home screen and open that icon. The layout does not jump when the browser bar hides.
- Drag the Yeti card sheet. It scrolls inside itself when the text is long. The map underneath does not steal the drag.

## Desktop

- Widen the window past 800px. The Yeti card stays a card. It does not stretch into a full-width bar.
- Narrow the window back to phone width. The same card layout returns.
- Keyboard focus is visible on Wallet, Photos, the Yeti cards, and the main button.

## Screens

Walk this path in order. Stop on the first failure and record the screen, the phone or desktop size, and a screenshot.

1. **Start.** Before location is allowed, the page is a game title card with one large button to turn location on. The explanation of what the map and the place search can see is present and readable. Denying location shows a game-styled message and a way to try again. There is no fake map of another city.

2. **Map.** After location is allowed, the player marker and the Yeti markers match the cartoon style. Nearby Yetis appear as cards, each with artwork, name, and distance. The selected Yeti is obvious. Recenter is visible and works after the map is dragged. Stop location returns to the start card and the map stops following.

3. **Yeti card.** Tap a Yeti. The card shows the real Mystic Yeti artwork, a pixel name, rarity, distance, and status as short stat lines, with Close on that row. "In range" and "walk closer" are unmistakable. The main button stays on screen without scrolling the page: walk closer, take a photo, or mint. A Yeti whose mainnet record has not loaded cannot be minted, and the card says so. On a phone, the map stays above the tray and the Yeti chips stay in a sideways row. On a wide screen, the map and the tray sit side by side and the mint button is visible without scrolling the window.

4. **Camera.** Look at this Yeti opens the rear camera. The Yeti artwork stands on the spot and moves when the phone turns. The shutter is a large game button. Cancel returns to the map without a photo. Denying the camera, or denying motion on an iPhone, shows a clear message and a way back.

5. **Photo.** The picture is visible as soon as it is taken, in its own frame. The public-photo note sits under the picture and does not cover it. Share opens the phone share sheet with the picture and the `#MysticYetis` text. Mint stays disabled until the picture and the Yeti record are ready.

6. **Wallet.** Wallet opens a game panel, not a stack of plain browser buttons. On a phone, Open in Slush is the obvious action. On a computer, Slush or the installed extension is listed. After connecting, the header shows the short address. Disconnect returns to the signed-out panel. There is no demo wallet.

7. **Mint.** The button states move from saving the photo, to minting, to minted. A failure stays on the card, keeps the picture, and says what happened in a sentence. A success shows **View the photo**, which opens the JPEG, and **View the transaction**, which opens the Sui receipt for this site's network. The success text says the picture is on Walrus and the Sui page is the receipt. Photos lists the YetiPhoto objects owned by the connected wallet. Each row shows the picture and opens it. An empty list is only for a wallet that has not minted.

8. **Network builds.** On `pnpm dev`, the explorer link is testnet. On `pnpm dev:mainnet`, the explorer link is mainnet. The Yeti artwork still loads from the mainnet collection on both.

## Pass

The pass is a portrait phone session, from the title card through a minted photo, where every screen could sit next to the store cards and the Lofi cabinet without looking like a different product. Desktop must complete the same path with the card layout. Any screen that falls back to small gray text on a translucent dark panel fails.
