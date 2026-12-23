/**
 * Limit prices may have at most 3 significant figures, with a step of at least 0.000001.
 * 0.481 and 30.1 are valid; 0.4812 and 30.01 are rejected.
 */
const SIGNIFICANT_FIGURES = 3
const MIN_STEP = 1e-6

function stepFor(price) {
  const exponent = Number(price.toExponential().split('e')[1])
  return Math.max(10 ** (exponent - (SIGNIFICANT_FIGURES - 1)), MIN_STEP)
}

function snap(price, round) {
  const step = stepFor(price)
  const decimals = Math.max(0, Math.round(-Math.log10(step)))
  // toPrecision removes float dust, so 0.48 / 0.001 counts as 480 and not 479.99999.
  const steps = round(Number((price / step).toPrecision(12)))
  return Number((steps * step).toFixed(decimals))
}

/**
 * Highest limit price that never costs more than `target` per item. An order that matches
 * right away pays the fee on top of its price, so leave room for it.
 */
export function buyLimit(target, feeRate) {
  return snap(target / (1 + feeRate), Math.floor)
}

/** Lowest limit price that never brings in less than `target` per item after the fee. */
export function sellLimit(target, feeRate) {
  return snap(target / (1 - feeRate), Math.ceil)
}
