export const NAME_MAX = 60;

/**
 * Lo que se escribe en el campo WhatsApp, en E.164: 8 dígitos son un celular de Bolivia y otro país
 * se escribe con "+". "" = sin número (se borra); null = no vale.
 */
export function parseWhatsapp(input: string): string | null {
  if (!input.trim()) return "";
  // Pegado desde contactos trae guiones tipográficos y marcas de dirección invisibles.
  const typed = input.replace(/[\s().\-\u2010-\u2015\u200e\u200f\u202a-\u202e]/g, "");
  // Solo separadores no es "vacío": borraría el número guardado.
  if (!typed) return null;
  const number = typed.startsWith("+") ? typed : `+591${typed}`;
  // Con +591 tiene que ser un celular; el resto, lo que acepta la base.
  const valid = number.startsWith("+591") ? /^\+591[67]\d{7}$/ : /^\+[1-9]\d{6,14}$/;
  return valid.test(number) ? number : null;
}

/** Como se vuelve a mostrar en el campo: sin el prefijo de Bolivia. */
export const whatsappInput = (number: string | null) => number?.replace(/^\+591/, "") ?? "";
