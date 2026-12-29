I've reviewed the latest version of the repository, the entire in-game Help, the actual implementation of the rules, and run 2,400 simulated Dragon battles to investigate the endgame balance.

My general impression is that **Dragon's Bounty already has enough mechanics to be a very interesting game.** Its biggest opportunity now is giving players more reasons to make meaningful decisions, develop individual strategies and become emotionally invested in what happens on the board.

# 1. Three different perspectives

## 🧒 An 8-year-old player

**What I would love**

- Discovering new territories.
- Getting my first horse and becoming a knight.
- Collecting artifacts.
- Seeing my castles grow and my flags appear on the map.
- Fighting zombies and eventually the Dragon.
- Unexpected Joker events, especially when they affect somebody else.

**What would frustrate me**

- Losing everything because of a random event.
- Spending a turn in prison doing absolutely nothing.
- Watching other players take long turns.
- Having no idea how close I am to winning.
- Getting stronger without my character visibly changing.
- Reading several paragraphs before understanding what a tile does.

### What I would introduce

**A. Personal adventures**

Give each player small, achievable missions throughout the game.

| Mission | Reward |
|---|---|
| Defeat your first zombie army | A trophy |
| Own three animal farms | A special banner |
| Rescue prisoners from a caravan | A companion |
| Visit the four corners of the kingdom | A treasure map |
| Win a battle without casualties | A medal |

These could be presented as illustrated cards in a personal adventure book.

**B. Companions**

Allow players to acquire a companion that accompanies their character on the map.

- 🐕 Dog — warns about ambushes.
- 🦅 Falcon — reveals distant tiles.
- 🐺 Wolf — assists in the first round of battle.
- 🐈 Cat — occasionally saves something during a disaster.
- 🐉 Baby dragon — protects against a Dragon attack.

Only one active companion at a time. This creates attachment and a meaningful choice without adding much complexity.

**C. Something to do in prison**

Instead of simply skipping a turn, offer three activities.

- Work in the prison workshop and receive arms.
- Help another prisoner and improve karma.
- Attempt an escape, risking an additional penalty.

The player still suffers the punishment but remains involved.

---

# 2. 🎲 An experienced strategy gamer

This is where I see the biggest potential for replayability.

Currently, the game combines territorial ownership, economic development, exploration, army management and tactical battles. However, many of these systems ultimately lead toward the same strategy of accumulating wealth, Fame and troops.

I'd like different players to develop genuinely different kingdoms.

## A. Hero specializations

*Inspired by King's Bounty and Heroes of Might and Magic.*

When the King promotes a player to knighthood, let them choose a specialization.

| Specialization | Special ability |
|---|---|
| **Commander** | Improved militia endurance in battle |
| **Merchant** | Better trading conditions |
| **Ranger** | Adjust movement by one step once per year |
| **Architect** | Cheaper fortification upgrades |
| **Paladin** | Additional effectiveness against zombies and dragons |
| **Rogue** | Improved caravan robbery and looting |

Every specialization should change how the player approaches the map.

A Merchant would actively seek production networks. A Commander would pursue territorial expansion. A Ranger would exploit shortcuts and special locations.

Later, perhaps at 15 Fame, players could choose a second ability.

I would keep this considerably simpler than a traditional RPG skill tree.

## B. Real trade between players

*Inspired by Catan.*

Currently, player-to-player trading uses fixed prices that heavily favor the other party. Harvest also provides ordinary market trading.

I would introduce negotiated deals during Harvest.

For example, one player could offer another:

> I give you 20 food and 100 gold in exchange for 15 arms.

The recipient can accept, reject or make a counteroffer.

Eventually, deals could include temporary agreements.

- Free passage through one property.
- Military assistance.
- A promise of resources at the next Harvest.

This would introduce diplomacy, temporary alliances and the interesting dilemma of whether helping another player will ultimately cost you the game.

I'd limit negotiation opportunities to keep multiplayer turns short.

## C. Interference and assistance

*Inspired by Munchkin.*

One of the most entertaining aspects of a multiplayer board game is having reasons to care about somebody else's turn.

Imagine another player attacking a particularly valuable mine. You could:

- Offer five militia in exchange for half the spoils.
- Supply weapons for an agreed payment.
- Use a rare sabotage card to strengthen the defenders.
- Do nothing and hope they lose.

I would introduce a small collection of **single-use adventure cards**.

