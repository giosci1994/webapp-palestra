// ============================================
// GymMaster — Shared dynamic Lucide icon renderer
// Safely maps stored icon names to SVG components and falls back cleanly on
// legacy emojis or unknown values already saved in the database.
// ============================================

import { createElement } from 'react';
import { risolviIcona } from '../../utils/icone.js';

/**
 * @param {object} props
 * @param {string} [props.nome] - Lucide icon name (e.g. "Trophy", "Bell")
 * @param {string} [props.fallback='Sparkles'] - Fallback Lucide icon name
 * @param {number} [props.size=20] - SVG size in px
 * @param {string} [props.className] - Additional CSS classes
 */
export default function IconaSimbolo({ nome, fallback = 'Sparkles', size = 20, className = '', ...altro }) {
  return createElement(risolviIcona(nome, fallback), {
    size,
    className,
    'aria-hidden': 'true',
    ...altro,
  });
}
