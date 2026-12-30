// The colours and pens a drawing can be made with. The phones, the TV and the server all
// follow this, so a drawing that one accepts the others can show.

/** Quick colours, stored as 0 to 5. Each screen shows them in shades that suit its dark or light setting. */
export const INKS = 6;
/** Any other colour is stored as this plus its red, green and blue: 0x1RRGGBB. */
const ANY = 0x1000000;

/** Pen widths, in pad units. Stored by position, so new ones go at the end. */
export const SIZES = [9, 19, 36, 4];

const whole = (value: unknown, low: number, high: number) => Number.isInteger(value) && (value as number) >= low && (value as number) <= high;

export const isInk = (value: unknown) => whole(value, 0, INKS - 1) || whole(value, ANY, ANY + 0xffffff);
export const isSize = (value: unknown) => whole(value, 0, SIZES.length - 1);

/** '#ff8800' as an ink number. */
export const inkFrom = (hex: string) => ANY + parseInt(hex.slice(1), 16);
/** The '#ff8800' of an ink that isn't one of the quick colours, or null. */
export const hexOf = (ink: number) => (ink >= ANY ? `#${(ink - ANY).toString(16).padStart(6, '0')}` : null);

type Rgb = [number, number, number];

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

/** How bright a colour looks, from 0 to 1. */
function light(color: Rgb) {
  const [r, g, b] = color.map((part) => (part <= 10 ? part / 3294 : ((part / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * The colour to draw with on a pad of colour `pad`. Pads are nearly black on some screens and
 * nearly white on others, so a colour that would vanish is moved just far enough to be seen.
 */
export function seenOn(hex: string, pad: string): string {
  const from = rgb(hex);
  const ground = light(rgb(pad));
  const dark = ground < 0.2;
  const clear = (color: Rgb) => (dark ? (light(color) + 0.05) / (ground + 0.05) >= 2 : (ground + 0.05) / (light(color) + 0.05) >= 1.3);
  let color = from;
  for (let step = 1; step <= 20 && !clear(color); step++) color = from.map((part) => Math.round(part + ((dark ? 255 : 0) - part) * (step / 20))) as Rgb;
  return `#${color.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
}