| Card | Effect |
|---|---|
| Forced March | Move one additional step |
| Royal Pardon | Avoid imprisonment |
| Reinforcements | Receive temporary militia for one battle |
| Sabotage | Disable one enemy tower for one battle |
| Secret Passage | Avoid one toll |
| Spy | Reveal another player's adventure cards |
| Ambush | Delay enemy reinforcements for one round |
| Divine Protection | Protect one resource from a disaster |

A player could hold a maximum of three cards and play only one per encounter.

This would make games less predictable while giving players control over some of that unpredictability.

## D. More meaningful exploration

*Inspired by King's Bounty.*

The existing Ruins, Sphynx, portals and other special locations are a good foundation.

I would add **connected adventures**, where encountering one location creates a reason to visit another.

For example:

> An old man in the Tavern tells you that the Sphynx knows the location of a forgotten royal treasure.

1. Visit the Sphynx.
2. Solve its riddle.
3. Discover a marked location on the map.
4. Defeat its guardians.
5. Receive a rare artifact.

Another adventure could involve recovering three fragments of a legendary weapon from different regions.

These adventures should be randomized between games and remain optional.

---

# 3. 🧐 A game critic

From this perspective, I see several fundamental design issues worth addressing.

## A. Too much uncontrollable randomness

The game already contains considerable randomness.

- Movement.
- Encounters.
- Battle damage and defence.
- Artifact discoveries.
- Joker events.
- Caravan contents.
- Harvest bonuses.
- Kingdom-wide disasters.

Individually, these are entertaining. Together, they can make a carefully planned strategy feel irrelevant.

For example, Rust can destroy everyone's arms, and Locusts can destroy everyone's food.

I would introduce **ways to prepare for bad luck**.

| Existing event | Proposed countermeasure |
|---|---|
| Locusts | A granary protects part of your food |
| Rust | A blacksmith protects stored weapons |
| Plague | A healer saves part of the garrison |
| Dragon attack | Fortifications or a sacrificial payment |
| Taxes | Choose between paying gold and losing income |
| Imprisonment | A pardon or an escape attempt |

There is also a hidden mechanic in the current code that gives cursed players a 5% chance of having their movement roll forced toward Prison when it lies on their selected road.

I would make this visible. A mysterious curse is entertaining. A seemingly unfair die can undermine trust in the game.

## B. The victory conditions are uneven

Currently, there are two ways to win.

- Defeat the Dragon.
- Take three prisoners of war by collecting tolls that opponents cannot afford.

The second condition depends heavily on opponents becoming financially desperate and landing on the right properties.

A player who dominates military battles, completes contracts and develops a prosperous kingdom might still have no stars.

I would experiment with expanding the meaning of stars.

### Alternative victory system

Require three **distinct royal achievements**.

| Achievement | Condition |
|---|---|
| 👑 Conqueror | Capture a heavily fortified enemy property |
| 💰 Magnate | Achieve a substantial kingdom income |
| ⚔️ Champion | Win a specified number of Hero's Hour duels |
| 📜 King's Champion | Complete several royal contracts |
| 🏰 Governor | Develop three maximum-level properties |
| ⛓️ Overlord | Take a prisoner of war |
| 🧟 Liberator | Reclaim several zombie territories |

Defeating the Dragon would remain an instant victory.

This would allow economic, military and adventurous players to pursue different winning strategies.

The exact requirements would need balancing to prevent the easiest three achievements from becoming the obvious strategy.

## C. The Dragon endgame needs attention

I discovered an important discrepancy between Help and the actual rules.

Help recommends approximately **60 riders**, while the normal maximum is 40. The actual Dragon challenge becomes available at 110 army power.

I tested several armies using the game's own automatic battle engine.

| Militia | Riders | Weapon artifact | Victories out of 300 | Win rate |
|---:|---:|---|---:|---:|
| 22 | 40 | None | 173 | 57.7% |
| 40 | 32 | None | 170 | 56.7% |
| 60 | 24 | None | 181 | 60.3% |
| 40 | 32 | Broken Blade or Dwemer Axe | 287 | 95.7% |
| 60 | 40 | None | 297 | 99.0% |

These are automatic battle simulations with default statistics. Manual tactics may produce different results.

Two interesting conclusions emerge.

- Different army compositions of similar power perform quite similarly against the Dragon.
- Obtaining a single weapon artifact makes an enormous difference.

I would turn preparation for the Dragon into a major adventure.

Players could discover:

