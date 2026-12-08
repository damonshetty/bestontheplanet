/**
 * A challenger is never promoted by the nightly job.
 * The 0.01 held-out bar in `promotionAllowed` still decides champion retunes
 * of K, half-life and recent weight. It does not read this module.
 * Putting a challenger in the champion's place is a manual edit, and it must
 * not rewrite a forecast that is already locked.
 */
export const CHALLENGER_PROMOTION = 'manual-only' as const

export const CHALLENGER_LOG_LOSS_BAR = 0.01

export function challengerPromotionAllowed(): false {
  return false
}

export const CHALLENGER_PROMOTION_NOTE =
  'Promotion is manual only. The nightly job does not read challenger files, does not fit this model, and does not replace the champion. A locked forecast stays on the model that wrote it. A person would have to change the champion by hand, and that change must not edit a locked probability.'
