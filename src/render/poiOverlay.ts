import * as THREE from 'three';

import {
  poiDistanceM,
  poiStage,
  type PointOfInterest,
  type PoiParams,
} from '../world/pointsOfInterest.ts';
import type { ActionPrompt } from '../player/actionInput.ts';
import type { PullInCueParams } from '../player/pullIn.ts';
import type { SpriteAnchor } from './spriteLayer.ts';

export interface PoiFrame {
  points: readonly PointOfInterest[];
  playerRow: number;
  playerX: number;
  anchor: SpriteAnchor;
  /** World root the road-local points hang from: it carries the road skew. */
  root: THREE.Matrix4;
  camera: THREE.Camera;
  /**
   * The one place the action button applies to, and the button to draw:
   * still on offer, or already pressed and the bike on its way in.
   */
  action: { id: string; prompt: ActionPrompt; pressed: boolean } | null;
  /** View size in CSS pixels. */
  width: number;
  height: number;
}

interface Marker {
  el: HTMLElement;
  label: HTMLElement;
  button: HTMLElement;
  text: string;
  prompt: ActionPrompt | null;
}

/** A marker with a button stays this far inside the view, CSS pixels. */
const ACTION_INSET = { side: 90, top: 80, bottom: 30 };

const STYLE_ID = 'mode7-poi-style';

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  // The inner parts fade; the marker itself moves every frame and must not lag.
  style.textContent = `
    .mode7-pois {
      position: absolute;
      inset: 0;
      z-index: 4;
      overflow: hidden;
      pointer-events: none;
    }
    .mode7-poi {
      position: absolute;
      left: 0;
      top: 0;
      will-change: transform;
    }
    .mode7-poi i, .mode7-poi span, .mode7-poi b {
      position: absolute;
      opacity: 0;
      transition: opacity 0.3s;
    }
    .mode7-poi i {
      box-sizing: border-box;
      width: 12px;
      height: 12px;
      left: -6px;
      top: -6px;
      border: 2px solid rgba(20, 16, 12, 0.8);
      border-radius: 50%;
      background: #ffd98a;
    }
    .mode7-poi span {
      bottom: 10px;
      transform: translateX(-50%);
      white-space: nowrap;
      color: #fff3d6;
      font: 700 14px ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, monospace;
      text-shadow: 0 0 3px #14100c, 0 1px 2px #14100c, 0 0 1px #14100c;
    }
    .mode7-poi b {
      box-sizing: border-box;
      bottom: 34px;
      min-width: 32px;
      height: 32px;
      padding: 0 6px;
      transform: translateX(-50%);
      border: 2px solid #14100c;
      border-bottom-width: 5px;
      border-radius: 6px;
      background: #ffd98a;
      color: #14100c;
      font: 700 17px/25px ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, monospace;
      text-align: center;
    }
    .mode7-poi b.is-pad {
      width: 34px;
      height: 34px;
      padding: 0;
      border-width: 2px;
      border-radius: 50%;
      line-height: 30px;
    }
    .mode7-poi b.is-pressed {
      transition: none;
      animation: mode7-poi-press 0.5s ease-out;
    }
    @keyframes mode7-poi-press {
      0% { opacity: 1; }
      15%, 45% {
        opacity: 1;
        transform: translate(-50%, 4px) scale(1.15);
        background: #fff;
        box-shadow: 0 0 18px 6px rgba(255, 217, 138, 0.9);
      }
      100% { opacity: 0; transform: translate(-50%, 4px); }
    }
    .mode7-pois.is-bare i, .mode7-pois.is-bare span:not(.is-label) { display: none; }
    .mode7-poi[data-stage='stopping'] i,
    .mode7-poi[data-stage='stopping'] span,
    .mode7-poi[data-stage='action'] i,
    .mode7-poi[data-stage='action'] span,
    .mode7-poi[data-stage='action'] b,
    .mode7-poi[data-stage='dot'] i,
    .mode7-poi[data-stage='distance'] i,
    .mode7-poi[data-stage='distance'] span {
      opacity: 1;
    }
  `;
  document.head.appendChild(style);
}

