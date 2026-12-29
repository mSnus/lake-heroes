# Events

Everything that can happen to a player beyond their own choices: Joker events, random encounters and the yearly calendar. Karma modifiers are summarised in `karma.md`, caravans in more detail in `caravan.md`.

## Joker 🃏

The Joker strikes in two ways (`src/actions/joker.ts`):
- **Landing on the Joker tile.**
- **At random before a move:** 5% per turn, but only once every player at the table has fame 5 or more (`src/actions/jokerEncounter.ts`).

He strikes at most once per turn: never at random when the roll ends on the Joker tile or the Portal.

It first decides between a bad and a good event, then picks one at random within that half:

| Lander's karma | Bad event | Good event |
|---|---|---|
| Normal | 50% | 50% |
| Cursed (≤ −3) | 80% | 20% |
| Blessed (≥ 3) | 15% | 85% |

### Bad events

| Event | Effect | Protection |
|---|---|---|
| 🧾 **Unjust Taxes** | No tile income for anyone for the rest of the year, this year's Harvest included. The King's Grace is still paid, minus its per-tile part. | — |
| 🦠 **Plague** | Every owned, non-yielded tile's garrison loses half its defenders (each tier on its own, never below 1). Field armies are untouched. | Pipe of Hamelin; Divine Beads 50%; blessed karma 50% |
| 🌪️ **Hurricane** | Only if the strongest player is at least 1.5× the second: their most expensive tile becomes unowned (level 1) and they lose 1 fame. Otherwise nothing happens. | Divine Beads 50%; blessed karma 50% |
| 🪨 **Earthquake** | Every player except the weakest: upgraded tiles lose a level; a player with no upgraded tiles loses their cheapest tile and 1 fame. | Divine Beads 50%; blessed karma 50% |
| ☄️ **Meteor** | A random tile of the strongest player (never the weakest) becomes unowned (level 1); they lose 1 fame. | Indestructible Umbrella; Divine Beads 50%; blessed karma 50% |
| 🟫 **Rust** | Every player's arms drop to 0. Only drawn while someone holds arms. | — |
| 🦗 **Locust** | Every player's food drops to 0. Only drawn while someone holds food. | — |

### Good events

| Event | Effect |
|---|---|
| ✨ **Blessing** | Every owned, non-yielded tile below level 3 gains a level. |
| 💍 **Queen's Gift** | The player who drew it gets a free unowned Camp or Tower and +1 fame. In the first 3 years, or with none free, 300🟡 and 5🧍 instead. |
| 👑 **King's Gift** | The player who drew it gets a random artifact nobody owns yet, or 200🟡 if none are left. |

The result is announced in a toast and stays on the banner until another message replaces it or the turn comes back to the player who drew it.

## Random encounters

All of them are drawn the moment the movement dice are thrown (`src/actions/movePlan.ts`), and the red event die shows the result:

| Face | Event |
|---|---|
| 🐫 Camel | Caravan |
| 🃏 Joker | Random Joker |
| 🐉 Dragon | Dragon, flying over or attacking |
| ⛺ Tent | Free Folk or Traveling Traders |
| ⚔️ Crossed daggers | Rogue raid or bandit ambush |
| ≋ Waves | Nothing |

The die only shows the draw: its faces aren't equally likely, and the chances are the ones below. If one event comes before the move and another on landing (about 1–2% of turns), it shows the first. Zombies, Hero's Hour and landing on the Joker tile aren't on the die.

### Before the move

Checked in this order, at most one per turn (`src/actions/rollAndMove.ts`).

**🐉 Dragon** (`src/actions/dragonEncounter.ts`)
- **When:** from year 5, at most once a year, never two turns in a row. 1/12 per turn, ×2 when cursed.
- **Flies over harmlessly** below fame 4, in years 1–3, or when the attack roll fails.
- **Attack chance:** 1/3 (1/2 above fame 5); cursed ×2.25 (up to certain), blessed ×0.85.
- **Army power under 110:**
  - It skips players who own no tiles.
  - It spares the weakest player while the strongest is far ahead.
  - Otherwise it burns the player's most expensive tile: a level-1 tile is razed, a higher one loses a level and half its garrison.
  - Protection: Indestructible Umbrella; Divine Beads 50%.
- **Army power of 110 or more:** the player may fight the dragon and its 16 small dragons (a win ends the game) or flee.

**🏴 Rogue raid** (`src/actions/rogueAttackEncounter.ts`)
- **When:** from year 3, fame 3 or more, owning a non-yielded tile; at most once a year. 1/28 per turn; cursed ×2, blessed ×0.85.
- **Effect:** a horde of 30–120% of one random tile's garrison attacks it.
  - Empty garrison or a lost fight: the tile is razed and the owner loses 1 fame.
  - Won fight: the garrison keeps the tile but loses the units killed.

**🧑‍🌾 Free Folk / Traveling Traders** (`src/actions/workersEncounter.tsx`)
- **When:** from year 3, at most once a year. 1/12 per turn, doubled for a player who has had no units for over a year.
- **Either Traveling Traders (50%):** a market where one resource is in demand. The traders sell it at half the Harvest price and buy it at double; their exchange is 1:1.
- **Or Free Folk (50%):** hire units at the King's Castle gold prices (20🟡 a militia, 40🟡 a rider), gold only, no food or arms.

