# RunningData – 3D Cartoon Endless Runner

Play in any browser (desktop or phone). Run through a neon Internet city: three original characters, three lanes, pop-up ads, firewalls, data cubes, security bots, coins and a shop.

**Controls:** Left/A, Right/D = change lane · Up/W/Space = jump · Down/S = slide · Esc/P = pause.
On phones: swipe left / right / up / down.

---

## Put it online with GitHub (no programs needed – only your browser)

### 1. Create a GitHub account
Go to https://github.com and click **Sign up**. Confirm your email.

### 2. Create the repository
1. Click the **+** at the top right → **New repository**.
2. Repository name: `wildrush` (any name works, no spaces).
3. Choose **Public**.
4. Tick **Add a README file**. Click **Create repository**.

### 3. Upload the game files
1. Unzip `wildrush.zip` on your computer. You get: `index.html`, `.nojekyll`, `css/`, `js/`.
2. In your repository click **Add file → Upload files**.
3. Open the unzipped folder and **drag everything inside it** (index.html, the `css` folder, the `js` folder, and `.nojekyll` if visible) into the browser window. Dragging folders keeps their structure.
4. Wait until all files are listed, then press **Commit changes**.
5. Check that the repository shows `index.html`, `css`, `js` at the top level (not inside another folder).

> If `.nojekyll` is hidden on your computer, skip it – the game works without it.

### 4. Turn on GitHub Pages
1. Open the repository → **Settings** (top tab).
2. Left menu → **Pages**.
3. Under **Build and deployment → Source** choose **Deploy from a branch**.
4. Branch: **main**, folder: **/ (root)** → **Save**.
5. Wait 1–3 minutes and refresh the page. A box appears: *"Your site is live at …"*.

### 5. Your public link
`https://YOUR-USERNAME.github.io/wildrush/`

Send it to anyone. It works on phones too.

---

## Changing things later (in the browser)
1. Open the repository, click a file (for example `js/game.js`).
2. Click the **pencil icon** (Edit this file).
3. Change it, then press **Commit changes**. The site updates in 1–2 minutes (press Ctrl+F5 to reload).

Easy tweaks at the top of `js/game.js` (the `CONFIG` block):
- `startSpeed`, `maxSpeed`, `speedGain` – how fast the game gets
- `jumpSpeed`, `gravity` – jump height
- `baseMagnet`, `scorePerCoin` – coin magnet range and score per coin

Prices of hats and outfits are in `js/characters.js` (`G.HATS`, `G.CHARS`).

## Troubleshooting
- **404 page:** wait a few minutes, and check that `index.html` is at the top level of the repository.
- **Old version showing:** press Ctrl+F5 (or clear the browser cache).
- **Slow on an old phone:** open Settings in the game and set Quality to **Low**.
- **Reset progress:** clear the site data in your browser (progress is saved on your device).

## Files
- `index.html` – screens and buttons
- `css/style.css` – look and layout
- `js/three.min.js` – 3D engine (Three.js, included, no internet needed)
- `js/audio.js` – generated sound and music
- `js/characters.js` – characters, hats, enemies
- `js/world.js` – track, scenery, obstacles, coins
- `js/game.js` – game logic, menus, shop, save
