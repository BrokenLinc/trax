/** The keyboard's action key, as an event code and as printed on the key. */
export const ACTION_KEY = { code: 'KeyE', label: 'E' } as const;

/** What to draw for the action button on the device the player last touched. */
export interface ActionPrompt {
  label: string;
  /** Controller buttons are round, keys are square. */
  shape: 'key' | 'pad';
}

const KEY_PROMPT: ActionPrompt = { label: ACTION_KEY.label, shape: 'key' };

const BRAKE_PROMPT: ActionPrompt = { label: 'S', shape: 'key' };

/** Standard-mapping indices: the bottom face button acts, the right one backs out. */
const PAD_ACTION = 0;
const PAD_BACK = 1;
const STICK_AWAKE = 0.5;

/** What is printed on the bottom face button, going by the browser's name for the controller. */
export function padActionLabel(id: string): string {
  if (/054c|playstation|dualshock|dualsense/i.test(id)) return '✕';
  if (/057e|nintendo|joy-con|switch pro/i.test(id)) return 'B';
  return 'A';
}

/** What is printed on the right face button. */
export function padBackLabel(id: string): string {
  if (/054c|playstation|dualshock|dualsense/i.test(id)) return '○';
  if (/057e|nintendo|joy-con|switch pro/i.test(id)) return 'A';
  return 'B';
}

/** The parts of a `Gamepad` this reads, so tests can hand in plain objects. */
export interface PadSnapshot {
  id: string;
  buttons: readonly { pressed: boolean }[];
  axes: readonly number[];
}

/**
 * Tracks which device the player is using and turns held controller buttons
 * into single presses. The keyboard reports its own presses through events.
 */
export class ActionInput {
  private prompt = KEY_PROMPT;
  private padId: string | null = null;
  private actionHeld = false;
  private backHeld = false;

  getPrompt(): ActionPrompt {
    return this.prompt;
  }

  /** The button to show for cancelling: the action button if it cancels, else the brake or back. */
  getCancelPrompt(actionCancels: boolean): ActionPrompt {
    if (actionCancels) return this.prompt;
    if (this.padId === null) return BRAKE_PROMPT;
    return { label: padBackLabel(this.padId), shape: 'pad' };
  }

  noteKeyboard(): void {
    this.padId = null;
    this.prompt = KEY_PROMPT;
  }

  /** Call once per frame with every connected controller. */
  poll(pads: readonly (PadSnapshot | null)[]): { action: boolean; back: boolean } {
    let action = false;
    let back = false;
    for (const pad of pads) {
      if (!pad) continue;
      action ||= pad.buttons[PAD_ACTION]?.pressed ?? false;
      back ||= pad.buttons[PAD_BACK]?.pressed ?? false;
      const awake =
        pad.buttons.some((b) => b.pressed) || pad.axes.some((a) => Math.abs(a) > STICK_AWAKE);
      if (awake && pad.id !== this.padId) {
        this.padId = pad.id;
        this.prompt = { label: padActionLabel(pad.id), shape: 'pad' };
      }
    }
    const pressed = { action: action && !this.actionHeld, back: back && !this.backHeld };
    this.actionHeld = action;
    this.backHeld = back;
    return pressed;
  }
}
