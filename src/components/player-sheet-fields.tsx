import type { ReactNode } from "react";
import type { Gender, Player } from "@/lib/types";
import {
  HANDEDNESS,
  PLAYER_ROLES,
  PAYMENT_STATUSES,
  PLAYER_STAT_FIELDS,
  PLAYER_TEXT_FIELDS,
  REGISTRATION_TERMS,
  formatDecimalStat,
  registrationNames,
} from "@/lib/player-fields";

const ADMIN_FIELDS = ["email", "paymentStatus"];
const CHOICE_FIELDS = ["category", "batsmanType", "bowlerType", "termsResponse"];

function statInputValue(value: number | null | undefined, integer: boolean) {
  return (integer ? value : formatDecimalStat(value)) ?? "";
}

export function playerSheetValues(form: FormData, player?: Player) {
  return {
    ...Object.fromEntries(
      PLAYER_TEXT_FIELDS.filter(
        (f) => !["registeredAt", "category", "termsResponse"].includes(f.key),
      ).map((f) => [f.key, String(form.get(f.key) ?? "")]),
    ),
    termsResponse: form.get("termsResponse") === "on" ? REGISTRATION_TERMS : "",
    ...Object.fromEntries(
      PLAYER_STAT_FIELDS.flatMap((f) => {
        const value = String(form.get(`stat_${f.key}`) ?? "");
        const submitted = value === "" ? null : Number(value);
        const displayed = statInputValue(player?.[f.key], f.integer);
        if (player && submitted === (displayed === "" ? null : Number(displayed))) return [];
        return [[f.key, submitted]];
      }),
    ),
  };
}
export function RadioChoices({
  name, label, options, value = "", disabled = false, required = false,
}: {
  name: string;
  label: string;
  options: readonly { value: string; label: string }[];
  value?: string;
  disabled?: boolean;
  required?: boolean;
}) {
  const previous = value && !options.some((option) => option.value === value);
  return (
    <>
      <fieldset className="radio-fieldset" disabled={disabled}>
        <legend>{label}</legend>
        <div className="radio-options">
          {options.map((option) => (
            <label key={option.value} className="radio-option">
              <input type="radio" name={name} value={option.value}
                defaultChecked={value === option.value} required={required} />
              {option.label}
            </label>
          ))}
          {previous && (
            <label className="radio-option">
              <input type="radio" name={name} value={value} defaultChecked />
              {value} (previous value)
            </label>
          )}
        </div>
      </fieldset>
      {disabled && <input type="hidden" name={name} value={value} />}
    </>
  );
}

export function PlayerSheetFields({ player, gender, children }: {
  player?: Player;
  gender: Gender;
  children?: ReactNode;
}) {
  const names = registrationNames(player);
  const textField = (f: (typeof PLAYER_TEXT_FIELDS)[number]) => (
    <label key={f.key}>
      {f.label}
      {f.private && <small> Private</small>}
      {f.key === "paymentStatus" ? (
        <select name={f.key} defaultValue={
          PAYMENT_STATUSES.some((status) => status === player?.paymentStatus)
            ? player!.paymentStatus : player?.paymentStatus ? "needs attention" : "pending"
        }>
          {PAYMENT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status === "needs attention" ? "Needs attention" : status === "verified" ? "Verified" : "Pending"}
            </option>
          ))}
        </select>
      ) : <input
        type={f.type}
        name={f.key}
        autoFocus={f.key === "firstName" && !player}
        required={f.key === "firstName" || f.key === "surname"}
        maxLength={f.type === "url" ? 2048 : 300}
        defaultValue={
          f.key === "firstName" || f.key === "surname"
            ? names[f.key] : player?.[f.key] ?? ""
        }
      />}
    </label>
  );
  return (
    <>
      <fieldset className="sheet-fieldset">
        <legend>Registration details</legend>
        <div className="form-columns">
          {PLAYER_TEXT_FIELDS.filter(
            (f) =>
              ![...ADMIN_FIELDS, ...CHOICE_FIELDS, "registeredAt"].includes(f.key),
          ).map(textField)}
        </div>
        <p className="muted">
          The public player name uses first name and surname.
          Father / husband’s name stays private.
        </p>
        <RadioChoices name="registrationGender" label="Gender (current competition)"
          options={[{ value: "male", label: "Male" }, { value: "female", label: "Female" }]}
          value={gender} disabled />
        {children}
        <RadioChoices name="role" label="Category" options={PLAYER_ROLES} value={player?.role || ""} required />
        <div className="form-columns">
          {(["batsmanType", "bowlerType"] as const).map((key) => (
            <RadioChoices key={key} name={key}
              label={key === "batsmanType" ? "Batsman type" : "Bowler type"}
              options={HANDEDNESS.map((value) => ({ value, label: value }))}
              value={player?.[key]} />
          ))}
        </div>
        <label className="checkbox-label">
          <input type="checkbox" name="termsResponse"
            defaultChecked={["accepted", "agreed", "i agree", REGISTRATION_TERMS.toLowerCase()].includes(player?.termsResponse?.trim().toLowerCase() || "")} />
          Registration terms accepted: {REGISTRATION_TERMS}
        </label>
        <p className="muted">Record the player’s existing registration response; this does not collect new consent.</p>
      </fieldset>
      <fieldset className="sheet-fieldset">
        <legend>Admin verification</legend>
        <div className="form-columns">{PLAYER_TEXT_FIELDS.filter((f) => ADMIN_FIELDS.includes(f.key)).map(textField)}</div>
      </fieldset>
      <fieldset className="sheet-fieldset">
        <legend>Historical statistics</legend>
        <p className="muted">Leave unavailable statistics blank.</p>
        <div className="form-columns">
          {PLAYER_STAT_FIELDS.map((f) => (
            <label key={f.key}>
              {f.label}
              <input
                type="number"
                name={`stat_${f.key}`}
                min="0"
                max="100000000"
                step={f.integer ? "1" : "any"}
                defaultValue={statInputValue(player?.[f.key], f.integer)}
              />
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
