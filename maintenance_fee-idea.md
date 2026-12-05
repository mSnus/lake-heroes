# Maintenance fee (idea, not implemented)

**Goal:** a yearly upkeep on owned tiles, to slow down players who own many of them.

**Status:** tested in the headless simulator in two versions. Neither slowed the big landowners, so it is shelved as an idea for later. Nothing of it is in the game.

## How the tests were run

- 40 full four-bot games per version (warrior, wizard, explorer, warrior), with the same random seeds for every version, using the scratch `test-speed.ts` harness on a copy of the code.
- Measured at years 5, 10 and 20, and at the end:
  - tiles held, not counting yielded ones;
  - the most tiles any one player holds;
  - the gap between the top and bottom holder;
  - gold, army power, fame;
  - game length, winners;
  - what the fee collected and how many tiles it forced to be yielded.
- Tile income is paid **once a year**, as the Harvest round begins (`endYear` in `src/game/year.ts`). A tile does not earn every turn.

## Version 1: flat fee

- **Amount:** 10🟡 per level for each held tile (10 / 20 / 30 for levels 1 / 2 / 3), with yielded tiles exempt.
- **When:** charged at the start of each player's Harvest turn.
- **Short of gold:** the cheapest held tile is yielded **with the normal yield refund**, repeating until the fee can be paid.

## Version 2: the same fee, with three changes

- **Exemption:** no fee at all for a player holding 3 tiles or fewer. With 4 or more, every held tile pays.
- **Timing:** the fee is fixed when the Harvest round starts, and paid at the end of the player's Harvest turn, so resources can be sold first.
- **Forced yield:** a tile yielded because the fee couldn't be paid brings **no refund**, and that tile's share of the fee is cancelled. This stops the yield-then-buy-back trick.

## Results

| | No fee | Version 1 | Version 2 |
|---|---|---|---|
| Game length | 28.8 years | 30.1 | 30.6 |
| Most tiles held by one player, year 10 | 4.5 | 4.2 | 4.5 |
| Most tiles held by one player, year 20 | 7.5 | 7.9 | 8.2 |
| Gap between top and bottom holder, year 20 | 6.2 | 6.9 | 6.9 |
| Most tiles held at the end | 10.0 | 10.3 | 10.5 |
| Winner was the top landowner | 90% | 80% | 90% |
| Average gold, year 20 | 1,049 | 741 | 878 |
| Average army power, year 20 | 26.9 | 23.5 | 25.3 |
| Fee collected per game | — | 8,269🟡 | 6,117🟡 |
| Forced yields per game | — | 19.6 | 1.1 |

All games were won by slaying the Dragon, except one Version 1 game won by stars.

### Version 1: who paid

- **Small holders lost the most land:** 118 of 208 forced yields (in 10 traced games) were from players holding only 1–3 tiles.
- **Bots bought yielded tiles back** at the start of their next turns, so the land the leaders lost came straight back.

| Tiles held | Average fee | Gold before paying | Fee as share of gold |
|---|---|---|---|
| 1–2 | 34🟡 | 449🟡 | 21% |
| 3–5 | 87🟡 | 533🟡 | 34% |
| 6–8 | 157🟡 | 855🟡 | 36% |
| 9+ | 253🟡 | 1,402🟡 | 38% |

### Version 2: who paid

- **Forced yields were rare:** 44 in 40 games.

| Tiles held | Average fee | Gold before paying | Fee as share of gold |
|---|---|---|---|
| 0–3 | 0🟡 (exempt) | 559🟡 | 0% |
| 4–5 | 103🟡 | 848🟡 | 18% |
| 6–8 | 157🟡 | 1,250🟡 | 18% |
| 9+ | 265🟡 | 2,349🟡 | 15% |

## Conclusions

- **Neither version slowed the leaders.** The most tiles held by one player stayed the same or rose slightly: at year 20, 7.5 with no fee against 7.9 and 8.2.
- **Version 1 hurt the wrong players.** It mostly forced small holders to yield, and the leaders bought their yielded tiles straight back.
- **Version 2 fixed the side effects but has no teeth.**
  - The exemption keeps the early game exactly as it is.
  - With no refund on a forced yield, yielding and buying back is no longer free.
  - But big holders pay only 15–18% of the gold they hold, and their gold (about 2,350🟡 on average with 9+ tiles) mostly comes from sources other than tile income.
- **The cost to a tile is real, but a rich player covers it easily.** The flat fee is about 15–20% of a gold or food tile's yearly income (50 / 100 / 200🟡 for a gold tile), and about 7% of an arms tile's.
- **The main effect is a general slowdown:** less gold and slightly smaller armies, with games about 1.5–2 years longer.

## Ideas for a future attempt

Each would keep Version 2's exemption for 3 tiles and its no-refund forced yield.

1. **A rising fee per tile:** the *k*-th held tile beyond the first three costs *k* × 10 × level. For example, nine level-2 tiles would cost about 1,500🟡 a year instead of 180.
2. **A fee tied to income:** each tile beyond the third costs a share of its own yearly income, for example 50%, so richer estates pay more automatically.
3. **Taxing gold instead of tiles,** if the real goal is the leaders' wealth rather than their land: for example, a share of the gold held above some threshold at the Harvest.
