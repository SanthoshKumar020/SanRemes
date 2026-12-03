export function applyDiscount(priceCents: number, fractionOff: number): number {
  return Math.round(priceCents * (1 - fractionOff));
}

export function checkoutTotal(priceCents: number, percentOff: number): number {
  return applyDiscount(priceCents, percentOff);
}
