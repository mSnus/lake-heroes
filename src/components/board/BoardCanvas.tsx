import React, { useEffect } from 'react';
import { GameState } from '../../game/GameState';
import groupsData from '../../settings/groups.json';

import type { BoardMap } from '../../game/mapgen/generateMap';
import { cqiToPct, cliffGeometry, depth, layerSizeCqi, slotPosition, TILE_CQI } from './mapGeometry';
import { paintedTile } from './paintedTiles';
import { useLeaving } from './seasonFade';
import { RoadMap } from './RoadMap';
import { currentYearTurn } from '../../game/year';
import { occupierEmoji } from '../../game/kingdomEvents';
import { getTilePosition, isMobileLayout, parseTileName } from './common';
import { useMapEditStore, mapEditSelectTile, mapEditSelectPlayerIcon, mapEditDragTile, playerIconOffset, playerIconOffsetH } from '../../utils/mapEditStore';
import { routeChoice, tapRouteEnd, useRouteChoiceVersion } from '../../utils/routeChoiceStore';
import { useModal } from '../../utils/diceStore';
import { isLocalTurn } from '../../game/seats';
import '../../styles/Board.css';
import '../../styles/BoardUnits.css';
import { MapHero, useHeroMotion } from './MapHero';
import { getPlayerImageSrc, playerColorKey } from '../../game/PlayerOptions';
import { gameEvent } from '../../utils/events';
import { sayLocal } from '../../utils/say';
import { useRemoteMove } from '../../online/remoteMoveStore';
import { seatIndex } from '../../game/seats';
import { handleKingCastle } from '../../actions/king';
import { openStablesHireOnly } from '../../actions/stables';
import { canFightDragon, challengeDragonFromBoard } from '../../actions/fightDragon';
import { useT } from '../../i18n';
import { useSettings } from '../../utils/settingsStore';
import { ThoughtBalloon, useIdleThought } from './ThoughtBalloon';

interface BoardCanvasProps {
  board: GameState;
  updateGameState: (board: GameState) => void;
}

// Camera: ZOOM_SCALE, centered on the active player, while it's their turn.
// On a turn change it zooms out to 1x, pauses, then zooms back in on
// whoever's turn it is now — see the zoomLevel effect below.
const ZOOM_SCALE = 1.33;
// Zoom scale per fixed level; 0 means "fit the whole board".
const CLASSIC_ZOOM_SCALES = [0, ZOOM_SCALE];
const GENERATED_ZOOM_SCALES = [0.6, 1];
// Desktop (wider than 768px): zoomed in is the mobile zoomed-out view, zoomed out 0.75 of it.
const GENERATED_DESKTOP_ZOOM_SCALES = [0.45, 0.6];
// How far two fingers must spread (or close, inverted) to step one zoom level.
const PINCH_STEP_RATIO = 1.15;
const ZOOM_TRANSITION_MS = 600;
const ZOOM_OUT_PAUSE_MS = 400;

const PLAYER_CLUSTER_COLUMNS = 2;

/** Small non-overlapping grid offset (in % of the board) for the `index`-th
 * of `count` players sharing a tile, centered on the anchor point rather
 * than trailing off to one side. */
function clusterOffset(index: number, count: number, stepPct: number): { dx: number; dy: number } {
  if (count <= 1) return { dx: 0, dy: 0 };
  const columns = Math.min(PLAYER_CLUSTER_COLUMNS, count);
  const col = index % columns;
  const row = Math.floor(index / columns);
  const rows = Math.ceil(count / columns);
  const dx = (col - (columns - 1) / 2) * stepPct;
  const dy = (row - (rows - 1) / 2) * stepPct;
  return { dx, dy };
}

// The classic anchor (11cqi, 12.5cqi on a 14.8cqi tile) scaled with the tile; 10cqi cluster step.
function generatedIconOffset(map: BoardMap) {
  const anchor = cqiToPct(map, TILE_CQI * (11 / 14.8), TILE_CQI * (12.5 / 14.8));
  return { anchorXPct: anchor.x, anchorYPct: anchor.y, clusterStepPct: cqiToPct(map, 10, 0).x };
}

/** Where the dragon lies on the cliff art, as a share of its height from the middle. */
const DRAGON_RISE = 0.13;

function lairStyle(map: BoardMap): React.CSSProperties {
  const cliff = cliffGeometry(map);
  const rise = cqiToPct(map, 0, cliff.height * DRAGON_RISE).y;
  return { left: cliff.x + '%', top: cliff.y - rise + '%' };
}

