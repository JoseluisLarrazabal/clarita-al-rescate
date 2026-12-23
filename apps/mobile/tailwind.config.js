const { color, status, typography, radius, space, size, motion } = require("@clarita/shared/tokens");

const px = (values) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, `${v}px`]));

// Todo va en `theme` (no en `extend`): las paletas y escalas por defecto de Tailwind no existen.
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.tsx", "./components/**/*.tsx", "./dev/**/*.tsx"],
  presets: [require("nativewind/preset")],
  theme: {
    colors: {
      transparent: "transparent",
      ...color,
      status: Object.fromEntries(
        Object.entries(status).map(([k, s]) => [k, { DEFAULT: s.fill, text: s.text, ring: s.ring }]),
      ),
    },
    spacing: px({ 0: 0, ...space, ...size }),
    borderRadius: px({ none: 0, ...radius }),
    fontSize: Object.fromEntries(
      Object.entries(typography.size).map(([k, [fontSize, lineHeight]]) => [
        k,
        [`${fontSize}px`, { lineHeight: `${lineHeight}px` }],
      ]),
    ),
    fontFamily: typography.family,
    // El peso va en la familia: un font-bold sobre una fuente propia daría negrita falsa.
    fontWeight: {},
    scale: { pressed: String(motion.pressedScale) },
  },
};
