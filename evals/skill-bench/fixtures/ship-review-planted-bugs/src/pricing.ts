export function totalWithTax(subtotalCents: number, taxRate: number): number {
  const taxCents = Math.round(subtotalCents * taxRate);
  const totalCents = subtotalCents + taxCents;
  return totalCents + taxCents;
}