**🃏 Joker:** 5% per turn once everyone has fame 5 (see above).

### On landing

Drawn with the dice, from the player's state before the move.

**🐫 Caravan:** only on empty road. 1/6 per eligible landing, at most once a year. A raid for its gold, slaves or horses. Full rules in `caravan.md`.

**🗡️ Bandit ambush** (`src/actions/ambushEncounter.tsx`)
- **When:** only on empty road, if no caravan came. From year 3, fame 8 or more, army power over 15, at most once a year. 1/14 per turn; cursed ×2.25, blessed ×0.85.
- **Effect:** bandits of 50–70% of the player's army, tier by tier, attack. Each bandit beaten pays 20🟡.

**🧟 Zombie ambush** (`src/actions/zombieAmbushEncounter.tsx`)
- **When:** landing on, or looting, an abandoned (razed) tile whose zombies the player's army can actually face. 30%, cursed ×2.
- **Effect:** the tile's zombies attack.
  - Repelled: the tile's wild garrison is halved (it regrows from there) and the player gains +1 karma.
  - The tile itself is never taken by the ambush.

**⚔️ Hero Hour** (`src/actions/afterMoveLogic.ts`)
- **When:** from year 5, landing on a tile (not the King's Castle) where another player with units stands.
- **Choice:** fight one of them (−1 karma, win or lose) or greet them and pass.
- **Result:** the loser is thrown into Prison with the usual effects (karma reset to 0, a skipped turn unless a medal spares it), and the winner gains 1 fame while the loser loses 1.

## The year

A year is 4 rounds (`TURNS_PER_YEAR`). When it ends (`src/game/year.ts`):

1. **Harvest:** every tile pays its owner its income (gold, food, arms or units), unless Unjust Taxes is in force. The new year is then announced, once per device, and each player gets a Harvest turn to buy, sell and exchange food and arms.
2. **Karma** moves 1 step back toward 0.
3. **Lucky groups:** each of Mills, Farms, Fields, Mines and Crafts has a 25% chance of double income for the new year (at most 2 groups). They are rolled before the announcement, which names them, and take effect after the Harvest.
4. **Yearly limits reset:** dragon, caravan, ambush, raid and Free Folk encounters.
5. **The past year's kingdom event** pays its prize, then the next year gets an event with a 1 in 6 chance and, separately, a King's contract with a 1 in 6 chance (`HERALD_CHANCE`).

## Kingdom events 📯

From the second year on, each year has a 1 in 6 chance of an event, drawn at random and never the same as the year before (`src/game/kingdomEvents.ts`). The King's Herald names it on the year announcement; its rules are shown by tapping its badge by the player's stats and in Help. It is in force for that year's four rounds and the Harvest that ends it; the Harvest right after the announcement still runs under the old event.

| Event | Effect |
|---|---|
| 🌾 **Great Famine** | Food tiles bring half: Harvest income, visits to your own tile and loot. Food costs double to buy and sells for double, and is worth double in exchange (3🥙 = 4⚔️ instead of 2⚔️). |
| ⚔️ **Border War** | The same double value for arms (3🥙 = 1⚔️). Production is unchanged. |
| 🏰 **Royal Tournament** | 500🟡 for the player with the most fame at the end of the year; tied players share it. |
| 🧟 **Rise of the Dead** | Zombies take up to 3 random free tiles. Claiming one in battle pays 500🟡. The player who liberates the most gets a random free artifact (500🟡 if none is left); on a tie, whoever got there first. It is given once all the tiles are free, or at the end of the year. |
| 🚩 **Rebellion** | The same with rebels 🥷, who fight exactly as zombies do. |
| 🐉 **Dragon Awakening** | The Dragon's chance to appear is doubled. Only from year 5. |
| 👑 **Royal Wedding** | The first player to cross or land on the King's Castle with 50🥙 trades it for 1000🟡, automatically. |
| 🏴 **Bandit Uprising** | The chances of ambushes and rogue raids are doubled. Only from year 3. |

The doubled prices apply wherever food and arms are traded: the Harvest, Traveling Traders, other players and selling to pay a toll.

An occupied tile holds enough zombies or rebels to match the power of its usual guards (one is worth 2.1 of them), up to 12, so 8 guards become 4 zombies. They may ambush whoever lands there. Tiles needing more fame than any player has are occupied only when there are no others. Tiles still held at the end of the year get their usual guards back.

**King's contract 📜** (`src/game/kingsContracts.ts`): issued with the announcement with a 1 in 6 chance each year and valid for 3 years, so two can be open at once, on different tiles. It names a random free tile; the first player to claim it gets 2–5 times its price. It is open to everyone.

## Passing the King's Castle

Crossing or landing on the King's Castle starts a new lap and pays the **King's Grace**: gold and units, more for weaker players, plus a small part from each tile owned (`src/game/kingsGrace.ts`). Unjust Taxes withholds only the per-tile part.

The first lap completed is worth +1 fame. Landing exactly on the Castle also opens hiring.