/**
 * Markers over points of interest, drawn on top of the frame so trees, hills
 * and darkness never hide them. They are page elements rather than scene
 * sprites: that is what makes them see-through-everything, keeps the digits
 * sharp above the pixel pass, and keeps them out of the top-down inset.
 */
export class PoiOverlay {
  private readonly el: HTMLElement;
  private readonly markers = new Map<string, Marker>();
  private readonly pos = new THREE.Vector3();

  constructor(
    parent: HTMLElement,
    private readonly params: PoiParams,
    private readonly cues: PullInCueParams,
  ) {
    ensureStyle();
    this.el = document.createElement('div');
    this.el.className = 'mode7-pois';
    parent.appendChild(this.el);
  }

  /** Call after the main pass, while the camera and root matrices are this frame's. */
  update(frame: PoiFrame): void {
    const seen = new Set<string>();
    const bare = !this.params.enabled;
    this.el.classList.toggle('is-bare', bare);
    const { rowSpacing } = frame.anchor.getParams();
    for (const poi of frame.points) {
      const centreX = frame.anchor.worldXAtRow(poi.row);
      if (centreX === null) continue;
      this.pos.set(centreX + poi.localX, poi.y, -poi.row * rowSpacing).applyMatrix4(frame.root);
      this.pos.applyMatrix4(frame.camera.matrixWorldInverse);
      // Behind the camera a projection would mirror the point back on screen.
      if (this.pos.z >= 0) continue;
      this.pos.applyMatrix4(frame.camera.projectionMatrix);
      const distance = poiDistanceM(poi, frame.playerRow, frame.playerX, rowSpacing);
      const action = frame.action?.id === poi.id ? frame.action : null;
      const stage = action?.pressed ? 'stopping' : poiStage(distance, this.params, action !== null);
      const hasButton = stage === 'action' || stage === 'stopping';
      const offScreen = Math.abs(this.pos.x) > 1 || Math.abs(this.pos.y) > 1;
      if (offScreen && !hasButton) continue;

      seen.add(poi.id);
      const marker = this.markers.get(poi.id) ?? this.addMarker(poi.id);
      let x = (this.pos.x * 0.5 + 0.5) * frame.width;
      let y = (0.5 - this.pos.y * 0.5) * frame.height;
      if (hasButton) {
        // Close up a place slides out of view, but its button has to stay readable.
        x = clamp(x, ACTION_INSET.side, frame.width - ACTION_INSET.side);
        y = clamp(y, ACTION_INSET.top, frame.height - ACTION_INSET.bottom);
      }
      marker.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      if (marker.el.dataset['stage'] !== stage) marker.el.dataset['stage'] = stage;
      const metres = `${Math.round(distance)} m`;
      const says = stage === 'stopping' && this.cues.stoppingLabel;
      const text = says ? (bare ? 'Stopping' : `Stopping · ${metres}`) : metres;
      marker.label.classList.toggle('is-label', says);
      if ((stage === 'distance' || hasButton) && text !== marker.text) {
        marker.text = text;
        marker.label.textContent = text;
      }
      marker.button.classList.toggle('is-pressed', stage === 'stopping' && this.cues.buttonPress);
      if (action && marker.prompt !== action.prompt) {
        marker.prompt = action.prompt;
        marker.button.textContent = action.prompt.label;
        marker.button.classList.toggle('is-pad', action.prompt.shape === 'pad');
      }
    }
    for (const [id, marker] of this.markers) {
      if (seen.has(id)) continue;
      marker.el.remove();
      this.markers.delete(id);
    }
  }

  destroy(): void {
    this.el.remove();
    this.markers.clear();
  }

  private addMarker(id: string): Marker {
    const el = document.createElement('div');
    el.className = 'mode7-poi';
    const label = document.createElement('span');
    const button = document.createElement('b');
    el.append(document.createElement('i'), label, button);
    this.el.appendChild(el);
    const marker: Marker = { el, label, button, text: '', prompt: null };
    this.markers.set(id, marker);
    return marker;
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
