"use client";

import { useId, useState } from "react";
import { bidStep } from "@/lib/bid-step";
import { formatPoints } from "@/lib/auction";

export function BidInput({ value, onChange, minimum, maximum, disabled = false,
  adjustments = true, label = "Winning bid points" }: {
  value: string;
  onChange: (value: string) => void;
  minimum: number;
  maximum: number;
  disabled?: boolean;
  adjustments?: boolean;
  label?: string;
}) {
  const id = useId();
  const [custom, setCustom] = useState("");
  const customAmount = /^\d+$/.test(custom.trim()) ? Number(custom) : NaN;
  const validCustom = Number.isSafeInteger(customAmount) && customAmount > 0;
  function stepButton(amount: number, label: string, key: string) {
    const next = bidStep(value, amount, minimum, maximum);
    const increase = amount > 0 || key === "custom-add";
    return <button key={key} type="button" className="bid-step-button"
      disabled={disabled || next === null}
      aria-label={`${increase ? "Increase" : "Decrease"} bid by ${label} points`}
      onClick={() => { if (next !== null) onChange(next); }}>
      {increase ? "+" : "−"}{label}
    </button>;
  }
  return <section className="bid-input" aria-label={`${label} controls`}>
    <label htmlFor={id}>{label}</label>
    <input id={id} name="points" type="number" inputMode="numeric"
      min={minimum} max={maximum} step="1" required disabled={disabled}
      value={value} onChange={(event) => onChange(event.target.value)} />
    {adjustments && <><div className="bid-steps" role="group" aria-label="Quick bid adjustments">
      {[1000, 2000, 5000, -1000, -2000, -5000].map((amount) =>
        stepButton(amount, formatPoints(Math.abs(amount)), String(amount)),
      )}
    </div>
    <div className="bid-custom-step">
      <label htmlFor={`${id}-step`}>Custom step
        <input id={`${id}-step`} type="text" inputMode="numeric" placeholder="e.g. 3000"
          maxLength={9} value={custom} disabled={disabled}
          aria-invalid={!!custom && !validCustom}
          onChange={(event) => setCustom(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (validCustom) {
              const next = bidStep(value, customAmount, minimum, maximum);
              if (next !== null) onChange(next);
            }
          }} />
      </label>
      {stepButton(validCustom ? customAmount : NaN, "custom", "custom-add")}
      {stepButton(validCustom ? -customAmount : NaN, "custom", "custom-subtract")}
    </div>
    {custom && !validCustom && <p className="bid-step-help">Enter a positive whole number for the custom step.</p>}</>}
    <output className="bid-announcement" aria-live="polite">Winning bid: {value || minimum} points</output>
  </section>;
}
