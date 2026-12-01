"use client";

import { Check, LoaderCircle } from "lucide-react";
import { useActionState } from "react";

import { type ProfileFormState, saveProfile } from "@/lib/trips/actions";
import { CURRENCIES, PACES, type TravelerProfile } from "@/lib/trips/types";

const paceCopy: Record<(typeof PACES)[number], string> = {
  relaxed: "About 3 stops a day",
  balanced: "4 to 5 stops, some downtime",
  packed: "See as much as possible",
};

export function ProfileForm({ profile }: { profile: TravelerProfile }) {
  const [state, action, pending] = useActionState<ProfileFormState, FormData>(saveProfile, {});

  return (
    <form action={action} className="card">
      <Section title="Pace" description="How full a typical day should feel.">
        <div role="radiogroup" aria-label="Pace" className="grid gap-1 rounded-lg bg-surface-muted p-1 sm:grid-cols-3">
          {PACES.map((pace) => (
            <label key={pace} className="segmented-item w-full whitespace-normal">
              <input type="radio" name="pace" value={pace} defaultChecked={profile.pace === pace} className="sr-only" />
              <span className="capitalize">{pace}</span>
              <span className="text-xs font-medium opacity-65">{paceCopy[pace]}</span>
            </label>
          ))}
        </div>
      </Section>

      <Section title="Your day">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Day starts" htmlFor="dayStart">
            <input id="dayStart" name="dayStart" type="time" defaultValue={profile.dayStart} className="input tabular-nums" />
          </Field>
          <Field label="Day ends" htmlFor="dayEnd">
            <input id="dayEnd" name="dayEnd" type="time" defaultValue={profile.dayEnd} className="input tabular-nums" />
          </Field>
          <Field label="Home airport" htmlFor="homeAirport">
            <input id="homeAirport" name="homeAirport" defaultValue={profile.homeAirport} placeholder="HND" className="input" />
          </Field>
        </div>
      </Section>

      <Section title="Budget and taste">
        <Field label="Home currency" htmlFor="homeCurrency">
          <select id="homeCurrency" name="homeCurrency" defaultValue={profile.homeCurrency} className="input w-32">
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
          <p className="hint">Trip budgets are also shown in this currency.</p>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Passport country" htmlFor="passport">
            <input
              id="passport"
              name="passport"
              defaultValue={profile.passport}
              placeholder="e.g. Canada"
              maxLength={60}
              className="input"
            />
            <p className="hint">For visa and entry fees in trip budgets.</p>
          </Field>
          <Field label="Card fee abroad (%)" htmlFor="cardFeePercent">
            <input
              id="cardFeePercent"
              name="cardFeePercent"
              inputMode="decimal"
              defaultValue={profile.cardFeePercent}
              placeholder="e.g. 2.5, or 0 for none"
              className="input tabular-nums"
            />
            <p className="hint">What your card charges on spending in other currencies.</p>
          </Field>
        </div>
        <Field label="Daily budget" htmlFor="dailyBudget">
          <input
            id="dailyBudget"
            name="dailyBudget"
            defaultValue={profile.dailyBudget}
            placeholder="Mid-range; happy to splurge on one great dinner per trip"
            className="input"
          />
        </Field>
        <Field label="Interests" htmlFor="interests">
          <textarea
            id="interests"
            name="interests"
            rows={3}
            defaultValue={profile.interests}
            placeholder="Architecture, specialty coffee, neighborhood walks, contemporary art, hiking with a view"
            className="input resize-y"
          />
        </Field>
        <Field label="Food" htmlFor="food">
          <textarea
            id="food"
            name="food"
            rows={2}
            defaultValue={profile.food}
            placeholder="No shellfish. Love noodles and izakayas. Prefer places locals go over famous spots."
            className="input resize-y"
          />
        </Field>
      </Section>

      <Section title="Getting around">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Transport" htmlFor="transport">
            <input
              id="transport"
              name="transport"
              defaultValue={profile.transport}
              placeholder="Walk up to 30 min; transit otherwise"
              className="input"
            />
          </Field>
          <Field label="Avoid" htmlFor="avoid">
            <input
              id="avoid"
              name="avoid"
              defaultValue={profile.avoid}
              placeholder="Long queues, peak-hour crowds"
              className="input"
            />
          </Field>
        </div>
        <Field label="Anything else" htmlFor="notes">
          <textarea
            id="notes"
            name="notes"
            rows={3}
            defaultValue={profile.notes}
            placeholder="I like one unscheduled afternoon on longer trips."
            className="input resize-y"
          />
        </Field>
      </Section>

      {state.error && (
        <p role="alert" className="mx-4 mb-4 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger sm:mx-5">
          {state.error}
        </p>
      )}

      <div className="card-footer">
        {state.saved && !pending && (
          <span className="mr-auto flex items-center gap-1.5 text-sm font-medium text-success" role="status">
            <Check className="size-4" aria-hidden /> Saved
          </span>
        )}
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Save profile
        </button>
      </div>
    </form>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <fieldset className="card-body space-y-4 border-b last-of-type:border-b-0">
      <legend className="sr-only">{title}</legend>
      <div aria-hidden>
        <h2 className="section-title">{title}</h2>
        {description && <p className="mt-0.5 text-fg-muted">{description}</p>}
      </div>
      {children}
    </fieldset>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="label">
        {label}
      </label>
      {children}
    </div>
  );
}
