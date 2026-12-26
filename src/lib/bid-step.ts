export function bidStep(value: string, amount: number, minimum: number, maximum: number): string | null {
  const current = value.trim() === "" ? minimum : Number(value);
  const next = current + amount;
  if (!Number.isSafeInteger(current) || !Number.isSafeInteger(amount) || amount === 0 ||
      !Number.isSafeInteger(next) || next < minimum || next > maximum) return null;
  return String(next);
}
