/**
 * How the ride shakes what is in the bags. One jolt in all whips cream, and
 * one more turns it to butter: a couple of minutes on dirt, or a long day on
 * good road.
 */
const DIRT_M = 1400;
const ROAD_M = 25000;
/** For coming down off a jump. */
const LANDING = 0.06;
/** Handed on in steps, so the bags aren't gone through every frame. */
const STEP = 0.04;

export class ShakeMeter {
  private jolts = 0;
  private flying = false;

  /** Ride some way on ground that is `dirt`, 0 to 1. Returns the jolts to pass on, mostly none. */
  ride(metres: number, dirt: number, airborne: boolean): number {
    if (!airborne) {
      if (this.flying) this.jolts += LANDING;
      this.jolts += Math.abs(metres) * (dirt / DIRT_M + (1 - dirt) / ROAD_M);
    }
    this.flying = airborne;
    if (this.jolts < STEP) return 0;
    const { jolts } = this;
    this.jolts = 0;
    return jolts;
  }
}