function OwnershipFlag({ color }: { color: string }) {
  return (
    <svg className="tile-owner-flag" viewBox="0 0 36 52" color={color} aria-hidden="true">
      <path d="M31 5V50" stroke="#50301b" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M30.5 5V50" stroke="#d39347" strokeWidth="1.6" />
      <path d="M31 7Q18 6 1 16Q17 17 31 27Z" fill="currentColor" stroke="#51301a" strokeWidth="0.9" strokeLinejoin="round" />
      <path d="M30 17L30 26Q19 18 5 16Q20 21 30 17" fill="#260f0b" opacity=".25" />
      <path d="M5 15Q19 7 30 8V26" fill="none" stroke="#fff1b2" strokeWidth="1" />
      <circle cx="31" cy="4" r="3.3" fill="#ffcc5e" stroke="#492508" strokeWidth="0.8" />
      <circle cx="30" cy="3" r="1.2" fill="#fff7c5" />
    </svg>
  );
}

export const BoardCanvas: React.FC<BoardCanvasProps> = ({ board, updateGameState }) => {
  const t = useT();
  const isMobile = isMobileLayout();
  const mapEdit = useMapEditStore();
  useRouteChoiceVersion();
  const thought = useIdleThought(board);
  const { active: diceActive, rolling } = useModal();
  const remoteMove = useRemoteMove();

  // While a remote player's move is being replayed hop-by-hop (see
  // online/remoteMoveStore.ts), render THEIR token at the replayed position
  // instead of the board's own (already-final) player.position -- every
  // other player renders at their real position as always.
  const displayPosition = (p: any) =>
    remoteMove && remoteMove.seat === seatIndex(p) ? remoteMove.position : p.position;

  // Generated road map, or undefined for a save from the classic painted board.
  const map = board.map;
  const yearTurn = map ? currentYearTurn(board) : 1;
  const [artTurn, setArtTurn] = React.useState(yearTurn);
  const leavingTurn = useLeaving(artTurn);
  const posOf = (slot: number) => (map ? slotPosition(map, slot) : getTilePosition(slot));

  const [imageReady, setImageReady] = React.useState(false);
  const mapReady = !!map || imageReady;
  const mapUrl = 'assets/map13.jpg';

  // Preload the classic map so tiles render only after its background is ready
  useEffect(() => {
    if (map) return;
    const img = new Image();
    img.src = mapUrl;
    img.onload = () => setImageReady(true);
  }, [isMobile]);

  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const bgLayerRef = React.useRef<HTMLDivElement>(null);
  // Fixed zoom levels; a scale of 0 fits the whole board, others follow the active player.
  // The compressed ground must still cover a tall viewport at the widest zoom.
  const wrapper = wrapperRef.current;
  const minScale = map && wrapper?.clientWidth
    ? (100 * wrapper.clientHeight) / (wrapper.clientWidth * layerSizeCqi(map).h)
    : 0;
  const zoomScales = map
    ? (isMobile ? GENERATED_ZOOM_SCALES : GENERATED_DESKTOP_ZOOM_SCALES).map((s) => Math.max(s, minScale))
    : CLASSIC_ZOOM_SCALES;
  const maxZoom = zoomScales.length - 1;
  const [zoomLevel, setZoomLevel] = React.useState(0);
  const zoomScale = zoomScales[Math.min(zoomLevel, maxZoom)];
  const [resizeTick, setResizeTick] = React.useState(0);

  // Manual pan while zoomed in -- added on top of the auto-centering
  // zoomTransform computes, then clamped together with it so a drag can
  // never reveal space beyond the map's edge. Reset to zero whenever the
  // camera re-centers on a turn change (see the zoomLevel effect below), so
  // "focus on the active player at turn start" always wins over wherever
  // the previous turn's drag left the view.
  const [panOffset, setPanOffset] = React.useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = React.useState(false);
  const panStartRef = React.useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  // True once a drag crosses the threshold below -- read synchronously
  // (isPanning is only for the cursor/transition styling) so the pointerup
  // handler can tell a real drag from a tap, and so the capturing click
  // handler can swallow the click that drag's pointerup would otherwise
  // fire on whatever tile/player it ends over.
  const draggingRef = React.useRef(false);
  const suppressClickRef = React.useRef(false);
  const PAN_DRAG_THRESHOLD_PX = 6;
  // Touch points currently down on the board, and the pinch they form (if two).
  const pointersRef = React.useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = React.useRef<{ startDist: number; dist: number } | null>(null);

  // Map-edit tile drag: pointer position and the tile's own %-position at
  // drag start, so every subsequent pointermove can compute an absolute new
  // position from the pointer's total movement (measured against bg-layer's
  // own rendered size, which already accounts for the zoom transform).
  const tileDragRef = React.useRef<{ index: number; startClientX: number; startClientY: number; startXPct: number; startYPct: number } | null>(null);

  useEffect(() => {
    const onResize = () => setResizeTick((t) => t + 1);
    window.addEventListener('resize', onResize);
    // Re-measure once the layer exists, so the zoomed-out fit applies straight away.
    onResize();
    return () => window.removeEventListener('resize', onResize);
  }, [mapReady]);

  // 'focusActivePlayer' (the stats panel's player name): zoom out, centred on the active player.
  useEffect(() => {
    const onFocus = () => {
      setZoomLevel(0);
      setPanOffset({ x: 0, y: 0 });
    };

    window.addEventListener('focusActivePlayer', onFocus);
    return () => window.removeEventListener('focusActivePlayer', onFocus);
  }, []);

  // A roll drops any manual pan, so the move starts centred on the player.
  useEffect(() => {
    if (rolling) setPanOffset({ x: 0, y: 0 });
  }, [rolling]);

  // Zoom out on a turn change, pause at 1x, then zoom back in on whoever's
  // active now. Also plays once on mount (zooms in on the opening player).
  // Skipped when the new active player is already standing on the same tile
  // as the previous one — there's nowhere new to pan to, so zooming out and
  // straight back in would just be a pointless flicker.
  const activePlayerId = board.activePlayer.id;
  // A replay can arrive before or after the turn snapshot. Follow the visible step.
  const cameraSlot = remoteMove?.position ?? board.activePlayer.position;
  const lastZoomPositionRef = React.useRef<number | null>(null);

  // "Use map auto-zoom" (Settings screen): off leaves the camera zoomed out.
  const { mapAutoZoom, heroMotion } = useSettings();
  const animateHeroes = useHeroMotion(heroMotion);
  const ZOOM_MAX_LEVEL = mapAutoZoom ? maxZoom : 0;

  useEffect(() => {
    const newPosition = board.activePlayer.position;
    const samePosition = lastZoomPositionRef.current === newPosition;
    lastZoomPositionRef.current = newPosition;

    if (samePosition) {
      setZoomLevel(ZOOM_MAX_LEVEL);
      setPanOffset({ x: 0, y: 0 });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setZoomLevel(0);
    const t = setTimeout(() => {
      setZoomLevel(ZOOM_MAX_LEVEL);
      setPanOffset({ x: 0, y: 0 });
      // Zooming in centers the camera on the active player -- scroll the
      // page up first so that zoomed-in view is actually visible instead of
      // landing off-screen below wherever the page happened to be scrolled.
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, ZOOM_TRANSITION_MS + ZOOM_OUT_PAUSE_MS);
    return () => clearTimeout(t);
  }, [activePlayerId, ZOOM_MAX_LEVEL]);

  // Layout sizes (offsetWidth, so not affected by the transform being computed).
  const measure = () => {
    const layerEl = bgLayerRef.current;
    const wrapperEl = wrapperRef.current;
    if (!layerEl || !wrapperEl) return null;
    const sizes = {
      layerW: layerEl.offsetWidth,
      layerH: layerEl.offsetHeight,
      wrapperW: wrapperEl.offsetWidth,
      wrapperH: wrapperEl.offsetHeight,
    };
    return sizes.layerW && sizes.layerH && sizes.wrapperW && sizes.wrapperH ? sizes : null;
  };

  // The camera's translate at `scale` with the active player centred, before
  // any manual pan. Null at the fit level or before layout is ready.
  const baseCameraOffset = (scale: number = zoomScale) => {
    const m = measure();
    if (!scale || !m) return null;

    const activePos = posOf(cameraSlot);
    // A generated map centres on the tile itself rather than its top-left corner.
    const half = map ? cqiToPct(map, TILE_CQI / 2, TILE_CQI / 2) : { x: 0, y: 0 };
    const localX = ((activePos.x + half.x) / 100) * m.layerW;
    const localY = ((activePos.y + half.y) / 100) * m.layerH;

    return { dx: m.wrapperW / 2 - localX * scale, dy: m.wrapperH / 2 - localY * scale, ...m };
  };

  // Clamp so zooming/panning near an edge never reveals empty space beyond
  // the map — only on axes where the scaled map is actually big enough to
  // fill the viewport (it already doesn't on some layouts at 1x).
  const clampAxis = (scaled: number, wrapper: number, value: number): number =>
    scaled > wrapper ? Math.min(0, Math.max(wrapper - scaled, value)) : Math.min(0, value);

  // Current camera: scale plus translate. The fit level shows a generated
  // map whole and centred, and the classic board unscaled.
  const view = (): { s: number; tx: number; ty: number } | null => {
    const base = baseCameraOffset();
    if (base) {
      return {
        s: zoomScale,
        tx: clampAxis(base.layerW * zoomScale, base.wrapperW, base.dx + panOffset.x),
        ty: clampAxis(base.layerH * zoomScale, base.wrapperH, base.dy + panOffset.y),
      };
    }

    const m = measure();
    if (!map || !m) return null;
    const s = Math.min(m.wrapperW / m.layerW, m.wrapperH / m.layerH);
    return { s, tx: (m.wrapperW - m.layerW * s) / 2, ty: (m.wrapperH - m.layerH * s) / 2 };
  };

  // Recomputed every render (cheap arithmetic) so the camera keeps tracking
  // the active player as they move step-by-step during their turn.
  const zoomTransform = React.useMemo(() => {
    const v = view();
    return v ? `translate(${v.tx}px, ${v.ty}px) scale(${v.s})` : 'none';
  }, [zoomLevel, cameraSlot, resizeTick, mapReady, panOffset, zoomScale, map]);
  const layerScale = view()?.s ?? 1;

  // Steps to another fixed level, keeping the board point under (clientX, clientY) in place.
  const zoomTo = (level: number, clientX: number, clientY: number) => {
    const next = Math.max(0, Math.min(maxZoom, level));
    if (next === zoomLevel) return;
    const cur = view();
    const base = baseCameraOffset(zoomScales[next]);
    const rect = wrapperRef.current?.getBoundingClientRect();
    setZoomLevel(next);
    if (!cur || !base || !rect) {
      setPanOffset({ x: 0, y: 0 });
      return;
    }

    const fx = clientX - rect.left;
    const fy = clientY - rect.top;
    const s = zoomScales[next];
    setPanOffset({
      x: fx - ((fx - cur.tx) / cur.s) * s - base.dx,
      y: fy - ((fy - cur.ty) / cur.s) * s - base.dy,
    });
  };

  // Drag pans while zoomed in; two fingers pinch one fixed zoom level in or out.
  // A drag is told from a tap by crossing PAN_DRAG_THRESHOLD_PX. Off while
  // map-edit is active (it has its own per-tile drag).
  const handlePanPointerDown = (e: React.PointerEvent) => {
    if (mapEdit.active) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // A fresh press: whatever click an earlier drag left pending is stale now.
    suppressClickRef.current = false;

    if (pointersRef.current.size === 2) {
      // Captured only once a gesture starts, so a plain tap still reaches its target.
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      const [a, b] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      pinchRef.current = { startDist: dist, dist };
      panStartRef.current = null;
      draggingRef.current = true;
      setIsPanning(false);
      return;
    }

    if (!zoomScale) return;
    panStartRef.current = { x: e.clientX, y: e.clientY, panX: panOffset.x, panY: panOffset.y };
    draggingRef.current = false;
  };

  const handlePanPointerMove = (e: React.PointerEvent) => {
    if (pointersRef.current.has(e.pointerId)) pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pinch = pinchRef.current;
    if (pinch) {
      const [a, b] = Array.from(pointersRef.current.values());
      if (a && b) pinch.dist = Math.hypot(a.x - b.x, a.y - b.y);
      e.preventDefault();
      return;
    }

    const start = panStartRef.current;
    const base = baseCameraOffset();
    if (!start || !base) return;

    const movedX = e.clientX - start.x;
    const movedY = e.clientY - start.y;
    if (!draggingRef.current) {
      if (Math.hypot(movedX, movedY) < PAN_DRAG_THRESHOLD_PX) return;
      draggingRef.current = true;
      setIsPanning(true);
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    }

    e.preventDefault();
    // Clamp the pan value itself (not just the rendered transform) so a
    // drag that overshoots the edge doesn't need to "catch up" before the
    // view responds again once the drag reverses direction.
    const nextDx = clampAxis(base.layerW * zoomScale, base.wrapperW, base.dx + start.panX + movedX);
    const nextDy = clampAxis(base.layerH * zoomScale, base.wrapperH, base.dy + start.panY + movedY);
    setPanOffset({ x: nextDx - base.dx, y: nextDy - base.dy });
  };

  const handlePanPointerUp = (e: React.PointerEvent) => {
    const pinch = pinchRef.current;
    if (pinch && pointersRef.current.size === 2) {
      const [a, b] = Array.from(pointersRef.current.values());
      const ratio = pinch.dist / pinch.startDist;
      const step = ratio > PINCH_STEP_RATIO ? 1 : ratio < 1 / PINCH_STEP_RATIO ? -1 : 0;
      if (step) zoomTo(zoomLevel + step, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinchRef.current = null;
    }

    pointersRef.current.delete(e.pointerId);
    panStartRef.current = null;
    setIsPanning(false);
    if (draggingRef.current) suppressClickRef.current = true;
    if (!pointersRef.current.size) draggingRef.current = false;
    (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
  };

  // Capture phase, so this runs before any tile/player/road-end onClick
  // (all bubble-phase) -- swallows the click a drag's pointerup generates
  // on whatever it ends over, without every one of those handlers needing
  // to know about panning.
  const handleBoardClickCapture = (e: React.MouseEvent) => {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    e.stopPropagation();
    e.preventDefault();
  };

  // Manual zoom-out: double-clicking the map itself (not a tile or the
  // dragon, which have their own click handlers) zooms all the way out even
  // mid-turn. The auto zoom-in-on-turn-change effect only re-fires on an
  // activePlayerId change, so this stays put until the next turn.
  const handleBoardDoubleClick = (e: React.MouseEvent) => {
    if (!zoomLevel) return;
    const target = e.target as HTMLElement;
    if (target.closest('.tile, .dragon-center-icon, .dragon-lair-icon')) return;
    setZoomLevel(0);
  };

  // groups lookup
  const groupsByName: Record<string, { name: string; icon: string; color: string }> =
    React.useMemo(() => {
      const map: Record<string, { name: string; icon: string; color: string }> = {};
      (groupsData as any[]).forEach((g: any) => {
        if (g && g.name) map[g.name] = { name: g.name, icon: g.icon, color: g.color };
      });
      return map;
    }, []);

  const renderTile = (tile: any, i: number) => {
    const grp = tile?.group ? groupsByName[tile.group] : undefined;

    const pos = posOf(i);
    let tileClass = 'tile';
    if (pos?.textPos === 'left') tileClass += ' tile-left';
    if (pos?.textPos === 'right') tileClass += ' tile-right';
    if (!tile.isOwnable) tileClass += ' tile-sprite-special';

    const handleTileClick = () => {
      if (!tile) return;
      if (mapEdit.active) {
        mapEditSelectTile(i);
        return;
      }

      const isActivePlayerTile = board.activePlayer.position === i;
      if (tile.id === 'king-castle' && isActivePlayerTile) {
        handleKingCastle(board, updateGameState);
        return;
      }

      if (isActivePlayerTile && tile.id === 'stables') {
        openStablesHireOnly(board, updateGameState);
        return;
      }

      // Special (non-ownable) tiles have nothing to own/garrison/upgrade --
      // the card would just be an empty frame around the sprite. A local
      // toast of its flavor text instead, and close the card if one was
      // already open from clicking a different tile. Local only: nobody
      // else cares that this browser is inspecting a tile.
      if (!tile.isOwnable) {
        if (!tile.fogged() && tile.description) {
          sayLocal(tile.description, 'info');
        }

        gameEvent('displayTile', {});
        return;
      }

      gameEvent('displayTile', tile.fogged() ? {} : tile);
    };

    const isMapEditSelected =
      mapEdit.active && mapEdit.target?.kind === 'tile' && mapEdit.target.index === i;

    // Map-edit drag: mousedown starts tracking, every subsequent move turns
    // the pointer's total on-screen movement into a %-of-board delta (via
    // bg-layer's own rendered size, which already reflects the zoom
    // transform) and writes it straight through to the tile's position.
    // Pointer capture keeps move/up events targeting this tile even once
    // the cursor strays outside it mid-drag.
    const handleTilePointerDown = (e: React.PointerEvent) => {
      if (!mapEdit.active) return;
      e.preventDefault();
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      tileDragRef.current = {
        index: i,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startXPct: pos.x,
        startYPct: pos.y,
      };
    };

    const handleTilePointerMove = (e: React.PointerEvent) => {
      const drag = tileDragRef.current;
      if (!drag || drag.index !== i) return;
      const rect = bgLayerRef.current?.getBoundingClientRect();
      if (!rect || !rect.width || !rect.height) return;
      const dxPct = ((e.clientX - drag.startClientX) / rect.width) * 100;
      const dyPct = ((e.clientY - drag.startClientY) / rect.height) * 100;
      mapEditDragTile(i, drag.startXPct + dxPct, drag.startYPct + dyPct);
    };

    const handleTilePointerUp = (e: React.PointerEvent) => {
      if (tileDragRef.current?.index !== i) return;
      tileDragRef.current = null;
      (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
    };

    const isFogged = tile.fogged();
    if (map && isFogged) tileClass += ' tile-fogged';
    const showOwner = tile.isOwned() && !isFogged;
    if (map && showOwner) tileClass += ' tile-fortified';
    const painted = map && !isFogged ? paintedTile(tile.spriteImage, artTurn) : undefined;
    const windmill = tile.spriteImage === 'assets/sprites/windmill.png';
    const sails = painted && windmill;
    const wintry = (turn: number) => (turn - 1) % 4 === 0 || undefined;
    const leavingArt = painted && leavingTurn !== undefined ? paintedTile(tile.spriteImage, leavingTurn) : undefined;
    const ghost = leavingArt && JSON.stringify(leavingArt) !== JSON.stringify(painted) ? leavingArt : undefined;
    const isOnFire = tile.isOnFire(board.round);
    const ownedClass = tile.isOwned() ? 'tile-sprite-owned' : 'tile-sprite-unowned';

    const owner = showOwner ? board.players.find((p) => p.id === tile.owner) : undefined;

    return (
      <div
        key={`tile-${i}`}
        className={tileClass}
        style={{
          top: pos.y + '%',
          left: pos.x + '%',
          zIndex: map ? depth(map.slots[i].y + 0.5) : undefined,
          ...(mapEdit.active
            ? { cursor: tileDragRef.current?.index === i ? 'grabbing' : 'grab', touchAction: 'none' }
            : {}),
          ...(isMapEditSelected
            ? { outline: '3px solid yellow', outlineOffset: '2px', zIndex: 999 }
            : {}),
          ...(isOnFire ? { filter: 'grayscale(0.5)' } : {}),
        }}
        onClick={handleTileClick}
        onPointerDown={handleTilePointerDown}
        onPointerMove={handleTilePointerMove}
        onPointerUp={handleTilePointerUp}
      >
        {isMapEditSelected && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '2.5rem',
              fontWeight: 900,
              color: 'red',
              textShadow: '0 0 4px #000, 0 0 4px #000, 0 0 4px #000',
              pointerEvents: 'none',
              zIndex: 1000,
            }}
          >
            {i}
          </div>
        )}
        <div className="tile-content">
          {tile?.name &&
            (() => {
              const { textPart1, textPart2 } = parseTileName(tile.name);
              const isKingTile = tile.id === 'king-castle';

              return (
                <>
                  {!isKingTile && !isFogged && tile.isOwnable && (
                    <div
                      className="tile-title"
                      style={{
                        color: grp?.color || '#FFF',
                      }}
                    >
                      {tile.shortName}
                    </div>
                  )}
                  {(tile.spriteImage || isFogged) && (
                    <div
                      className="tile-sprite-container"
                      data-landmark={painted && !tile.isOwnable ? tile.id : undefined}
                    >
                      <div
                        className={`tile-sprite ${ownedClass}`}
                        style={
                          isFogged
                            ? undefined
                            : painted ?? {
                                backgroundImage: `url(${tile.spriteImage})`,
                                backgroundSize: 'cover',
                                backgroundPosition: 'center',
                              }
                        }
                      >
                        {sails && (
                          <span className="map-sails" data-winter={wintry(artTurn)} aria-hidden>
                            <b /><b /><b /><b />
                          </span>
                        )}
                        {painted && tile.spriteImage === 'assets/sprites/tavern.png' && (
                          <span className="map-smoke" aria-hidden />
                        )}
                      </div>
                      {ghost && (
                        <div className={`tile-sprite ${ownedClass} tile-sprite-leaving`} style={ghost} aria-hidden>
                          {windmill && (
                            <span className="map-sails" data-winter={wintry(leavingTurn!)}>
                              <b /><b /><b /><b />
                            </span>
                          )}
                        </div>
                      )}
                      {showOwner && (
                        <>
                          {map ? (
                            <span className="map-fort" data-level={tile.level} aria-hidden />
                          ) : (
                            <div
                              className="tile-walls"
                              style={{ backgroundImage: `url(assets/sprites/walls-l${tile.level}.png)` }}
                            />
                          )}
                          <OwnershipFlag color={owner?.color || '#444'} />
                        </>
                      )}
                    </div>
                  )}
                </>
              );
            })()}
        </div>
      </div>
    );
  };

  const cellStyleFor = (pos: { x: number; y: number }): React.CSSProperties => ({
    top: pos.y + '%',
    left: pos.x + '%',
  });

  // Purely decorative per-tile effect that sits above everything else on the
  // board (tiles, players) but doesn't intercept clicks -- at most one at a
  // time, in priority order: still-smoldering 🔥 (on top of the grayscale
  // filter renderTile applies to the tile itself -- a smoldering tile can't
  // be attacked/claimed regardless of any abandoned/zombie garrison it also
  // has, so that's the one that should read as the tile's actual state),
  // then abandoned/zombie-guarded 🧟‍♀️ (or held by rebels 🥷), then yielded-to-the-King 👑. Add more
  // overlay kinds to this same layer/function rather than bolting them onto
  // renderTile directly.
  const renderOverlay = (tile: any, i: number) => {
    const pos = posOf(i);
    const emoji = tile.isOnFire(board.round) ? '🔥' : tile.abandoned ? occupierEmoji(tile) : tile.isYielded ? '👑' : null;
    if (!emoji) return null;
    return (
      <div key={`overlay-${i}`} className="tile-emoji-overlay" style={cellStyleFor(pos)}>
        {emoji}
      </div>
    );
  };

  // Where a player's sprite is pinned on the board: its tile, nudged within a shared tile's cluster.
  const playerAnchor = (player: any, i: number) => {
    const tileNumber = displayPosition(player);
    const pos = posOf(tileNumber);

    // Tiles with their title laid out to the side (textPos 'left'/'right')
    // need their own anchor offset -- the art sits differently within the
    // tile box than a normal (title-below) tile.
    const offset = map
      ? generatedIconOffset(map)
      : pos.textPos === 'left' || pos.textPos === 'right'
        ? playerIconOffsetH
        : playerIconOffset;

    const sameTilePlayers = board.players
      .map((p, idx) => ({ p, idx }))
      .filter(({ p }) => displayPosition(p) === tileNumber);
    const indexInCluster = sameTilePlayers.findIndex(({ idx }) => idx === i);
    const { dx, dy } = clusterOffset(indexInCluster, sameTilePlayers.length, offset.clusterStepPct);
    const size = map && layerSizeCqi(map);
    const rowOffset = size ? dy * size.w / size.h : dy;
    return {
      pos, grouped: sameTilePlayers.length > 1,
      top: pos.y + offset.anchorYPct + rowOffset + '%',
      left: pos.x + offset.anchorXPct + dx + '%',
    };
  };

  const renderPlayer = (player: any, i: number) => {
    const { top, left, grouped } = playerAnchor(player, i);
    const current = player.id === board.activePlayer.id;
    const isPlayerIconEditSelected = mapEdit.active && mapEdit.target?.kind === 'player-icon';

    return (
      <div
        key={`player-${i}`}
        className="player-wrapper map-hero-anchor"
        style={{
          top,
          left,
          ...(isPlayerIconEditSelected
            ? { outline: '3px solid yellow', outlineOffset: '2px', zIndex: 999 }
            : {}),
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (mapEdit.active) {
            mapEditSelectPlayerIcon();
            return;
          }

          gameEvent('displayPlayer', player);
        }}
      >
        <MapHero
          links={board.links}
          slot={displayPosition(player)}
          top={top}
          left={left}
          color={playerColorKey(player.image)}
          knight={player.isKnight}
          current={current}
          grouped={grouped}
          animate={animateHeroes}
        />
      </div>
    );
  };

  // The thought balloon gets its own layer above the road picker, anchored on an invisible
  // twin of the active player's sprite so it sits exactly where it did on the sprite itself.
  const renderThought = () => {
    if (!thought) return null;
    const i = board.players.findIndex((p) => p.name == board.activePlayer.name);
    if (i < 0) return null;
    const player = board.players[i];
    const { pos, top, left } = playerAnchor(player, i);
    return (
      <div className="player-wrapper thought-anchor" style={{ top, left }}>
        <div className="player-col">
          <img className="player-image thought-anchor-twin" src={getPlayerImageSrc(player.image, player.isKnight)} alt="" />
          <ThoughtBalloon text={thought.text} onDismiss={thought.dismiss} below={pos.y < 20} toLeft={pos.x > 65} />
        </div>
      </div>
    );
  };

  // Before the roll: the roads ahead, one picked (golden). Tapping a road's end
  // picks it; tapping it again switches between roads that end there too.
  const routePicker =
    diceActive &&
    !rolling &&
    board.turnPhase === 'before-move' &&
    !board.harvest &&
    !board.activePlayer.isComputer &&
    isLocalTurn(board)
      ? routeChoice(board)
      : null;

  // The picked road: a dot in the player's colour centred on each of its tiles.
  const renderRouteDots = () =>
    routePicker!.routes[routePicker!.selected].path.map((slot, k) => (
      <div key={`dot-${k}`} className="route-dot-box" style={cellStyleFor(posOf(slot))}>
        <div className="route-dot" style={{ background: board.activePlayer.color }} />
      </div>
    ));

  const renderRouteEnds = () => {
    const { routes, selected } = routePicker!;
    const ends = Array.from(new Set(routes.map((r) => r.dest)));
    return ends.map((slot) => {
      const count = routes.filter((r) => r.dest === slot).length;
      return (
        <div
          key={`end-${slot}`}
          className={'route-end' + (routes[selected].dest === slot ? ' route-end--selected' : '')}
          style={cellStyleFor(posOf(slot))}
          onClick={(e) => {
            e.stopPropagation();
            tapRouteEnd(board, slot);
          }}
        >
          {count > 1 && '⇄'}
        </div>
      );
    });
  };

  // Render nothing until map loaded so BG is first layer and tiles render after it
  if (!mapReady) {
    return (
      <div style={{ width: '100%', height: '100%', background: '#0000' }} id="layerCanvasPlaceholder" />
    );
  }

  return (
    <div
      className={'board-wrapper' + (map ? ' board-generated' : '')}
      id="layerWrapper"
      ref={wrapperRef}
      onDoubleClick={handleBoardDoubleClick}
      onClickCapture={handleBoardClickCapture}
      onPointerDown={handlePanPointerDown}
      onPointerMove={handlePanPointerMove}
      onPointerUp={handlePanPointerUp}
      onPointerCancel={handlePanPointerUp}
      style={
        mapEdit.active
          ? undefined
          : { touchAction: 'none', ...(zoomScale ? { cursor: isPanning ? 'grabbing' : 'grab' } : {}) }
      }
    >
      <div
        className="bg-layer"
        ref={bgLayerRef}
        style={{
          ...(map ? { width: `${layerSizeCqi(map).w}cqi`, height: `${layerSizeCqi(map).h}cqi` } : {}),
          transform: zoomTransform,
          transformOrigin: '0 0',
          ['--layer-scale' as string]: layerScale,
          // No eased transition while actively panning -- the view should
          // track the pointer 1:1, not visibly lag a step behind it.
          transition: isPanning ? 'none' : `transform ${ZOOM_TRANSITION_MS}ms ease`,
        }}
      >
        <div className="layer-players">{board.players.map((p, i) => renderPlayer(p, i))}</div>

        <div className="layer-tiles" aria-hidden>
          {map && <RoadMap map={map} yearTurn={yearTurn} dragonAwake={canFightDragon(board.activePlayer)} onArtTurn={setArtTurn} />}
          {board.tiles.map((tile, i) => renderTile(tile, i))}
        </div>

        <div className="layer-overlays" aria-hidden>
          {board.tiles.map((tile, i) => renderOverlay(tile, i))}
        </div>

        {routePicker && (
          <div className="layer-route-ends">
            {renderRouteDots()}
            {renderRouteEnds()}
          </div>
        )}

        <div className="layer-thoughts">{renderThought()}</div>

        {map ? (
          <>
            <div
              className="dragon-lair-icon"
              role="button"
              aria-label={t('boardCanvas.challengeDragon')}
              style={lairStyle(map)}
              onClick={() => challengeDragonFromBoard(board, updateGameState)}
            />
          </>
        ) : (
          <>
            <div
              className="dragon-center-icon"
              role="button"
              aria-label={t('boardCanvas.challengeDragon')}
              onClick={() => challengeDragonFromBoard(board, updateGameState)}
            />
            <img className="bg-image" src={mapUrl} alt={'Map bg'}></img>
          </>
        )}
      </div>
    </div>
  );
};
