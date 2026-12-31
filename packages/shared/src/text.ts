// Lo que escribió otra persona, antes de mostrarlo: sin nada que no se ve y sin huecos que hagan parecer
// que la app dice otra cosa.

import { z } from "zod";

// Controles, marcas de dirección e invisibles (ancho cero, rellenos, etiquetas). Sin \p{…}: Hermes.
const HIDDEN =
  // Son justamente los caracteres que la regla señala.
  // eslint-disable-next-line no-control-regex, no-misleading-character-class
  /[\u0000-\u0008\u000e-\u001f\u007f-\u0084\u0086-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufeff\uffa0\ufff9-\ufffb]|\udb40[\udc00-\udc7f]/g;

export const cleanText = (text: string) =>
  text
    // eslint-disable-next-line no-control-regex
    .replace(/\r\n?|[\u000b\u000c\u0085\u2028\u2029]/g, "\n")
    .replace(HIDDEN, "")
    // Un solo espacio donde haya varios, y un solo salto donde haya varios.
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n[ \n]*/g, "\n")
    .trim();

/** Para un campo opcional: si no queda nada, es como si no estuviera. */
export const otherText = z
  .string()
  .nullable()
  .transform((text) => (text === null ? null : cleanText(text) || null));
