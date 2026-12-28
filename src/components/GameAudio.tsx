import { isValidElement, useEffect } from 'react';
import type { GameState } from '../game/GameState';
import type { ScreenConfig } from '../utils/screenStore';
import { useSettings } from '../utils/settingsStore';
import { Cue, installAudio, Music, playTileCue, setMusic, updateVolumes } from '../utils/gameAudio';
import { BattleScreen } from './screens/BattleScreen';
import { HeroHourScreen } from './screens/HeroHourScreen';
import { TollScreen } from './screens/TollScreen';
import { TileClaimScreen } from './screens/TileClaimScreen';
import HarvestModal from './screens/HarvestModal';

const locations: Record<string, Cue> = {
  'chicken-farm': 'hens',
  'cows-farm': 'cow',
  'sheep-farm': 'sheep',
  'pigs-farm': 'pigs',
  fish: 'splash',
  'water-mill': 'splash',
  windmill: 'rustle',
  'wheat-field': 'rustle',
  'cabbage-field': 'snip',
  'fruit-garden': 'rustle',
  grapes: 'snip',
  fur: 'snip',
  'lumber-factory': 'saw',
  'iron-forge': 'anvil',
  'pottery-workshop': 'thud',
  'charcoal-burners': 'thud',
  'gunpowder-depot': 'thud',
  'brick-factory': 'thud',
  'copper-mine': 'anvil',
  'silver-mine': 'anvil',
  'gold-mine': 'anvil',
  swords: 'clash',
  knives: 'anvil',
  bows: 'thud',
};

function score(screen: ScreenConfig | null): Music {
  if (!screen) return 'map';
  // Several encounters and the battle simulator supply only a React element.
  // Inspect its type, never translated screen titles or minified names.
  const view = isValidElement(screen.content) ? screen.content.type : null;
  if (view === BattleScreen) return 'battle';
  if (
    screen.screenType ||
    screen.encounter ||
    screen.background ||
    view === HeroHourScreen ||
    view === TollScreen ||
    view === TileClaimScreen ||
    view === HarvestModal
  ) {
    return 'event';
  }

  return 'map';
}

export function GameAudio({
  board,
  screen,
}: {
  board: GameState | null;
  screen: ScreenConfig | null;
}) {
  const { musicVolume, effectsVolume } = useSettings();
  const track = score(screen);
  useEffect(installAudio, []);
  useEffect(() => setMusic(track), [track]);
  useEffect(updateVolumes, [musicVolume, effectsVolume]);

  // Intermediate movement tiles, inspecting someone else's tile and combat
  // must never start ambient loops. Key the timer to the actual visit.
  const visit = board && !board.gameOver && board.turnPhase === 'after-move' ? board : null;
  const player = visit?.activePlayer;
  const cue = visit?.activeTile ? locations[visit.activeTile.id] : undefined;
  useEffect(() => {
    if (!cue) return;
    const sound = () => playTileCue(cue);
    sound();
    const timer = window.setInterval(sound, 6000);
    return () => window.clearInterval(timer);
  }, [cue, player?.id, player?.position, board?.turns]);

  return null;
}
