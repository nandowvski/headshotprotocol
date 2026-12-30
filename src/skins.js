// Skins das facas: só nomes e cores. Skin nova = uma linha aqui; textura, menu e gravação da escolha saem daqui sozinhos.
//   deep, mid, hot: fundo escuro, cor principal e parte acesa da lâmina. tint: segunda cor nas manchas (opcional).
//   rim, core: contorno e miolo do detalhe do cabo. O resto do cabo é metal quase preto, igual em todas.
import { CONFIG } from './config.js';

export const SKINS = {
  ruby: { name: 'Ruby', deep: 0x3a0008, mid: 0xd80622, hot: 0xff2440, rim: 0xff6a14, core: 0x4a1206 },
  emerald: { name: 'Emerald', deep: 0x002e12, mid: 0x00983a, hot: 0x18f068, rim: 0x2f6d78, core: 0x5fa3b0 },
  doppler: { name: 'Doppler', deep: 0x07042e, mid: 0x1c1ce8, hot: 0x4a6bff, tint: 0x7a16e0, rim: 0x14d8e0, core: 0x06262e },
  pinksafira: { name: 'Pink Safira', deep: 0x33031f, mid: 0xc4149a, hot: 0xff4fc8, tint: 0x7418c8, rim: 0xe0144e, core: 0x780a30 },
};
/** Skin escolhida para a faca, ou '' (original). Ignora o que não existir mais. */
export const skinOf = (skins, id) => (CONFIG.slots.knife.includes(id) && Object.hasOwn(SKINS, skins?.[id] ?? '') ? skins[id] : '');