- **Dragon's weakness** — information obtained from the Sphynx.
- **Dragon-slaying weapon** — recovered from Ruins.
- **Fire-resistant shields** — manufactured by owning certain Crafts tiles.
- **Dragon hunter** — a specialist recruited at the Tavern.
- **Secret entrance** — a treasure map allowing a different initial deployment.

Each would provide a particular tactical advantage.

The player must decide whether to attack immediately, spend another year preparing, or risk someone else getting there first.

## D. The game needs a stronger dramatic progression

The existing seasons and Harvest system provide an excellent foundation for this.

I would give the game three recognizable stages.

| Stage | Main experience |
|---|---|
| **Early game** | Exploration, claiming land, small adventures |
| **Middle game** | Specialization, trading, rivalries, territorial conflicts |
| **Late game** | Major threats, royal ambitions, preparation for the Dragon |

From a certain year onward, the Dragon could become increasingly aggressive. Eventually, the kingdom might collectively need to deal with it.

This would create urgency and discourage endlessly accumulating resources for a guaranteed victory.

---

# 4. My favourite proposal — a living kingdom

If I had to choose one larger feature to develop next, it would be this.

## Annual kingdom events

At the beginning of each year, the King announces something that will influence the coming four seasons.

These would expand upon the existing annual production bonuses and King's contracts.

| Year event | Effect |
|---|---|
| 🌾 Great Famine | Food production decreases and food becomes valuable |
| ⚔️ Border War | The King buys weapons at an exceptional price |
| 🏰 Royal Tournament | Players can compete for Fame and an artifact |
| 🧟 Rise of the Dead | Zombie territories expand and rewards for clearing them increase |
| 💰 Merchant Festival | Improved trading conditions |
| 🐉 Dragon Awakening | Increased Dragon activity |
| 👑 Royal Wedding | Rewards for delivering food and gold to the Castle |
| 🏴 Bandit Uprising | More dangerous roads and bounties for defeating bandits |

Each year could also introduce a public quest available to everyone.

Consider this example.

> **The Northern Rebellion**
>
> Rebels have occupied three properties in the kingdom. The King promises a reward of 500 gold for each liberated property and a rare artifact to the hero who liberates the most.

Suddenly, everyone has a reason to reconsider their route, recruit troops, negotiate and compete.

The same map could produce considerably different stories in subsequent games.

This would be accessible to children, strategically interesting to experienced players, and give the game a stronger identity.

---

# 5. Improvements to Help

I would reorganize the existing Help into three layers.

### Quick start

Something a child could understand in a minute.

1. Roll the dice and travel.
2. Fight guards and claim land.
3. Collect resources every Harvest.
4. Build an army and become a knight.
5. Defeat the Dragon or earn three stars.

### Contextual help

A small help button on every relevant screen explaining the current decision and its consequences.

For example, before looting a farm, show the potential reward, probability of failure and possible losses.

### Complete encyclopedia

Keep the detailed rules, organized into searchable sections with illustrated examples.

I would also correct the existing inconsistencies concerning Dragon requirements, claiming property, escape casualties and the distinction between army power, kingdom ranking and victory stars.

---

# 6. Recommended development roadmap

| Priority | Feature | Gameplay impact | Complexity |
|---|---|---|---|
| 1 | Correct Help and display victory progress | High | Low |
| 2 | Annual kingdom events and public quests | Very high | Medium |
| 3 | Hero specializations | Very high | Low–medium |
| 4 | Single-use adventure cards | Very high | Medium |
| 5 | Connected adventures and treasure maps | Very high | Medium |
| 6 | Dragon preparation and tactical weaknesses | High | Medium |
| 7 | Alternative star achievements | Very high | Medium |
| 8 | Negotiated player trading | High | Medium–high |
| 9 | Companions | High | Medium |
| 10 | Player assistance and interference | High | High |

## What I would deliberately avoid for now

- Additional permanent resource types.
- Complicated magic systems.
- Large skill trees.
- Dozens of new military unit types.
- More compulsory encounters.
- Additional bookkeeping.

The game already has considerable complexity, particularly for younger players.

**My overall recommendation is to concentrate on creating memorable stories.** Ideally, after finishing a game, a child remembers how their dog saved them from an ambush, an experienced gamer remembers how they manipulated the weapons market during a war, and everyone remembers how somebody defeated the Dragon one turn before their rival could claim the throne.

That is where I think Dragon's Bounty could become particularly entertaining and distinctive.
